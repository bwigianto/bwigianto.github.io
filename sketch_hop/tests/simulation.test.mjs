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

const ALL_IDS = [
  'uncle-bryan',
  'aunt-dave',
  'onte-v',
  'paa-paa',
  'bella',
  'everett',
  'gabby',
  'grandma',
  'violet',
  'mom',
  'dad',
  'autumn',
];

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
          boostSegments: 8,
          ...overrides,
        },
      },
    ],
  };
}

test('validateManifest accepts 12-character family manifest.json and verifies all sprite files exist', () => {
  const validated = validateManifest(manifestRaw);
  assert.equal(validated.characters.length, 12);
  assert.deepEqual(
    validated.characters.map((c) => c.id),
    ALL_IDS
  );
  for (const ch of validated.characters) {
    assert.ok(fs.existsSync(new URL(`../../${ch.sprite}`, import.meta.url)), `missing sprite: ${ch.sprite}`);
  }
  assert.ok(!fs.existsSync(new URL('../characters/zippy.png', import.meta.url)), 'synthetic zippy sprite should remain removed');
});

test('validateManifest rejects missing starTier, duplicate IDs, invalid airAction, and invalid optional multipliers', () => {
  const missingTier = structuredClone(manifestRaw);
  delete missingTier.starTiers.rainbow;
  assert.throws(() => validateManifest(missingTier), /rainbow/i);

  const dupId = structuredClone(manifestRaw);
  dupId.characters[1].id = dupId.characters[0].id;
  assert.throws(() => validateManifest(dupId), /duplicate/i);

  const badAir = structuredClone(manifestRaw);
  badAir.characters[0].trait.airAction = 'jetpack';
  assert.throws(() => validateManifest(badAir), /airAction/i);

  for (const field of ['springMultiplier', 'boostDurationMultiplier', 'starScoreMultiplier', 'recoveryMultiplier']) {
    const bad = structuredClone(manifestRaw);
    bad.characters[0].trait[field] = 0;
    assert.throws(() => validateManifest(bad), new RegExp(field));
  }
});

test('Boost threshold is ~50-60% higher: Uncle Bryan needs 8 Red Stars, Paa paa needs 6, Gabby needs 7 with +40% longer Dash', () => {
  const makeStars = (n) =>
    Array.from({ length: n }, (_, i) => ({ id: `r-${i}`, x: 225 + i * 38, y: 410, tier: 'red' }));
  const flat = {
    platforms: [{ id: 'p1', x: 0, width: 4000, y: 450, cleared: false }],
    poos: [],
    springs: [],
    stars: makeStars(8),
  };

  // Uncle Bryan: 5 Red Stars should NOT trigger dash; 8 SHOULD trigger dash
  const bryan = createSimulation({ manifest: manifestRaw, characterId: 'uncle-bryan', seed: 1, viewport: { width: 640, height: 600 }, initialWorld: flat });
  assert.equal(bryan.getState().maxBoostSegments, 8);
  const earlyEv = [];
  for (let i = 0; i < 120; i++) {
    const { state, events } = bryan.step(1 / 60);
    earlyEv.push(...events);
    if (state.bonusScore >= 5 * 25) break;
  }
  assert.ok(!earlyEv.some((e) => e.type === 'boost-dash'), '5 Red Stars must NOT trigger Boost Dash anymore');
  const restEv = stepSeconds(bryan, 1.5);
  assert.ok(restEv.some((e) => e.type === 'boost-dash'), '8 Red Stars should trigger Boost Dash for Uncle Bryan');

  // Paa paa: 6 Red Stars trigger dash
  const paa = createSimulation({
    manifest: manifestRaw,
    characterId: 'paa-paa',
    seed: 2,
    viewport: { width: 640, height: 600 },
    initialWorld: { ...flat, stars: makeStars(6) },
  });
  assert.equal(paa.getState().maxBoostSegments, 6);
  assert.ok(stepSeconds(paa, 2.0).some((e) => e.type === 'boost-dash'), 'Paa paa should trigger Boost Dash at 6 Red Stars');

  // Gabby: 7 Red Stars trigger dash lasting ~3.5s (40% longer than baseline 2.5s)
  const gabby = createSimulation({
    manifest: manifestRaw,
    characterId: 'gabby',
    seed: 3,
    viewport: { width: 640, height: 600 },
    initialWorld: { ...flat, stars: makeStars(7) },
  });
  assert.equal(gabby.getState().maxBoostSegments, 7);
  let dashStart = null;
  let dashEnd = null;
  for (let i = 0; i < 480; i++) {
    const { state, events } = gabby.step(1 / 60);
    if (dashStart === null && events.some((e) => e.type === 'boost-dash')) dashStart = state.elapsed;
    if (dashStart !== null && events.some((e) => e.type === 'boost-end')) {
      dashEnd = state.elapsed;
      break;
    }
  }
  assert.ok(dashStart !== null && dashEnd !== null, 'Gabby should start and finish Boost Dash');
  const duration = dashEnd - dashStart;
  assert.ok(duration > 3.2 && duration < 3.8, `Expected Gabby Boost Dash ~3.5s, got ${duration.toFixed(2)}s`);
});

test('All new & existing character Traits behave distinctly', () => {
  const flatWorld = {
    platforms: [{ id: 'p1', x: 0, width: 4000, y: 450, cleared: false }],
    poos: [],
    springs: [],
    stars: [],
  };

  // Everett (Spring King): launches higher off a Spring than baseline
  const springWorld = {
    ...flatWorld,
    springs: [{ id: 'sp1', x: 265, y: 426, radius: 24 }],
  };
  const baseSp = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 1, viewport: { width: 640, height: 600 }, initialWorld: springWorld });
  const evSp = createSimulation({ manifest: manifestRaw, characterId: 'everett', seed: 1, viewport: { width: 640, height: 600 }, initialWorld: springWorld });
  let minBaseY = 450;
  let minEverettY = 450;
  for (let i = 0; i < 120; i++) {
    baseSp.step(1 / 60);
    evSp.step(1 / 60);
    minBaseY = Math.min(minBaseY, baseSp.getState().character.feetY);
    minEverettY = Math.min(minEverettY, evSp.getState().character.feetY);
  }
  assert.ok(450 - minEverettY > (450 - minBaseY) * 1.25, 'Everett should launch significantly higher off a Spring than baseline');

  // Grandma (Golden Touch): +20% points on all Star tiers (30/60/150/300)
  const gWorld = {
    ...flatWorld,
    stars: [
      { id: 's1', x: 230, y: 410, tier: 'red' },
      { id: 's2', x: 270, y: 410, tier: 'blue' },
      { id: 's3', x: 310, y: 410, tier: 'green' },
    ],
  };
  const grandma = createSimulation({ manifest: manifestRaw, characterId: 'grandma', seed: 2, viewport: { width: 640, height: 600 }, initialWorld: gWorld });
  stepSeconds(grandma, 1.2);
  assert.equal(grandma.getState().bonusScore, 30 + 60 + 150, 'Grandma should earn +20% rounded star points');

  // Dad (Heavy Hitter): 65% less Poo drift (pooResistance 0.35)
  const pooWorld = {
    ...flatWorld,
    poos: [{ id: 'poo1', x: 240, width: 44, y: 450 }],
  };
  const basePoo = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 3, viewport: { width: 640, height: 600 }, initialWorld: pooWorld });
  const dadPoo = createSimulation({ manifest: manifestRaw, characterId: 'dad', seed: 3, viewport: { width: 640, height: 600 }, initialWorld: pooWorld });
  const momPoo = createSimulation({ manifest: manifestRaw, characterId: 'mom', seed: 3, viewport: { width: 640, height: 600 }, initialWorld: pooWorld });
  const anchorX = basePoo.getState().character.anchorX;
  stepSeconds(basePoo, 0.9);
  stepSeconds(dadPoo, 0.9);
  stepSeconds(momPoo, 0.9);
  const baseDrift = anchorX - basePoo.getState().character.screenX;
  const dadDrift = anchorX - dadPoo.getState().character.screenX;
  assert.ok(dadDrift < baseDrift * 0.45, `Dad poo drift (${dadDrift.toFixed(1)}) should be ~35% of baseline (${baseDrift.toFixed(1)})`);

  // Mom (Swift Glide): recovers rightward faster than baseline after Poo slip
  const baseAfterSlip = basePoo.getState().character.screenX;
  const momAfterSlip = momPoo.getState().character.screenX;
  stepSeconds(basePoo, 1.0);
  stepSeconds(momPoo, 1.0);
  const baseRecovered = basePoo.getState().character.screenX - baseAfterSlip;
  const momRecovered = momPoo.getState().character.screenX - momAfterSlip;
  assert.ok(momRecovered > baseRecovered * 1.4, `Mom should recover faster (${momRecovered.toFixed(1)}) than baseline (${baseRecovered.toFixed(1)})`);

  // Onte V (Star Magnet): pulls overhead star missed by baseline
  const magWorld = {
    ...flatWorld,
    stars: [{ id: 'sm', x: 340, y: 315, tier: 'green' }],
  };
  const baseNoMag = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 4, viewport: { width: 640, height: 600 }, initialWorld: magWorld });
  const onteMag = createSimulation({ manifest: manifestRaw, characterId: 'onte-v', seed: 4, viewport: { width: 640, height: 600 }, initialWorld: magWorld });
  stepSeconds(baseNoMag, 1.3);
  stepSeconds(onteMag, 1.3);
  assert.equal(baseNoMag.getState().bonusScore, 0);
  assert.equal(onteMag.getState().bonusScore, 125);

  // Violet, Autumn, and Bella all perform triple-hop (2 mid-air hops, rejecting a 3rd)
  for (const id of ['bella', 'violet', 'autumn']) {
    const sim = createSimulation({ manifest: manifestRaw, characterId: id, seed: 5, initialWorld: flatWorld });
    sim.pressInput();
    sim.releaseInput();
    assert.ok(sim.step(1 / 60).events.some((e) => e.type === 'jump'), `${id} ground jump`);
    sim.pressInput();
    sim.releaseInput();
    assert.ok(sim.step(1 / 60).events.some((e) => e.type === 'air-hop' && e.hop === 1), `${id} air hop 1`);
    sim.pressInput();
    sim.releaseInput();
    assert.ok(sim.step(1 / 60).events.some((e) => e.type === 'air-hop' && e.hop === 2), `${id} air hop 2`);
    sim.pressInput();
    sim.releaseInput();
    assert.ok(!sim.step(1 / 60).events.some((e) => e.type === 'air-hop' || e.type === 'jump'), `${id} rejects 3rd air hop`);
  }
});

test('Opening Stars sit above passive walking height so players must jump or use Springs', () => {
  const sim = createSimulation({ manifest: makeBaselineManifest(), characterId: 'baseline', seed: 42 });
  const openingStars = sim.getState().stars.filter((s) => s.x < 520);
  assert.ok(openingStars.length >= 2, 'opening runway should include starter stars');
  for (const st of openingStars) {
    assert.ok(st.y <= 355, `Expected starter star y (${st.y}) <= 355 (above passive walking height)`);
  }
});

test('Value-tiered Stars, jumping Rainbow Star triggers instant Boost Dash onto guaranteed safe platform', () => {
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
        { id: 'rb1', x: 455, y: 440, baseX: 455, baseY: 440, tier: 'rainbow', phase: 0 },
      ],
    },
  });

  const rb0 = sim.getState().stars.find((s) => s.id === 'rb1');
  const rb0X = rb0.x;
  const rb0Y = rb0.y;
  stepSeconds(sim, 0.3);
  const rb1 = sim.getState().stars.find((s) => s.id === 'rb1');
  assert.ok(rb1.y < rb0Y - 20 || Math.abs(rb1.x - rb0X) > 5, 'Rainbow Star should hop and sway dynamically');

  let sawDash = false;
  let sawDashEnd = false;
  for (let i = 0; i < 360; i++) {
    const { events } = sim.step(1 / 60);
    if (events.some((e) => e.type === 'boost-dash')) sawDash = true;
    if (events.some((e) => e.type === 'boost-end')) {
      sawDashEnd = true;
      break;
    }
  }
  assert.ok(sawDash, 'Rainbow Star should trigger instant Boost Dash');
  assert.ok(sawDashEnd, 'Boost Dash should complete cleanly');

  stepSeconds(sim, 0.45);
  const stAfter = sim.getState();
  assert.equal(stAfter.status, 'playing');
  assert.equal(stAfter.character.grounded, true);
});

test('Packed sketch_hop.html is self-contained with all 12 base64 sprites and valid inline module syntax', () => {
  const htmlPath = new URL('../../sketch_hop.html', import.meta.url);
  assert.ok(fs.existsSync(htmlPath), 'sketch_hop.html must exist at repo root');
  const html = fs.readFileSync(htmlPath, 'utf8');

  assert.equal(/src=["']sketch_hop\//i.test(html), false, 'packed HTML must not reference external sketch_hop/ assets');
  assert.ok(html.includes('window.__SKETCH_HOP_MANIFEST__'), 'packed HTML must inline character manifest');
  for (const id of ALL_IDS) {
    assert.ok(html.includes(`"id":"${id}"`), `packed manifest must include character ${id}`);
  }
  const pngMatches = html.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g) || [];
  assert.equal(pngMatches.length, 12, 'packed HTML must inline all 12 family character sticker PNGs as base64');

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
