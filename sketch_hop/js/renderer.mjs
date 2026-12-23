const PAPER_BG = '#fdf8ec';
const GRID_LINE = 'rgba(56, 189, 248, 0.18)';
const MARGIN_LINE = 'rgba(244, 63, 94, 0.22)';
const INK_DARK = '#3a2218';
const RAINBOW_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'];

function wobble(seed, amp = 2) {
  return Math.sin(seed * 12.9898) * amp;
}

export function createRenderer(canvas, { manifest }) {
  const ctx = canvas.getContext('2d');
  const spriteCache = new Map();
  let particles = [];
  let dashTrail = [];
  let popups = [];

  for (const ch of manifest.characters) {
    const img = new Image();
    img.src = ch.sprite;
    spriteCache.set(ch.id, img);
  }

  function spawnBurst(x, y, color, count = 12, speed = 190) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
      const mag = speed * (0.45 + Math.random() * 0.75);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 45,
        size: 4 + Math.random() * 5,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    popups.push({
      x,
      y,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  function handleEvents(events, state) {
    const accentHex = state.character.accentColor || '#0ea5e9';
    for (const ev of events) {
      if (ev.type === 'jump' || ev.type === 'air-hop') {
        const col = ev.type === 'air-hop' && ev.hop >= 2 ? '#14b8a6' : '#cbd5e1';
        spawnBurst(ev.screenX, ev.y - 4, col, ev.type === 'air-hop' ? 9 : 7, 120);
      } else if (ev.type === 'poo-slip') {
        spawnBurst(ev.screenX, ev.y - 8, '#78350f', 9, 140);
        spawnBurst(ev.screenX, ev.y - 12, '#a16207', 5, 110);
        spawnPopup(ev.screenX, ev.y - 90, 'EW! \u2B05', '#78350f');
      } else if (ev.type === 'spring-bounce') {
        spawnBurst(ev.screenX, ev.y - 14, '#34d399', 13, 195);
        spawnPopup(ev.screenX, ev.y - 48, 'BOING! \u2B06', '#059669');
      } else if (ev.type === 'star-collect') {
        const pts = ev.points ?? 0;
        if (ev.tier === 'rainbow') {
          RAINBOW_COLORS.forEach((c) => spawnBurst(ev.screenX, ev.y, c, 4, 240));
          spawnPopup(ev.screenX, ev.y - 28, `+${pts} \u26A1DASH!`, '#9333ea');
        } else if (ev.tier === 'green') {
          spawnBurst(ev.screenX, ev.y, '#22c55e', 13, 190);
          spawnPopup(ev.screenX, ev.y - 26, `+${pts} \u26A1\u26A1`, '#15803d');
        } else if (ev.tier === 'blue') {
          spawnBurst(ev.screenX, ev.y, '#3b82f6', 9, 155);
          spawnPopup(ev.screenX, ev.y - 22, `+${pts} \u26A1${ev.ring}/${ev.maxRing}`, '#2563eb');
        } else {
          spawnBurst(ev.screenX, ev.y, '#ef4444', 7, 130);
          spawnPopup(ev.screenX, ev.y - 20, `+${pts}`, '#dc2626');
        }
      } else if (ev.type === 'boost-dash') {
        spawnBurst(ev.screenX, ev.y, ev.color || accentHex, 24, 280);
        spawnPopup(ev.screenX, ev.y - 68, '\u26A1 BOOST DASH!', ev.color || accentHex);
      }
    }
  }

  function resetEffects() {
    particles = [];
    dashTrail = [];
    popups = [];
  }

  function updateEffects(dt, state) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        popups.splice(i, 1);
        continue;
      }
      pop.y -= 50 * dt;
    }

    const ch = state.character;
    if (state.dashTimer > 0) {
      dashTrail.push({
        x: ch.screenX,
        y: ch.feetY - ch.hitboxH * 0.5,
        life: 0.34,
        maxLife: 0.34,
      });
    }
    for (let i = dashTrail.length - 1; i >= 0; i--) {
      const tr = dashTrail[i];
      tr.x -= state.scrollSpeed * dt * 0.45;
      tr.life -= dt;
      if (tr.life <= 0) dashTrail.splice(i, 1);
    }
  }

  function drawNotebookBackground(w, h, state) {
    const cameraX = state.cameraX;
    const ch = state.character;
    ctx.fillStyle = PAPER_BG;
    ctx.fillRect(0, 0, w, h);

    // Scrolling graph paper grid lines
    const grid = 32;
    const offsetX = -((cameraX * 0.35) % grid);
    ctx.strokeStyle = GRID_LINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x <= w; x += grid) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += grid) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Subtle repeating notebook margin line
    const marginSpacing = 540;
    const mStart = -((cameraX * 0.14) % marginSpacing);
    ctx.strokeStyle = MARGIN_LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = mStart + 72; x < w; x += marginSpacing) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    // Faint hand-sketched clouds
    const cloudSpan = 340;
    const cOff = -((cameraX * 0.18) % cloudSpan);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
    ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    for (let x = cOff - 80; x < w + 120; x += cloudSpan) {
      const idx = Math.round((x + cameraX * 0.18) / cloudSpan);
      const cy = 96 + (Math.abs(idx * 47) % 90);
      ctx.beginPath();
      ctx.arc(x, cy, 22, Math.PI * 0.9, Math.PI * 2.05);
      ctx.arc(x + 26, cy - 10, 26, Math.PI * 1.0, Math.PI * 2.05);
      ctx.arc(x + 56, cy + 2, 18, Math.PI * 1.1, Math.PI * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Notebook spiral holes along top edge
    const holeSpacing = 48;
    const hOff = -((cameraX * 0.08) % holeSpacing);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    for (let x = hOff + 24; x < w; x += holeSpacing) {
      ctx.beginPath();
      ctx.arc(x, 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Left edge danger margin — pulses prominently when character drifts leftward
    const drifted = ch.screenX < ch.anchorX - 24;
    if (drifted) {
      const pulse = 0.55 + Math.sin(state.elapsed * 12) * 0.25;
      const dangerGrad = ctx.createLinearGradient(0, 0, 54, 0);
      dangerGrad.addColorStop(0, `rgba(225, 29, 72, ${0.42 * pulse})`);
      dangerGrad.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = dangerGrad;
      ctx.fillRect(0, 0, 54, h);

      ctx.save();
      ctx.strokeStyle = `rgba(225, 29, 72, ${0.8 * pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(4, h);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(22, h * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.font = '800 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = `rgba(190, 18, 60, ${0.95 * pulse})`;
      ctx.fillText('\u25C0 EDGE', 0, 0);
      ctx.restore();
    } else {
      const leftGrad = ctx.createLinearGradient(0, 0, 40, 0);
      leftGrad.addColorStop(0, 'rgba(225, 29, 72, 0.14)');
      leftGrad.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(0, 0, 40, h);
    }
  }

  function drawPlatform(p, cameraX, h) {
    const sx = p.x - cameraX;
    if (sx + p.width < -40 || sx > ctx.canvas.width + 40) return;

    const topY = p.y;
    const bodyH = Math.max(46, h - topY + 20);

    ctx.fillStyle = 'rgba(58, 34, 24, 0.08)';
    ctx.beginPath();
    ctx.roundRect(sx + 4, topY + 6, p.width, bodyH, 12);
    ctx.fill();

    ctx.fillStyle = '#e7d5b7';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sx, topY, p.width, bodyH, [12, 12, 4, 4]);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx + 3, topY + 18, p.width - 6, bodyH - 22, 8);
    ctx.clip();
    ctx.strokeStyle = 'rgba(120, 83, 52, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = sx - 40; x < sx + p.width + 40; x += 24) {
      ctx.moveTo(x, topY + 18);
      ctx.lineTo(x + 28, topY + 68);
    }
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#84cc16';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sx + 4, topY + 14);
    const steps = Math.max(4, Math.floor(p.width / 28));
    for (let i = 0; i <= steps; i++) {
      const lx = sx + (i / steps) * p.width;
      const ly = topY + 14 + (i % 2 === 0 ? 4 : -2) + wobble(p.x + i, 1.5);
      ctx.lineTo(lx, ly);
    }
    ctx.lineTo(sx + p.width - 4, topY + 4);
    ctx.quadraticCurveTo(sx + p.width, topY, sx + p.width - 10, topY);
    ctx.lineTo(sx + 10, topY);
    ctx.quadraticCurveTo(sx, topY, sx + 4, topY + 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawPoo(poo, cameraX, elapsed) {
    const midX = poo.x - cameraX + poo.width * 0.5;
    const baseY = poo.y + 2;

    ctx.save();
    ctx.translate(midX, baseY);

    // Animated wavy stink lines rising above the Poo sticker
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    const sway = Math.sin(elapsed * 5 + poo.x * 0.05) * 3;
    for (const offX of [-10, 10]) {
      ctx.beginPath();
      ctx.moveTo(offX + sway * 0.4, -44);
      ctx.quadraticCurveTo(offX - 4 + sway, -51, offX + sway * 0.4, -56);
      ctx.quadraticCurveTo(offX + 4 + sway, -61, offX + sway * 0.4, -67);
      ctx.stroke();
    }

    // White die-cut backing
    ctx.fillStyle = '#fffdf7';
    ctx.beginPath();
    ctx.roundRect(-25, -42, 50, 44, 20);
    ctx.fill();

    // 3 stacked soft-serve swirl tiers
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';

    // Bottom tier
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-21, -15, 42, 16, 8);
    ctx.fill();
    ctx.stroke();

    // Middle tier
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.roundRect(-15, -27, 30, 14, 7);
    ctx.fill();
    ctx.stroke();

    // Top swirl peak
    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.moveTo(-9, -25);
    ctx.quadraticCurveTo(-8, -38, 1, -40);
    ctx.quadraticCurveTo(5, -35, 9, -25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glossy highlight dot
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.ellipse(-9, -19, 4, 2, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Silly cartoon eyes & grin
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -12, 4.8, 0, Math.PI * 2);
    ctx.arc(6, -12, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK_DARK;
    ctx.beginPath();
    ctx.arc(-6, -11.5, 2.2, 0, Math.PI * 2);
    ctx.arc(6, -11.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -6.5, 4.5, 0.2, Math.PI - 0.2);
    ctx.stroke();

    ctx.restore();
  }

  function drawSpring(sp, cameraX, elapsed) {
    const sx = sp.x - cameraX;
    const bounceStretch = sp.bounceAnim > 0 ? Math.sin((sp.bounceAnim / 0.35) * Math.PI) * 14 : 0;
    const idleBob = Math.sin(elapsed * 4 + sp.x * 0.04) * 1.5;
    const padOffsetY = -16 - bounceStretch - idleBob;

    ctx.save();
    ctx.translate(sx, sp.y + 22);

    // White die-cut sticker shadow + backing
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.roundRect(-27, padOffsetY - 12, 54, Math.abs(padOffsetY) + 18, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-29, padOffsetY - 15, 58, Math.abs(padOffsetY) + 19, 12);
    ctx.fill();

    // Base plate
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-20, -6, 40, 8, 4);
    ctx.fill();
    ctx.stroke();

    // Coiled metallic spring zig-zag (100% friendly, zero spikes!)
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const topCoilY = padOffsetY + 2;
    const coils = 4;
    ctx.beginPath();
    for (let i = 0; i <= coils; i++) {
      const cy = -5 + (topCoilY + 5) * (i / coils);
      const cx = i === 0 || i === coils ? 0 : i % 2 === 0 ? -12 : 12;
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();

    // Bright emerald bounce pad cushion
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-24, padOffsetY - 11, 48, 14, [9, 9, 5, 5]);
    ctx.fill();
    ctx.stroke();

    // Top mint highlight
    ctx.fillStyle = '#a7f3d0';
    ctx.beginPath();
    ctx.roundRect(-18, padOffsetY - 8.5, 36, 3.6, 2);
    ctx.fill();

    // Crisp upward arrow chevron
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, padOffsetY - 1);
    ctx.lineTo(0, padOffsetY - 7);
    ctx.lineTo(6, padOffsetY - 1);
    ctx.stroke();

    ctx.restore();
  }

  function traceStar(rad) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ptR = i % 2 === 0 ? rad : rad * 0.48;
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const px = Math.cos(ang) * ptR;
      const py = Math.sin(ang) * ptR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawStar(st, cameraX, elapsed) {
    if (st.collected) return;
    const sx = st.x - cameraX;
    const tierDef = manifest.starTiers[st.tier] || manifest.starTiers.red;
    const isRainbow = st.tier === 'rainbow';
    const isGreen = st.tier === 'green';
    const bob = isRainbow ? 0 : Math.sin(elapsed * 4.5 + st.x * 0.08) * 4;
    const sy = st.y + bob;

    const r = isRainbow ? 20 : isGreen ? 17.5 : st.tier === 'blue' ? 15 : 13;

    ctx.save();
    ctx.translate(sx, sy);

    // Subtle jump-trail sparkles under hopping Rainbow Star
    if (isRainbow) {
      ctx.save();
      for (let i = 1; i <= 3; i++) {
        ctx.globalAlpha = 0.25 / i;
        ctx.fillStyle = RAINBOW_COLORS[(Math.floor(elapsed * 8) + i) % RAINBOW_COLORS.length];
        ctx.beginPath();
        ctx.arc(0, i * 11, 5 - i, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Rotating sparkle rays on Green (5x) & Rainbow (10x) stars
    if (isGreen || isRainbow) {
      ctx.save();
      ctx.rotate(elapsed * (isRainbow ? 2.6 : 1.4) + st.x * 0.02);
      ctx.lineWidth = isRainbow ? 2.8 : 2.2;
      ctx.lineCap = 'round';
      const rays = isRainbow ? 6 : 4;
      for (let i = 0; i < rays; i++) {
        const ang = ((Math.PI * 2) / rays) * i;
        ctx.strokeStyle = isRainbow
          ? RAINBOW_COLORS[(i + Math.floor(elapsed * 6)) % RAINBOW_COLORS.length]
          : tierDef.hex;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * (r + 4), Math.sin(ang) * (r + 4));
        ctx.lineTo(Math.cos(ang) * (r + 10), Math.sin(ang) * (r + 10));
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.rotate(Math.sin(elapsed * (isRainbow ? 4 : 2.8) + st.x * 0.06) * (isRainbow ? 0.2 : 0.12));

    // White die-cut sticker halo
    traceStar(r);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isRainbow ? 7 : 5.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Fill: cycling 5-hue gradient for Rainbow Star, crisp crayon hue for Red/Blue/Green
    traceStar(r);
    if (isRainbow) {
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      const shift = Math.floor(elapsed * 5);
      for (let i = 0; i < RAINBOW_COLORS.length; i++) {
        grad.addColorStop(
          i / (RAINBOW_COLORS.length - 1),
          RAINBOW_COLORS[(i + shift) % RAINBOW_COLORS.length]
        );
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = tierDef.hex;
    }
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.3;
    ctx.stroke();

    // Tiny glossy highlight / multiplier sparkle center
    if (isRainbow || isGreen) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(2, -7.5);
      ctx.lineTo(-4.2, 1);
      ctx.lineTo(0.2, 1);
      ctx.lineTo(-2, 8);
      ctx.lineTo(4.6, -1);
      ctx.lineTo(0.2, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.arc(-3, -3.5, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawBoostRingAndCharacter(state) {
    const ch = state.character;
    const accentHex = ch.accentColor || '#0ea5e9';
    const cx = ch.screenX;
    const cy = ch.feetY - ch.hitboxH * 0.5;
    const isDashing = state.dashTimer > 0;

    // Subtle pulsing magnetic aura ring for Onte V (Star Magnet trait)
    if (!isDashing && ch.trait.magnetRadius > 0) {
      const auraR = Math.min(ch.trait.magnetRadius * 0.62, 102);
      const pulse = 1 + Math.sin(state.elapsed * 4.5) * 0.05;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, auraR * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Dash comet ribbon behind character
    if (dashTrail.length > 1) {
      const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'];
      colors.forEach((col, band) => {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 8;
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        dashTrail.forEach((pt, idx) => {
          const yOff = (band - 2) * 10;
          if (idx === 0) ctx.moveTo(pt.x, pt.y + yOff);
          else ctx.lineTo(pt.x, pt.y + yOff);
        });
        ctx.stroke();
        ctx.restore();
      });
    }

    // Segmented Boost Ring (typically 8 segments, 6–7 for faster-charging traits)
    const ringR = 54;
    const totalSegs = state.maxBoostSegments || 8;
    const gap = totalSegs >= 7 ? 0.13 : 0.16;
    const segSpan = (Math.PI * 2 - gap * totalSegs) / totalSegs;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < totalSegs; i++) {
      const start = -Math.PI / 2 + i * (segSpan + gap);
      const end = start + segSpan;
      const filled = isDashing || i < state.boostRing;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, start, end);
      ctx.strokeStyle = filled ? accentHex : 'rgba(58, 34, 24, 0.14)';
      ctx.lineWidth = filled ? (isDashing ? 8 : 6.5) : 4.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    if (isDashing || state.boostRing > 0) {
      ctx.save();
      ctx.translate(0, -ringR);
      ctx.fillStyle = accentHex;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(1.5, -5.5);
      ctx.lineTo(-3.5, 0.8);
      ctx.lineTo(0, 0.8);
      ctx.lineTo(-1.5, 5.5);
      ctx.lineTo(3.5, -0.8);
      ctx.lineTo(0, -0.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Blink during post-dash invulnerability grace
    const blinking =
      !isDashing && ch.invulnTimer > 0 && Math.floor(ch.invulnTimer * 18) % 2 === 0;
    if (blinking) return;

    let scaleX = 1;
    let scaleY = 1;
    let tilt = 0;

    if (isDashing) {
      scaleX = 1.06;
      scaleY = 0.94;
      tilt = 0.22;
    } else if (ch.slipTimer > 0) {
      tilt = Math.sin(state.elapsed * 32) * 0.24;
      scaleX = 1.05;
      scaleY = 0.95;
    } else if (!ch.grounded) {
      if (ch.gliding) {
        tilt = Math.sin(state.elapsed * 8) * 0.08 + 0.1;
        scaleX = 1.08;
        scaleY = 0.94;
      } else if (ch.vy < -120) {
        scaleX = 0.92;
        scaleY = 1.09;
        tilt = 0.08;
      } else if (ch.vy > 180) {
        scaleX = 1.05;
        scaleY = 0.95;
        tilt = -0.04;
      }
    } else {
      const phase = state.elapsed * (ch.trait.speedMultiplier * 14);
      const bob = Math.abs(Math.sin(phase));
      scaleY = 0.97 + bob * 0.05;
      scaleX = 1.03 - bob * 0.04;
      tilt = Math.sin(phase) * 0.06;
    }

    const img = spriteCache.get(ch.id);
    const drawH = ch.drawHeight || 112;
    const aspect =
      img && img.complete && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : 0.56;
    const drawW = drawH * aspect;
    const groundOffsetPx = drawH * (ch.groundOffsetRatio || 0);

    ctx.save();
    if (ch.grounded) {
      ctx.fillStyle = 'rgba(58, 34, 24, 0.16)';
      ctx.beginPath();
      ctx.ellipse(cx, ch.feetY + 2, 26, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pivot at character's feet (allowing Bella's drooping tail to extend naturally below her paws)
    ctx.translate(cx, ch.feetY + 2 + groundOffsetPx);
    ctx.rotate(tilt);
    ctx.scale(scaleX, scaleY);

    if (img && img.complete && img.naturalHeight > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    } else {
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.roundRect(-22, -88, 44, 88, 12);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawParticlesAndPopups() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '800 18px Inter, system-ui, sans-serif';
    for (const pop of popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  function render(state, dt = 0, events = []) {
    if (events.length > 0) handleEvents(events, state);
    if (dt > 0) updateEffects(dt, state);

    const vw = state.viewport.width;
    const vh = state.viewport.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(targetW / vw, 0, 0, targetH / vh, 0, 0);

    drawNotebookBackground(vw, vh, state);
    for (const p of state.platforms) drawPlatform(p, state.cameraX, vh);
    for (const poo of state.poos) drawPoo(poo, state.cameraX, state.elapsed);
    for (const sp of state.springs) drawSpring(sp, state.cameraX, state.elapsed);
    for (const st of state.stars) drawStar(st, state.cameraX, state.elapsed);
    drawBoostRingAndCharacter(state);
    drawParticlesAndPopups();
  }

  return {
    render,
    resetEffects,
  };
}
