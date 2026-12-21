#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest } from '../sketch_hop/js/manifest.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = path.join(ROOT_DIR, 'sketch_hop', 'manifest.json');
const TEMPLATE_PATH = path.join(ROOT_DIR, 'sketch_hop', 'template.html');
const JS_DIR = path.join(ROOT_DIR, 'sketch_hop', 'js');
const OUTPUT_PATH = path.join(ROOT_DIR, 'sketch_hop.html');

const MODULE_ORDER = [
  './manifest.mjs',
  './simulation.mjs',
  './storage.mjs',
  './audio.mjs',
  './renderer.mjs',
  './main.mjs',
];

function transformModule(relPath, source) {
  const exports = [];

  let transformed = source.replace(
    /^\s*import\s*\{([^}]+)\}\s*from\s*['"](\.\/[^'"]+)['"]\s*;?\s*$/gm,
    (_m, names, dep) => `const {${names}} = __modules['${dep}'];`
  );

  transformed = transformed.replace(
    /^export\s+async\s+function\s+([A-Za-z0-9_$]+)/gm,
    (_m, name) => {
      exports.push(name);
      return `async function ${name}`;
    }
  );

  transformed = transformed.replace(
    /^export\s+function\s+([A-Za-z0-9_$]+)/gm,
    (_m, name) => {
      exports.push(name);
      return `function ${name}`;
    }
  );

  transformed = transformed.replace(
    /^export\s+const\s+([A-Za-z0-9_$]+)/gm,
    (_m, name) => {
      exports.push(name);
      return `const ${name}`;
    }
  );

  if (/^export\s/m.test(transformed)) {
    throw new Error(`Unsupported export syntax left in ${relPath}`);
  }
  if (/^\s*import\s/m.test(transformed)) {
    throw new Error(`Unsupported import syntax left in ${relPath}`);
  }

  if (exports.length > 0) {
    return `__modules['${relPath}'] = (() => {\n${transformed}\nreturn { ${exports.join(', ')} };\n})();`;
  }
  return `(() => {\n${transformed}\n})();`;
}

function escapeInlineScript(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function build() {
  const manifest = validateManifest(JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')));
  const inlinedManifest = structuredClone(manifest);

  for (const ch of inlinedManifest.characters) {
    if (!ch.sprite.startsWith('data:')) {
      const spritePath = path.join(ROOT_DIR, ch.sprite);
      const pngBytes = fs.readFileSync(spritePath);
      ch.sprite = `data:image/png;base64,${pngBytes.toString('base64')}`;
    }
  }

  const bundles = MODULE_ORDER.map((relPath) => {
    const filePath = path.join(JS_DIR, relPath.slice(2));
    const source = fs.readFileSync(filePath, 'utf8');
    return transformModule(relPath, source);
  });

  const inlineScript = escapeInlineScript(
    [
      `window.__SKETCH_HOP_MANIFEST__ = ${JSON.stringify(inlinedManifest)};`,
      `const __modules = {};`,
      ...bundles,
    ].join('\n\n')
  );

  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  const scriptTag = '<script type="module" src="sketch_hop/js/main.mjs"></script>';
  if (!template.includes(scriptTag)) {
    throw new Error(`Expected placeholder script tag not found in ${TEMPLATE_PATH}`);
  }

  const output = template.replace(
    scriptTag,
    () => `<script type="module">\n${inlineScript}\n</script>`
  );

  fs.writeFileSync(OUTPUT_PATH, output, 'utf8');
  const kb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`Packed self-contained ${OUTPUT_PATH} (${kb} KB)`);
}

build();
