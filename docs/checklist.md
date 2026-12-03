# Phase checklist

Estimates in the specification are not commitments. This checklist is the scope fence for the current tree.

## Phase 0 — decisions recorded before application code

- [x] License inventory in `docs/licenses.md`. No PhET and no myPhysicsLab source copied.
- [x] Support-driven model locked in `docs/physics.md`. Damper force `-b*v`. No `b*q'` term.
- [x] SI units, `10 g` and `50 Hz` conversions, and the no-clamp rule.
- [x] `dt` heuristic and the `dt < 1e-6` rejection.
- [x] Frequency, mass/`k`/`b`, stroke ramp, motor-stop, pause, reset, and playback policies.
- [x] Provisional geometry flags. They do not push the mass.
- [x] Hidden tab sends `sim.pause`. Documented as a page behavior.
- [x] `f = 0` reports offset and settled separately from oscillation amplitude.
- [x] Protocol envelopes, error codes, and the adapter-local `host.advance` tick.
- [x] Verification bar for the numerical tests and the browser check.
- [ ] Real apparatus confirmation (stroke, RPM vs Hz, mass, `k`, `b`, ruler). Still unresolved. The model stays provisional.

## Phase 1 — workspace and solver

- [x] pnpm workspace via Corepack. `packageManager` set to pnpm 9.15.4. TypeScript 5.9.3.
- [x] `packages/contracts`, `packages/engine`, and `apps/web`. No `apps/server`.
- [x] Original RK4 and forced-damped experiment.
- [x] `createSession(emit)` with no clock and no DOM.
- [x] Engine tests in `docs/verification.md` passing.
- [x] Zod rejection of invalid envelopes.

## Phase 2 — worker and one mass

- [x] `SimulationTransport` plus a thin worker over `createSession`.
- [x] Fake `MessagePort` round-trip of one `init` and one snapshot.
- [x] One original SVG mass positioned from interpolated snapshots.
- [x] Frequency field, 10 g attach, start, pause, reset, one Measure action.
- [x] React does not integrate the ODE. No CSS motion and no closed-form motion.
- [x] Browser check: motion follows worker snapshots, pause freezes simulation time.

## Phase 3 — measurements and charts

- [x] Time series of `x` and `q` from the solver sample buffer (`samples.batch`).
- [x] Manual rows that can be added, edited, and deleted, including when not settled.
- [x] Amplitude–frequency plot with separate simulated, manual, and theoretical styles.
- [x] CSV with units, configuration, source, and settled flag.
- [x] Offline sweep (1–10 Hz UI preset) that does not invent manual points.
- [x] uPlot 1.6.32 for charts.

## Phase 4 — acceptance and deployment (not this slice)

- [ ] Playwright on desktop and a narrow viewport.
- [ ] Keyboard pass beyond native inputs.
- [ ] Static build served over HTTP, including an airplane-mode check.
- [ ] Document the hosting choice. Do not claim `file://` works.

## Remote host (after the static slice)

- [ ] Fastify and WebSocket adapter calling `createSession`.
- [ ] Heartbeat, reconnect with a full snapshot or an explicit restart, idempotent command ids, session isolation, bounded session count, idle TTL.
- [ ] Same command list and step count agree with the local session.
- [ ] Malformed sockets rejected. No unauthenticated access to a private session.

## Always

- [ ] Do not claim the apparatus is calibrated.
- [ ] Do not copy PhET branding or myPhysicsLab sources.
- [ ] Keep analytical amplitude out of the renderer.
