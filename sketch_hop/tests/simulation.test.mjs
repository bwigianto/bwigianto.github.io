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
    starTiers: structuredClone(manifestRaw.starTiers),
    characters: [
      {
        id: 'baseline',
        name: 'Baseline',
        artist: 'Test',
        accentColor: '#0ea5e9',
        sprite: 'sketch_hop/characters/uncle-bryan.png',
        trait: {
          name: 'Balanced',
          summary: 'Plain jump',
          airAction: 'double-hop',
          maxAirHops: 1,
          jumpMultiplier: 1.0,
          gravityMultiplier: 1.0,
          glideGravityMultiplier: 1.0,
          speedMultiplier: 1.0,
          magnetRadius: 0,
          pooResistance: 1.0,
          boostSegments: 5,
          ...overrides,
        },
      },
    ],
  };
}

test('validateManifest accepts 5-character family manifest.json and verifies all sprite files exist', () => {
  const validated = validateManifest(manifestRaw);
  assert.equal(validated.characters.length, 5);
  assert.deepEqual(
    validated.characters.map((c) => c.id),
    ['uncle-bryan', 'aunt-dave', 'onte-v', 'paa-paa', 'bella']
  );
  for (const ch of validated.characters) {
    assert.ok(fs.existsSync(new URL(`../../${ch.sprite}`, import.meta.url)), `missing sprite: ${ch.sprite}`);
  }
  assert.ok(!fs.existsSync(new URL('../characters/zippy.png', import.meta.url)), 'synthetic zippy sprite should be removed');
});

test('validateManifest rejects missing starTier, duplicate IDs, invalid airAction, bad pooResistance, and bad boostSegments', () => {
  const missingTier = structuredClone(manifestRaw);
  delete missingTier.starTiers.rainbow;
  assert.throws(() => validateManifest(missingTier), /rainbow/i);

  const dupId = structuredClone(manifestRaw);
  dupId.characters[1].id = dupId.characters[0].id;
  assert.throws(() => validateManifest(dupId), /duplicate/i);

  const badAir = structuredClone(manifestRaw);
  badAir.characters[0].trait.airAction = 'jetpack';
  assert.throws(() => validateManifest(badAir), /airAction/i);

  const badResist = structuredClone(manifestRaw);
  badResist.characters[0].trait.pooResistance = 1.5;
  assert.throws(() => validateManifest(badResist), /pooResistance/i);

  const badSegs = structuredClone(manifestRaw);
  badSegs.characters[0].trait.boostSegments = 0;
  assert.throws(() => validateManifest(badSegs), /boostSegments/i);
});

test('All 5 character Traits behave distinctly: Bouncy, Floaty, Star Magnet, Sturdy Belly (4-segment boost + half Poo slip), and Cat Pounce (triple-hop + 20% faster)', () => {
  // 1. Uncle Bryan (Bouncy): higher jump apex than baseline
  const flatWorld = {
    platforms: [{ id: 'p1', x: 0, width: 4000, y: 450, cleared: false }],
    poos: [],
    springs: [],
    stars: [],
  };
  const baseSim = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 1, initialWorld: flatWorld });
  const bryanSim = createSimulation({ manifest: manifestRaw, characterId: 'uncle-bryan', seed: 1, initialWorld: flatWorld });
  const startY = baseSim.getState().character.feetY;
  baseSim.pressInput();
  baseSim.releaseInput();
  bryanSim.pressInput();
  bryanSim.releaseInput();
  let minBase = startY;
  let minBryan = startY;
  for (let i = 0; i < 60; i++) {
    baseSim.step(1 / 60);
    bryanSim.step(1 / 60);
    minBase = Math.min(minBase, baseSim.getState().character.feetY);
    minBryan = Math.min(minBryan, bryanSim.getState().character.feetY);
  }
  assert.ok(startY - minBryan > (startY - minBase) * 1.35, 'Uncle Bryan should jump substantially higher than baseline');

  // 2. Aunt Dave (Floaty): held glide stays airborne much longer than unheld drop
  const glideSim = createSimulation({ manifest: manifestRaw, characterId: 'aunt-dave', seed: 2, initialWorld: flatWorld });
  const dropSim = createSimulation({ manifest: manifestRaw, characterId: 'aunt-dave', seed: 2, initialWorld: flatWorld });
  glideSim.pressInput();
  dropSim.pressInput();
  dropSim.releaseInput();
  let glideAir = 0;
  let dropAir = 0;
  for (let i = 0; i < 240; i++) {
    glideSim.step(1 / 60);
    dropSim.step(1 / 60);
    if (!glideSim.getState().character.grounded) glideAir += 1 / 60;
    if (!dropSim.getState().character.grounded) dropAir += 1 / 60;
    if (i > 10 && glideSim.getState().character.grounded && dropSim.getState().character.grounded) break;
  }
  assert.ok(glideAir > dropAir * 1.4, `Aunt Dave glide airtime (${glideAir.toFixed(2)}s) should far exceed unheld (${dropAir.toFixed(2)}s)`);

  // 3. Onte V (Star Magnet): pulls nearby high Star (~115px above center) that baseline misses
  const magnetWorld = {
    platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
    poos: [],
    springs: [],
    stars: [{ id: 's-high', x: 340, y: 295, tier: 'green', collected: false }],
  };
  const baseNoMag = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 3, viewport: { width: 640, height: 600 }, initialWorld: magnetWorld });
  const onteMag = createSimulation({ manifest: manifestRaw, characterId: 'onte-v', seed: 3, viewport: { width: 640, height: 600 }, initialWorld: magnetWorld });
  stepSeconds(baseNoMag, 1.3);
  stepSeconds(onteMag, 1.3);
  assert.equal(baseNoMag.getState().bonusScore, 0, 'baseline should miss high star without jumping');
  assert.equal(onteMag.getState().bonusScore, 125, 'Onte V Star Magnet should pull in and collect nearby green star');

  // 4. Paa paa (Sturdy Belly): half Poo slip distance + 4-segment Boost Ring
  const pooWorld = {
    platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
    poos: [{ id: 'poo1', x: 240, width: 44, y: 450 }],
    springs: [],
    stars: [],
  };
  const basePoo = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 4, viewport: { width: 640, height: 600 }, initialWorld: pooWorld });
  const paaPoo = createSimulation({ manifest: manifestRaw, characterId: 'paa-paa', seed: 4, viewport: { width: 640, height: 600 }, initialWorld: pooWorld });
  const startAnchor = basePoo.getState().character.anchorX;
  stepSeconds(basePoo, 0.9);
  stepSeconds(paaPoo, 0.9);
  const baseDrift = startAnchor - basePoo.getState().character.screenX;
  const paaDrift = startAnchor - paaPoo.getState().character.screenX;
  assert.ok(baseDrift > 40, `expected baseline poo drift > 40px, got ${baseDrift.toFixed(1)}`);
  assert.ok(paaDrift < baseDrift * 0.65, `expected Paa paa poo drift (${paaDrift.toFixed(1)}) ~50% of baseline (${baseDrift.toFixed(1)})`);

  const boost4World = {
    platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
    poos: [],
    springs: [],
    stars: [
      { id: 'r1', x: 230, y: 410, tier: 'red' },
      { id: 'r2', x: 270, y: 410, tier: 'red' },
      { id: 'r3', x: 310, y: 410, tier: 'red' },
      { id: 'r4', x: 350, y: 410, tier: 'red' },
    ],
  };
  const paaBoost = createSimulation({ manifest: manifestRaw, characterId: 'paa-paa', seed: 5, viewport: { width: 640, height: 600 }, initialWorld: boost4World });
  assert.equal(paaBoost.getState().maxBoostSegments, 4);
  const paaEvs = stepSeconds(paaBoost, 1.2);
  assert.ok(paaEvs.some((e) => e.type === 'boost-dash'), 'Paa paa should trigger Boost Dash after 4 Red Stars');

  // 5. Bella (Cat Pounce): +20% scroll speed with identical 10pts/platform AND triple-hop (2 mid-air hops)
  const baseRun = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 6 });
  const bellaRun = createSimulation({ manifest: manifestRaw, characterId: 'bella', seed: 6 });
  stepSeconds(baseRun, 1.0);
  stepSeconds(bellaRun, 1.0);
  assert.ok(bellaRun.getState().cameraX > baseRun.getState().cameraX * 1.17, 'Bella should scroll ~20% faster than baseline');
  assert.equal(bellaRun.getState().platformsCleared * 10, bellaRun.getState().traversalScore);

  const bellaHop = createSimulation({ manifest: manifestRaw, characterId: 'bella', seed: 7, initialWorld: flatWorld });
  bellaHop.pressInput();
  bellaHop.releaseInput();
  assert.ok(bellaHop.step(1 / 60).events.some((e) => e.type === 'jump'));
  bellaHop.pressInput();
  bellaHop.releaseInput();
  assert.ok(bellaHop.step(1 / 60).events.some((e) => e.type === 'air-hop' && e.hop === 1));
  bellaHop.pressInput();
  bellaHop.releaseInput();
  assert.ok(bellaHop.step(1 / 60).events.some((e) => e.type === 'air-hop' && e.hop === 2));
  bellaHop.pressInput();
  bellaHop.releaseInput();
  assert.ok(!bellaHop.step(1 / 60).events.some((e) => e.type === 'air-hop' || e.type === 'jump'), 'Bella should allow max 2 mid-air hops before landing');
});

test('Input forgiveness: coyote time (<=120ms) and jump buffer (<=120ms)', () => {
  const coyoteSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 1,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 320, y: 450, cleared: false }],
      poos: [],
      springs: [],
      stars: [],
    },
  });
  for (let i = 0; i < 120; i++) {
    coyoteSim.step(1 / 60);
    if (!coyoteSim.getState().character.grounded) break;
  }
  stepSeconds(coyoteSim, 0.08);
  coyoteSim.pressInput();
  coyoteSim.releaseInput();
  assert.ok(coyoteSim.step(1 / 60).events.some((e) => e.type === 'jump'), 'expected coyote jump within 120ms');

  const bufSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 2,
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
      poos: [],
      springs: [],
      stars: [],
    },
  });
  bufSim.pressInput();
  bufSim.releaseInput();
  stepSeconds(bufSim, 0.15);
  let buffered = false;
  let landingJump = false;
  for (let i = 0; i < 180; i++) {
    const st = bufSim.getState();
    if (st.character.airHopsUsed === 0 && st.character.vy > 0 && st.character.feetY > 360) {
      bufSim.pressInput();
      bufSim.releaseInput();
      bufSim.step(1 / 60);
      continue;
    }
    if (!buffered && st.character.airHopsUsed > 0 && st.character.vy > 0 && st.character.feetY > 395 && st.character.feetY < 448) {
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
  assert.ok(landingJump, 'expected buffered jump just before touchdown to trigger jump on landing');
});

test('Spring is purely helpful from any angle: launches upward, refreshes air hops, and never pushes left', () => {
  const sim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 8,
    viewport: { width: 640, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 2000, y: 450, cleared: false }],
      poos: [],
      springs: [{ id: 'sp1', x: 265, y: 426, radius: 24 }],
      stars: [],
    },
  });
  const startX = sim.getState().character.screenX;
  // Run straight into side of Spring without jumping
  let bounced = false;
  let vyOnBounce = 0;
  let airHopsAfter = 99;
  for (let i = 0; i < 90; i++) {
    const { state, events } = sim.step(1 / 60);
    if (events.some((e) => e.type === 'spring-bounce')) {
      bounced = true;
      vyOnBounce = state.character.vy;
      airHopsAfter = state.character.airHopsUsed;
      break;
    }
  }
  assert.ok(bounced, 'side contact with Spring should bounce harmlessly');
  assert.ok(vyOnBounce < -750, `expected strong upward launch vy < -750, got ${vyOnBounce}`);
  assert.equal(airHopsAfter, 0, 'Spring should refresh mid-air hops');
  assert.ok(sim.getState().character.screenX >= startX - 0.5, 'Spring must never push character leftward');
});

test('Poo slips character left non-lethally and recovers on clean ground; chained Poos push off left edge', () => {
  const sim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 3,
    viewport: { width: 640, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 4000, y: 450, cleared: false }],
      poos: [{ id: 'poo1', x: 260, width: 44, y: 450 }],
      springs: [],
      stars: [],
    },
  });
  const anchorX = sim.getState().character.anchorX;
  const events = stepSeconds(sim, 1.0);
  assert.ok(events.some((e) => e.type === 'poo-slip'), 'should emit poo-slip');
  const driftedX = sim.getState().character.screenX;
  assert.equal(sim.getState().status, 'playing');
  assert.ok(driftedX < anchorX - 30);

  stepSeconds(sim, 2.5);
  assert.ok(sim.getState().character.screenX > driftedX + 30);

  const poos = [];
  for (let i = 0; i < 8; i++) poos.push({ id: `poo-${i}`, x: 220 + i * 210, width: 44, y: 450 });
  const doomSim = createSimulation({
    manifest: makeBaselineManifest(),
    characterId: 'baseline',
    seed: 4,
    viewport: { width: 520, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 6000, y: 450, cleared: false }],
      poos,
      springs: [],
      stars: [],
    },
  });
  stepSeconds(doomSim, 10.0);
  assert.equal(doomSim.getState().status, 'gameover');
  assert.equal(doomSim.getState().gameOverReason, 'pushed-left');
});

test('Value-tiered Stars (25/50/125/250), jumping Rainbow Star triggers instant Boost Dash with guaranteed Poo-free landing platform', () => {
  const sim = createSimulation({
    manifest: manifestRaw,
    characterId: 'uncle-bryan',
    seed: 10,
    viewport: { width: 640, height: 600 },
    initialWorld: {
      platforms: [{ id: 'p1', x: 0, width: 500, y: 450, cleared: false }],
      poos: [{ id: 'poo1', x: 290, width: 44, y: 450 }],
      springs: [],
      stars: [
        { id: 'r1', x: 225, y: 410, tier: 'red' },
        { id: 'b1', x: 255, y: 410, tier: 'blue' },
        { id: 'g1', x: 380, y: 410, tier: 'green' },
        { id: 'rb1', x: 455, y: 410, baseY: 410, tier: 'rainbow', phase: 0 },
      ],
    },
  });

  // Verify Rainbow Star hops vertically across frames
  const rbY0 = sim.getState().stars.find((s) => s.id === 'rb1').y;
  stepSeconds(sim, 0.35);
  const rbY1 = sim.getState().stars.find((s) => s.id === 'rb1').y;
  assert.ok(rbY1 < rbY0 - 15, `expected Rainbow Star to hop upward (${rbY1.toFixed(1)} < ${(rbY0 - 15).toFixed(1)})`);

  // Verify Red (+25, +1) + Blue (+50, +1) preserved after Poo slip (no ring drain!)
  stepSeconds(sim, 0.55);
  const mid = sim.getState();
  assert.ok(mid.bonusScore >= 25 + 50, `expected at least 75 pts, got ${mid.bonusScore}`);
  assert.ok(mid.boostRing >= 2, `expected boostRing >= 2 preserved after Poo slip, got ${mid.boostRing}`);

  // Run until Rainbow Star triggers instant Boost Dash and finishes onto guaranteed landing platform
  let sawRainbow = false;
  let sawDash = false;
  let sawDashEnd = false;
  for (let i = 0; i < 360; i++) {
    const { events } = sim.step(1 / 60);
    if (events.some((e) => e.type === 'star-collect' && e.tier === 'rainbow')) sawRainbow = true;
    if (events.some((e) => e.type === 'boost-dash')) sawDash = true;
    if (events.some((e) => e.type === 'boost-end')) {
      sawDashEnd = true;
      break;
    }
  }
  assert.ok(sawRainbow, 'should collect jumping rainbow star');
  assert.ok(sawDash, 'rainbow star should trigger instant Boost Dash');
  assert.ok(sawDashEnd, 'Boost Dash should complete after 2.5s');
  assert.ok(sim.getState().bonusScore >= 25 + 50 + 125 + 250, 'should award 25 + 50 + 125 + 250 pts across tiers');

  stepSeconds(sim, 0.45);
  const stAfter = sim.getState();
  assert.equal(stAfter.status, 'playing', 'Boost Dash must never expire into an unavoidable gap');
  assert.equal(stAfter.character.grounded, true, 'character should land on guaranteed safe platform');
});

test('Packed sketch_hop.html is self-contained with all 5 base64 sprites and valid inline module syntax', () => {
  const htmlPath = new URL('../../sketch_hop.html', import.meta.url);
  assert.ok(fs.existsSync(htmlPath), 'sketch_hop.html must exist at repo root');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.equal(/src=["']sketch_hop\//i.test(html), false, 'packed HTML must not reference external sketch_hop/ assets');
  assert.ok(html.includes('window.__SKETCH_HOP_MANIFEST__'), 'packed HTML must inline character manifest');
  for (const id of ['uncle-bryan', 'aunt-dave', 'onte-v', 'paa-paa', 'bella']) {
    assert.ok(html.includes(`"id":"${id}"`), `packed manifest must include character ${id}`);
  }
  const pngMatches = html.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(pngMatches.length, 5, 'packed HTML must inline all 5 family character sticker PNGs as base64');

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
