import type { InitConfig, SettlingStatus } from "@forced-damped/contracts";
import type { Derivative } from "../../integrators/rk4";
import { rk4Step } from "../../integrators/rk4";
import {
  chooseDt,
  DEFAULT_IMMERSION_HALF_RANGE_M,
  rejectConfig,
  resolveSpec,
  steadyAmplitudeM,
  type OscillatorSpec,
} from "../../analysis";
import { SampleRing, type SolverSample } from "../../sample-ring";

export const STROKE_RAMP_SEC = 0.25;
export const EQUILIBRIUM_SPRING_LENGTH_M = 0.2;
/** Default water band. The live value is `immersionHalfRangeM` in the config. */
export const FULL_SUBMERSION_HALF_RANGE_M = DEFAULT_IMMERSION_HALF_RANGE_M;
/** Settling wait, in units of m/b. 10 m/b leaves e^-5 (0.7 %) of the starting transient. */
export const DEFAULT_SETTLE_WAIT_FACTOR = 10;
export const MAX_SOLVER_SAMPLES = 65536;
const CYCLE_AGREEMENT = 0.01;
const STILL_SPEED_MPS = 1e-4;
const STILL_OFFSET_M = 1e-4;
const STILL_RANGE_M = 1e-4;
const STILL_WINDOW_SEC = 0.25;

export const ILLUSTRATIVE_MODEL = {
  massKg: 0.01,
  stiffnessNpm: 10,
  dampingKgPerS: 0.04,
  strokeM: 0.005,
} as const;

export interface InitialState {
  x: number;
  v: number;
  theta: number;
}

export interface DynSnapshot {
  tSec: number;
  motorPhaseRad: number;
  anchorM: number;
  massPositionM: number;
  velocityMps: number;
  accelerationMps2: number;
  springExtensionM: number;
  dampingForceN: number;
  settlingStatus: SettlingStatus;
  immersionValid: boolean;
  geometryValid: boolean;
}

export interface MeasurementReading {
  frequencyHz: number;
  amplitudeM: number | null;
  offsetM: number | null;
  settled: boolean;
  settlingStatus: SettlingStatus;
  timestamp: number;
}

export type PhysicsCommand =
  | {
      type: "patch";
      patch: {
        massKg?: number;
        stiffnessNpm?: number;
        dampingKgPerS?: number;
        strokeM?: number;
        frequencyHz?: number;
        immersionHalfRangeM?: number;
      };
    }
  | { type: "frequency"; frequencyHz: number }
  | { type: "motor"; enabled: boolean }
  | { type: "mass"; massKg: number }
  | { type: "reset" };

export type ApplyResult =
  | {
      ok: true;
      bumpRevision: boolean;
      newRun: boolean;
      status: "reset" | "state" | "none";
    }
  | { ok: false; message: string };

interface StrokeRamp {
  from: number;
  to: number;
  startSec: number;
}

interface CycleBin {
  amplitude: number;
  mean: number;
}

const NONE: ApplyResult = { ok: true, bumpRevision: false, newRun: false, status: "none" };

export class ForcedDampedExperiment {
  private spec: OscillatorSpec | null = null;
  private dtSec = 0;
  private motorEnabled = true;
  private timeSec = 0;
  private positionM = 0;
  private velocityMps = 0;
  private phaseRad = 0;
  private epochSec = 0;
  private ramp: StrokeRamp | null = null;
  private settleWaitFactor = DEFAULT_SETTLE_WAIT_FACTOR;
  private scratchT = new Float64Array(0);
  private scratchX = new Float64Array(0);
  private readonly sampleRing = new SampleRing(MAX_SOLVER_SAMPLES);

  get suggestedDt(): number {
    return this.dtSec;
  }

  get time(): number {
    return this.timeSec;
  }

  /**
   * Settling wait in units of m/b (default 10). The resonance search uses a longer wait so the
   * leftover transient is small next to the amplitude differences it has to resolve.
   */
  setSettleWaitFactor(factor: number): void {
    if (!Number.isFinite(factor) || factor < DEFAULT_SETTLE_WAIT_FACTOR) {
      throw new Error(`settle wait factor must be finite and at least ${DEFAULT_SETTLE_WAIT_FACTOR}`);
    }
    this.settleWaitFactor = factor;
  }

  initialize(config: InitConfig, initial?: InitialState): ApplyResult {
    const spec = resolveSpec(config);
    const problem = rejectConfig(spec);
    if (problem) {
      return { ok: false, message: problem };
    }
    const x = initial?.x ?? 0;
    const v = initial?.v ?? 0;
    const theta = initial?.theta ?? 0;
    if (!Number.isFinite(x) || !Number.isFinite(v) || !Number.isFinite(theta)) {
      return { ok: false, message: "initial state must be finite" };
    }
    this.install(spec, true);
    this.motorEnabled = true;
    this.timeSec = 0;
    this.positionM = x;
    this.velocityMps = v;
    this.phaseRad = theta;
    this.epochSec = 0;
    this.sampleRing.clear();
    this.sampleRing.push(0, x, this.anchor(0, theta));
    return { ok: true, bumpRevision: false, newRun: true, status: "state" };
  }

  applyCommand(command: PhysicsCommand): ApplyResult {
    if (!this.spec) {
      return { ok: false, message: "experiment is not initialized" };
    }
    switch (command.type) {
      case "patch":
        return this.commit({
          ...this.spec,
          ...definedPatch(command.patch),
        });
      case "frequency":
        return this.commit({ ...this.spec, frequencyHz: command.frequencyHz });
      case "mass":
        return this.commit({ ...this.spec, massKg: command.massKg });
      case "motor":
        if (command.enabled === this.motorEnabled) {
          return NONE;
        }
        this.motorEnabled = command.enabled;
        this.epochSec = this.timeSec;
        return { ok: true, bumpRevision: false, newRun: false, status: "state" };
      case "reset":
        this.reset();
        return { ok: true, bumpRevision: false, newRun: true, status: "reset" };
      default: {
        const unreachable: never = command;
        return unreachable;
      }
    }
  }

  reset(): void {
    if (!this.spec) {
      return;
    }
    this.ramp = null;
    this.timeSec = 0;
    this.positionM = 0;
    this.velocityMps = 0;
    this.phaseRad = 0;
    this.epochSec = 0;
    this.sampleRing.clear();
    this.sampleRing.push(0, 0, this.anchor(0, 0));
  }

  step(dt: number): void {
    if (!this.spec) {
      throw new Error("experiment is not initialized");
    }
    if (!(dt > 0) || !Number.isFinite(dt)) {
      throw new Error("step requires a positive finite dt");
    }
    const derivative: Derivative = (t, y) => this.rates(t, y);
    const next = rk4Step(
      this.timeSec,
      [this.positionM, this.velocityMps, this.phaseRad],
      dt,
      derivative,
    );
    const x = next[0];
    const v = next[1];
    const theta = next[2];
    if (x === undefined || v === undefined || theta === undefined) {
      throw new Error("integrator returned a short state");
    }
    this.positionM = x;
    this.velocityMps = v;
    this.phaseRad = theta;
    this.timeSec += dt;
    this.sampleRing.push(this.timeSec, this.positionM, this.anchor(this.timeSec, this.phaseRad));
  }

  snapshot(): DynSnapshot {
    const reading = this.measure();
    const anchor = this.anchor(this.timeSec, this.phaseRad);
    const extension = this.positionM - anchor;
    return {
      tSec: this.timeSec,
      motorPhaseRad: this.phaseRad,
      anchorM: anchor,
      massPositionM: this.positionM,
      velocityMps: this.velocityMps,
      accelerationMps2: this.acceleration(anchor),
      springExtensionM: extension,
      dampingForceN: this.spec ? -this.spec.dampingKgPerS * this.velocityMps : 0,
      settlingStatus: reading.settlingStatus,
      immersionValid:
        Math.abs(this.positionM) <=
        (this.spec?.immersionHalfRangeM ?? FULL_SUBMERSION_HALF_RANGE_M),
      geometryValid: extension >= -EQUILIBRIUM_SPRING_LENGTH_M,
    };
  }

  /** Analytical steady amplitude for the current config. Never used as rendered state. */
  theoretical(): MeasurementReading {
    const spec = this.spec;
    if (!spec) {
      return {
        frequencyHz: 0,
        amplitudeM: null,
        offsetM: null,
        settled: false,
        settlingStatus: "settling",
        timestamp: 0,
      };
    }
    if (spec.frequencyHz === 0) {
      return {
        frequencyHz: 0,
        amplitudeM: null,
        offsetM: this.motorEnabled ? this.anchor(this.timeSec, this.phaseRad) : 0,
        settled: true,
        settlingStatus: "static",
        timestamp: this.timeSec,
      };
    }
    const amplitude = steadyAmplitudeM(spec);
    return {
      frequencyHz: spec.frequencyHz,
      amplitudeM: amplitude,
      offsetM: 0,
      settled: amplitude !== null,
      settlingStatus: amplitude === null ? "no_steady_state" : "settled",
      timestamp: this.timeSec,
    };
  }

  measure(): MeasurementReading {
    const spec = this.spec;
    if (!spec) {
      return {
        frequencyHz: 0,
        amplitudeM: null,
        offsetM: null,
        settled: false,
        settlingStatus: "settling",
        timestamp: 0,
      };
    }
    if (spec.frequencyHz === 0 || (!this.motorEnabled && spec.dampingKgPerS > 0)) {
      const settled = this.isStill();
      return {
        frequencyHz: spec.frequencyHz,
        amplitudeM: null,
        offsetM: this.positionM,
        settled,
        settlingStatus: settled ? "static" : "settling",
        timestamp: this.timeSec,
      };
    }
    if (spec.dampingKgPerS === 0) {
      const latest = this.latestPeriods(1);
      const cycle = latest?.[0];
      return {
        frequencyHz: spec.frequencyHz,
        amplitudeM: cycle ? cycle.amplitude : null,
        offsetM: cycle ? cycle.mean : this.positionM,
        settled: false,
        settlingStatus: "no_steady_state",
        timestamp: this.timeSec,
      };
    }
    const period = 1 / spec.frequencyHz;
    const waitSec = (this.settleWaitFactor * spec.massKg) / spec.dampingKgPerS;
    const cycles = this.latestPeriods(3);
    const windowStart = this.timeSec - 3 * period;
    const ready = cycles !== null && windowStart >= this.epochSec + waitSec - 1e-9;
    const amplitudes = cycles?.map((cycle) => cycle.amplitude) ?? [];
    const settled = ready && amplitudesAgree(amplitudes);
    const last = cycles?.[cycles.length - 1];
    const amplitude = settled
      ? mean(amplitudes)
      : last
        ? last.amplitude
        : null;
    return {
      frequencyHz: spec.frequencyHz,
      amplitudeM: amplitude,
      offsetM: last ? last.mean : this.positionM,
      settled,
      settlingStatus: settled ? "settled" : "settling",
      timestamp: this.timeSec,
    };
  }

  dispose(): void {
    this.sampleRing.clear();
    this.spec = null;
  }

  samples(): SolverSample[] {
    return this.sampleRing.values();
  }

  plotSamples(maxPoints: number): SolverSample[] {
    return this.sampleRing.downsample(maxPoints);
  }

  plotWindow(windowSec: number, maxPoints: number): SolverSample[] {
    return this.sampleRing.trailing(windowSec, maxPoints);
  }

  view(): {
    massKg: number;
    stiffnessNpm: number;
    dampingKgPerS: number;
    strokeM: number;
    frequencyHz: number;
    frequencyMinHz: number;
    frequencyMaxHz: number;
    immersionHalfRangeM: number;
    motorEnabled: boolean;
  } | null {
    if (!this.spec) {
      return null;
    }
    return {
      massKg: this.spec.massKg,
      stiffnessNpm: this.spec.stiffnessNpm,
      dampingKgPerS: this.spec.dampingKgPerS,
      strokeM: this.spec.strokeM,
      frequencyHz: this.spec.frequencyHz,
      frequencyMinHz: this.spec.frequencyMinHz,
      frequencyMaxHz: this.spec.frequencyMaxHz,
      immersionHalfRangeM: this.spec.immersionHalfRangeM,
      motorEnabled: this.motorEnabled,
    };
  }

  /** Integrate offline until settled or the safety budget is exhausted. */
  settleOffline(maxSimSec: number): MeasurementReading {
    const deadlineSec = this.timeSec + maxSimSec;
    for (;;) {
      const progress = this.advanceSettle(deadlineSec, Number.POSITIVE_INFINITY);
      if (progress.done) {
        return progress.reading;
      }
    }
  }

  /**
   * One slice of `settleOffline`: take at most `maxSteps` fixed steps toward `deadlineSec`.
   * The reading is only checked once the settling wait has passed, and then four times per
   * drive period, because a reading cannot change from settling to settled in between.
   */
  advanceSettle(
    deadlineSec: number,
    maxSteps: number,
  ): { done: true; reading: MeasurementReading; steps: number } | { done: false; steps: number } {
    const spec = this.spec;
    if (!spec) {
      throw new Error("experiment is not initialized");
    }
    const dt = this.dtSec;
    const oscillating = spec.frequencyHz > 0 && this.motorEnabled;
    const checkEverySec = oscillating ? 1 / (4 * spec.frequencyHz) : STILL_WINDOW_SEC / 4;
    const checkEvery = Math.max(1, Math.round(checkEverySec / dt));
    const readyAt =
      oscillating && spec.dampingKgPerS > 0
        ? this.epochSec + (this.settleWaitFactor * spec.massKg) / spec.dampingKgPerS + 3 / spec.frequencyHz
        : this.epochSec;
    let steps = 0;
    while (steps < maxSteps) {
      if (this.timeSec >= deadlineSec - 1e-12) {
        return { done: true, reading: this.measure(), steps };
      }
      this.step(dt);
      steps += 1;
      const stepIndex = Math.round(this.timeSec / dt);
      if (this.timeSec + 1e-12 < readyAt || stepIndex % checkEvery !== 0) {
        continue;
      }
      const reading = this.measure();
      if (reading.settled || reading.settlingStatus === "no_steady_state") {
        return { done: true, reading, steps };
      }
    }
    return { done: false, steps };
  }

  private commit(next: OscillatorSpec): ApplyResult {
    const problem = rejectConfig(next);
    if (problem || !this.spec) {
      return { ok: false, message: problem ?? "experiment is not initialized" };
    }
    const massEdited = next.massKg !== this.spec.massKg;
    const stiffnessEdited = next.stiffnessNpm !== this.spec.stiffnessNpm;
    const dampingEdited = next.dampingKgPerS !== this.spec.dampingKgPerS;
    const frequencyEdited = next.frequencyHz !== this.spec.frequencyHz;
    const immersionEdited = next.immersionHalfRangeM !== this.spec.immersionHalfRangeM;
    const strokeEdited = next.strokeM !== this.spec.strokeM;
    const rangeEdited =
      next.frequencyMinHz !== this.spec.frequencyMinHz ||
      next.frequencyMaxHz !== this.spec.frequencyMaxHz;
    if (
      !massEdited &&
      !stiffnessEdited &&
      !dampingEdited &&
      !frequencyEdited &&
      !strokeEdited &&
      !rangeEdited &&
      !immersionEdited
    ) {
      return NONE;
    }
    if (massEdited || stiffnessEdited || dampingEdited) {
      this.install(next, true);
      this.restartFromRest();
      return { ok: true, bumpRevision: true, newRun: true, status: "state" };
    }
    const strokeNow = this.strokeAt(this.timeSec);
    this.install(next, false);
    if (strokeEdited) {
      this.ramp = {
        from: strokeNow,
        to: next.strokeM,
        startSec: this.timeSec,
      };
    }
    if (frequencyEdited || strokeEdited) {
      this.epochSec = this.timeSec;
    }
    return { ok: true, bumpRevision: true, newRun: false, status: "state" };
  }

  private install(spec: OscillatorSpec, clearRamp: boolean): void {
    this.spec = spec;
    this.dtSec = chooseDt(spec);
    if (clearRamp) {
      this.ramp = null;
    }
  }

  private restartFromRest(): void {
    this.timeSec = 0;
    this.positionM = 0;
    this.velocityMps = 0;
    this.phaseRad = 0;
    this.epochSec = 0;
    this.sampleRing.clear();
    this.sampleRing.push(0, 0, this.anchor(0, 0));
  }

  private strokeAt(t: number): number {
    if (!this.spec) {
      return 0;
    }
    if (!this.ramp) {
      return this.spec.strokeM;
    }
    const elapsed = t - this.ramp.startSec;
    if (elapsed >= STROKE_RAMP_SEC) {
      return this.ramp.to;
    }
    if (elapsed <= 0) {
      return this.ramp.from;
    }
    const fraction = elapsed / STROKE_RAMP_SEC;
    return this.ramp.from + (this.ramp.to - this.ramp.from) * fraction;
  }

  private anchor(t: number, theta: number): number {
    return this.strokeAt(t) * Math.cos(theta);
  }

  private acceleration(anchor: number): number {
    if (!this.spec) {
      return 0;
    }
    return (
      (this.spec.stiffnessNpm * (anchor - this.positionM) -
        this.spec.dampingKgPerS * this.velocityMps) /
      this.spec.massKg
    );
  }

  private rates(t: number, y: readonly number[]): number[] {
    const spec = this.spec;
    if (!spec) {
      return [0, 0, 0];
    }
    const x = y[0] ?? 0;
    const v = y[1] ?? 0;
    const theta = y[2] ?? 0;
    const support = this.strokeAt(t) * Math.cos(theta);
    const phaseRate = this.motorEnabled ? 2 * spec.frequencyHz * Math.PI : 0;
    const acceleration =
      (spec.stiffnessNpm * (support - x) - spec.dampingKgPerS * v) / spec.massKg;
    return [v, acceleration, phaseRate];
  }

  private isStill(): boolean {
    const anchor = this.anchor(this.timeSec, this.phaseRad);
    if (Math.abs(this.velocityMps) > STILL_SPEED_MPS) {
      return false;
    }
    if (Math.abs(this.positionM - anchor) > STILL_OFFSET_M) {
      return false;
    }
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    let count = 0;
    this.sampleRing.forEachSince(Math.max(this.epochSec, this.timeSec - STILL_WINDOW_SEC), (_t, x) => {
      low = Math.min(low, x);
      high = Math.max(high, x);
      count += 1;
    });
    return count >= 2 && high - low < STILL_RANGE_M;
  }

  /**
   * Split the last `count` drive periods into one bin each. Each bin reports half its
   * peak-to-peak and its mean. Extremes are refined with a parabola through the extreme
   * sample and its two neighbours, so the reading does not depend on where the fixed steps
   * happen to land relative to the true peak (a ruler read at the turning point, not at the
   * nearest step).
   */
  private latestPeriods(count: number): CycleBin[] | null {
    const spec = this.spec;
    if (!spec || !(spec.frequencyHz > 0)) {
      return null;
    }
    const period = 1 / spec.frequencyHz;
    const end = this.timeSec;
    const start = end - count * period;
    if (start < this.epochSec - 1e-12) {
      return null;
    }
    // One neighbour on each side of the measured span so an extreme on the edge can still be refined.
    const ring = this.sampleRing;
    const first = Math.max(0, ring.firstIndexAtOrAfter(start) - 1);
    const total = ring.size - first;
    if (this.scratchT.length < total) {
      const capacity = Math.max(total, this.scratchT.length * 2, 64);
      this.scratchT = new Float64Array(capacity);
      this.scratchX = new Float64Array(capacity);
    }
    const ts = this.scratchT;
    const xs = this.scratchX;
    for (let index = 0; index < total; index += 1) {
      const sample = ring.at(first + index);
      ts[index] = sample?.t ?? Number.NaN;
      xs[index] = sample?.x ?? Number.NaN;
    }
    const bins: { min: number; max: number; minAt: number; maxAt: number; sum: number; n: number }[] =
      [];
    for (let index = 0; index < count; index += 1) {
      bins.push({
        min: Number.POSITIVE_INFINITY,
        max: Number.NEGATIVE_INFINITY,
        minAt: -1,
        maxAt: -1,
        sum: 0,
        n: 0,
      });
    }
    for (let index = 0; index < total; index += 1) {
      const t = ts[index] ?? Number.NaN;
      const x = xs[index] ?? Number.NaN;
      if (!(t >= start) || t > end) {
        continue;
      }
      const binIndex = Math.min(count - 1, Math.floor((t - start) / period));
      const bin = bins[binIndex];
      if (!bin) {
        continue;
      }
      if (x < bin.min) {
        bin.min = x;
        bin.minAt = index;
      }
      if (x > bin.max) {
        bin.max = x;
        bin.maxAt = index;
      }
      bin.sum += x;
      bin.n += 1;
    }
    if (bins.some((bin) => bin.n < 4)) {
      return null;
    }
    return bins.map((bin) => {
      const high = refineExtreme(ts, xs, total, bin.maxAt, bin.max, 1);
      const low = refineExtreme(ts, xs, total, bin.minAt, bin.min, -1);
      return { amplitude: (high - low) / 2, mean: bin.sum / bin.n };
    });
  }
}

/**
 * Vertex of the parabola through samples `at - 1`, `at`, `at + 1` when they are evenly spaced
 * and bend the right way (`sign` 1 for a maximum, -1 for a minimum). Otherwise the raw sample.
 * The correction is never larger than the sample spread, so it cannot invent a peak.
 */
function refineExtreme(
  ts: Float64Array,
  xs: Float64Array,
  total: number,
  at: number,
  raw: number,
  sign: 1 | -1,
): number {
  if (at < 1 || at + 1 >= total) {
    return raw;
  }
  const t0 = ts[at - 1] ?? Number.NaN;
  const t1 = ts[at] ?? Number.NaN;
  const t2 = ts[at + 1] ?? Number.NaN;
  const h1 = t1 - t0;
  const h2 = t2 - t1;
  if (!(h1 > 0) || !(h2 > 0) || Math.abs(h1 - h2) > 1e-9 * Math.max(h1, h2)) {
    return raw;
  }
  const left = xs[at - 1] ?? Number.NaN;
  const right = xs[at + 1] ?? Number.NaN;
  const curvature = left - 2 * raw + right;
  if (!Number.isFinite(curvature) || !(sign * curvature < 0)) {
    return raw;
  }
  const vertex = raw - ((left - right) * (left - right)) / (8 * curvature);
  const spread = Math.max(Math.abs(left - raw), Math.abs(right - raw));
  if (!Number.isFinite(vertex) || Math.abs(vertex - raw) > spread) {
    return raw;
  }
  return vertex;
}

function definedPatch(patch: {
  massKg?: number;
  stiffnessNpm?: number;
  dampingKgPerS?: number;
  strokeM?: number;
  frequencyHz?: number;
  immersionHalfRangeM?: number;
}): Partial<OscillatorSpec> {
  const next: Partial<OscillatorSpec> = {};
  if (patch.massKg !== undefined) {
    next.massKg = patch.massKg;
  }
  if (patch.stiffnessNpm !== undefined) {
    next.stiffnessNpm = patch.stiffnessNpm;
  }
  if (patch.dampingKgPerS !== undefined) {
    next.dampingKgPerS = patch.dampingKgPerS;
  }
  if (patch.strokeM !== undefined) {
    next.strokeM = patch.strokeM;
  }
  if (patch.frequencyHz !== undefined) {
    next.frequencyHz = patch.frequencyHz;
  }
  if (patch.immersionHalfRangeM !== undefined) {
    next.immersionHalfRangeM = patch.immersionHalfRangeM;
  }
  return next;
}

function amplitudesAgree(values: number[]): boolean {
  if (values.length < 3) {
    return false;
  }
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!Number.isFinite(value)) {
      return false;
    }
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (high <= 1e-12) {
    return true;
  }
  return (high - low) / high < CYCLE_AGREEMENT;
}

function mean(values: number[]): number {
  let sum = 0;
  for (const value of values) {
    sum += value;
  }
  return sum / values.length;
}

export function mechanicalEnergy(massKg: number, stiffnessNpm: number, x: number, v: number): number {
  return 0.5 * massKg * v * v + 0.5 * stiffnessNpm * x * x;
}
