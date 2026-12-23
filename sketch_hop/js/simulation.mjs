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
const SLIP_DRIFT_SPEED = 165; // ~90px over 0.55s at pooResistance=1.0
const RECOVER_GROUND_SPEED = 45;
const RECOVER_AIR_SPEED = 25;
const SPRING_BOUNCE_VY = -860;
const SPRING_RADIUS = 24;
const BOOST_DURATION = 2.5;
const BOOST_SPEED_MULT = 2.0;
const BOOST_CRUISE_CENTER_Y = 310;
const BOOST_MAGNET_RADIUS = 210;
const BOOST_MAGNET_SPEED = 600;
const PASSIVE_MAGNET_SPEED = 400;
const BOOST_POST_INVULN = 0.6;
const BOOST_LANDING_WINDOW = 0.45;
const STAR_RADIUS = 20;
const STAR_COLLECT_RADIUS = 30;
const RAINBOW_HOP_AMP = 68;
const RAINBOW_HOP_FREQ = 5.4;
const RAINBOW_SWAY_AMP = 24;
const RAINBOW_SWAY_FREQ = 2.8;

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

function resolveMaxAirHops(trait) {
  if (typeof trait.maxAirHops === 'number') return trait.maxAirHops;
  if (trait.airAction === 'triple-hop') return 2;
  if (trait.airAction === 'double-hop') return 1;
  return 0;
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
  const rng = mulberry32(seed);

  const width = clamp(Math.round(viewport.width || 640), 420, 1000);
  const height = VIRTUAL_HEIGHT;
  const anchorX = Math.round(width * 0.28);
  const maxBoostSegments = characterDef.trait.boostSegments || 8;
  const maxAirHops = resolveMaxAirHops(characterDef.trait);
  const dashDuration = BOOST_DURATION * (characterDef.trait.boostDurationMultiplier ?? 1.0);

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
    maxBoostSegments,
    dashTimer: 0,
    dashLandingInjected: false,
    scrollSpeed: BASE_SPEED * 0.82 * characterDef.trait.speedMultiplier,
    viewport: { width, height },
    character: {
      id: characterDef.id,
      name: characterDef.name,
      accentColor: characterDef.accentColor,
      groundOffsetRatio: characterDef.groundOffsetRatio || 0,
      drawHeight: characterDef.drawHeight || 112,
      trait: { ...characterDef.trait, maxAirHops, boostSegments: maxBoostSegments },
      anchorX,
      screenX: anchorX,
      feetY: 450,
      vy: 0,
      grounded: true,
      coyoteTimer: COYOTE_WINDOW,
      jumpBufferTimer: 0,
      airHopsUsed: 0,
      maxAirHops,
      gliding: false,
      slipTimer: 0,
      slipCooldown: 0,
      invulnTimer: 0,
      hitboxW: HITBOX_W,
      hitboxH: HITBOX_H,
    },
    platforms: [],
    poos: [],
    springs: [],
    stars: [],
  };

  let inputHeld = false;
  let idCounter = 1;
  let chunkIndex = 0;
  let autoGenerate = initialWorld === null;
  let generatedUntilX = 0;
  let lastSlippedPooId = null;

  function nextId(prefix) {
    return `${prefix}-${idCounter++}`;
  }

  function speedRampFactor(t) {
    const progress = clamp(t / 55, 0, 1);
    return 0.82 + (1.35 - 0.82) * progress;
  }

  function currentBaseScrollSpeed() {
    return BASE_SPEED * speedRampFactor(state.elapsed) * characterDef.trait.speedMultiplier;
  }

  function makeStar(x, y, tier) {
    return {
      id: nextId('st'),
      x: Math.round(x),
      baseX: Math.round(x),
      y: Math.round(y),
      baseY: Math.round(y),
      tier,
      phase: rng() * Math.PI * 2,
      collected: false,
    };
  }

  function spawnOpeningWorld() {
    // Generous flat starter platform spanning well ahead of the anchor
    state.platforms.push({
      id: nextId('p'),
      x: -80,
      width: 720,
      y: 450,
      cleared: true,
    });
    // Starter Red & Blue stars sit above passive walking height so players must jump
    state.stars.push(makeStar(anchorX + 190, 348, 'red'));
    state.stars.push(makeStar(anchorX + 265, 348, 'red'));
    state.stars.push(makeStar(anchorX + 340, 308, 'blue'));
    // Friendly starter Spring launching right into a high Green Star
    state.springs.push({
      id: nextId('sp'),
      x: 520,
      y: 426,
      radius: SPRING_RADIUS,
      cooldown: 0,
      bounceAnim: 0,
    });
    state.stars.push(makeStar(635, 188, 'green'));
    generatedUntilX = 640;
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
    const baselineAirTime = (2 * Math.abs(BASE_JUMP_VY)) / BASE_GRAVITY;
    const maxSafeGap = baselineSpeed * baselineAirTime * 0.7;

    const minGap = easyOpening ? 75 : 95 + diff * 25;
    const rawMaxGap = easyOpening ? 120 : 145 + diff * 55;
    const gap = Math.round(clamp(minGap + rng() * (rawMaxGap - minGap), 70, maxSafeGap));

    const maxStepUp = easyOpening ? 42 : 68;
    const maxStepDown = easyOpening ? 55 : 85;
    const deltaY = (rng() - 0.5) * 2 * Math.max(maxStepUp, maxStepDown);
    const platY = Math.round(clamp(prev.y + clamp(deltaY, -maxStepUp, maxStepDown), 320, 495));

    const minW = easyOpening ? 270 : 195 - diff * 30;
    const maxW = easyOpening ? 420 : 350;
    const platW = Math.round(minW + rng() * (maxW - minW));
    const platX = generatedUntilX + gap;

    state.platforms.push({
      id: nextId('p'),
      x: platX,
      width: platW,
      y: platY,
      cleared: false,
    });

    // Higher, leaner star arcs across gaps (1–2 stars so Boost takes skill)
    if (rng() < 0.72) {
      const arcCount = rng() < 0.55 ? 2 : 1;
      const apexY = Math.min(prev.y, platY) - (108 + rng() * 44);
      for (let i = 0; i < arcCount; i++) {
        const frac = arcCount === 1 ? 0.5 : (i + 1) / (arcCount + 1);
        const isApex = arcCount === 1 || rng() < 0.5;
        state.stars.push(
          makeStar(
            generatedUntilX + gap * frac,
            apexY + (arcCount === 1 ? 0 : Math.abs(frac - 0.5) * 28),
            isApex ? 'blue' : 'red'
          )
        );
      }
    }

    // Elevated platform Red stars requiring a jump (no passive walk-through pickups)
    if (platW >= 260 && rng() < 0.4) {
      const count = rng() < 0.45 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const starY = platY - (112 + rng() * 26);
        state.stars.push(makeStar(platX + 82 + i * 68, starY, 'red'));
      }
    }

    // Friendly Springs placed ahead of high-altitude Green (5x) & rare jumping Rainbow (10x) stars!
    if (rng() < (easyOpening ? 0.48 : 0.58)) {
      const springX = Math.round(platX + platW * (0.35 + rng() * 0.35));
      const springY = platY - 24;
      state.springs.push({
        id: nextId('sp'),
        x: springX,
        y: springY,
        radius: SPRING_RADIUS,
        cooldown: 0,
        bounceAnim: 0,
      });

      const highX = springX + 115 + rng() * 50;
      const highY = clamp(platY - (220 + rng() * 45), 86, 225);
      const isRainbow = chunkIndex >= 4 && (rng() < 0.16 || chunkIndex % 9 === 0);
      if (isRainbow) {
        state.stars.push(makeStar(highX + 15, clamp(platY - 235, 92, 220), 'rainbow'));
      } else {
        state.stars.push(makeStar(highX, highY, 'green'));
        if (rng() < 0.55) {
          state.stars.push(makeStar(highX + 62, clamp(highY - 14, 82, 215), 'green'));
        }
      }
    } else if (chunkIndex >= 6 && rng() < 0.08) {
      // Rare standalone jumping Rainbow Star high above a platform
      state.stars.push(
        makeStar(platX + platW * 0.55, clamp(platY - 235, 92, 220), 'rainbow')
      );
    } else if (chunkIndex >= 4 && rng() < 0.2) {
      // Occasional standalone high Green Star reachable via double/triple hop or glide
      state.stars.push(
        makeStar(platX + platW * 0.5, clamp(platY - 188, 95, 270), 'green')
      );
    }

    // Non-lethal Poo hazard unlocks gracefully after opening chunks (no Poo on chunks 0..2)
    if (chunkIndex >= 3 && platW >= 245 && rng() < (easyOpening ? 0.35 : 0.58)) {
      const pooW = 44;
      const margin = 64;
      const px = platX + margin + rng() * Math.max(1, platW - pooW - margin * 2);
      state.poos.push({
        id: nextId('poo'),
        x: Math.round(px),
        width: pooW,
        y: platY,
      });
      // Reward hopping high over Poo with a Blue Star
      state.stars.push(makeStar(px + pooW * 0.5, platY - 126, 'blue'));
    }

    generatedUntilX = platX + platW;
    chunkIndex++;
  }

  function fillHorizon() {
    if (!autoGenerate) return;
    const horizon = state.cameraX + width + 780;
    while (generatedUntilX < horizon) {
      spawnNextChunk();
    }
  }

  function pruneBehindCamera() {
    const cutoff = state.cameraX - 260;
    state.platforms = state.platforms.filter((p) => p.x + p.width >= cutoff);
    state.poos = state.poos.filter((p) => p.x + p.width >= cutoff);
    state.springs = state.springs.filter((s) => s.x + s.radius >= cutoff);
    state.stars = state.stars.filter((s) => !s.collected && s.x + STAR_RADIUS >= cutoff);
  }

  function ensureDashLandingPlatform() {
    const ch = state.character;
    const worldX = state.cameraX + ch.screenX;
    const landX = Math.round(worldX - 90);
    const landW = 560;
    const landY = Math.round(clamp(Math.max(ch.feetY + 14, 410), 340, 470));

    // Remove any Poo overlapping the guaranteed safe landing span
    state.poos = state.poos.filter(
      (p) => p.x + p.width < landX || p.x > landX + landW
    );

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
    state.platforms = (initialWorld.platforms || []).map((p) => ({ ...p }));
    state.poos = (initialWorld.poos || []).map((p) => ({ ...p }));
    state.springs = (initialWorld.springs || []).map((s) => ({
      cooldown: 0,
      bounceAnim: 0,
      radius: SPRING_RADIUS,
      ...s,
    }));
    state.stars = (initialWorld.stars || []).map((st) => ({
      baseX: st.baseX ?? st.x,
      baseY: st.baseY ?? st.y,
      phase: st.phase ?? 0,
      collected: Boolean(st.collected),
      ...st,
    }));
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
    ch.airHopsUsed = 0;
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
    state.character.jumpBufferTimer = JUMP_BUFFER_WINDOW;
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
    for (const sp of state.springs) {
      if (sp.cooldown > 0) sp.cooldown = Math.max(0, sp.cooldown - dt);
      if (sp.bounceAnim > 0) sp.bounceAnim = Math.max(0, sp.bounceAnim - dt);
    }

    const prevDashTimer = state.dashTimer;
    const isDashing = state.dashTimer > 0;

    // Scroll speed (2x during Boost Dash)
    const baseSpeed = currentBaseScrollSpeed();
    state.scrollSpeed = isDashing ? baseSpeed * BOOST_SPEED_MULT : baseSpeed;
    state.cameraX += state.scrollSpeed * dt;

    // Handle Boost Dash state & guaranteed safe landing platform
    if (isDashing) {
      state.dashTimer = Math.max(0, state.dashTimer - dt);
      ch.slipTimer = 0;
      ch.gliding = false;
      ch.airHopsUsed = 0;
      ch.jumpBufferTimer = 0;
      ch.grounded = false;

      if (ch.screenX < ch.anchorX) {
        ch.screenX = Math.min(ch.anchorX, ch.screenX + 260 * dt);
      }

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
      // Poo slip drift (scaled by character pooResistance) vs smooth rightward recovery
      if (ch.slipTimer > 0) {
        ch.slipTimer = Math.max(0, ch.slipTimer - dt);
        const resist = ch.trait.pooResistance ?? 1.0;
        ch.screenX -= SLIP_DRIFT_SPEED * resist * dt;
      } else if (ch.screenX < ch.anchorX) {
        const baseRec = ch.grounded ? RECOVER_GROUND_SPEED : RECOVER_AIR_SPEED;
        const recRate = baseRec * (ch.trait.recoveryMultiplier ?? 1.0);
        ch.screenX = Math.min(ch.anchorX, ch.screenX + recRate * dt);
      }

      // Jump / coyote / double-hop / triple-hop processing
      const canGroundJump = ch.grounded || ch.coyoteTimer > 0;
      if (ch.jumpBufferTimer > 0) {
        if (canGroundJump) {
          triggerJump(events);
        } else if (ch.airHopsUsed < ch.maxAirHops) {
          const hopScale = ch.airHopsUsed === 0 ? 0.9 : 0.86;
          ch.vy = BASE_JUMP_VY * ch.trait.jumpMultiplier * hopScale;
          ch.airHopsUsed++;
          ch.jumpBufferTimer = 0;
          events.push({
            type: 'air-hop',
            hop: ch.airHopsUsed,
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

        const isGliding = ch.trait.airAction === 'glide' && inputHeld && ch.vy > 0;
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
          ch.airHopsUsed = 0;
          ch.gliding = false;
        }
        ch.coyoteTimer = COYOTE_WINDOW;

        if (ch.jumpBufferTimer > 0) {
          triggerJump(events);
        }
      } else if (ch.grounded) {
        ch.grounded = false;
        ch.coyoteTimer = COYOTE_WINDOW;
      }

      // Poo slip check (grounded & non-dashing; each Poo pile triggers at most once)
      if (ch.grounded && ch.slipCooldown <= 0) {
        for (const poo of state.poos) {
          if (poo.id === lastSlippedPooId) continue;
          if (
            Math.abs(ch.feetY - poo.y) <= 10 &&
            rightEdge - 8 >= poo.x &&
            leftEdge + 8 <= poo.x + poo.width
          ) {
            ch.slipTimer = SLIP_DURATION;
            ch.slipCooldown = SLIP_COOLDOWN;
            lastSlippedPooId = poo.id;
            events.push({
              type: 'poo-slip',
              x: worldX,
              screenX: ch.screenX,
              y: poo.y,
            });
            break;
          }
        }
      }
    }

    const worldX = state.cameraX + ch.screenX;
    const centerY = ch.feetY - ch.hitboxH * 0.5;

    // Platform chunk-normalized scoring (+10 per platform cleared)
    for (const p of state.platforms) {
      if (!p.cleared && worldX > p.x + Math.min(p.width * 0.5, 110)) {
        p.cleared = true;
        state.platformsCleared++;
        state.traversalScore += 10;
        state.score = state.traversalScore + state.bonusScore;
      }
    }

    // Pure helpful Springs — launch upward from ANY contact angle, zero penalty if missed!
    if (state.dashTimer <= 0) {
      for (const sp of state.springs) {
        if (sp.cooldown > 0) continue;
        const dx = worldX - sp.x;
        const dy = centerY - sp.y;
        const hitHalfW = ch.hitboxW * 0.5 + sp.radius * 0.95;
        const hitHalfH = ch.hitboxH * 0.5 + sp.radius * 0.95;
        if (Math.abs(dx) <= hitHalfW && Math.abs(dy) <= hitHalfH) {
          ch.vy = SPRING_BOUNCE_VY * (ch.trait.springMultiplier ?? 1.0);
          ch.grounded = false;
          ch.airHopsUsed = 0;
          ch.gliding = false;
          ch.coyoteTimer = 0;
          ch.jumpBufferTimer = 0;
          sp.cooldown = 0.35;
          sp.bounceAnim = 0.35;
          events.push({
            type: 'spring-bounce',
            x: sp.x,
            screenX: sp.x - state.cameraX,
            y: sp.y,
          });
        }
      }
    }

    // Star hopping (Rainbow), magnet pull (Boost Dash or Onte V), and tiered collection
    const activeMagnetRadius =
      state.dashTimer > 0 ? BOOST_MAGNET_RADIUS : ch.trait.magnetRadius || 0;
    const activeMagnetSpeed =
      state.dashTimer > 0 ? BOOST_MAGNET_SPEED : PASSIVE_MAGNET_SPEED;

    for (const st of state.stars) {
      if (st.collected) continue;

      if (st.tier === 'rainbow') {
        const phase = st.phase || 0;
        const hopOffset = Math.abs(Math.sin(state.elapsed * RAINBOW_HOP_FREQ + phase)) * RAINBOW_HOP_AMP;
        const swayOffset = Math.sin(state.elapsed * RAINBOW_SWAY_FREQ + phase) * RAINBOW_SWAY_AMP;
        st.x = (st.baseX ?? st.x) + swayOffset;
        st.y = clamp((st.baseY ?? st.y) - hopOffset, 70, 440);
      }

      const dx = worldX - st.x;
      const dy = centerY - st.y;
      const dist = Math.hypot(dx, dy);

      if (activeMagnetRadius > 0 && dist > 1 && dist <= activeMagnetRadius) {
        const pull = Math.min(dist, activeMagnetSpeed * dt);
        const mx = (dx / dist) * pull;
        const my = (dy / dist) * pull;
        st.x += mx;
        st.y += my;
        if (st.tier === 'rainbow') {
          st.baseX = (st.baseX ?? st.x) + mx;
          st.baseY = (st.baseY ?? st.y) + my;
        }
      }

      const ndx = worldX - st.x;
      const ndy = centerY - st.y;
      if (Math.hypot(ndx, ndy) <= STAR_COLLECT_RADIUS + ch.hitboxW * 0.45) {
        st.collected = true;
        const tierDef = manifest.starTiers[st.tier];
        const awardedPoints = Math.round((tierDef.points * (ch.trait.starScoreMultiplier ?? 1.0)) / 5) * 5;
        state.bonusScore += awardedPoints;
        state.score = state.traversalScore + state.bonusScore;

        if (st.tier === 'rainbow') {
          state.boostRing = 0;
          state.dashTimer = dashDuration;
          state.dashLandingInjected = false;
          ch.slipTimer = 0;
          events.push({
            type: 'star-collect',
            tier: st.tier,
            points: awardedPoints,
            ring: state.maxBoostSegments,
            maxRing: state.maxBoostSegments,
            color: tierDef.hex,
            x: st.x,
            screenX: st.x - state.cameraX,
            y: st.y,
          });
          events.push({
            type: 'boost-dash',
            color: ch.accentColor,
            x: worldX,
            screenX: ch.screenX,
            y: centerY,
          });
        } else if (state.dashTimer <= 0) {
          state.boostRing = Math.min(state.maxBoostSegments, state.boostRing + tierDef.boost);
          events.push({
            type: 'star-collect',
            tier: st.tier,
            points: awardedPoints,
            ring: state.boostRing,
            maxRing: state.maxBoostSegments,
            color: tierDef.hex,
            x: st.x,
            screenX: st.x - state.cameraX,
            y: st.y,
          });
          if (state.boostRing >= state.maxBoostSegments) {
            state.boostRing = 0;
            state.dashTimer = dashDuration;
            state.dashLandingInjected = false;
            ch.slipTimer = 0;
            events.push({
              type: 'boost-dash',
              color: ch.accentColor,
              x: worldX,
              screenX: ch.screenX,
              y: centerY,
            });
          }
        } else {
          events.push({
            type: 'star-collect',
            tier: st.tier,
            points: awardedPoints,
            ring: state.maxBoostSegments,
            maxRing: state.maxBoostSegments,
            color: tierDef.hex,
            x: st.x,
            screenX: st.x - state.cameraX,
            y: st.y,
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
