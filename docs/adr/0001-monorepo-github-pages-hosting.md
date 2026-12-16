# Monorepo hosting for Decider on GitHub Pages

`bwigianto.github.io` previously hosted only static standalone HTML games deployed via legacy `master`-branch GitHub Pages. We chose to incorporate the Decider Vite + React + TypeScript app under `apps/decider/` inside `bwigianto.github.io` and switch GitHub Pages to a GitHub Actions workflow that builds Decider (with `base: '/decider/'`) and stages it alongside the root static HTML files. This keeps the entire MindArcade + Decider site in one repository with a single automated test-and-deploy pipeline and avoids committing minified build artifacts.

## Considered Options

- **Separate `bwigianto/decider` project Pages repository**: GitHub automatically serves project repos at `/<repo>/`, keeping repos decoupled, but splits maintenance, navigation changes, and deployments across two repositories.
- **Legacy `master` branch deploy with committed `/decider/` build output**: Requires no Pages workflow change, but pollutes git history with minified JS/CSS bundles and risks stale builds if someone forgets to rebuild before pushing.

## Consequences

- Pushing to `master` now builds and deploys via `.github/workflows/deploy-pages.yml` instead of serving raw `master` files.
- Any new root static assets must be included in the workflow's `_site/` staging step.
