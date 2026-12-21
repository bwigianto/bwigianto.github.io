const VALID_AIR_ACTIONS = new Set(['glide', 'double-hop']);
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
  if (!data.palette || typeof data.palette !== 'object' || Object.keys(data.palette).length === 0) {
    throw new Error('Manifest must define a non-empty palette object');
  }
  for (const [key, entry] of Object.entries(data.palette)) {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Palette entry "${key}" must be an object`);
    }
    if (typeof entry.label !== 'string' || entry.label.trim() === '') {
      throw new Error(`Palette entry "${key}" must have a non-empty label`);
    }
    if (typeof entry.hex !== 'string' || !HEX_COLOR_RE.test(entry.hex)) {
      throw new Error(`Palette entry "${key}" must have a valid #rrggbb hex color`);
    }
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
    if (typeof ch.signatureColor !== 'string' || !(ch.signatureColor in data.palette)) {
      throw new Error(
        `Character "${ch.id}" has unknown signatureColor "${ch.signatureColor}"`
      );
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
        `Character "${ch.id}" has invalid airAction "${trait.airAction}" (expected "glide" or "double-hop")`
      );
    }
    assertPositiveFinite(trait.jumpMultiplier, 'jumpMultiplier');
    assertPositiveFinite(trait.gravityMultiplier, 'gravityMultiplier');
    assertPositiveFinite(trait.glideGravityMultiplier, 'glideGravityMultiplier');
    assertPositiveFinite(trait.speedMultiplier, 'speedMultiplier');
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
