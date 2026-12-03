# Forced Damped Motion Lab — Cursor implementation specification
Research snapshot: 2026-12-03. This is an architecture and implementation brief, not a completed application.

## 1. Goal and constraints
Create an original, interactive 2D virtual laboratory with a motor, string, vertical spring, interchangeable mass, water tank and calibrated ruler. The student sets a frequency, observes the transient response, waits for steady state, records amplitude, repeats, and plots amplitude versus frequency. Allow manual experimental readings (including 10 g and 50 Hz), live simulated readings, optional automated sweeps, and CSV export. No backend or internet connection is necessary for local execution once assets are available; optional server-authoritative mode must use the same engine and protocol. Do not copy the entire PhET application or assume its apparatus is this apparatus.

## 2. Architecture decision
Use a TypeScript pnpm workspace, React + Vite, SVG for the initial apparatus (React Konva optional if scenes become more complex), Zustand for low-rate UI state, uPlot for time series and an XY resonance curve, Zod for validation, Vitest and Playwright. Use a pure deterministic 1D ODE engine with no DOM, network, UI or wall-clock dependencies. Use a dedicated Web Worker as default runtime. Add a Node.js Fastify + @fastify/websocket host only after local acceptance tests. React never solves the ODE. Render via requestAnimationFrame with a snapshot buffer; do not put every physics sample in React state. IndexedDB is optional for saved experiments; no cloud database in MVP.

```
UI controls + object interaction
  -> command adapter -> SimulationTransport (local worker / remote WebSocket)
  -> runtime scheduler -> experiment model -> numerical engine
  <- typed events (snapshot, measurement, status, error, ack)
  -> scene renderer / measurement table / graphs
```

Suggested tree:
```
apps/web/src/{features/lab,scene,controls,charts,storage,workers}
apps/server/src/{routes,sessions,transport}   # optional later
packages/contracts/src/{commands,events,schemas,transport}
packages/engine/src/{integrators,clock,units,measurements,experiments}
packages/engine/src/experiments/forced-damped/{model,driver,config,analysis}
packages/engine/test/
docs/{physics,architecture,protocol,verification,licenses}.md
```
Keep framework-specific dependencies out of packages/engine. Experiment plugin contract: initialize(config), applyCommand(command), step(dt), snapshot(), reset(), dispose (if needed). Prefer small typed models over generic ECS or per-object network connections.

## 3. Physics: verify physical coupling before declaring the result accurate
Use SI units internally: kg, m, s, N, Hz; convert user-facing g, cm, mm at boundaries. x is displacement downwards from the static submerged equilibrium. A constant gravitational/buoyancy offset cancels from the linearized equation while the mass remains fully submerged. Water is stationary and damping is initially viscous, F_d=-b*v. String is massless/inextensible, always taut in the ideal model; flag invalid slack/geometry rather than silently implying this is a real constraint solver. Do not simulate CFD.

Default provisional model (motor moves spring support; damping relative to stationary water):
```
q = Y*cos(theta)
q' = -Y*omega*sin(theta)
theta' = 2*pi*f
x' = v
v' = (k*(q-x)-b*v)/m
```
Use q as prescribed spring anchor displacement and draw it from the same state. The steady-state amplitude for absolute mass displacement is k*Y/sqrt((k-m*omega^2)^2+(b*omega)^2). Do NOT add b*q' to the force unless the damper is attached to the moving support. If motor instead applies a known sinusoidal force, use v'=(F0*cos(theta)-k*x-b*v)/m and numerator F0. If actual spring and damper both move with the support, derive that transfer function separately; do not use the same formula. If a real motor has non-sinusoidal linkage or frequency-dependent stroke/force, use calibration data or a configurable driver.

Natural frequency f0=sqrt(k/m)/(2*pi); damping ratio zeta=b/(2*sqrt(k*m)); finite positive-frequency amplitude peak fr=sqrt(k/m-b^2/(2*m^2))/(2*pi) when zeta<1/sqrt(2), for the two constant-numerator models above. For zero damping and exact resonance there is no finite steady amplitude; simulation should continue with growing amplitude, not return Infinity as a measurement. For high damping report no positive-frequency resonance peak. Amplitude is half peak-to-peak, not full peak-to-peak. Separate instantaneous displacement, numerical measured amplitude, manual reading and analytical prediction.

Illustrative defaults (not measured data): m=0.010 kg, k=10 N/m, b=0.04 kg/s, Y=0.005 m. f0=5.0329 Hz; fr approximately 5.0128 Hz. Frequency inputs allow 0–50 Hz initially, configurable range; 50 Hz need not be near resonance. For demonstration presets, choose mechanically plausible values; allow 10 g and 50 Hz input. Verify actual motor stroke, frequency units (RPM vs Hz), mass, spring constant, fluid damping and ruler geometry against the lab manual before calibration. RPM/60 gives Hz only for one oscillation per revolution.

## 4. Solver and runtime
- Implement RK4 for [x,v,theta] (or analytical exact update after MVP). Fixed steps independent of frame rate; choose dt <= min(1/1000, 1/(100*max(f,f0))) as an initial accuracy heuristic and handle stiffness/large b/m by limiting dt further or using a suitable exact/stiff solver. Validate against convergence tests; impose safe parameter bounds or explicit error for unsupported configurations.
- Use monotonic clock, accumulator, bounded catch-up, pause/resume and reset. Keep phase continuous on frequency changes; changing stroke may cause a physically abrupt anchor displacement, so apply a ramp or reset intentionally. Changing mass/spring should start a new run/measurement window; explicitly define reset policy.
- Start with 30–60 snapshot messages/s (e.g. 30 remote, 60 local), render at display refresh via interpolation, and batch high-resolution plot samples. Solver samples, not 30 Hz snapshots, determine peaks (50 Hz aliases at 30 Hz). Visual 0.1x / 0.25x / 1x time scaling for high frequency and a slow-motion label; do not change physical frequency or measurements. Render motor, string, spring and mass from one coherent state.
- A fixed-size ring buffer stores plot history, never unbounded. Queue control commands separately from disposable visual snapshots. Use sequence, simulationTime, runId, configRevision; ignore stale snapshots. Limit command rate, cap queue/buffer sizes and reject NaN/Infinity. Pause on hidden tab or document the explicit behavior. Remote mode: heartbeat, reconnect, full snapshot or explicit run restart, idempotent command IDs, session isolation, bounded session count and idle TTL. No database necessary for ephemeral remote runs.

## 5. Transport contract
```
interface SimulationTransport {
  connect(): Promise<void>;
  send(command: Command): void;
  subscribe(listener: (event: SimEvent) => void): () => void;
  close(): void;
}
```
Commands: init, config.patch, motor.setFrequency, motor.setEnabled, mass.attach, mass.detach, ruler.move, sim.start, sim.pause, sim.reset, sim.setPlaybackRate, measurement.request, sweep.start, sweep.cancel. Ruler location can stay in UI for MVP if it is not part of grading; preserve physical calibration. Include protocolVersion=1, commandId, runId and validated payload. Emit ack/error, state.snapshot, measurement.ready, sweep.progress, run.status. Snapshots include runId, seq, tSec, configRevision, motorPhaseRad, anchorM, massPositionM, velocityMps, accelerationMps2, springExtensionM, dampingForceN, settlingStatus. Measurements include frequencyHz, amplitudeM, source (manual/simulated/theoretical), configRevision, runId, settled flag and timestamp. Do not accept arbitrary code from clients. Example server: GET /health; GET /v1/experiments; POST /v1/sessions (optional); WS /v1/sessions/:id/stream. JSON initially; binary frames only if profiling justifies it. Validate inbound data with Zod, set size limits, check Origin in remote mode, use WSS, prevent unauthenticated access to private sessions if that mode is introduced. Local worker adapter uses postMessage with identical envelopes. SSE alternative: HTTP POST for commands and EventSource for state; not needed for bidirectional remote lab.

## 6. Interaction and measurement design
- Apparatus: original SVG with fixed support, motor crank, moving string endpoint, spring coil (path regenerated between endpoints), mass with selectable/drag-droppable 10/20/50/100 g presets and custom input, transparent water, calibrated ruler with mm/cm markings, equilibrium marker and peak markers. For custom mass swap, a drop target attaches the mass; avoid implementing free-body drag physics unless needed. Support keyboard alternatives. Keep the actual dimensional ruler scale consistent, do not autoscale position silently. If motion exits the vessel, flag that the full-submersion model is invalid. Show motor start/stop, frequency slider plus typed value, damping, stiffness, stroke or force (depending on mode), pause, reset and slow motion. Maintain units on every control.
- Implement measurement windows from solver samples: use interpolated extrema or harmonic fit over several complete periods after transient decay. For underdamped linear system, initial wait estimate 5/(zeta*omega0); robustly verify successive cycle amplitudes/phase agree (e.g. <1% for 3 cycles). For overdamping use slowest pole or convergence check; for b=0 and resonant cases no automatic steady-state reading. Handle f=0 separately as static offset, not oscillation amplitude. If using fit, retain peak-to-peak as the user-facing ruler method and identify method. Manual input available even when not settled, with annotation.
- Plot x(t) and optionally driver q(t), frequency vs amplitude with separately styled simulated/manual markers and theoretical curve. Frequency sweep optionally run fast offline independent of animation and calculate each point after convergence; label simulated data. No fabricated manual points. Highest measured sample is an estimate, not exact analytical resonance; show tie or boundary warnings if peak not bracketed. Keep distinct parameter groups so readings with different m/k/b/stroke are not joined as one curve. CSV include units/config/source/settled state, and export PNG or SVG optional.

## 7. Acceptance tests
1. Convert 10 g to 0.01 kg and 50 Hz to 100*pi rad/s, do not silently clamp valid inputs.
2. Check zero drive free oscillation and energy decay with positive damping; no damping off resonance conserves energy for unforced model (within tolerance).
3. Compare steady amplitude against analytical solution across several f below/near/above fr (<1% after convergence). Check time-step halving error. Test high-frequency measurement from solver samples independently of display frames.
4. Test overdamped no-peak and undamped exact resonance no finite steady amplitude. No NaN propagation. Test geometry bounds/water immersion.
5. Frequency change keeps motor phase continuous and produces transient, not an instantaneous jump to analytical amplitude. Pause freezes simulated time; reset restores deterministic state.
6. UI: attach a mass, type 50 Hz, change water damping, pause, measure, add/edit/delete manual rows, export CSV, verify chart/peak. Test mobile and desktop; keyboard interaction. Test workers and chart cleanup.
7. Remote optional: same command sequence and number of steps produces equal results within tolerance; disconnect/reconnect behavior explicit, multiple sessions do not leak state, malformed messages rejected.
8. Build static app and verify no runtime CDN/API dependence; airplane-mode after local serving or offline cache (PWA optional). Do not claim opening file:// works for Vite modules/worker; use local HTTP server or offline-cached PWA. Include reproducible commands and known limitations.

## 8. Research and reuse map
- PhET masses-and-springs-basics: https://github.com/phetsims/masses-and-springs-basics (UI and model/view patterns, not exact apparatus).
- PhET shared model description: https://github.com/phetsims/masses-and-springs/blob/main/doc/model.md (mass/spring model responsibilities).
- PhET software design patterns: https://github.com/phetsims/phet-info/blob/main/doc/phet-software-design-patterns.md ; source policy https://phet.colorado.edu/en/about/source-code ; licensing https://phet.colorado.edu/en/licensing . Simulation-specific source generally GPL; distributed regular HTML files have separate CC BY-NC terms; verify each repo/file and asset. Prefer original UI and implementation if permissive licensing is desired. Do not copy branding/assets indiscriminately.
- myPhysicsLab: https://github.com/myphysicslab/myphysicslab (Apache-2.0 per README; strongest source-code reference). Architecture https://github.com/myphysicslab/myphysicslab/blob/master/src/docs/Architecture.md ; single spring model https://www.myphysicslab.com/develop/docs/classes/sims_springs_SingleSpringSim.SingleSpringSim.html . Inspect src/sims/springs/SingleSpringSim.ts and src/lab/model for ODE solvers; adapt selected code only after verifying licenses, record commit/file/license and preserve notices. Do not import entire framework for a small ODE.
- PhET Resonance legacy reference: https://phet.colorado.edu/en/simulations/resonance (not confirmed to be a modern HTML5 source project).
- Penn State forced oscillator theory/graph: https://www.acs.psu.edu/drussell/Demos/Resonance-Regions/Resonance.html (force-driven reference, not evidence of the actual apparatus).
- Konva: https://github.com/konvajs/konva (optional scene graph/dragging). uPlot: https://github.com/leeoniya/uPlot ; Zustand: https://github.com/pmndrs/zustand ; Vite: https://vite.dev/guide/static-deploy ; Web Workers https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers ; WebSockets https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API ; Fastify websocket https://github.com/fastify/fastify-websocket . Pin stable compatible releases and lockfile; do not assume latest versions work together.

## 9. Deployment research (verified provider docs 2026-12-03)
- Browser-first static build on Cloudflare Pages (https://developers.cloudflare.com/pages/platform/limits/) or GitHub Pages (https://vite.dev/guide/static-deploy). Build pnpm install --frozen-lockfile && pnpm build (define root scripts), publish apps/web/dist; correct Vite base if GitHub repo subpath. No backend compute cost. Prefer public classroom demo only if publication is allowed.
- Remote optional: Render free web service, https://render.com/docs/free and https://render.com/docs/websocket . 750 free instance hours/workspace/month, spin-down after 15 min without inbound traffic, may restart. Do not promise always-on or persistent storage. Bundle frontend and server on same origin if simpler; bind 0.0.0.0:$PORT. Keep browser fallback available for classroom demo.
- Railway free https://docs.railway.com/pricing/free-plan : $1 usage credit/month; limited for continuous compute, not guaranteed unlimited.
- Heroku free dynos removed 2022-11-28 https://devcenter.heroku.com/changelog-items/2502 ; Eco listed at $5/month https://www.heroku.com/pricing/ .
- Cloudflare Workers/Durable Objects optional future real-time sessions, not first choice for continuous server-side solver: CPU/duration/usage quotas matter https://developers.cloudflare.com/workers/platform/limits/ .

## 10. Implementation plan and estimate (one developer with Cursor; estimates not commitments)
- Phase 0: confirm apparatus, driver type, units, expected ranges, research/license inventory: 1–2 h.
- Phase 1: scaffold workspace/contracts/engine, RK4/analytical validation: 4–6 h.
- Phase 2: worker adapter, scheduler, controls and scene: 5–8 h.
- Phase 3: measurement, time series, frequency-response plot, CSV: 4–6 h.
- Phase 4: test, improve responsiveness, deployment, README/demo: 3–5 h.
Total MVP 17–27 focused hours (roughly 3–5 working days); optional remote adapter/server + reconnect and tests 5–9 additional hours. Real apparatus calibration, complex custom artwork or general multi-experiment features not included. A barebones prototype can be done sooner, but should not be presented as scientifically validated.

## 11. Cursor execution instructions
Read this specification; create docs/architecture.md, docs/physics.md, docs/protocol.md and a phase checklist before coding. Do not build the backend first. Implement Phase 0 assumptions explicitly in docs. Make a small vertical slice: deterministic solver -> worker message -> mass animation -> one measurement. Add tests and pass them before enhancing graphics. Do not fake motion with CSS or analytical amplitude as instantaneous state. No screenshots used as UI, no copied PhET branding, no external runtime CDN. Keep contracts transport-independent, record third-party code provenance, implement original SVG apparatus. At end of each phase report actual test results, unresolved physics assumptions, changed files, and runnable commands. Only add remote server after static mode is verified. Never claim calibration without actual lab inputs.
