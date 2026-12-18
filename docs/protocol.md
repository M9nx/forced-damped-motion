# Protocol

`protocolVersion` is `1` on every command and every event. The wire format is JSON. Envelopes are validated with Zod. A payload that fails validation, including NaN and Infinity, produces an `error` event and does not change simulation state. The session does not accept code, functions, or free-form patches.

Commands and events are transport-independent. The worker adapter posts the same objects the session accepts. A future socket host should pass the same objects into `createSession`.

## Transport

```ts
interface SimulationTransport {
  connect(): Promise<void>;
  send(command: Command): void;
  subscribe(listener: (event: SimEvent) => void): () => void;
  close(): void;
}
```

`subscribe` returns an unsubscribe function. `send` forwards one command envelope. Closing the local worker terminates the worker and drops listeners.

The worker also accepts an adapter-local tick that is not a `Command` and not a `SimEvent`:

```json
{ "type": "host.advance", "dtSeconds": 0.0166667 }
```

`dtSeconds` is a finite, non-negative host interval. The worker calls `session.advance`. The UI never sees this message. `host.ready` is posted once when the worker has created the session, and the transport uses it to resolve `connect`. It is not a `SimEvent`.

## Command envelope

```json
{
  "protocolVersion": 1,
  "commandId": "cmd-1",
  "runId": null,
  "type": "init",
  "config": {}
}
```

| Field | Rule |
| --- | --- |
| `protocolVersion` | literal `1` |
| `commandId` | string, 1 to 80 characters, chosen by the client |
| `runId` | `null` on `init`. On every other command, the `runId` from the latest ack or snapshot. A mismatch yields `stale_run` and does not apply. |

`commandId` is idempotent. The same id and the same body replay the original `ack` or `error` and do not apply again. The same id with a different body yields `duplicate_command_id` and does not apply. The session remembers the last 64 command ids.

### Commands this slice applies

`init`

```json
{
  "type": "init",
  "config": {
    "massKg": 0.01,
    "stiffnessNpm": 10,
    "dampingKgPerS": 0.04,
    "strokeM": 0.005,
    "frequencyHz": 5,
    "frequencyMinHz": 0,
    "frequencyMaxHz": 50,
    "immersionHalfRangeM": 0.04
  }
}
```

`frequencyMinHz` and `frequencyMaxHz` are optional and default to `0` and `50`. `immersionHalfRangeM` is the water band (see [Water level](physics.md#water-level)); optional, default `0.05`, accepted inside `(0, 1]` m. A second `init` starts a new run with the new configuration. The optional test-only initial displacement is not a field on this command.

`config.patch` — partial object, at least one of `massKg`, `stiffnessNpm`, `dampingKgPerS`, `strokeM`, `frequencyHz`, `immersionHalfRangeM`. Policies are in `docs/physics.md`. The merged configuration is validated before any field changes.

`motor.setFrequency` — `{ "frequencyHz": 50 }`. In-range values are stored unchanged.

`motor.setEnabled` — `{ "enabled": true }`.

`mass.attach` — `{ "massG": 10 }`. Converted by `grams / 1000` at the session boundary. `10` becomes `0.01` kg with no preset clamping. Any finite gram value that yields a valid mass is accepted; this UI only sends `10`.

`sim.start`, `sim.pause`, `sim.reset` — no payload.

`sim.setPlaybackRate` — `{ "playbackRate": 1 }`.

`measurement.request` — `{ "source": "simulated" }` or `"theoretical"`. `source` may be omitted and then defaults to `simulated`. `"manual"` is rejected: manual rows are recorded in the UI table. `"theoretical"` returns the analytical amplitude for the current config and does not move the live mass.

`sweep.start` — `{ "frequencyStartHz": 1, "frequencyStopHz": 10, "stepHz": 0.5, "refine": 2 }`. Runs offline on throwaway experiments while the live run stays paused. Each host advance integrates at most 20 000 RK4 steps of sweep work, so a slow point spans several advances and `sweep.cancel` takes effect within one advance. `refine` is optional, an integer `0..3`, default `0`. Each refinement level re-samples ±1 step around the highest settled reading of the previous level at a tenth of the spacing, and every sweep point settles for `20*m/b` (leftover transient `e^-10`) instead of the `10*m/b` used for a live reading. Readings already taken at a frequency are reused. Emits simulated `measurement.ready` and `sweep.progress` for each point. Cap 401 points. Does not invent manual readings.

`sweep.cancel` — sets a cancel flag; the next advance finishes the sweep with `cancelled: true`.

### Recognized, not applied

These pass Zod and then receive `not_implemented` with no state change:

- `mass.detach`
- `ruler.move` — `{ "positionM": 0 }`

## Events

Common fields: `protocolVersion`, `type`.

`ack`

```json
{
  "protocolVersion": 1,
  "type": "ack",
  "commandId": "cmd-1",
  "runId": "run-1",
  "configRevision": 1
}
```

`error`

```json
{
  "protocolVersion": 1,
  "type": "error",
  "commandId": "cmd-2",
  "runId": "run-1",
  "code": "invalid_config",
  "message": "frequencyHz is outside 0..50"
}
```

`commandId` and `runId` are null when the failure happened before those values existed (for example a completely unreadable envelope).

| `code` | When |
| --- | --- |
| `invalid_command` | Zod rejection, NaN, Infinity, empty patch, bad types |
| `invalid_config` | Parsed command, but `m`, `k`, `b`, `Y`, `f`, or `dt` is unsupported |
| `rate_limited` | Token bucket empty |
| `stale_run` | `runId` does not match the session |
| `not_ready` | Any command other than `init` before the first successful init |
| `not_implemented` | Schema knows the command; this slice does not apply it |
| `duplicate_command_id` | Same id, different body |

`state.snapshot`

```json
{
  "protocolVersion": 1,
  "type": "state.snapshot",
  "runId": "run-1",
  "seq": 1,
  "tSec": 0,
  "configRevision": 1,
  "motorPhaseRad": 0,
  "anchorM": 0.005,
  "massPositionM": 0,
  "velocityMps": 0,
  "accelerationMps2": 5,
  "springExtensionM": -0.005,
  "dampingForceN": 0,
  "settlingStatus": "settling",
  "immersionValid": true,
  "geometryValid": true
}
```

`seq` increases by one for each snapshot and does not restart when `runId` changes. Clients keep the latest `(runId, seq)` and ignore a snapshot whose `runId` is older or whose `seq` is not greater than the last applied sequence for the current run.

`settlingStatus` is one of `settling`, `settled`, `static`, `no_steady_state`. Definitions match `docs/physics.md`. `accelerationMps2` is `(k*(q - x) - b*v) / m` at the snapshot instant. The initial illustrative state has `q = Y` and `x = 0`, so the initial acceleration is `k*Y/m = 5` m/s². That is the rest initial condition against a cosine that starts at one, not a unit error.

`measurement.ready`

```json
{
  "protocolVersion": 1,
  "type": "measurement.ready",
  "commandId": "cmd-9",
  "runId": "run-1",
  "configRevision": 1,
  "frequencyHz": 5,
  "amplitudeM": 0.01,
  "offsetM": 0,
  "source": "simulated",
  "settled": false,
  "timestamp": 1.5,
  "settlingStatus": "settling"
}
```

`timestamp` is simulation time in seconds at the moment of the request. The engine has no wall clock, so this is not an ISO date and not `Date.now()`. `source` is `simulated` or `theoretical` from the engine. Manual rows never come from this event. `amplitudeM` is null for `f = 0` and whenever a full period is not available. `offsetM` is the static position for `f = 0` and the recent mean position otherwise. `settled` is independent of `amplitudeM`.

`samples.batch`

```json
{
  "protocolVersion": 1,
  "type": "samples.batch",
  "runId": "run-1",
  "configRevision": 1,
  "samples": [{ "t": 0, "x": 0, "q": 0.005 }]
}
```

Downsampled solver samples (`t`, mass `x`, support `q`) for plots. Cap 480 points. Emitted about every 0.1 s of simulation time while running, and on reset or pause. Peaks are still taken from the full ring inside the engine, not from this batch.

`sweep.progress`

```json
{
  "protocolVersion": 1,
  "type": "sweep.progress",
  "commandId": "cmd-sweep",
  "runId": "run-1",
  "configRevision": 1,
  "index": 0,
  "total": 19,
  "frequencyHz": 1,
  "amplitudeM": 0.004,
  "settled": true,
  "done": false,
  "cancelled": false
}
```

With refinement, `total` grows as each level is planned, and `index` counts points across levels.

The `done: true` event also carries `peak`, or `null` when no point settled:

```json
"peak": {
  "frequencyHz": 5.01274,
  "amplitudeM": 0.039607,
  "sampleFrequencyHz": 5.0123,
  "sampleAmplitudeM": 0.039606,
  "resolutionHz": 0.0025,
  "bracketed": true
}
```

`sampleFrequencyHz` / `sampleAmplitudeM` are the highest settled simulated reading. `frequencyHz` / `amplitudeM` are the vertex of the parabola through it and its two neighbours, kept within half a step of the sample. `resolutionHz` is the finest spacing. `bracketed` is false when the highest reading was at an edge of any level, so it is not shown as a resonance peak. A cancelled sweep reports `peak: null`.

`done: true` closes the sweep. Intermediate points also emit `measurement.ready` with `source: "simulated"`.

`run.status`

```json
{
  "protocolVersion": 1,
  "type": "run.status",
  "runId": "run-1",
  "status": "paused",
  "tSec": 0,
  "configRevision": 1,
  "motorEnabled": true,
  "playbackRate": 1,
  "frequencyHz": 5,
  "massKg": 0.01,
  "stiffnessNpm": 10,
  "dampingKgPerS": 0.04,
  "strokeM": 0.005,
  "immersionHalfRangeM": 0.04
}
```

`status` is `running`, `paused`, or `reset`. Init leaves the session paused and emits `run.status` plus a snapshot at `t = 0`. `sim.reset` emits `reset` and then the session remains paused if it was paused, or keeps running if it was running. The following snapshot is the restored initial state.

The status event echoes `massKg`, `stiffnessNpm`, `dampingKgPerS`, commanded `strokeM`, `immersionHalfRangeM`, `frequencyHz`, `motorEnabled`, and `playbackRate`. `strokeM` is the command. The snapshot `anchorM` is the ramped support position, which can differ from `strokeM` during the 0.25 s stroke ramp.

## Rate, size, and stale state

- Token bucket: 32 tokens, refill 32 per host second, cap 32.
- Command id memory: 64 entries.
- Solver sample ring: 65536 steps.
- Catch-up: 0.25 s of simulation time per `advance`.
- Envelope strings are capped by the schema (80 characters for ids). This slice does not accept multi-megabyte messages; the later server must also enforce a byte limit and an Origin check. The local worker trusts the page that spawned it.

Malformed, NaN, Infinity, over-rate, stale, and unimplemented commands leave `x`, `v`, `theta`, `t`, `runId`, and `configRevision` as they were.
