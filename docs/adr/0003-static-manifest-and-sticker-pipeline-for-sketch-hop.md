# Modular `sketch_hop/` source packed into self-contained `sketch_hop.html`

MindArcade currently hosts standalone single-file HTML games at the repository root (deployed via `cp *.html _site/` in `.github/workflows/deploy-pages.yml`) and a Vite + React + TypeScript application under `apps/decider/` (see ADR-0001). For **Sketch-Hop Runner**, we keep the clean modular ES-module source, declarative `manifest.json`, and PNG stickers under `sketch_hop/` (generated offline via `scripts/extract-sketch-sticker.mjs`), and run a zero-dependency packer script (`scripts/build-sketch-hop-html.mjs`) that emits a self-contained root `sketch_hop.html` with inlined base64 sprites and IIFE-scoped modules. This keeps adding a new kid-drawn **Character** simple and diff-friendly, preserves pure headless ES-module testing via `node --test`, works offline even over `file://`, and deploys automatically through the existing GitHub Pages workflow with zero workflow edits.

## Considered Options

- **Serving `/sketch_hop/` directly via a `.github/workflows/deploy-pages.yml` edit**: Avoids packing `sketch_hop.html`, but requires modifying the GitHub Actions workflow (`workflow` PAT scope) to copy `/sketch_hop/` into `_site/` and requires an HTTP server for local viewing.
- **Full Vite + React sub-app under `apps/sketch-hop/` (matching Decider)**: Provides TypeScript bundling, but adds unnecessary framework and build overhead for a 60fps Canvas arcade game and complicates casual drop-in editing of the character manifest and image assets.
- **In-browser camera background removal at runtime**: Lets players snap drawings live, but adds fragile lighting-dependent threshold tuning on mobile devices and local storage quota pressure compared to deterministic offline extraction.

## Consequences

- After modifying files in `sketch_hop/` (`template.html`, `manifest.json`, `characters/*.png`, or `js/*.mjs`), re-run `node scripts/build-sketch-hop-html.mjs` to regenerate root `sketch_hop.html`.
- `.github/workflows/deploy-pages.yml` stays completely unchanged and continues deploying all root `*.html` files (including `sketch_hop.html`).
