#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../apps/decider/package.json', import.meta.url));
const sharp = require('sharp');

const WORK_W = 900;
const WORK_H = 1200;
const DEFAULT_ROI = [0.15, 0.22, 0.76, 0.94];
const DEFAULT_HEIGHT = 512;

function parseArgs(argv) {
  const args = {
    input: null,
    output: null,
    roi: DEFAULT_ROI,
    keepPaperColor: false,
    flipX: false,
    keepAllInk: false,
    localPaper: false,
    universal: false,
    threshold: 18,
    height: DEFAULT_HEIGHT,
    generateZippy: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--input' && argv[i + 1]) {
      args.input = argv[++i];
    } else if (flag === '--output' && argv[i + 1]) {
      args.output = argv[++i];
    } else if (flag === '--roi' && argv[i + 1]) {
      const parts = argv[++i].split(',').map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
        throw new Error('--roi must be four comma-separated numbers: x0,y0,x1,y1');
      }
      args.roi = parts;
    } else if (flag === '--keep-paper-color') {
      args.keepPaperColor = true;
    } else if (flag === '--flip-x') {
      args.flipX = true;
    } else if (flag === '--keep-all-ink') {
      args.keepAllInk = true;
    } else if (flag === '--local-paper') {
      args.localPaper = true;
    } else if (flag === '--universal') {
      args.universal = true;
    } else if (flag === '--threshold' && argv[i + 1]) {
      const thr = Number(argv[++i]);
      if (!Number.isFinite(thr) || thr <= 0 || thr > 200) {
        throw new Error('--threshold must be a positive number <= 200');
      }
      args.threshold = thr;
    } else if (flag === '--height' && argv[i + 1]) {
      const h = Number(argv[++i]);
      if (!Number.isFinite(h) || h < 64 || h > 2048) {
        throw new Error('--height must be a number between 64 and 2048');
      }
      args.height = Math.round(h);
    } else if (flag === '--generate-zippy' && argv[i + 1]) {
      args.generateZippy = argv[++i];
    } else if (flag === '--help' || flag === '-h') {
      console.log(`Usage:
  node scripts/extract-sketch-sticker.mjs --input <photo> --output <png> [--roi x0,y0,x1,y1] [--keep-paper-color] [--flip-x] [--height 512]
  node scripts/extract-sketch-sticker.mjs --generate-zippy <png> [--height 512]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  return args;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dilateDisk(src, w, h, radius) {
  const dst = new Uint8Array(w * h);
  const offsets = [];
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= r2) offsets.push([dx, dy]);
    }
  }
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      if (!src[rowOffset + x]) continue;
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          dst[ny * w + nx] = 1;
        }
      }
    }
  }
  return dst;
}

function erodeDisk(src, w, h, radius) {
  const dst = new Uint8Array(w * h);
  const r2 = radius * radius;
  const offsets = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= r2) offsets.push([dx, dy]);
    }
  }
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      let ok = 1;
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (!src[ny * w + nx]) {
          ok = 0;
          break;
        }
      }
      dst[y * w + x] = ok;
    }
  }
  return dst;
}

function allComponentsMinSize(mask, w, h, minSize) {
  const total = w * h;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  const out = new Uint8Array(total);
  let kept = 0;

  for (let idx = 0; idx < total; idx++) {
    if (!mask[idx] || seen[idx]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = idx;
    seen[idx] = 1;
    const comp = [];

    while (head < tail) {
      const cur = queue[head++];
      comp.push(cur);
      const cx = cur % w;
      const cy = (cur / w) | 0;
      if (cx > 0 && mask[cur - 1] && !seen[cur - 1]) {
        seen[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (cx < w - 1 && mask[cur + 1] && !seen[cur + 1]) {
        seen[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (cy > 0 && mask[cur - w] && !seen[cur - w]) {
        seen[cur - w] = 1;
        queue[tail++] = cur - w;
      }
      if (cy < h - 1 && mask[cur + w] && !seen[cur + w]) {
        seen[cur + w] = 1;
        queue[tail++] = cur + w;
      }
    }

    if (comp.length >= minSize) {
      for (let i = 0; i < comp.length; i++) out[comp[i]] = 1;
      kept += comp.length;
    }
  }

  return { mask: out, size: kept };
}

function largestComponent(mask, w, h) {
  const total = w * h;
  const seen = new Uint8Array(total);
  const queue = new Int32Array(total);
  let best = [];

  for (let idx = 0; idx < total; idx++) {
    if (!mask[idx] || seen[idx]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = idx;
    seen[idx] = 1;
    const comp = [];

    while (head < tail) {
      const cur = queue[head++];
      comp.push(cur);
      const cx = cur % w;
      const cy = (cur / w) | 0;
      if (cx > 0 && mask[cur - 1] && !seen[cur - 1]) {
        seen[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (cx < w - 1 && mask[cur + 1] && !seen[cur + 1]) {
        seen[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (cy > 0 && mask[cur - w] && !seen[cur - w]) {
        seen[cur - w] = 1;
        queue[tail++] = cur - w;
      }
      if (cy < h - 1 && mask[cur + w] && !seen[cur + w]) {
        seen[cur + w] = 1;
        queue[tail++] = cur + w;
      }
    }

    if (comp.length > best.length) best = comp;
  }

  const out = new Uint8Array(total);
  for (let i = 0; i < best.length; i++) out[best[i]] = 1;
  return { mask: out, size: best.length };
}

function fillInterior(mask, w, h) {
  const total = w * h;
  const ext = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  if (!mask[0]) {
    ext[0] = 1;
    queue[tail++] = 0;
  }
  if (!mask[w - 1] && !ext[w - 1]) {
    ext[w - 1] = 1;
    queue[tail++] = w - 1;
  }
  if (!mask[total - w] && !ext[total - w]) {
    ext[total - w] = 1;
    queue[tail++] = total - w;
  }
  if (!mask[total - 1] && !ext[total - 1]) {
    ext[total - 1] = 1;
    queue[tail++] = total - 1;
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    if (cx > 0 && !mask[cur - 1] && !ext[cur - 1]) {
      ext[cur - 1] = 1;
      queue[tail++] = cur - 1;
    }
    if (cx < w - 1 && !mask[cur + 1] && !ext[cur + 1]) {
      ext[cur + 1] = 1;
      queue[tail++] = cur + 1;
    }
    if (cy > 0 && !mask[cur - w] && !ext[cur - w]) {
      ext[cur - w] = 1;
      queue[tail++] = cur - w;
    }
    if (cy < h - 1 && !mask[cur + w] && !ext[cur + w]) {
      ext[cur + w] = 1;
      queue[tail++] = cur + w;
    }
  }

  const out = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    out[i] = ext[i] ? 0 : 1;
  }
  return out;
}

function boxBlurAlpha(srcFloat, w, h, radius) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const win = radius * 2 + 1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) {
      sum += srcFloat[row + clamp(x, 0, w - 1)];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      sum += srcFloat[row + clamp(x + radius + 1, 0, w - 1)];
      sum -= srcFloat[row + clamp(x - radius, 0, w - 1)];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) {
      sum += tmp[clamp(y, 0, h - 1) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / win;
      sum += tmp[clamp(y + radius + 1, 0, h - 1) * w + x];
      sum -= tmp[clamp(y - radius, 0, h - 1) * w + x];
    }
  }

  return dst;
}

function compositeOver(dstR, dstG, dstB, dstA, srcR, srcG, srcB, srcA) {
  if (srcA <= 0) return [dstR, dstG, dstB, dstA];
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 1e-6) return [0, 0, 0, 0];
  const outR = (srcR * srcA + dstR * dstA * (1 - srcA)) / outA;
  const outG = (srcG * srcA + dstG * dstA * (1 - srcA)) / outA;
  const outB = (srcB * srcA + dstB * dstA * (1 - srcA)) / outA;
  return [outR, outG, outB, outA];
}

async function extractSticker({ input, output, roi, keepPaperColor, flipX, keepAllInk, localPaper, universal, threshold, height }) {
  const W = WORK_W;
  const H = WORK_H;
  const total = W * H;

  let baseImg = sharp(input).rotate();
  if (flipX) baseImg = baseImg.flop();
  baseImg = baseImg.resize(W, H, { fit: 'fill' });
  const raw = await baseImg.clone().raw().toBuffer();
  const blur = await baseImg.clone().blur(24).raw().toBuffer();

  const x0 = Math.floor(roi[0] * W);
  const y0 = Math.floor(roi[1] * H);
  const x1 = Math.ceil(roi[2] * W);
  const y1 = Math.ceil(roi[3] * H);

  const inkAlpha = new Float32Array(total);
  const inkSeed = new Uint8Array(total);

  if (universal) {
    // Paper-color-agnostic local-contrast extraction (works on green, yellow, orange, cyan, etc.)
    const rs = [];
    const gs = [];
    const bs = [];
    for (let y = y0; y < y1; y += 8) {
      for (let x = x0; x < x1; x += 8) {
        const i = (y * W + x) * 3;
        rs.push(raw[i]);
        gs.push(raw[i + 1]);
        bs.push(raw[i + 2]);
      }
    }
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const medR = rs[rs.length >> 1];
    const medG = gs[gs.length >> 1];
    const medB = bs[bs.length >> 1];
    const medLum = 0.299 * medR + 0.587 * medG + 0.114 * medB;
    const thr = threshold ?? 18;

    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = y * W + x;
        const i = idx * 3;
        const r = raw[i];
        const g = raw[i + 1];
        const b = raw[i + 2];
        const br = blur[i];
        const bg = blur[i + 1];
        const bb = blur[i + 2];

        // Exclude wall borders and tape automatically when local average diverges from median paper
        if (Math.hypot(br - medR, bg - medG, bb - medB) > 62) continue;

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const bLum = 0.299 * br + 0.587 * bg + 0.114 * bb;
        if (lum > bLum + 6) continue;

        const darkDrop = Math.max(0, bLum - lum);
        const chromaDist = Math.hypot(r - br, g - bg, b - bb);
        const solidDark = Math.max(0, medLum - lum - 38) * 0.9;
        const score = Math.max(darkDrop * 1.5, chromaDist * 0.85, solidDark);

        const a = clamp((score - thr * 0.62) / (thr * 1.35), 0, 1);
        inkAlpha[idx] = a;
        if (score > thr) inkSeed[idx] = 1;
      }
    }
  } else {
    const safePaper = new Uint8Array(total);
    if (localPaper) {
      // Use local paper tint inside ROI (avoids losing strokes that touch the sheet border)
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * W + x;
          const i = idx * 3;
          const isBorderTable = raw[i] > raw[i + 1] + 15 && raw[i] > raw[i + 2] + 15 && (y > 0.875 * H);
          if (!isBorderTable && blur[i + 1] - blur[i] > 10 && blur[i + 2] - blur[i] > 8) {
            safePaper[idx] = 1;
          }
        }
      }
    } else {
      // 1. Detect full-image paper sheet first (supports cyan and warm-lit teal paper), fill holes, close strokes, then intersect with ROI
      const rawPaper = new Uint8Array(total);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const idx = y * W + x;
          const i = idx * 3;
          const r = raw[i];
          const g = raw[i + 1];
          const b = raw[i + 2];
          const isTape = r < 52 && g < 88 && b - g > 16 && (y < 0.28 * H || y > 0.85 * H);
          if (g - r > 12 && b - r > 10 && !isTape) {
            rawPaper[idx] = 1;
          }
        }
      }
      const { mask: sheetMask, size: sheetSize } = largestComponent(rawPaper, W, H);
      if (sheetSize < 5000) {
        throw new Error(`Could not detect colored paper sheet inside photo`);
      }
      // Close thin marker strokes before filling sheet holes so lines touching the sheet edge never leak exterior table/wall inside
      const closedSheet = fillInterior(dilateDisk(sheetMask, W, H, 12), W, H);
      const erodedSheet = erodeDisk(closedSheet, W, H, 13);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * W + x;
          if (erodedSheet[idx]) safePaper[idx] = 1;
        }
      }
    }

    // 2. Smooth marker ink alpha inside safePaper (captures solid filled regions and warm-lit teal paper strokes)
    for (let idx = 0; idx < total; idx++) {
      if (!safePaper[idx]) continue;
      const i = idx * 3;
      const r = raw[i];
      const g = raw[i + 1];
      const b = raw[i + 2];
      const br = blur[i];
      const bg = blur[i + 1];
      const bb = blur[i + 2];

      const dGB = bg - g + (bb - b);
      const tealDrop = bg - br - (g - r) + (bb - br - (b - r));
      const absDark =
        g < 85 && b < 90 && r < 110 && g - r < 12 ? clamp((92 - g) / 30, 0, 1) : 0;

      const a = clamp(Math.max((dGB - 14) / 30, (tealDrop - 16) / 32, absDark), 0, 1);
      inkAlpha[idx] = a;
      if (a > (keepAllInk ? 0.2 : 0.28)) inkSeed[idx] = 1;
    }
  }

  const bridged = dilateDisk(inkSeed, W, H, 12);
  const { mask: charHull, size } = keepAllInk
    ? allComponentsMinSize(bridged, W, H, universal ? 900 : 1800)
    : largestComponent(bridged, W, H);
  if (size < 1000) {
    throw new Error(`No substantial drawing found inside ROI ${roi.join(',')}`);
  }

  const interiorBody = fillInterior(charHull, W, H);
  const paperFillMask = erodeDisk(interiorBody, W, H, 2);
  const whiteBorderMask = dilateDisk(paperFillMask, W, H, 13);

  // Soft drop shadow offset (+5, +8) blurred by radius 6
  const shadowSeed = new Float32Array(total);
  const offX = 5;
  const offY = 8;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!whiteBorderMask[y * W + x]) continue;
      const sx = x + offX;
      const sy = y + offY;
      if (sx >= 0 && sx < W && sy >= 0 && sy < H) {
        shadowSeed[sy * W + sx] = 1;
      }
    }
  }
  const shadowAlpha = boxBlurAlpha(shadowSeed, W, H, 6);

  // Smooth the white border slightly for crisp anti-aliased scissor-cut edge
  const borderFloat = new Float32Array(total);
  for (let i = 0; i < total; i++) borderFloat[i] = whiteBorderMask[i];
  const borderSmooth = boxBlurAlpha(borderFloat, W, H, 1);

  const rgba = Buffer.alloc(total * 4);
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;

  for (let idx = 0; idx < total; idx++) {
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;

    // 1. Soft drop shadow
    const shA = shadowAlpha[idx] * 0.22;
    if (shA > 0.002) {
      [r, g, b, a] = compositeOver(r, g, b, a, 15, 23, 42, shA);
    }

    // 2. White scissor-cut sticker border
    const bdA = clamp((borderSmooth[idx] - 0.15) / 0.5, 0, 1);
    if (bdA > 0.002) {
      [r, g, b, a] = compositeOver(r, g, b, a, 255, 255, 255, bdA);
    }

    // 3. Paper fill inside body
    if (paperFillMask[idx]) {
      if (keepPaperColor) {
        const pi = idx * 3;
        [r, g, b, a] = compositeOver(r, g, b, a, raw[pi], raw[pi + 1], raw[pi + 2], 1);
      } else {
        // Warm off-white paper #fffdf7
        [r, g, b, a] = compositeOver(r, g, b, a, 255, 253, 247, 1);
      }
    }

    // 4. Marker ink strokes #3a2218 masked to interiorBody (preserves floating details like belly button)
    if (interiorBody[idx] && inkAlpha[idx] > 0.02) {
      [r, g, b, a] = compositeOver(r, g, b, a, 58, 34, 24, inkAlpha[idx]);
    }

    const o = idx * 4;
    rgba[o] = Math.round(clamp(r, 0, 255));
    rgba[o + 1] = Math.round(clamp(g, 0, 255));
    rgba[o + 2] = Math.round(clamp(b, 0, 255));
    rgba[o + 3] = Math.round(clamp(a * 255, 0, 255));

    if (rgba[o + 3] > 6) {
      const x = idx % W;
      const y = (idx / W) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const pad = 14;
  const cropLeft = clamp(minX - pad, 0, W - 1);
  const cropTop = clamp(minY - pad, 0, H - 1);
  const cropWidth = clamp(maxX + pad + 1 - cropLeft, 1, W - cropLeft);
  const cropHeight = clamp(maxY + pad + 1 - cropTop, 1, H - cropTop);

  fs.mkdirSync(path.dirname(output), { recursive: true });
  await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
    .resize({ height, withoutEnlargement: false })
    .png()
    .toFile(output);

  console.log(`Extracted die-cut sticker: ${output} (crop ${cropWidth}x${cropHeight} -> height ${height}px)`);
}

async function generateZippy(output, height) {
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="380" height="512" viewBox="0 0 380 512">
  <defs>
    <filter id="dropShadow" x="-20%" y="-20%" width="145%" height="145%">
      <feDropShadow dx="5" dy="8" stdDeviation="6" flood-color="#0f172a" flood-opacity="0.22"/>
    </filter>
    <filter id="crayon">
      <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs>

  <g filter="url(#dropShadow)">
    <!-- White scissor-cut sticker silhouette -->
    <path d="M185 32
      C212 30, 232 46, 240 66
      L284 48 C302 42, 316 58, 304 76 L278 118
      C308 140, 326 178, 322 222
      L346 218 C362 218, 366 244, 350 256 L310 278
      C306 300, 294 318, 276 330
      L298 386 L332 396 C348 402, 348 432, 324 440 L256 446
      C238 446, 224 432, 224 414 L228 388 L178 362 L152 406
      L170 434 C180 450, 168 476, 144 474 L84 468
      C60 466, 54 438, 72 424 L106 398 L112 332
      C86 318, 66 296, 54 270
      L28 242 C18 228, 28 206, 46 208 L78 214
      C76 172, 92 130, 126 104
      L112 66 C106 48, 126 34, 146 46 L172 64
      C174 46, 178 34, 185 32 Z"
      fill="#ffffff" stroke="#ffffff" stroke-width="18" stroke-linejoin="round" stroke-linecap="round"/>

    <!-- Warm off-white paper interior -->
    <path d="M185 32
      C212 30, 232 46, 240 66
      L284 48 C302 42, 316 58, 304 76 L278 118
      C308 140, 326 178, 322 222
      L346 218 C362 218, 366 244, 350 256 L310 278
      C306 300, 294 318, 276 330
      L298 386 L332 396 C348 402, 348 432, 324 440 L256 446
      C238 446, 224 432, 224 414 L228 388 L178 362 L152 406
      L170 434 C180 450, 168 476, 144 474 L84 468
      C60 466, 54 438, 72 424 L106 398 L112 332
      C86 318, 66 296, 54 270
      L28 242 C18 228, 28 206, 46 208 L78 214
      C76 172, 92 130, 126 104
      L112 66 C106 48, 126 34, 146 46 L172 64
      C174 46, 178 34, 185 32 Z"
      fill="#fffdf7"/>

    <!-- Hand-drawn Zippy character strokes -->
    <g filter="url(#crayon)" stroke="#3a2218" stroke-linecap="round" stroke-linejoin="round">
      <!-- Speed antennae with gold sparks -->
      <path d="M168 118 Q144 76 130 62" fill="none" stroke-width="8"/>
      <path d="M214 114 Q244 76 284 62" fill="none" stroke-width="8"/>
      <path d="M120 46 L138 66 L124 68 L138 84" fill="#f59e0b" stroke-width="5"/>
      <circle cx="288" cy="62" r="14" fill="#f59e0b" stroke-width="6"/>

      <!-- Left & right speed arms -->
      <path d="M98 228 Q62 216 44 226" fill="none" stroke-width="9"/>
      <path d="M40 226 C32 238, 42 252, 54 246" fill="#fffdf7" stroke-width="7"/>
      <path d="M286 242 Q320 246 340 236" fill="none" stroke-width="9"/>
      <path d="M342 236 C352 246, 344 260, 330 256" fill="#fffdf7" stroke-width="7"/>

      <!-- Legs in mid-sprint -->
      <path d="M150 326 L124 398 L136 426" fill="none" stroke-width="10"/>
      <path d="M236 322 L274 392 L288 408" fill="none" stroke-width="10"/>

      <!-- Chunky running sneakers -->
      <path d="M78 438 C82 414, 128 412, 148 424 L158 446 C158 456, 146 462, 128 460 L86 458 C74 456, 74 446, 78 438 Z" fill="#f59e0b" stroke-width="7"/>
      <path d="M84 448 L152 450" fill="none" stroke-width="5"/>
      <path d="M110 420 L122 432 M124 418 L134 430" fill="none" stroke-width="4.5"/>

      <path d="M242 408 C248 386, 294 384, 318 398 L330 418 C330 430, 314 436, 294 434 L250 432 C238 430, 238 418, 242 408 Z" fill="#f59e0b" stroke-width="7"/>
      <path d="M246 420 L322 422" fill="none" stroke-width="5"/>
      <path d="M272 392 L284 404 M286 392 L298 404" fill="none" stroke-width="4.5"/>

      <!-- Head & body: bouncy lightning-star mascot -->
      <path d="M196 106
        C254 108, 296 154, 294 216
        C292 282, 250 330, 192 332
        C130 334, 88 286, 92 220
        C96 152, 138 104, 196 106 Z"
        fill="#fff8d6" stroke-width="9"/>

      <!-- Sunny gold headband / visor stripe -->
      <path d="M104 166 Q196 130 286 168 Q196 154 104 166 Z" fill="#f59e0b" stroke-width="6"/>
      <path d="M116 184 Q194 160 278 186" fill="none" stroke-width="5" stroke-dasharray="10 8"/>

      <!-- Big cheerful glasses-free cartoon eyes -->
      <ellipse cx="164" cy="212" rx="16" ry="20" fill="#fffdf7" stroke-width="6.5"/>
      <ellipse cx="228" cy="210" rx="16" ry="20" fill="#fffdf7" stroke-width="6.5"/>
      <circle cx="170" cy="214" r="7" fill="#3a2218" stroke="none"/>
      <circle cx="234" cy="212" r="7" fill="#3a2218" stroke="none"/>
      <circle cx="173" cy="209" r="2.6" fill="#fffdf7" stroke="none"/>
      <circle cx="237" cy="207" r="2.6" fill="#fffdf7" stroke="none"/>

      <!-- Rosy crayon cheeks -->
      <ellipse cx="134" cy="240" rx="12" ry="7" fill="#fb923c" fill-opacity="0.45" stroke="none"/>
      <ellipse cx="256" cy="238" rx="12" ry="7" fill="#fb923c" fill-opacity="0.45" stroke="none"/>

      <!-- Big toothy grin -->
      <path d="M164 246 Q198 278 234 244" fill="#fffdf7" stroke-width="6.5"/>
      <path d="M166 247 Q198 258 232 245" fill="none" stroke-width="4.5"/>

      <!-- Lightning-bolt belly badge -->
      <path d="M204 274 L178 302 L198 302 L188 326 L222 292 L200 292 Z" fill="#f59e0b" stroke-width="5.5"/>

      <!-- Motion zig-zag lines beside body -->
      <path d="M58 170 L78 164 M50 190 L70 186" fill="none" stroke="#f59e0b" stroke-width="6"/>
      <path d="M312 162 L334 156 M318 182 L338 178" fill="none" stroke="#f59e0b" stroke-width="6"/>
    </g>
  </g>
</svg>`.trim();

  fs.mkdirSync(path.dirname(output), { recursive: true });
  await sharp(Buffer.from(svg))
    .resize({ height, withoutEnlargement: false })
    .png()
    .toFile(output);

  console.log(`Generated die-cut sticker: ${output} (height ${height}px)`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.generateZippy) {
    await generateZippy(args.generateZippy, args.height);
    return;
  }
  if (!args.input || !args.output) {
    throw new Error('Both --input and --output are required (or use --generate-zippy <path>).');
  }
  await extractSticker(args);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
