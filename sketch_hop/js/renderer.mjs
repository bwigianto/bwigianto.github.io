const PAPER_BG = '#fdf8ec';
const GRID_LINE = 'rgba(56, 189, 248, 0.18)';
const MARGIN_LINE = 'rgba(244, 63, 94, 0.22)';
const INK_DARK = '#3a2218';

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
      life: 0.75,
      maxLife: 0.75,
    });
  }

  function handleEvents(events, state) {
    const sigHex = manifest.palette[state.character.signatureColor]?.hex || '#0ea5e9';
    for (const ev of events) {
      if (ev.type === 'jump' || ev.type === 'double-hop') {
        spawnBurst(ev.screenX, ev.y - 4, '#cbd5e1', 7, 110);
      } else if (ev.type === 'puddle-slip') {
        spawnBurst(ev.screenX, ev.y - 6, '#1e293b', 9, 145);
        spawnBurst(ev.screenX, ev.y - 6, '#64748b', 5, 115);
        spawnPopup(ev.screenX, ev.y - 92, 'SLIP! \u2B05', '#334155');
      } else if (ev.type === 'sticker-bounce') {
        spawnBurst(ev.screenX, ev.y - 22, '#34d399', 12, 185);
        spawnPopup(ev.screenX, ev.y - 48, 'BOING! \u2B06', '#059669');
      } else if (ev.type === 'sticker-bump') {
        spawnBurst(ev.screenX, ev.y, '#7e22ce', 10, 145);
        spawnBurst(ev.screenX, ev.y, '#475569', 5, 110);
        spawnPopup(ev.screenX, ev.y - 36, 'SPIKE! \u2B05', '#7e22ce');
      } else if (ev.type === 'sticker-smash') {
        spawnBurst(ev.screenX, ev.y, '#fbbf24', 18, 250);
        spawnBurst(ev.screenX, ev.y, '#f43f5e', 10, 210);
        spawnPopup(ev.screenX, ev.y - 26, '+100!', '#ea580c');
      } else if (ev.type === 'doodle-match') {
        spawnBurst(ev.screenX, ev.y, ev.color || sigHex, 10, 160);
        const label = state.dashTimer <= 0 ? `\u26A1 ${ev.ring}/5` : '+50';
        spawnPopup(ev.screenX, ev.y - 24, label, ev.color || sigHex);
      } else if (ev.type === 'doodle-off') {
        spawnBurst(ev.screenX, ev.y, ev.color || '#94a3b8', 5, 105);
        spawnPopup(ev.screenX, ev.y - 18, '+25', '#64748b');
      } else if (ev.type === 'boost-dash') {
        spawnBurst(ev.screenX, ev.y, ev.color || sigHex, 24, 280);
        spawnPopup(ev.screenX, ev.y - 64, '\u26A1 BOOST DASH!', ev.color || sigHex);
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
      pop.y -= 48 * dt;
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

    // Subtle repeating notebook margin line (parallaxed far back)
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

    // Faint hand-sketched background clouds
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

    // Subtle paper drop shadow
    ctx.fillStyle = 'rgba(58, 34, 24, 0.08)';
    ctx.beginPath();
    ctx.roundRect(sx + 4, topY + 6, p.width, bodyH, 12);
    ctx.fill();

    // Warm kraft notebook cardboard body
    ctx.fillStyle = '#e7d5b7';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sx, topY, p.width, bodyH, [12, 12, 4, 4]);
    ctx.fill();
    ctx.stroke();

    // Pencil diagonal cross-hatching texture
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

    // Thick crayon turf cap on top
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

  function drawPuddle(pud, cameraX, elapsed) {
    const sx = pud.x - cameraX;
    const midX = sx + pud.width * 0.5;
    const halfW = pud.width * 0.5;
    const y = pud.y + 3;
    const ripple = Math.sin(elapsed * 5 + pud.x * 0.05) * 1.4;

    ctx.save();
    // Dark spilled India-ink blot (strictly separate from Sky Blue character signature color)
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(midX, y + 3, halfW + ripple, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Organic side blot lobes
    ctx.beginPath();
    ctx.ellipse(midX - halfW * 0.62, y + 2, 11, 6.5, -0.15, 0, Math.PI * 2);
    ctx.ellipse(midX + halfW * 0.58, y + 3.5, 10, 6, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Tiny ink spatter droplets around the blot rim
    ctx.beginPath();
    ctx.arc(midX - halfW - 6, y + 1, 3, 0, Math.PI * 2);
    ctx.arc(midX + halfW + 5, y + 2, 2.4, 0, Math.PI * 2);
    ctx.arc(midX + halfW + 10, y - 1, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Wet slate sheen + crisp white highlight
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(midX - halfW * 0.16, y + 1.5, halfW * 0.34, 4.2, -0.04, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.beginPath();
    ctx.ellipse(midX - halfW * 0.22, y - 0.8, 7.5, 2, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Subtle animated wavy "slip" squiggles hovering just above the ink spill
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.58)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const sway = Math.sin(elapsed * 6.5 + pud.x * 0.08) * 3;
    for (const offX of [-halfW * 0.32, halfW * 0.28]) {
      ctx.beginPath();
      ctx.moveTo(midX + offX - 8 + sway, y - 11);
      ctx.quadraticCurveTo(midX + offX - 2 + sway, y - 15, midX + offX + 4 + sway, y - 11);
      ctx.quadraticCurveTo(midX + offX + 9 + sway, y - 7, midX + offX + 12 + sway, y - 11);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloatingSticker(s, cameraX, elapsed) {
    if (s.shattered) return;
    const sx = s.x - cameraX;
    const bobY = s.y + Math.sin(elapsed * 3.8 + s.x * 0.04) * 4;
    const r = s.radius;

    ctx.save();
    ctx.translate(sx, bobY);

    // Helper path for the spiky bottom/side bumper silhouette (angles from -0.05pi to 1.05pi)
    const spikeCount = 7;
    const buildSpikePath = (baseR, spikeLen) => {
      const startAng = -0.05 * Math.PI;
      const endAng = 1.05 * Math.PI;
      const step = (endAng - startAng) / (spikeCount * 2);
      ctx.beginPath();
      ctx.moveTo(Math.cos(startAng) * baseR, Math.sin(startAng) * baseR);
      for (let i = 1; i < spikeCount * 2; i++) {
        const ang = startAng + i * step;
        const rad = i % 2 === 1 ? baseR + spikeLen : baseR * 0.96;
        ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.lineTo(Math.cos(endAng) * baseR, Math.sin(endAng) * baseR);
      ctx.closePath();
    };

    // 1. Soft drop shadow behind whole dual-zone sticker
    ctx.save();
    ctx.translate(3, 5);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    buildSpikePath(r + 4, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-(r + 6), -(r + 6), (r + 6) * 2, r + 14, 12);
    ctx.fill();
    ctx.restore();

    // 2. White die-cut paper sticker backing
    ctx.fillStyle = '#ffffff';
    buildSpikePath(r + 4, 10);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-(r + 6), -(r + 6), (r + 6) * 2, r + 14, 12);
    ctx.fill();

    // 3. Bottom & sides: dark purple/charcoal spiky hazard bumper
    ctx.fillStyle = '#4c1d95';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    buildSpikePath(r, 9.5);
    ctx.fill();
    ctx.stroke();

    // Inner darker shading semicircle on hazard base
    ctx.fillStyle = '#3b0764';
    ctx.beginPath();
    ctx.arc(0, 1, r * 0.72, 0, Math.PI);
    ctx.fill();

    // Mischievous grumpy eyes facing left toward the oncoming character
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-8, 10, 4.5, 0, Math.PI * 2);
    ctx.arc(5, 10, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-9.5, 10.5, 2.2, 0, Math.PI * 2);
    ctx.arc(3.5, 10.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // Furrowed V-brows
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-13, 4.5);
    ctx.lineTo(-4, 7.2);
    ctx.moveTo(10, 4.5);
    ctx.lineTo(1, 7.2);
    ctx.stroke();

    // 4. Metallic grey coil-spring posts connecting base to top bounce pad
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    for (const postX of [-11, 11]) {
      ctx.beginPath();
      ctx.moveTo(postX, 0);
      ctx.lineTo(postX - 3.5, -3.5);
      ctx.lineTo(postX + 3.5, -7);
      ctx.lineTo(postX - 3.5, -10.5);
      ctx.lineTo(postX, -13);
      ctx.stroke();
    }

    // 5. Top cap: bright emerald-green trampoline bounce cushion
    const padW = r * 2.08;
    const padH = 15;
    const padY = -r + 2;
    ctx.fillStyle = '#10b981';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-padW * 0.5, padY, padW, padH, [9, 9, 5, 5]);
    ctx.fill();
    ctx.stroke();

    // Top mint highlight strip
    ctx.fillStyle = '#a7f3d0';
    ctx.beginPath();
    ctx.roundRect(-padW * 0.42, padY + 2.5, padW * 0.84, 3.8, 3);
    ctx.fill();

    // Bold white upward bounce arrow (⬆)
    const arrowBounce = Math.sin(elapsed * 7 + s.x) * 1.4;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-7, padY + 10.5 + arrowBounce);
    ctx.lineTo(0, padY + 4 + arrowBounce);
    ctx.lineTo(7, padY + 10.5 + arrowBounce);
    ctx.stroke();

    ctx.restore();
  }

  function drawBoostStar(r, hex) {
    // 5-point star path helper
    const traceStar = (rad) => {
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
    };

    // Crisp white die-cut sticker halo
    traceStar(r);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Saturated Signature Color fill + ink border
    traceStar(r);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Mini center lightning bolt (⚡) matching Boost Ring icon
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(2, -8);
    ctx.lineTo(-4.5, 1);
    ctx.lineTo(0.2, 1);
    ctx.lineTo(-2, 8.5);
    ctx.lineTo(5, -1);
    ctx.lineTo(0.2, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawBonusGem(r, hex) {
    // Small tilted crayon diamond/gem (visually distinct from Boost Stars & bumpers)
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = hex;
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.15);
    ctx.lineTo(r * 0.9, 0);
    ctx.lineTo(0, r * 1.15);
    ctx.lineTo(-r * 0.9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle facet highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(r * 0.35, -r * 0.08);
    ctx.lineTo(0, r * 0.15);
    ctx.lineTo(-r * 0.35, -r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawDoodle(d, cameraX, activeColor, elapsed) {
    if (d.collected) return;
    const sx = d.x - cameraX;
    const hex = manifest.palette[d.color]?.hex || '#f59e0b';
    const isMatch = d.color === activeColor;
    const bob = Math.sin(elapsed * 4.5 + d.x * 0.08) * 5;

    ctx.save();
    ctx.translate(sx, d.y + bob);

    if (isMatch) {
      // Rotating sparkle rays around matching Boost Star
      ctx.save();
      ctx.rotate(elapsed * 1.4 + d.x * 0.02);
      ctx.strokeStyle = hex;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const ang = (Math.PI / 2) * i + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 20, Math.sin(ang) * 20);
        ctx.lineTo(Math.cos(ang) * 26, Math.sin(ang) * 26);
        ctx.stroke();
      }
      ctx.restore();

      ctx.rotate(Math.sin(elapsed * 2.8 + d.x * 0.06) * 0.12);
      drawBoostStar(17, hex);
    } else {
      ctx.rotate(0.18 + Math.sin(elapsed * 2.4 + d.x * 0.06) * 0.1);
      drawBonusGem(9.5, hex);
    }

    ctx.restore();
  }

  function drawBoostRingAndCharacter(state) {
    const ch = state.character;
    const sigHex = manifest.palette[ch.signatureColor]?.hex || '#0ea5e9';
    const cx = ch.screenX;
    const cy = ch.feetY - ch.hitboxH * 0.5;
    const isDashing = state.dashTimer > 0;

    // Dash comet ribbon behind character
    if (dashTrail.length > 1) {
      const colors = ['#0ea5e9', '#e11d48', '#f59e0b'];
      colors.forEach((col, band) => {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 10;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        dashTrail.forEach((pt, idx) => {
          const yOff = (band - 1) * 14;
          if (idx === 0) ctx.moveTo(pt.x, pt.y + yOff);
          else ctx.lineTo(pt.x, pt.y + yOff);
        });
        ctx.stroke();
        ctx.restore();
      });
    }

    // 5-segment Boost Ring orbiting around the character
    const ringR = 54;
    const totalSegs = 5;
    const gap = 0.18;
    const segSpan = (Math.PI * 2 - gap * totalSegs) / totalSegs;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < totalSegs; i++) {
      const start = -Math.PI / 2 + i * (segSpan + gap);
      const end = start + segSpan;
      const filled = isDashing || i < state.boostRing;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, start, end);
      ctx.strokeStyle = filled ? sigHex : 'rgba(58, 34, 24, 0.14)';
      ctx.lineWidth = filled ? (isDashing ? 8 : 6.5) : 4.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    if (isDashing || state.boostRing > 0) {
      // Compact lightning badge at 12 o'clock on the Boost Ring
      ctx.save();
      ctx.translate(0, -ringR);
      ctx.fillStyle = sigHex;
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

    // Blink during post-bump / post-dash invulnerability grace
    const blinking =
      !isDashing && ch.invulnTimer > 0 && Math.floor(ch.invulnTimer * 18) % 2 === 0;
    if (blinking) return;

    // Squash, stretch, tilt, glide float & slip wobble transforms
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
      // Lively running hop bob
      const phase = state.elapsed * (ch.trait.speedMultiplier * 14);
      const bob = Math.abs(Math.sin(phase));
      scaleY = 0.97 + bob * 0.05;
      scaleX = 1.03 - bob * 0.04;
      tilt = Math.sin(phase) * 0.06;
    }

    const img = spriteCache.get(ch.id);
    const drawH = 112;
    const aspect = img && img.complete && img.naturalHeight > 0
      ? img.naturalWidth / img.naturalHeight
      : 0.56;
    const drawW = drawH * aspect;

    ctx.save();
    // Soft ground contact shadow when close to ground
    if (ch.grounded) {
      ctx.fillStyle = 'rgba(58, 34, 24, 0.16)';
      ctx.beginPath();
      ctx.ellipse(cx, ch.feetY + 2, 26, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pivot at character's feet so sticker hops cleanly off platforms
    ctx.translate(cx, ch.feetY + 2);
    ctx.rotate(tilt);
    ctx.scale(scaleX, scaleY);

    if (img && img.complete && img.naturalHeight > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    } else {
      ctx.fillStyle = sigHex;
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
    for (const pud of state.puddles) drawPuddle(pud, state.cameraX, state.elapsed);
    for (const s of state.stickers) drawFloatingSticker(s, state.cameraX, state.elapsed);
    for (const d of state.doodles) drawDoodle(d, state.cameraX, state.character.signatureColor, state.elapsed);
    drawBoostRingAndCharacter(state);
    drawParticlesAndPopups();
  }

  return {
    render,
    resetEffects,
  };
}
