import type { InitConfig } from "@forced-damped/contracts";
import { rejectConfig, resolveSpec } from "../../analysis";
import {
  ForcedDampedExperiment,
  type MeasurementReading,
} from "./experiment";

export interface SweepPlan {
  frequenciesHz: number[];
}

export interface SweepPoint {
  frequencyHz: number;
  reading: MeasurementReading;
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
  if (count > 401) {
    return { ok: false, message: "sweep may not exceed 401 points" };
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
 * Offline frequency sweep. Uses a throwaway experiment so the live run is untouched.
 * Each point is a simulated solver reading after settleOffline. Manual points are never invented.
 */
export function runOfflineSweep(
  base: {
    massKg: number;
    stiffnessNpm: number;
    dampingKgPerS: number;
    strokeM: number;
    frequencyMinHz: number;
    frequencyMaxHz: number;
  },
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
    const config: InitConfig = {
      massKg: base.massKg,
      stiffnessNpm: base.stiffnessNpm,
      dampingKgPerS: base.dampingKgPerS,
      strokeM: base.strokeM,
      frequencyHz,
      frequencyMinHz: base.frequencyMinHz,
      frequencyMaxHz: base.frequencyMaxHz,
    };
    const spec = resolveSpec(config);
    const problem = rejectConfig(spec);
    if (problem) {
      throw new Error(problem);
    }
    const probe = new ForcedDampedExperiment();
    const started = probe.initialize(config);
    if (!started.ok) {
      throw new Error(started.message);
    }
    const wait = spec.dampingKgPerS > 0 ? (10 * spec.massKg) / spec.dampingKgPerS : 0;
    const periodBudget = frequencyHz > 0 ? 8 / frequencyHz : 1;
    const reading = probe.settleOffline(Math.max(wait + periodBudget, 1));
    const point = { frequencyHz, reading };
    points.push(point);
    onPoint(index, total, point);
    probe.dispose();
  }
  return { cancelled: false, points };
}
