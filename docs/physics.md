# Physics assumptions

Status: provisional model. It is not calibrated. The constants below are illustrative so the solver, tests, and one animated mass can share a single definition. They are not measured values from a lab manual. Do not report student readings from this slice as apparatus data.

The coupling below is locked for this slice. A later calibration may replace the constants or the driver. It must not silently add a damper-to-support term.

## Apparatus interpretation

The motor moves the spring support. The damper acts between the mass and stationary water. The string is massless in the ideal equation and is not a constraint solver. Water is not a CFD field.

`x` is the downward displacement of the mass from the static submerged equilibrium. A constant gravity and buoyancy offset is already removed by that choice of origin, and only while the mass stays fully submerged. `q` is the downward displacement of the moving support from the same reference, drawn from the same state as `x`.

## Locked equations

```
q = Y cos(theta)
theta' = 2*pi*f          when the motor is enabled
theta' = 0               when the motor is stopped or f = 0
x' = v
v' = (k*(q - x) - b*v) / m
```

`Y` is the commanded stroke after the ramp in [Stroke ramp](#stroke-ramp). The damper force is `-b*v` relative to stationary water. There is no `b*q'` term and no `(v - q')` term.

The steady absolute amplitude of `x`, for a constant `Y` and constant `f > 0`, is used only by tests and by a later theoretical curve. It is never the rendered position:

```
A = k*Y / sqrt((k - m*omega^2)^2 + (b*omega)^2)
omega = 2*pi*f
```

If the denominator is zero, `A` is not finite. Callers receive "no finite amplitude". They do not receive Infinity.

Derived descriptors, with `omega0 = sqrt(k/m)`:

```
f0 = omega0 / (2*pi)
zeta = b / (2*sqrt(k*m))
```

A positive-frequency peak of `A` exists only when `zeta < 1/sqrt(2)` and the radicand below is positive:

```
fr = sqrt(k/m - b^2/(2*m^2)) / (2*pi)
```

Otherwise the analysis reports no positive-frequency peak. For `b = 0` the formula returns `fr = f0`, and `A` at that exact frequency is not finite.

`b = 0` at exact `f0` produces a growing oscillation (the resonant particular solution grows like `t sin(omega0 t)`). The simulation continues. A measurement returns a finite sample amplitude, `settled: false`, and no Infinity or NaN.

Amplitude means half of peak-to-peak, not the full peak-to-peak.

## Illustrative constants

These are not lab data:

| Symbol | Value | Unit |
| --- | --- | --- |
| `m` | 0.010 | kg |
| `k` | 10 | N/m |
| `b` | 0.04 | kg/s |
| `Y` | 0.005 | m |

Evaluated from the expressions above (not from a rounded planning note):

- `f0 = 5.032921 Hz`
- `fr = 5.012749 Hz`
- `zeta ≈ 0.06325`, which is below `1/sqrt(2)`, so a positive-frequency peak exists

A planning approximation of `fr ≈ 5.012733 Hz` does not match the locked expression at six digits. Tests use the expression, not that approximation. The specification's "approximately 5.0128 Hz" is consistent with `5.012749` at the precision it claimed.

`zeta >= 1/sqrt(2)` is a separate configuration used by tests. It is not the illustrative default.

## Units and accepted inputs

The engine stores SI: kilogram, metre, second, newton, hertz, and radian. Grams are converted at the command boundary by dividing by 1000. Hertz convert to rad/s by `2*pi*f`.

- `10 g` becomes `0.01 kg` exactly.
- `50 Hz` becomes `100*pi` rad/s exactly.

The default frequency range is `0..50` Hz, including both endpoints. A value inside the configured range is stored unchanged. The engine does not clamp `50` to `49.999`, does not clamp `10 g` to a nearby preset, and does not clamp any other in-range finite value. Values outside the range, and any NaN or Infinity, are rejected. The previous state stays in place.

Also rejected, before a step is taken:

- `m <= 0`, `k <= 0`, `b < 0`, `Y < 0`
- a non-finite `m`, `k`, `b`, `Y`, or `f`
- a configuration whose stable step would need `dt < 1e-6` s

Playback rate is not a physical frequency. The accepted playback range is the open-closed interval `(0, 8]`. Values inside that range, including `0.1`, `0.25`, and `1`, are stored unchanged. `0`, negatives, NaN, Infinity, and values above `8` are rejected.

## Time step

For the current `f` and natural frequency `f0`:

```
dt = min(1/1000, 1/(100*max(f, f0)), m/(50*b) when b > 0)
```

When `b = 0` the damping branch is omitted. `dt` is recomputed when `f`, `m`, `k`, or `b` changes. The integrator is fixed-step classical RK4 on `[x, v, theta]`. Substeps evaluate the stroke ramp at the substep time. The derivative function does not mutate state.

This `dt` is an accuracy heuristic, not a calibrated stability proof. Halving it must reduce trajectory error in the tests. Configurations that would require `dt < 1e-6` s are unsupported and rejected.

## Parameter-change policy

Frequency edits (`motor.setFrequency`, or `frequencyHz` inside `config.patch`):

- keep `theta`, `x`, `v`, and `t`
- keep `runId`
- increment `configRevision`
- do not assign `x` from the analytical amplitude
- restart the measurement window so cycles from the previous frequency are not treated as the new steady state

The transient after a frequency edit is the real initial-value problem from the state at the edit.

Mass, stiffness, or damping edits (`mass.attach`, or `massKg` / `stiffnessNpm` / `dampingKgPerS` inside `config.patch`):

- apply only after the merged configuration validates
- set `x = v = theta = t = 0`
- cancel any stroke ramp so `Y` is the commanded stroke
- allocate a new `runId`
- clear the solver sample buffer and the cycle tracker
- increment `configRevision`
- leave the paused/running flag as it was

If mass, `k`, or `b` is edited together with frequency or stroke, the new-run policy wins. The new frequency and stroke are the ones just validated, and the trajectory starts from rest at phase zero.

Sending the mass, stiffness, or damping value that is already stored is not an edit. It does not reset the run.

## Stroke ramp

A change of commanded stroke does not teleport the support. The effective stroke interpolates linearly from the stroke currently in force to the new command over `0.25` s of simulation time. `q = Y_effective(t) * cos(theta)` stays continuous. A new stroke command during a ramp starts a new ramp from the current effective stroke. Stroke edits keep `runId`, keep `theta`, `x`, and `v`, increment `configRevision`, and restart the measurement window. `sim.reset` and a mass/`k`/`b` new run cancel the ramp.

## Motor stop

`motor.setEnabled(false)` sets `theta' = 0` and leaves `theta` at its current value. `q` stays `Y_effective * cos(theta)`. The support is not moved to zero. Enabling the motor again continues from that frozen phase at the current frequency.

## Pause, reset, and playback

`sim.pause` freezes simulation time. Host time may still be reported to the session so command tokens can refill, but `t`, `x`, `v`, and `theta` do not advance.

`sim.start` resumes advance from the frozen state. It does not alter phase or position.

`sim.reset` restores the deterministic initial state of the current configuration: `x = v = theta = t = 0`, ramp cancelled, sample buffer cleared, new `runId`, same `m`, `k`, `b`, `Y`, `f`, motor enable, and playback rate. `configRevision` does not change. Two resets from the same configuration, followed by the same step sequence, match sample-for-sample.

Playback rate scales how fast simulation time advances against the host interval passed to the session. It does not change `f`, `dt`, or the definition of a measurement. A hidden browser tab is not an engine clock. The page sends `sim.pause` when it becomes hidden and does not auto-resume.

Catch-up is bounded. One `advance(hostDt)` adds at most `0.25` s of simulation time after playback scaling (`min(hostDt * playbackRate, 0.25)`). Host time above that cap is dropped and is not repaid on a later call. A fractional step smaller than `dt` stays in an accumulator so a frame-sized tick is not truncated; reset and a new run clear that accumulator. The cap is a scheduler limit. It is unrelated to the stroke ramp except that both numbers are `0.25` s. Paused advances do not add simulation time and do not grow the accumulator.

## Provisional geometry

These lengths are not from a lab manual:

- equilibrium spring length `0.20` m (the static submerged length, already including the cancelled weight)
- fully submerged only while `|x| <= immersionHalfRangeM` (default `0.05` m; see [Water level](#water-level))

Flags on every snapshot:

- `immersionValid` is true only when `|x| <= immersionHalfRangeM`
- `geometryValid` is false when the spring/string would be slack: `x - q < -0.20` m. The instantaneous length implied by the model is `0.20 + (x - q)` metres. Negative length is invalid geometry.

Flags do not push the mass back and do not change the derivative. `springExtensionM` on a snapshot is `x - q`, the extension relative to the static-equilibrium length. `dampingForceN` is `-b*v`.

## Water level

`immersionHalfRangeM` is how far the mass may move up or down from equilibrium and stay fully under water. The page calls it the water level and draws the surface where the top of the hanging mass is at `x = -immersionHalfRangeM`, so the drawing and `immersionValid` agree. The page starts at `0.04` m, which covers the illustrative peak amplitude of about `0.0396` m, and offers `0.005..0.05` m. The engine accepts `(0, 1]` m.

The water level is a flag, not a force. It does not change `b`, buoyancy, or the derivative: while the mass is fully submerged, a deeper tank does not change the linear model. Editing it keeps `runId`, `x`, `v`, `theta`, `t`, and the measurement epoch, and increments `configRevision`.

Damping `b` is the separate "water damping" control. Editing it follows the mass/`k`/`b` new-run policy above.

## `f = 0`

Zero frequency is a static offset, not an oscillation. With the motor enabled and `theta` at its current value, `q` is constant once the stroke ramp finishes. A measurement reports:

- `offsetM`: the mass position once the static check passes, otherwise the latest position
- `amplitudeM`: null
- `settled`: true only when the recent solver samples are nearly still

`settled` is not an oscillation amplitude.

## Measurement window

Measurements are computed from solver samples taken on every RK4 step. They are not computed from 60 Hz snapshots. A 50 Hz motion sampled only at 60 Hz aliases; the measurement path must not do that.

For `f > 0` and `b > 0`, with the motor enabled:

1. Wait until simulation time since the current measurement epoch is at least `5/(zeta*omega0)`. That wait equals `10*m/b`.
2. Split later samples into successive drive periods `1/f`.
3. Each period amplitude is `(max x - min x) / 2`. The extreme sample of each period is refined with the vertex of the parabola through it and its two neighbours (equal spacing only, and never by more than the neighbour spread). Without that, a 5 Hz peak read at 1 ms steps is low by up to about `1e-4` of the amplitude, and a peak at 100 steps per period by up to about `5e-4`.
4. `settled` becomes true when three consecutive period amplitudes agree within 1% (the spread from the smallest to the largest is under 1% of the largest).
5. The reported oscillation amplitude is the mean of those three period amplitudes. `offsetM` is the mean of `x` over the last of those periods.

For `b = 0` and `f > 0`, including exact resonance, `settled` stays false. The reported amplitude is a finite half peak-to-peak of the latest complete period when one exists. Exact resonance must not return Infinity.

For `f = 0`, use the static-offset rule above. There is no cycle amplitude.

Readings scan only the samples in the last three periods (or the 0.25 s still check). They do not copy the 65536-sample history, so a snapshot costs the same after a minute of running as at the start. An offline settle checks the reading only after the wait in step 1, and then four times per drive period.

The solver retains at most 65536 recent samples. Very low frequencies whose last three periods do not fit are reported as not settled rather than guessed. The illustrative tests sit near `fr` and at 50 Hz, where the buffer holds the window.

Changing frequency or stroke starts a new measurement epoch without a new `runId`. Changing mass, `k`, or `b`, or sending `sim.reset`, starts a new run and clears samples.

## Resonance search

The page's **Find fr and Amax** action sends `sweep.start` over `0.5*f0..1.5*f0` (clipped to the motor range) with 20 intervals and `refine: 2`, so the finest spacing is a thousandth of `f0`. Every point is a settled solver reading from rest on a throwaway experiment, with the wait raised to `20*m/b` (leftover transient `e^-10`; every sweep uses this wait) because neighbouring amplitudes near the peak differ by less than the default `e^-5` transient. `f0` only places the search; the formula `fr` is shown beside the measured value for comparison and is not used to pick the answer.

With the illustrative constants the search reports `fr = 5.0127 Hz` and `Amax = 39.607 mm` against the formula's `5.012749 Hz` and `39.608 mm`. When `zeta >= 1/sqrt(2)` the highest reading is at the low edge of the search, `bracketed` is false, and the page says there is no peak in the range.

## What this file does not claim

- That the real motor is a pure sinusoid of frequency-independent stroke.
- That the lab frequency dial is in hertz rather than RPM. RPM/60 is hertz only if the linkage makes one oscillation per revolution.
- That `m`, `k`, `b`, `Y`, the 0.20 m length, or the 0.05 m immersion band have been identified from the apparatus.
- That the string cannot go slack in the hardware. The model only flags that case.
- That the numerical amplitude is a substitute for a ruler reading taken by a student.
