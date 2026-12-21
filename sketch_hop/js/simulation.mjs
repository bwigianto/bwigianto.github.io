import { validateManifest } from './manifest.mjs';

export const VIRTUAL_HEIGHT = 600;
const BASE_SPEED = 275;
const BASE_JUMP_VY = -660;
const BASE_GRAVITY = 1650;
const GLIDE_MAX_FALL_VY = 145;
const COYOTE_WINDOW = 0.12;
const JUMP_BUFFER_WINDOW = 0.12;
const HITBOX_W = 40;
const HITBOX_H = 74;
const SLIP_DURATION = 0.55;
const SLIP_COOLDOWN = 0.8;
const SLIP_DRIFT_SPEED = 165; // ~90px over 0.55s
const RECOVER_GROUND_SPEED = 45;
const RECOVER_AIR_SPEED = 25;
const STICKER_BOUNCE_VY = -660 * 1.12;
const STICKER_BUMP_NUDGE = 56;
const STICKER_INVULN = 0.8;
const BOOST_SEGMENTS = 5;
const BOOST_DURATION = 2.5;
const BOOST_SPEED_MULT = 2.0;
const BOOST_CRUISE_CENTER_Y = 310;
const BOOST_MAGNET_RADIUS = 195;
const BOOST_POST_INVULN = 0.6;
const BOOST_LANDING_WINDOW = 0.45;
const DOODLE_RADIUS = 18;
const DOODLE_COLLECT_RADIUS = 28;
const DOODLE_SHAPES = ['star', 'swirl', 'heart'];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSimulation({
  manifest,
  characterId,
  seed = 1337,
  viewport = { width: 640, height: VIRTUAL_HEIGHT },
  initialWorld = null,
}) {
  validateManifest(manifest);
  const characterDef =
    manifest.characters.find((c) => c.id === characterId) || manifest.characters[0];
  const paletteKeys = Object.keys(manifest.palette);
  const otherColors = paletteKeys.filter((k) => k !== characterDef.signatureColor);
  const rng = mulberry32(seed);

  const width = clamp(Math.round(viewport.width || 640), 420, 1000);
  const height = VIRTUAL_HEIGHT;
  const anchorX = Math.round(width * 0.28);

  const state = {
    status: 'playing',
    gameOverReason: null,
    elapsed: 0,
    cameraX: 0,
    score: 0,
    traversalScore: 0,
    bonusScore: 0,
    platformsCleared: 0,
    boostRing: 0,
    dashTimer: 0,
    dashLandingInjected: false,
    scrollSpeed: BASE_SPEED * 0.82 * characterDef.trait.speedMultiplier,
    viewport: { width, height },
    character: {
      id: characterDef.id,
      name: characterDef.name,
      signatureColor: characterDef.signatureColor,
      trait: { ...characterDef.trait },
      anchorX,
      screenX: anchorX,
      feetY: 450,
      vy: 0,
      grounded: true,
      coyoteTimer: COYOTE_WINDOW,
      jumpBufferTimer: 0,
      usedDoubleHop: false,
      gliding: false,
      slipTimer: 0,
      slipCooldown: 0,
      invulnTimer: 0,
      hitboxW: HITBOX_W,
      hitboxH: HITBOX_H,
    },
    platforms: [],
    puddles: [],
    stickers: [],
    doodles: [],
  };

  let inputHeld = false;
  let idCounter = 1;
  let chunkIndex = 0;
  let autoGenerate = initialWorld === null;
  let generatedUntilX = 0;
  let lastSlippedPuddleId = null;

  function nextId(prefix) {
    return `${prefix}-${idCounter++}`;
  }

  function pickDoodleColor() {
    if (otherColors.length === 0 || rng() < 0.45) {
      return characterDef.signatureColor;
    }
    return otherColors[Math.floor(rng() * otherColors.length)];
  }

  function pickDoodleShape() {
    return DOODLE_SHAPES[Math.floor(rng() * DOODLE_SHAPES.length)];
  }

  function speedRampFactor(t) {
    const progress = clamp(t / 55, 0, 1);
    return 0.82 + (1.35 - 0.82) * progress;
  }

  function currentBaseScrollSpeed() {
    return BASE_SPEED * speedRampFactor(state.elapsed) * characterDef.trait.speedMultiplier;
  }

  function spawnOpeningWorld() {
    // Generous flat starter platform spanning well ahead of the anchor
    state.platforms.push({
      id: nextId('p'),
      x: -80,
      width: 680,
      y: 450,
      cleared: true,
    });
    // Welcoming doodle trail on the opening runway
    for (let i = 0; i < 3; i++) {
      state.doodles.push({
        id: nextId('d'),
        x: anchorX + 190 + i * 70,
        y: 405,
        color: i === 1 ? characterDef.signatureColor : pickDoodleColor(),
        shape: pickDoodleShape(),
        collected: false,
      });
    }
    generatedUntilX = 600;
    chunkIndex = 1;
    fillHorizon();
  }

  function spawnNextChunk() {
    const t = state.elapsed;
    const easyOpening = t < 25 || chunkIndex <= 3;
    const diff = clamp((t - 20) / 40, 0, 1);
    const prev = state.platforms[state.platforms.length - 1] || {
      x: generatedUntilX - 240,
      width: 240,
      y: 450,
    };

    // Baseline single-jump reach safety cap (< 0.72 * horizontal reach during 1.0x jump)
    const baselineSpeed = BASE_SPEED * speedRampFactor(t);
    const baselineAirTime = (2 * Math.abs(BASE_JUMP_VY)) / BASE_GRAVITY; // ~0.8s
    const maxSafeGap = baselineSpeed * baselineAirTime * 0.7;

    const minGap = easyOpening ? 75 : 95 + diff * 25;
    const rawMaxGap = easyOpening ? 120 : 145 + diff * 55;
    const gap = Math.round(clamp(minGap + rng() * (rawMaxGap - minGap), 70, maxSafeGap));

    const maxStepUp = easyOpening ? 42 : 68;
    const maxStepDown = easyOpening ? 55 : 85;
    const deltaY = (rng() - 0.5) * 2 * Math.max(maxStepUp, maxStepDown);
    const platY = Math.round(clamp(prev.y + clamp(deltaY, -maxStepUp, maxStepDown), 310, 495));

    const minW = easyOpening ? 270 : 185 - diff * 30;
    const maxW = easyOpening ? 420 : 340;
    const platW = Math.round(minW + rng() * (maxW - minW));
    const platX = generatedUntilX + gap;

    state.platforms.push({
      id: nextId('p'),
      x: platX,
      width: platW,
      y: platY,
      cleared: false,
    });

    // Doodle arc across gap
    if (rng() < 0.75) {
      const arcCount = easyOpening ? 2 : 3;
      const apexY = Math.min(prev.y, platY) - (58 + rng() * 28);
      for (let i = 0; i < arcCount; i++) {
        const frac = (i + 1) / (arcCount + 1);
        state.doodles.push({
          id: nextId('d'),
          x: generatedUntilX + gap * frac,
          y: Math.round(apexY + Math.abs(frac - 0.5) * 32),
          color: pickDoodleColor(),
          shape: pickDoodleShape(),
          collected: false,
        });
      }
    }

    // Hazards unlock gracefully after opening chunks (no hazards on chunks 0..2)
    if (chunkIndex >= 3) {
      // Puddle on wide platforms with jumpable margin on both sides
      if (platW >= 245 && rng() < (easyOpening ? 0.35 : 0.55)) {
        const puddleW = Math.round(clamp(68 + rng() * 34, 64, platW * 0.34));
        const margin = 52;
        const px = platX + margin + rng() * Math.max(1, platW - puddleW - margin * 2);
        state.puddles.push({
          id: nextId('pud'),
          x: Math.round(px),
          width: puddleW,
          y: platY,
        });
        // Bonus doodle arc over the puddle
        state.doodles.push({
          id: nextId('d'),
          x: Math.round(px + puddleW * 0.5),
          y: platY - 92,
          color: characterDef.signatureColor,
          shape: 'star',
          collected: false,
        });
      }

      // Floating Sticker along gap or above platform
      if (rng() < (easyOpening ? 0.35 : 0.58)) {
        const overPlatform = rng() < 0.6;
        const sx = overPlatform
          ? Math.round(platX + platW * (0.35 + rng() * 0.45))
          : Math.round(generatedUntilX + gap * 0.5);
        const sy = overPlatform
          ? Math.round(platY - (56 + rng() * 75))
          : Math.round(Math.min(prev.y, platY) - (62 + rng() * 58));
        state.stickers.push({
          id: nextId('st'),
          x: sx,
          y: clamp(sy, 175, 425),
          radius: 26,
          shattered: false,
        });
        if (rng() < 0.7) {
          state.doodles.push({
            id: nextId('d'),
            x: sx,
            y: clamp(sy - 88, 96, 360),
            color: pickDoodleColor(),
            shape: 'star',
            collected: false,
          });
        }
      }
    }

    generatedUntilX = platX + platW;
    chunkIndex++;
  }

  function fillHorizon() {
    if (!autoGenerate) return;
    const horizon = state.cameraX + width + 750;
    while (generatedUntilX < horizon) {
      spawnNextChunk();
    }
  }

  function pruneBehindCamera() {
    const cutoff = state.cameraX - 240;
    state.platforms = state.platforms.filter((p) => p.x + p.width >= cutoff);
    state.puddles = state.puddles.filter((p) => p.x + p.width >= cutoff);
    state.stickers = state.stickers.filter((s) => !s.shattered && s.x + s.radius >= cutoff);
    state.doodles = state.doodles.filter((d) => !d.collected && d.x + DOODLE_RADIUS >= cutoff);
  }

  function ensureDashLandingPlatform() {
    const ch = state.character;
    const worldX = state.cameraX + ch.screenX;
    const landX = Math.round(worldX - 90);
    const landW = 560;
    const landY = Math.round(clamp(Math.max(ch.feetY + 14, 410), 340, 470));

    // Remove any puddles overlapping the guaranteed landing span
    state.puddles = state.puddles.filter(
      (p) => p.x + p.width < landX || p.x > landX + landW
    );

    // Check if an existing wide platform already safely covers this span
    const covering = state.platforms.find(
      (p) => p.x <= worldX - 50 && p.x + p.width >= worldX + 340
    );
    if (covering) {
      covering.y = Math.min(covering.y, landY);
      state.dashLandingInjected = true;
      return;
    }

    state.platforms.push({
      id: nextId('p-safe'),
      x: landX,
      width: landW,
      y: landY,
      cleared: true,
    });
    state.platforms.sort((a, b) => a.x - b.x);
    generatedUntilX = Math.max(generatedUntilX, landX + landW);
    state.dashLandingInjected = true;
  }

  if (initialWorld) {
    state.platforms = initialWorld.platforms.map((p) => ({ ...p }));
    state.puddles = (initialWorld.puddles || []).map((p) => ({ ...p }));
    state.stickers = (initialWorld.stickers || []).map((s) => ({ ...s }));
    state.doodles = (initialWorld.doodles || []).map((d) => ({ ...d }));
    const lastPlat = state.platforms[state.platforms.length - 1];
    if (lastPlat) {
      state.character.feetY = lastPlat.y;
      generatedUntilX = lastPlat.x + lastPlat.width;
    }
  } else {
    spawnOpeningWorld();
  }

  function triggerJump(events) {
    const ch = state.character;
    ch.vy = BASE_JUMP_VY * ch.trait.jumpMultiplier;
    ch.grounded = false;
    ch.coyoteTimer = 0;
    ch.jumpBufferTimer = 0;
    ch.usedDoubleHop = false;
    events.push({
      type: 'jump',
      x: state.cameraX + ch.screenX,
      screenX: ch.screenX,
      y: ch.feetY,
    });
  }

  function pressInput() {
    if (state.status !== 'playing') return;
    inputHeld = true;
    const ch = state.character;
    ch.jumpBufferTimer = JUMP_BUFFER_WINDOW;
  }

  function releaseInput() {
    inputHeld = false;
    state.character.gliding = false;
  }

  function step(rawDt) {
    const events = [];
    if (state.status !== 'playing') {
      return { state, events };
    }
    const dt = clamp(rawDt, 0, 0.05);
    const ch = state.character;

    state.elapsed += dt;

    // Cooldowns & timers
    if (ch.invulnTimer > 0) ch.invulnTimer = Math.max(0, ch.invulnTimer - dt);
    if (ch.slipCooldown > 0) ch.slipCooldown = Math.max(0, ch.slipCooldown - dt);
    if (ch.jumpBufferTimer > 0) ch.jumpBufferTimer = Math.max(0, ch.jumpBufferTimer - dt);

    const prevDashTimer = state.dashTimer;
    const isDashing = state.dashTimer > 0;

    // Speed calculation (2x during Boost Dash)
    const baseSpeed = currentBaseScrollSpeed();
    state.scrollSpeed = isDashing ? baseSpeed * BOOST_SPEED_MULT : baseSpeed;
    state.cameraX += state.scrollSpeed * dt;

    // Handle Boost Dash state & guaranteed safe landing platform
    if (isDashing) {
      state.dashTimer = Math.max(0, state.dashTimer - dt);
      ch.slipTimer = 0;
      ch.gliding = false;
      ch.usedDoubleHop = false;
      ch.jumpBufferTimer = 0;
      ch.grounded = false;

      // Rapidly recover toward anchorX
      if (ch.screenX < ch.anchorX) {
        ch.screenX = Math.min(ch.anchorX, ch.screenX + 260 * dt);
      }

      // Smoothly glide vertically to safe cruising altitude
      const targetFeetY = BOOST_CRUISE_CENTER_Y + ch.hitboxH * 0.5;
      ch.feetY += (targetFeetY - ch.feetY) * Math.min(1, dt * 8);
      ch.vy = 0;

      if (!state.dashLandingInjected && state.dashTimer <= BOOST_LANDING_WINDOW) {
        ensureDashLandingPlatform();
      }

      if (prevDashTimer > 0 && state.dashTimer <= 0) {
        if (!state.dashLandingInjected) {
          ensureDashLandingPlatform();
        }
        ch.invulnTimer = Math.max(ch.invulnTimer, BOOST_POST_INVULN);
        ch.vy = 0;
        events.push({ type: 'boost-end' });
      }
    } else {
      // Slip drift vs smooth rightward recovery toward anchorX
      if (ch.slipTimer > 0) {
        ch.slipTimer = Math.max(0, ch.slipTimer - dt);
        ch.screenX -= SLIP_DRIFT_SPEED * dt;
      } else if (ch.screenX < ch.anchorX) {
        const recRate = ch.grounded ? RECOVER_GROUND_SPEED : RECOVER_AIR_SPEED;
        ch.screenX = Math.min(ch.anchorX, ch.screenX + recRate * dt);
      }

      // Jump / coyote / double-hop processing
      const canGroundJump = ch.grounded || ch.coyoteTimer > 0;
      if (ch.jumpBufferTimer > 0) {
        if (canGroundJump) {
          triggerJump(events);
        } else if (ch.trait.airAction === 'double-hop' && !ch.usedDoubleHop) {
          ch.vy = BASE_JUMP_VY * ch.trait.jumpMultiplier * 0.88;
          ch.usedDoubleHop = true;
          ch.jumpBufferTimer = 0;
          events.push({
            type: 'double-hop',
            x: state.cameraX + ch.screenX,
            screenX: ch.screenX,
            y: ch.feetY,
          });
        }
      }

      // Vertical physics
      const prevFeetY = ch.feetY;
      if (!ch.grounded) {
        if (ch.coyoteTimer > 0) ch.coyoteTimer = Math.max(0, ch.coyoteTimer - dt);

        const isGliding =
          ch.trait.airAction === 'glide' && inputHeld && ch.vy > 0;
        ch.gliding = isGliding;

        const gravMult = isGliding
          ? ch.trait.glideGravityMultiplier
          : ch.trait.gravityMultiplier;
        ch.vy += BASE_GRAVITY * gravMult * dt;
        if (isGliding && ch.vy > GLIDE_MAX_FALL_VY) {
          ch.vy = GLIDE_MAX_FALL_VY;
        }
        ch.feetY += ch.vy * dt;
      } else {
        ch.gliding = false;
      }

      // Platform collision & support check
      const worldX = state.cameraX + ch.screenX;
      const leftEdge = worldX - ch.hitboxW * 0.5;
      const rightEdge = worldX + ch.hitboxW * 0.5;
      let landed = null;

      if (ch.vy >= 0) {
        for (const p of state.platforms) {
          if (rightEdge >= p.x && leftEdge <= p.x + p.width) {
            if (prevFeetY <= p.y + 14 && ch.feetY >= p.y) {
              landed = p;
              break;
            }
          }
        }
      }

      if (landed) {
        ch.feetY = landed.y;
        ch.vy = 0;
        if (!ch.grounded) {
          ch.grounded = true;
          ch.usedDoubleHop = false;
          ch.gliding = false;
        }
        ch.coyoteTimer = COYOTE_WINDOW;

        // Immediately consume buffered jump on touchdown
        if (ch.jumpBufferTimer > 0) {
          triggerJump(events);
        }
      } else if (ch.grounded) {
        // Walked off platform edge -> enter coyote window
        ch.grounded = false;
        ch.coyoteTimer = COYOTE_WINDOW;
      }

      // Puddle slip check (grounded & non-dashing; each puddle triggers at most once)
      if (ch.grounded && ch.slipCooldown <= 0) {
        for (const pud of state.puddles) {
          if (pud.id === lastSlippedPuddleId) continue;
          if (
            Math.abs(ch.feetY - pud.y) <= 10 &&
            rightEdge - 8 >= pud.x &&
            leftEdge + 8 <= pud.x + pud.width
          ) {
            ch.slipTimer = SLIP_DURATION;
            ch.slipCooldown = SLIP_COOLDOWN;
            lastSlippedPuddleId = pud.id;
            events.push({
              type: 'puddle-slip',
              x: worldX,
              screenX: ch.screenX,
              y: pud.y,
            });
            break;
          }
        }
      }
    }

    const worldX = state.cameraX + ch.screenX;
    const centerY = ch.feetY - ch.hitboxH * 0.5;
    const prevCenterY = centerY - ch.vy * dt;
    const prevFeetYApprox = ch.feetY - ch.vy * dt;

    // Platform chunk-normalized scoring (+10 per platform cleared)
    for (const p of state.platforms) {
      if (!p.cleared && worldX > p.x + Math.min(p.width * 0.5, 110)) {
        p.cleared = true;
        state.platformsCleared++;
        state.traversalScore += 10;
        state.score = state.traversalScore + state.bonusScore;
      }
    }

    // Floating Sticker interactions
    for (const s of state.stickers) {
      if (s.shattered) continue;
      const dx = worldX - s.x;
      const dy = centerY - s.y;
      const hitHalfW = ch.hitboxW * 0.5 + s.radius * 0.85;
      const hitHalfH = ch.hitboxH * 0.5 + s.radius * 0.85;
      if (Math.abs(dx) <= hitHalfW && Math.abs(dy) <= hitHalfH) {
        if (state.dashTimer > 0) {
          s.shattered = true;
          state.bonusScore += 100;
          state.score = state.traversalScore + state.bonusScore;
          events.push({
            type: 'sticker-smash',
            x: s.x,
            screenX: s.x - state.cameraX,
            y: s.y,
          });
        } else if (ch.vy >= -30 && prevFeetYApprox <= s.y - s.radius * 0.25) {
          // Springy top bounce + refresh double-hop
          ch.feetY = s.y - s.radius;
          ch.vy = STICKER_BOUNCE_VY;
          ch.grounded = false;
          ch.usedDoubleHop = false;
          ch.gliding = false;
          events.push({
            type: 'sticker-bounce',
            x: s.x,
            screenX: s.x - state.cameraX,
            y: s.y,
          });
        } else if (ch.invulnTimer <= 0 && Math.abs(prevCenterY - s.y) <= hitHalfH + 14) {
          // Side / bottom soft nudge + 0.8s blink immunity
          ch.screenX -= STICKER_BUMP_NUDGE;
          ch.invulnTimer = STICKER_INVULN;
          events.push({
            type: 'sticker-bump',
            x: s.x,
            screenX: s.x - state.cameraX,
            y: s.y,
          });
        }
      }
    }

    // Doodle magnet (during Boost Dash) & collection
    for (const d of state.doodles) {
      if (d.collected) continue;
      const dx = worldX - d.x;
      const dy = centerY - d.y;
      const dist = Math.hypot(dx, dy);

      if (state.dashTimer > 0 && dist > 1 && dist <= BOOST_MAGNET_RADIUS) {
        const pull = Math.min(dist, 560 * dt);
        d.x += (dx / dist) * pull;
        d.y += (dy / dist) * pull;
      }

      const ndx = worldX - d.x;
      const ndy = centerY - d.y;
      if (Math.hypot(ndx, ndy) <= DOODLE_COLLECT_RADIUS + ch.hitboxW * 0.45) {
        d.collected = true;
        const isMatch = d.color === ch.signatureColor;
        if (isMatch) {
          state.bonusScore += 50;
          state.score = state.traversalScore + state.bonusScore;
          if (state.dashTimer <= 0) {
            state.boostRing = Math.min(BOOST_SEGMENTS, state.boostRing + 1);
            events.push({
              type: 'doodle-match',
              ring: state.boostRing,
              color: manifest.palette[d.color].hex,
              x: d.x,
              screenX: d.x - state.cameraX,
              y: d.y,
            });
            if (state.boostRing >= BOOST_SEGMENTS) {
              state.boostRing = 0;
              state.dashTimer = BOOST_DURATION;
              state.dashLandingInjected = false;
              ch.slipTimer = 0;
              events.push({
                type: 'boost-dash',
                color: manifest.palette[ch.signatureColor].hex,
                x: worldX,
                screenX: ch.screenX,
                y: centerY,
              });
            }
          } else {
            events.push({
              type: 'doodle-match',
              ring: BOOST_SEGMENTS,
              color: manifest.palette[d.color].hex,
              x: d.x,
              screenX: d.x - state.cameraX,
              y: d.y,
            });
          }
        } else {
          state.bonusScore += 25;
          state.score = state.traversalScore + state.bonusScore;
          events.push({
            type: 'doodle-off',
            color: manifest.palette[d.color]?.hex || '#94a3b8',
            x: d.x,
            screenX: d.x - state.cameraX,
            y: d.y,
          });
        }
      }
    }

    // Run-ending checks (only falling into gap or pushed completely off left edge)
    if (ch.screenX + ch.hitboxW * 0.5 < 0) {
      state.status = 'gameover';
      state.gameOverReason = 'pushed-left';
      events.push({ type: 'gameover', reason: 'pushed-left' });
    } else if (ch.feetY > height + 64) {
      state.status = 'gameover';
      state.gameOverReason = 'fell';
      events.push({ type: 'gameover', reason: 'fell' });
    }

    fillHorizon();
    pruneBehindCamera();

    return { state, events };
  }

  function getState() {
    return {
      ...state,
      worldX: state.cameraX + state.character.screenX,
      character: { ...state.character },
    };
  }

  return {
    pressInput,
    releaseInput,
    step,
    getState,
  };
}
