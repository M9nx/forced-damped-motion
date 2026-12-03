# Verification

This slice is verified by unit tests and by one browser session against the Vite dev server. It is not a calibration report.

## Commands

From the repository root, after `pnpm install`:

```sh
pnpm test
pnpm typecheck
pnpm dev
```

`pnpm dev` serves the web app over HTTP. Loading the built or source modules with `file://` is not a supported launch. `pnpm build` produces a static bundle that still needs an HTTP server.

## Engine tests

Vitest in `packages/engine` must pass before the scene is treated as evidence of motion.

| Check | Expected result |
| --- | --- |
| Unit conversion | `10 g -> 0.01 kg`, `50 Hz -> 100*pi` rad/s |
| No silent clamp | `50` Hz and `10` g are accepted unchanged. Values outside the configured range throw or become `error` and do not modify a nearby in-range value |
| Free undamped energy | `b = 0`, `Y = 0`, displaced mass: relative drift of `½mv² + ½kx²` below `1e-6` across 20 natural periods |
| Damped energy | `b > 0`, `Y = 0`: mechanical energy is strictly lower after two natural periods |
| No damper-to-support term | At `v = 0`, `x = 0`, `theta = pi/2`, acceleration is `0`. A `b*q'` model would not be |
| Steady amplitude | After `5/(zeta*omega0)` and three cycles within 1%, simulated amplitude within 1% of `A` below `fr`, near `fr`, and above `fr` |
| Step convergence | Halving `dt` reduces the maximum absolute error against the closed-form transient solution |
| 50 Hz samples | Amplitude taken from solver samples agrees with `A` within 1%. Snapshots stay near 60 Hz and are far fewer than the solver steps. Keeping only every other snapshot drops the half peak-to-peak by more than 5%, so the reading is not taken from the display frames |
| No false peak | `zeta >= 1/sqrt(2)` reports no positive-frequency peak |
| Undamped resonance | Amplitude grows, `settled` is false, no NaN or Infinity |
| Geometry | `\|x\| > 0.05` clears `immersionValid`. `x - q < -0.20` clears `geometryValid`. One step does not snap the mass to the boundary |
| Frequency edit | `theta` and `x` are unchanged at the instant of the edit, `runId` is unchanged, `x` is not replaced by the new analytical amplitude |
| Pause | After `sim.pause`, a large `advance` leaves `t` bitwise unchanged |
| Reset | Two resets from the same configuration produce the same samples |
| Session list | The same command and `advance` list on two sessions emits the same events |

The steady-amplitude and 50 Hz checks call the analytical formula only inside the test. The renderer does not.

## Contract tests

Invalid envelopes fail Zod: wrong `protocolVersion`, missing `commandId`, NaN frequency, unknown command name, and a non-object body.

## Web adapter test

A Node `MessageChannel` stands in for the worker port. One `init` travels across the port, one `host.advance` runs, and the page side receives a `state.snapshot` whose `massPositionM` is the session state. The test does not open a browser.

## Browser check

With `pnpm dev` running:

1. The page loads from the dev-server origin, with the provisional-model warning visible.
2. Start. The mass coordinate changes. The coordinate matches interpolated snapshot metres, and the snapshot counter increases.
3. Pause. Snapshot simulation time stays constant across a few hundred milliseconds of wall time, and the mass coordinate stays constant.
4. The mass element has no CSS animation and no CSS transition on its position.
5. Early motion is not the steady-state cosine. At a small `t`, `x` still disagrees with `A cos(omega t - phi)` evaluated as if the transient were absent, while it agrees with the snapshot value.

Reset and Measure must be operable. Measure shows a simulated reading with an explicit settled flag and does not say the apparatus is calibrated.

Phase 3 adds:

- `samples.batch` time series of `x` and `q` on a uPlot chart after Start.
- Manual table add/edit/delete and CSV export with units, config, source, and settled.
- Amplitude–frequency chart with distinct simulated, manual, and theoretical styles for one config group.
- Offline sweep emits simulated points only. Manual rows are never auto-created.

## Source scan

An engine test reads `packages/engine/src` and fails if a source file references `Date`, `postMessage`, `fetch`, `WebSocket`, `document`, `window`, `localStorage`, `indexedDB`, `performance`, or `Math.random`.

## Outside this verification

Charts, CSV, sweeps, manual tables, Playwright, mobile layout, offline cache, and a second process over WebSocket are not run. Agreement with the analytical `A` is a check of the provisional equation against its own closed form. It is not agreement with a physical apparatus.
