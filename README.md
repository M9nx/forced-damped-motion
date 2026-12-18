# Forced Damped Motion Lab

Provisional model, not a calibrated apparatus. The motor moves the spring support, damping is `-b*v` against stationary water, and there is no `b*q'` term. Illustrative constants (`m = 0.010 kg`, `k = 10 N/m`, `b = 0.04 kg/s`, `Y = 0.005 m`) are not lab measurements. Geometry flags use a provisional equilibrium length of `0.20 m` and a full-submersion band of `|x| <= 0.05 m`. They do not push the mass back. Read `docs/physics.md` before treating any number on screen as a lab result.

`file://` is not a supported launch. The app loads ES modules and a module worker, which browsers will not run from a filesystem URL. Use the dev server or another local HTTP server.

## Commands

Node 22 or newer is required. This workspace was scaffolded on Node 26. pnpm is enabled with Corepack (it is not assumed to be on `PATH` already):

```sh
corepack enable
corepack prepare pnpm@9.15.4 --activate
pnpm install
pnpm test
pnpm typecheck
pnpm dev
pnpm build
```

If `corepack enable` cannot write shims under `/usr/bin`, install them into a user directory and put that directory on `PATH`:

```sh
mkdir -p "$HOME/.local/bin"
corepack enable --install-directory "$HOME/.local/bin"
export PATH="$HOME/.local/bin:$PATH"
corepack prepare pnpm@9.15.4 --activate
```

`pnpm dev` prints an `http://` URL. Open that. Do not open `apps/web/index.html` or `apps/web/dist/index.html` via `file://`.

`pnpm test` runs Vitest in `packages/contracts`, `packages/engine`, and `apps/web`. `pnpm typecheck` runs `tsc --noEmit` in each workspace. TypeScript is pinned to 5.9.3.

## Layout

- `docs/` — license inventory, physics, protocol, architecture, verification, checklist
- `packages/contracts` — protocol types, Zod envelopes, `SimulationTransport`
- `packages/engine` — RK4, forced-damped experiment, `createSession`
- `apps/web` — React, the worker adapter, and one SVG mass

Phase 3 adds uPlot charts, a manual reading table, CSV export, and an offline frequency sweep. No server, IndexedDB, or PWA yet. See `docs/checklist.md`.

## Deployment (GitHub Pages)

Every push to `main` runs `.github/workflows/deploy-pages.yml`: install, typecheck, test, build, then publish `apps/web/dist` to GitHub Pages. A failing test stops the deploy. It can also be started by hand from the Actions tab (Run workflow).

The site is served at <https://m9nx.me/forced-damped-motion/> (the account's custom Pages domain; GitHub redirects the `m9nx.github.io` address there). Handbook pages have their own links, for example `…/forced-damped-motion/#/docs/benchmarks`.

The build uses relative asset paths (`base: "./"` in `apps/web/vite.config.ts`) and hash routing, so it works under the repository sub-path, at a custom domain, or from any static HTTP server without rewrites. One-time setting: repository Settings → Pages → Source: **GitHub Actions**.
