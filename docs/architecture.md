# Architecture

This slice proves a transport-independent solver, a worker adapter, and one SVG mass driven by solver snapshots. It does not prove calibration, a resonance chart, or a remote session.

```mermaid
flowchart LR
  ui[React controls and SVG mass]
  transport[SimulationTransport]
  worker[Web Worker adapter]
  session[Session scheduler]
  experiment[ForcedDampedExperiment]
  rk4[RK4]
  ui -->|commands| transport
  transport -->|postMessage| worker
  worker --> session
  session --> experiment
  experiment --> rk4
  session -->|snapshots and acks| worker
  worker --> transport
  transport --> ui
```

React never integrates the ODE. It does not evaluate `A cos(omega t)` to place the mass. The main thread keeps the latest two snapshots in a ref and sets the mass position from `requestAnimationFrame` by interpolating `massPositionM` between those snapshots. The interpolation factor is clamped to `[0, 1]`, so the picture never runs ahead of the latest snapshot. Zustand stores frequency drafts, connection and run status, the last error, and the last measurement. It does not store a 60 Hz position stream.

A hidden tab is a page concern. On `visibilitychange`, when the document is hidden, the page sends `sim.pause`. It does not send `sim.start` when the document becomes visible again. The engine has no document object and no wall clock.

## Repository

```
docs/licenses.md
docs/architecture.md
docs/physics.md
docs/protocol.md
docs/verification.md
docs/checklist.md
packages/contracts     types, Zod envelopes, SimulationTransport interface
packages/engine        units, RK4, analysis, experiment, session, Vitest
apps/web               Vite + React, LocalWorkerTransport, worker, SVG mass
```

There is no `apps/server` in this slice. A future WebSocket host must call the same `createSession(emit)` the worker calls. It must not grow a second solver.

`packages/engine` depends on contract types and may call the contract parser. It does not depend on React, Vite, Zustand, or the DOM. Inside `packages/engine` there is no `Date`, no `postMessage`, no `fetch`, no `WebSocket`, and no browser global. Host time enters only as the number argument to `session.advance(hostDtSeconds)`.

`packages/contracts` has no React and no engine dependency.

## Engine surface

`ForcedDampedExperiment`:

- `initialize(config, initial?)`
- `applyCommand(command)`
- `step(dt)`
- `snapshot()`
- `reset()`
- `dispose()`
- `measure()` for the sample-based measurement

`initialize` without `initial` starts at `x = v = theta = t = 0`. The optional initial state exists so tests can place a displaced mass. The protocol `init` command does not expose it. Every student-facing run starts from rest.

`createSession(emit)` returns:

- `handle(command)` — parse, rate-limit, apply, emit `ack` or `error`
- `advance(hostDtSeconds)` — refill rate tokens from the supplied host interval, then integrate if the simulation is running
- `dispose()`

The session owns the command order, the fixed step, the sub-step accumulator, the 0.25 s catch-up cap, the 60 Hz snapshot cadence, the monotonic sequence number, `runId`, and `configRevision`. Excess host time beyond the cap is discarded. The fractional step below `dt` is kept until the next running advance, and cleared on reset. Snapshot period is `1/60` s of simulation time. A command that changes observable state emits one snapshot even while paused. Later paused `advance` calls do not emit further snapshots and do not move `t`.

`runId` values are deterministic (`run-1`, `run-2`, …). They are not random UUIDs. `configRevision` starts at 1 after a successful init and increments when `m`, `k`, `b`, `Y`, or `f` changes.

Command rate limit: a bucket of 32 tokens, refilled from host time at 32 tokens per second, never above 32. The session starts with 32 tokens so a short scripted list applies with no advance. A command that arrives with an empty bucket produces `error` code `rate_limited` and does not change state. It is not queued for later. Duplicate `commandId` values with the same body replay the original ack or error and do not apply twice. A reused id with a different body is `duplicate_command_id` and does not apply.

Local snapshot rate is 60 Hz of simulation time. A remote host, when it exists, should use the same session and may thin outgoing snapshots to 30 Hz at the socket. That thinning is not part of this slice.

The main thread posts `{ "type": "host.advance", "dtSeconds": number }` about 60 times a second. The interval is the elapsed host time since the previous tick, capped at 0.1 s. That message is adapter-local. It is not a protocol command and is not delivered to React subscribers. While the document is hidden, the page sends `sim.pause`, so later ticks do not advance simulation time.

## Web scene

The view scale is fixed at 3000 CSS pixels per metre, positive `x` downward, equilibrium at a fixed SVG y. The scale is not a calibrated ruler and is not adjusted to fit the amplitude. The mass coordinate is written onto the SVG element from the latest snapshots. Animation frames interpolate between the last two when the display produces frames. Each new snapshot also writes the position immediately, so a delayed frame cannot leave the picture on a closed-form curve. CSS does not animate or transition it.

The spring polyline is redrawn between `anchorM` and `massPositionM` from the same interpolated snapshot. It is not a second dynamical system. The water band is the provisional `|x| <= 0.05` m window drawn at the same scale. Flags are displayed. They do not move the mass.

Controls in this slice: frequency field in hertz, one **Attach 10 g** action, start, pause, reset, and one **Measure** action. Attach converts 10 g with the shared unit helper and sends `mass.attach`. The page initial command uses the illustrative `m`, `k`, `b`, and `Y`, with frequency 5 Hz so the first run is an oscillation rather than the `f = 0` offset. `f = 0` remains valid if the student enters it.

## Explicitly deferred

These stay out of the install set and out of the UI until this slice's tests pass and a later phase picks them up:

- Phase 3: time-series chart, manual table, CSV, frequency sweep, theoretical curve overlay
- Phase 4: Playwright, responsive pass, deployment
- Remote WebSocket, heartbeat, reconnect, session isolation, idle TTL
- `apps/server`, Fastify
- uPlot, Konva, IndexedDB, service worker / PWA

`mass.detach` and `ruler.move` are recognized by the schema and reply `not_implemented`. `sweep.start` / `sweep.cancel` run an offline solver sweep on throwaway experiments. `samples.batch` carries downsampled `x` and `q` for charts. Manual readings live in the UI store and CSV export; they are never invented by the sweep.

Opening the built files with `file://` is not a supported launch. Vite's module worker needs an HTTP origin. Use the dev server or a static file server.
