const VALID_AIR_ACTIONS = new Set(['glide', 'double-hop', 'triple-hop']);
const REQUIRED_TIERS = ['red', 'blue', 'green', 'rainbow'];
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function assertPositiveFinite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid trait multiplier "${label}": expected positive finite number`);
  }
}

export function validateManifest(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Manifest must be a JSON object');
  }
  if (!data.starTiers || typeof data.starTiers !== 'object') {
    throw new Error('Manifest must define a starTiers object');
  }
  for (const tierKey of REQUIRED_TIERS) {
    const tier = data.starTiers[tierKey];
    if (!tier || typeof tier !== 'object') {
      throw new Error(`Missing required starTier "${tierKey}"`);
    }
    if (typeof tier.label !== 'string' || tier.label.trim() === '') {
      throw new Error(`starTier "${tierKey}" must have a non-empty label`);
    }
    if (typeof tier.hex !== 'string' || !HEX_COLOR_RE.test(tier.hex)) {
      throw new Error(`starTier "${tierKey}" must have a valid #rrggbb hex color`);
    }
    assertPositiveFinite(tier.points, `starTiers.${tierKey}.points`);
    assertPositiveFinite(tier.boost, `starTiers.${tierKey}.boost`);
  }

  if (!Array.isArray(data.characters) || data.characters.length === 0) {
    throw new Error('Manifest must define a non-empty characters array');
  }

  const seenIds = new Set();
  for (const ch of data.characters) {
    if (!ch || typeof ch !== 'object') {
      throw new Error('Each character entry must be an object');
    }
    if (typeof ch.id !== 'string' || ch.id.trim() === '') {
      throw new Error('Each character must have a non-empty id');
    }
    if (seenIds.has(ch.id)) {
      throw new Error(`Duplicate character id: "${ch.id}"`);
    }
    seenIds.add(ch.id);

    if (typeof ch.name !== 'string' || ch.name.trim() === '') {
      throw new Error(`Character "${ch.id}" must have a non-empty name`);
    }
    if (typeof ch.sprite !== 'string' || ch.sprite.trim() === '') {
      throw new Error(`Character "${ch.id}" must have a sprite path`);
    }
    if (typeof ch.accentColor !== 'string' || !HEX_COLOR_RE.test(ch.accentColor)) {
      throw new Error(`Character "${ch.id}" must have a valid #rrggbb accentColor`);
    }

    const trait = ch.trait;
    if (!trait || typeof trait !== 'object') {
      throw new Error(`Character "${ch.id}" must define a trait object`);
    }
    if (typeof trait.name !== 'string' || trait.name.trim() === '') {
      throw new Error(`Character "${ch.id}" trait must have a name`);
    }
    if (!VALID_AIR_ACTIONS.has(trait.airAction)) {
      throw new Error(
        `Character "${ch.id}" has invalid airAction "${trait.airAction}" (expected "glide", "double-hop", or "triple-hop")`
      );
    }
    assertPositiveFinite(trait.jumpMultiplier, 'jumpMultiplier');
    assertPositiveFinite(trait.gravityMultiplier, 'gravityMultiplier');
    assertPositiveFinite(trait.glideGravityMultiplier, 'glideGravityMultiplier');
    assertPositiveFinite(trait.speedMultiplier, 'speedMultiplier');

    if (trait.magnetRadius !== undefined) {
      if (typeof trait.magnetRadius !== 'number' || !Number.isFinite(trait.magnetRadius) || trait.magnetRadius < 0) {
        throw new Error(`Invalid trait field "magnetRadius" on "${ch.id}": expected non-negative number`);
      }
    }
    if (trait.pooResistance !== undefined) {
      if (
        typeof trait.pooResistance !== 'number' ||
        !Number.isFinite(trait.pooResistance) ||
        trait.pooResistance <= 0 ||
        trait.pooResistance > 1
      ) {
        throw new Error(`Invalid trait field "pooResistance" on "${ch.id}": expected number in (0, 1]`);
      }
    }
    if (trait.boostSegments !== undefined) {
      if (!Number.isInteger(trait.boostSegments) || trait.boostSegments < 1) {
        throw new Error(`Invalid trait field "boostSegments" on "${ch.id}": expected integer >= 1`);
      }
    }
    for (const optKey of [
      'springMultiplier',
      'boostDurationMultiplier',
      'starScoreMultiplier',
      'recoveryMultiplier',
    ]) {
      if (trait[optKey] !== undefined) {
        assertPositiveFinite(trait[optKey], optKey);
      }
    }
  }

  return data;
}

export async function loadManifest(url = 'sketch_hop/manifest.json') {
  if (globalThis.__SKETCH_HOP_MANIFEST__) {
    return validateManifest(structuredClone(globalThis.__SKETCH_HOP_MANIFEST__));
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load character manifest (${res.status})`);
  }
  const json = await res.json();
  return validateManifest(json);
}
