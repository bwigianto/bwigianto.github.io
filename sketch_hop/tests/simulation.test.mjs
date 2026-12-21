import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { validateManifest } from '../js/manifest.mjs';
import { createSimulation } from '../js/simulation.mjs';

const manifestRaw = JSON.parse(
  fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8')
);

function stepSeconds(sim, seconds, dt = 1 / 60) {
  const steps = Math.round(seconds / dt);
  const events = [];
  for (let i = 0; i < steps; i++) {
    const out = sim.step(dt);
    if (out && out.events && out.events.length) {
      events.push(...out.events);
    }
  }
  return events;
}

function makeBaselineManifest(overrides = {}) {
  return {
    palette: {
      'sky-blue': { label: 'Sky Blue', hex: '#0ea5e9' },
      'berry-rose': { label: 'Berry Rose', hex: '#e11d48' },
      'sunny-gold': { label: 'Sunny Gold', hex: '#f59e0b' },
    },
    characters: [
      {
        id: 'baseline',
        name: 'Baseline',
        artist: 'Test',
        sprite: 'sketch_hop/characters/zippy.png',
        signatureColor: 'sky-blue',
        trait: {
          name: 'Balanced',
          summary: 'Plain jump',
          airAction: 'double-hop',
          jumpMultiplier: 1.0,
          gravityMultiplier: 1.0,
          glideGravityMultiplier: 1.0,
          speedMultiplier: 1.0,
          ...overrides,
        },
      },
    ],
  };
}

test('validateManifest accepts launch manifest.json and verifies sprite files exist', () => {
  const validated = validateManifest(manifestRaw);
  assert.equal(validated.characters.length, 3);
  assert.deepEqual(
    validated.characters.map((c) => c.id),
    ['uncle-bryan', 'aunt-dave', 'zippy']
  );
  for (const ch of validated.characters) {
    assert.ok(fs.existsSync(new URL(`../../${ch.sprite}`, import.meta.url)), `missing sprite: ${ch.sprite}`);
    assert.ok(validated.palette[ch.signatureColor], `missing palette key: ${ch.signatureColor}`);
  }
});

test('validateManifest rejects unknown signatureColor, duplicate IDs, invalid airAction, and bad multipliers', () => {
  const badColor = structuredClone(manifestRaw);
  badColor.characters[0].signatureColor = 'neon-purple';
  assert.throws(() => validateManifest(badColor), /signatureColor/i);

  const dupId = structuredClone(manifestRaw);
  dupId.characters[1].id = dupId.characters[0].id;
  assert.throws(() => validateManifest(dupId), /duplicate/i);

  const badAir = structuredClone(manifestRaw);
  badAir.characters[0].trait.airAction = 'jetpack';
  assert.throws(() => validateManifest(badAir), /airAction/i);

  const badMult = structuredClone(manifestRaw);
  badMult.characters[0].trait.speedMultiplier = 0;
  assert.throws(() => validateManifest(badMult), /speedMultiplier/i);
});

test('Trait differentiation: Bouncy jumps higher than baseline, Floaty glide stays airborne longer, Zippy scrolls faster with identical points per platform', () => {
  // Bouncy vs Baseline peak jump height
  const baseSim = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 42 });
  const bouncySim = createSimulation({ manifest: manifestRaw, characterId: 'uncle-bryan', seed: 42 });

  const startYBase = baseSim.getState().character.feetY;
  const startYBouncy = bouncySim.getState().character.feetY;
  baseSim.pressInput();
  baseSim.releaseInput();
  bouncySim.pressInput();
  bouncySim.releaseInput();

  let minYBase = startYBase;
  let minYBouncy = startYBouncy;
  for (let i = 0; i < 60; i++) {
    baseSim.step(1 / 60);
    bouncySim.step(1 / 60);
    minYBase = Math.min(minYBase, baseSim.getState().character.feetY);
    minYBouncy = Math.min(minYBouncy, bouncySim.getState().character.feetY);
  }
  const baseApex = startYBase - minYBase;
  const bouncyApex = startYBouncy - minYBouncy;
  assert.ok(bouncyApex > baseApex * 1.35, `Expected Bouncy apex (${bouncyApex.toFixed(1)}) > 1.35x baseline (${baseApex.toFixed(1)})`);

  // Floaty glide held vs unheld descent airtime (single flat platform so both land cleanly)
  const flatWorld = {
    platforms: [{ id: 'p1', x: 0, width: 3000, y: 450, cleared: false }],
    puddles: [],
    stickers: [],
    doodles: [],
  };
  const glideSim = createSimulation({ manifest: manifestRaw, characterId: 'aunt-dave', seed: 7, initialWorld: flatWorld });
  const dropSim = createSimulation({ manifest: manifestRaw, characterId: 'aunt-dave', seed: 7, initialWorld: flatWorld });
  glideSim.pressInput();
  dropSim.pressInput();
  dropSim.releaseInput();

  let glideAirTime = 0;
  let dropAirTime = 0;
  for (let i = 0; i < 240; i++) {
    glideSim.step(1 / 60);
    dropSim.step(1 / 60);
    if (!glideSim.getState().character.grounded) glideAirTime += 1 / 60;
    if (!dropSim.getState().character.grounded) dropAirTime += 1 / 60;
    if (i > 10 && glideSim.getState().character.grounded && dropSim.getState().character.grounded) break;
  }
  assert.ok(glideAirTime > dropAirTime * 1.4, `Expected Floaty held glide airtime (${glideAirTime.toFixed(2)}s) >> unheld (${dropAirTime.toFixed(2)}s)`);

  // Zippy horizontal distance vs baseline, and chunk-normalized scoring (10 pts per platform cleared)
  const normalSpeedSim = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 99 });
  const zippySim = createSimulation({ manifest: manifestRaw, characterId: 'zippy', seed: 99 });

  stepSeconds(normalSpeedSim, 1.0);
  stepSeconds(zippySim, 1.0);
  const normalDist = normalSpeedSim.getState().cameraX;
  const zippyDist = zippySim.getState().cameraX;
  assert.ok(zippyDist > normalDist * 1.22, `Expected Zippy scroll distance (${zippyDist.toFixed(1)}) > 1.22x baseline (${normalDist.toFixed(1)})`);

  // Same number of cleared platforms yields 10 pts each (ignoring any doodle pickups)
  const nState = normalSpeedSim.getState();
  const zState = zippySim.getState();
  assert.equal(nState.platformsCleared * 10, nState.score - nState.bonusScore);
  assert.equal(zState.platformsCleared * 10, zState.score - zState.bonusScore);
});

test('Input forgiveness: coyote time (<=120ms), jump buffer (<=120ms), and single double-hop reset on landing', () => {
  // Single flat platform ending at x = 260, then a wide abyss
  const coyoteManifest = makeBaselineManifest();
  const sim = createSimulation({
    manifest: coyoteManifest,
    characterId: 'baseline',
    seed: 1,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 320, y: 450, cleared: false }],
      puddles: [],
      stickers: [],
      doodles: [],
    },
  });

  // Step until the character walks just off the ledge
  let walkedOffAt = null;
  for (let i = 0; i < 120; i++) {
    sim.step(1 / 60);
    if (!sim.getState().character.grounded && walkedOffAt === null) {
      walkedOffAt = sim.getState().elapsed;
      break;
    }
  }
  assert.ok(walkedOffAt !== null, 'character should walk off platform edge');
  // Wait 80ms (within 120ms coyote window) and jump
  stepSeconds(sim, 0.08);
  const evs = (() => {
    sim.pressInput();
    sim.releaseInput();
    return sim.step(1 / 60).events;
  })();
  assert.ok(evs.some((e) => e.type === 'jump'), 'expected coyote-time jump to succeed within 120ms');

  // Double-hop should fire once in air, not twice
  sim.pressInput();
  sim.releaseInput();
  const dh1 = sim.step(1 / 60).events;
  assert.ok(dh1.some((e) => e.type === 'double-hop'), 'first mid-air tap should trigger double-hop');

  sim.pressInput();
  sim.releaseInput();
  const dh2 = sim.step(1 / 60).events;
  assert.ok(!dh2.some((e) => e.type === 'double-hop' || e.type === 'jump'), 'second mid-air tap should not trigger extra hop');

  // Jump buffer: tap shortly before landing triggers jump automatically on touchdown
  const bufSim = createSimulation({
    manifest: coyoteManifest,
    characterId: 'baseline',
    seed: 2,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
      puddles: [],
      stickers: [],
      doodles: [],
    },
  });
  bufSim.pressInput();
  bufSim.releaseInput();
  stepSeconds(bufSim, 0.15);
  // Wait until descending within 80ms of landing
  let buffered = false;
  let landingJump = false;
  for (let i = 0; i < 160; i++) {
    const st = bufSim.getState();
    if (!st.character.usedDoubleHop && st.character.vy > 0 && st.character.feetY > 360) {
      // Exhaust double hop first so only landing jump buffer can fire
      bufSim.pressInput();
      bufSim.releaseInput();
      bufSim.step(1 / 60);
      continue;
    }
    if (!buffered && st.character.usedDoubleHop && st.character.vy > 0 && st.character.feetY > 395 && st.character.feetY < 448) {
      bufSim.pressInput();
      bufSim.releaseInput();
      buffered = true;
    }
    const { events } = bufSim.step(1 / 60);
    if (buffered && events.some((e) => e.type === 'jump')) {
      landingJump = true;
      break;
    }
  }
  assert.ok(landingJump, 'expected buffered jump input just before touchdown to trigger jump on landing');
});

test('Puddle causes non-lethal leftward drift that recovers on clean ground, and chained slips push off left edge into gameover', () => {
  const sim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 3,
    viewport: { width: 640, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 4000, y: 450, cleared: false }],
      puddles: [{ id: 'pud1', x: 260, width: 85, y: 450 }],
      stickers: [],
      doodles: [],
    },
  });

  const anchorX = sim.getState().character.anchorX;
  const events = stepSeconds(sim, 1.0);
  assert.ok(events.some((e) => e.type === 'puddle-slip'), 'should emit puddle-slip on puddle contact');
  const driftedX = sim.getState().character.screenX;
  assert.equal(sim.getState().status, 'playing', 'single puddle slip must be non-lethal');
  assert.ok(driftedX < anchorX - 30, `expected leftward drift (${driftedX.toFixed(1)} < ${(anchorX - 30).toFixed(1)})`);

  // Recover back toward anchor on clean platform
  stepSeconds(sim, 2.5);
  assert.ok(sim.getState().character.screenX > driftedX + 30, 'expected clean-ground rightward recovery');
  assert.ok(sim.getState().character.screenX <= anchorX + 1, 'should not overshoot anchorX');

  // Chained puddles push character completely past left edge -> gameover
  const puddles = [];
  for (let i = 0; i < 8; i++) {
    puddles.push({ id: `pud-${i}`, x: 220 + i * 210, width: 110, y: 450 });
  }
  const doomSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 4,
    viewport: { width: 520, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 6000, y: 450, cleared: false }],
      puddles,
      stickers: [],
      doodles: [],
    },
  });
  stepSeconds(doomSim, 10.0);
  assert.equal(doomSim.getState().status, 'gameover', 'chained puddle slips should eventually push character off left edge');
  assert.equal(doomSim.getState().gameOverReason, 'pushed-left');
});

test('Floating Sticker bounces upward from top (refreshing double-hop) and nudges left with 0.8s blink grace on side hit', () => {
  // Top bounce + double-hop refresh
  const bounceSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 5,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 2500, y: 450, cleared: false }],
      puddles: [],
      stickers: [{ id: 's1', x: 398, y: 375, radius: 28, shattered: false }],
      doodles: [],
    },
  });
  bounceSim.pressInput();
  bounceSim.releaseInput();
  stepSeconds(bounceSim, 0.25);
  // Use double-hop in air before landing on sticker top
  bounceSim.pressInput();
  bounceSim.releaseInput();
  let bounced = false;
  let usedAfterBounce = true;
  for (let i = 0; i < 120; i++) {
    const { events } = bounceSim.step(1 / 60);
    if (events.some((e) => e.type === 'sticker-bounce')) {
      bounced = true;
      usedAfterBounce = bounceSim.getState().character.usedDoubleHop;
      break;
    }
  }
  assert.ok(bounced, 'landing on top of a floating sticker should bounce upward');
  assert.equal(usedAfterBounce, false, 'sticker bounce should refresh double-hop');

  // Side contact nudges left + 0.8s invulnerability preventing immediate second hit
  const sideSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 6,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 2500, y: 450, cleared: false }],
      puddles: [],
      stickers: [
        { id: 's1', x: 245, y: 410, radius: 26, shattered: false },
        { id: 's2', x: 315, y: 410, radius: 26, shattered: false },
      ],
      doodles: [],
    },
  });
  const startX = sideSim.getState().character.screenX;
  const sideEvents = stepSeconds(sideSim, 0.65);
  const bumps = sideEvents.filter((e) => e.type === 'sticker-bump');
  assert.equal(bumps.length, 1, '0.8s blink immunity should prevent second immediate side bump');
  assert.ok(sideSim.getState().character.screenX < startX - 20, 'side hit should nudge character left');
  assert.ok(sideSim.getState().character.invulnTimer > 0.1, 'invulnTimer should remain active briefly after side bump');
});

test('Doodles charge Boost Ring only on matching Signature Color, never drain on Puddles, trigger Boost Dash with sticker smash and guaranteed safe landing platform', () => {
  // Uncle Bryan signatureColor = sky-blue
  const sim = createSimulation({
    manifest: manifestRaw,
    characterId: 'uncle-bryan',
    seed: 10,
    viewport: { width: 640, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 520, y: 450, cleared: false }], // Ends right after dash starts -> empty gap!
      puddles: [{ id: 'pud1', x: 280, width: 70, y: 450 }],
      stickers: [{ id: 'sm1', x: 920, y: 310, radius: 30, shattered: false }],
      doodles: [
        { id: 'd-off', x: 225, y: 410, color: 'berry-rose', shape: 'heart', collected: false },
        { id: 'd1', x: 245, y: 410, color: 'sky-blue', shape: 'star', collected: false },
        { id: 'd2', x: 265, y: 410, color: 'sky-blue', shape: 'star', collected: false },
        { id: 'd3', x: 375, y: 410, color: 'sky-blue', shape: 'swirl', collected: false },
        { id: 'd4', x: 405, y: 410, color: 'sky-blue', shape: 'star', collected: false },
        { id: 'd5', x: 440, y: 410, color: 'sky-blue', shape: 'heart', collected: false },
      ],
    },
  });

  // Collect off-color + first 2 matching doodles, slip in puddle, verify boostRing did NOT drain
  const evBeforeDash = stepSeconds(sim, 0.9);
  const stMid = sim.getState();
  assert.ok(evBeforeDash.some((e) => e.type === 'puddle-slip'), 'should hit puddle mid-ring');
  assert.ok(stMid.boostRing >= 2 && stMid.boostRing < 5, `expected boostRing preserved at >=2 after puddle slip, got ${stMid.boostRing}`);
  assert.equal(stMid.bonusScore, 25 + 2 * 50 + (stMid.boostRing - 2) * 50, 'off-color=+25, matching=+50');

  // Continue step-by-step until Boost Dash triggers, shatters sticker, and exits
  let sawDash = false;
  let sawSmash = false;
  let sawDashEnd = false;
  for (let i = 0; i < 360; i++) {
    const { events } = sim.step(1 / 60);
    if (events.some((e) => e.type === 'boost-dash')) sawDash = true;
    if (events.some((e) => e.type === 'sticker-smash')) sawSmash = true;
    if (events.some((e) => e.type === 'boost-end')) {
      sawDashEnd = true;
      break;
    }
  }
  assert.ok(sawDash, '5th matching doodle should trigger boost-dash');
  assert.ok(sawSmash, 'floating sticker during boost dash should shatter');
  assert.ok(sawDashEnd, 'boost dash should complete after 2.5s');
  assert.ok(sim.getState().bonusScore >= 25 + 5 * 50 + 100, 'bonus score should include off-color, 5 matching, and smashed sticker');

  // Verify character lands safely on the guaranteed flat platform right after dash exit
  stepSeconds(sim, 0.45);
  const stAfter = sim.getState();
  assert.equal(stAfter.status, 'playing', 'Boost Dash must never expire into an unavoidable gap');
  assert.equal(stAfter.character.grounded, true, 'character should land on the guaranteed safe platform');
  const underPlatform = stAfter.platforms.find(
    (p) => stAfter.worldX >= p.x - 10 && stAfter.worldX <= p.x + p.width + 10
  );
  assert.ok(underPlatform, 'expected guaranteed landing platform beneath character after Boost Dash');
});

test('Packed sketch_hop.html is self-contained with inlined base64 sprites and valid inline module syntax', () => {
  const htmlPath = new URL('../../sketch_hop.html', import.meta.url);
  assert.ok(fs.existsSync(htmlPath), 'sketch_hop.html must exist at repo root');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.equal(/src=["']sketch_hop\//i.test(html), false, 'packed HTML must not reference external sketch_hop/ assets');
  assert.ok(html.includes('window.__SKETCH_HOP_MANIFEST__'), 'packed HTML must inline character manifest');
  for (const id of ['uncle-bryan', 'aunt-dave', 'zippy']) {
    const marker = `"id":"${id}"`;
    assert.ok(html.includes(marker), `packed manifest must include character ${id}`);
  }
  const pngMatches = html.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(pngMatches.length, 3, 'packed HTML must inline all 3 character sticker PNGs as base64');

  const scriptMatch = html.match(/<script type="module">\s*([\s\S]*?)\s*<\/script>/);
  assert.ok(scriptMatch, 'packed HTML must contain an inline module script');
  const tmpFile = path.join(os.tmpdir(), `sketch-hop-bundle-check-${process.pid}.mjs`);
  fs.writeFileSync(tmpFile, scriptMatch[1], 'utf8');
  try {
    execFileSync(process.execPath, ['--check', tmpFile], { stdio: 'pipe' });
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});
