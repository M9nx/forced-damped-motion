import type { InitConfig } from "@forced-damped/contracts";
import { rejectConfig, resolveSpec } from "../../analysis";
import {
  DEFAULT_SETTLE_WAIT_FACTOR,
  ForcedDampedExperiment,
  type MeasurementReading,
} from "./experiment";

export const MAX_SWEEP_POINTS = 401;
export const MAX_SWEEP_REFINE = 3;
/** Each refinement re-samples ±1 coarse step around the best point with this many intervals. */
export const REFINE_DIVISIONS = 10;
/**
 * Settling wait (units of m/b) for a refined resonance search. Near the peak the curve is flat,
 * so the leftover transient must be far below the amplitude differences between neighbours:
 * e^-10 ≈ 5e-5 here, against e^-5 ≈ 7e-3 for an ordinary reading.
 */
export const RESONANCE_SETTLE_WAIT_FACTOR = 20;

export interface SweepPlan {
  frequenciesHz: number[];
}

export interface SweepPoint {
  frequencyHz: number;
  reading: MeasurementReading;
}

export interface SweepBase {
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
  frequencyMinHz: number;
  frequencyMaxHz: number;
  immersionHalfRangeM?: number;
}

export interface SweepPeak {
  /** Estimated peak frequency. A parabola through the best simulated point and its neighbours. */
  frequencyHz: number;
  /** Estimated peak amplitude from the same parabola. Never below the best simulated point. */
  amplitudeM: number;
  /** Highest simulated point, unfitted. */
  sampleFrequencyHz: number;
  sampleAmplitudeM: number;
  /** Spacing of the finest level of the search. */
  resolutionHz: number;
  /** False when the best point sat on the edge of a level, so the true peak may be outside. */
  bracketed: boolean;
}

export function planSweep(
  startHz: number,
  stopHz: number,
  stepHz: number,
  frequencyMinHz: number,
  frequencyMaxHz: number,
): { ok: true; plan: SweepPlan } | { ok: false; message: string } {
  if (
    !Number.isFinite(startHz) ||
    !Number.isFinite(stopHz) ||
    !Number.isFinite(stepHz)
  ) {
    return { ok: false, message: "sweep bounds must be finite" };
  }
  if (!(stepHz > 0)) {
    return { ok: false, message: "stepHz must be greater than 0" };
  }
  if (startHz > stopHz) {
    return { ok: false, message: "frequencyStartHz must be <= frequencyStopHz" };
  }
  if (startHz < frequencyMinHz || stopHz > frequencyMaxHz) {
    return {
      ok: false,
      message: `sweep range is outside ${frequencyMinHz}..${frequencyMaxHz}`,
    };
  }
  const frequenciesHz: number[] = [];
  const span = stopHz - startHz;
  const count = Math.floor(span / stepHz + 1e-12) + 1;
  if (count > MAX_SWEEP_POINTS) {
    return { ok: false, message: `sweep may not exceed ${MAX_SWEEP_POINTS} points` };
  }
  for (let index = 0; index < count; index += 1) {
    const frequency = startHz + index * stepHz;
    frequenciesHz.push(frequency > stopHz + 1e-12 ? stopHz : frequency);
  }
  if (frequenciesHz[frequenciesHz.length - 1] !== stopHz) {
    frequenciesHz.push(stopHz);
  }
  const unique = [...new Set(frequenciesHz.map((value) => Number(value.toFixed(12))))];
  return { ok: true, plan: { frequenciesHz: unique } };
}

/**
 * A throwaway experiment at one sweep frequency, started from rest, and the simulated-time
 * budget it gets to settle. The live run is never touched.
 */
export function createSweepProbe(
  base: SweepBase,
  frequencyHz: number,
  settleWaitFactor = DEFAULT_SETTLE_WAIT_FACTOR,
): { ok: true; probe: ForcedDampedExperiment; deadlineSec: number } | { ok: false; message: string } {
  const config: InitConfig = {
    massKg: base.massKg,
    stiffnessNpm: base.stiffnessNpm,
    dampingKgPerS: base.dampingKgPerS,
    strokeM: base.strokeM,
    frequencyHz,
    frequencyMinHz: base.frequencyMinHz,
    frequencyMaxHz: base.frequencyMaxHz,
    ...(base.immersionHalfRangeM === undefined
      ? {}
      : { immersionHalfRangeM: base.immersionHalfRangeM }),
  };
  const spec = resolveSpec(config);
  const problem = rejectConfig(spec);
  if (problem) {
    return { ok: false, message: problem };
  }
  const probe = new ForcedDampedExperiment();
  const started = probe.initialize(config);
  if (!started.ok) {
    return { ok: false, message: started.message };
  }
  probe.setSettleWaitFactor(settleWaitFactor);
  const wait =
    spec.dampingKgPerS > 0 ? (settleWaitFactor * spec.massKg) / spec.dampingKgPerS : 0;
  const periodBudget = frequencyHz > 0 ? 8 / frequencyHz : 1;
  return { ok: true, probe, deadlineSec: Math.max(wait + periodBudget, 1) };
}

/**
 * Offline frequency sweep. Uses a throwaway experiment so the live run is untouched.
 * Each point is a simulated solver reading after settleOffline. Manual points are never invented.
 */
export function runOfflineSweep(
  base: SweepBase,
  plan: SweepPlan,
  onPoint: (index: number, total: number, point: SweepPoint) => void,
  shouldCancel: () => boolean,
): { cancelled: boolean; points: SweepPoint[] } {
  const points: SweepPoint[] = [];
  const total = plan.frequenciesHz.length;
  for (let index = 0; index < total; index += 1) {
    if (shouldCancel()) {
      return { cancelled: true, points };
    }
    const frequencyHz = plan.frequenciesHz[index];
    if (frequencyHz === undefined) {
      continue;
    }
    const created = createSweepProbe(base, frequencyHz);
    if (!created.ok) {
      throw new Error(created.message);
    }
    const reading = created.probe.settleOffline(created.deadlineSec);
    const point = { frequencyHz, reading };
    points.push(point);
    onPoint(index, total, point);
    created.probe.dispose();
  }
  return { cancelled: false, points };
}

function bestSettledIndex(points: readonly SweepPoint[]): number {
  let best = -1;
  let bestAmplitude = Number.NEGATIVE_INFINITY;
  points.forEach((point, index) => {
    const amplitude = point.reading.amplitudeM;
    if (point.reading.settled && amplitude !== null && amplitude > bestAmplitude) {
      best = index;
      bestAmplitude = amplitude;
    }
  });
  return best;
}

/**
 * Next, finer level of a resonance search: ±1 current step around the best settled point,
 * `REFINE_DIVISIONS` intervals, clipped to the allowed frequency range. Null when no point settled.
 */
export function planRefinement(
  points: readonly SweepPoint[],
  stepHz: number,
  frequencyMinHz: number,
  frequencyMaxHz: number,
): { plan: SweepPlan; stepHz: number; bracketed: boolean } | null {
  const sorted = [...points].sort((left, right) => left.frequencyHz - right.frequencyHz);
  const best = bestSettledIndex(sorted);
  const center = sorted[best];
  if (!center) {
    return null;
  }
  const nextStep = stepHz / REFINE_DIVISIONS;
  const frequenciesHz: number[] = [];
  for (let index = -REFINE_DIVISIONS; index <= REFINE_DIVISIONS; index += 1) {
    const frequency = Number((center.frequencyHz + index * nextStep).toFixed(12));
    if (frequency >= frequencyMinHz && frequency <= frequencyMaxHz) {
      frequenciesHz.push(frequency);
    }
  }
  return {
    plan: { frequenciesHz },
    stepHz: nextStep,
    bracketed: best > 0 && best < sorted.length - 1,
  };
}

/**
 * Peak of the simulated amplitude curve: the best settled point, refined by the vertex of the
 * parabola through it and its two neighbours when they are evenly spaced. The fitted vertex is
 * kept within half a step of the best point, so the estimate never leaves the bracket.
 */
export function estimatePeak(
  points: readonly SweepPoint[],
  resolutionHz: number,
  bracketedSoFar: boolean,
): SweepPeak | null {
  const sorted = [...points].sort((left, right) => left.frequencyHz - right.frequencyHz);
  const best = bestSettledIndex(sorted);
  const center = sorted[best];
  if (!center || center.reading.amplitudeM === null) {
    return null;
  }
  const sampleFrequencyHz = center.frequencyHz;
  const sampleAmplitudeM = center.reading.amplitudeM;
  const interior = best > 0 && best < sorted.length - 1;
  let frequencyHz = sampleFrequencyHz;
  let amplitudeM = sampleAmplitudeM;
  const left = sorted[best - 1];
  const right = sorted[best + 1];
  if (
    interior &&
    left?.reading.settled &&
    right?.reading.settled &&
    left.reading.amplitudeM !== null &&
    right.reading.amplitudeM !== null
  ) {
    const h1 = center.frequencyHz - left.frequencyHz;
    const h2 = right.frequencyHz - center.frequencyHz;
    const a0 = left.reading.amplitudeM;
    const a2 = right.reading.amplitudeM;
    const curvature = a0 - 2 * sampleAmplitudeM + a2;
    if (Math.abs(h1 - h2) <= 1e-9 * Math.max(h1, h2) && curvature < 0) {
      const shift = Math.max(-0.5, Math.min(0.5, (a0 - a2) / (2 * curvature)));
      frequencyHz = sampleFrequencyHz + shift * h1;
      amplitudeM = Math.max(
        sampleAmplitudeM,
        sampleAmplitudeM - ((a0 - a2) * (a0 - a2)) / (8 * curvature),
      );
    }
  }
  return {
    frequencyHz,
    amplitudeM,
    sampleFrequencyHz,
    sampleAmplitudeM,
    resolutionHz,
    bracketed: bracketedSoFar && interior,
  };
}
