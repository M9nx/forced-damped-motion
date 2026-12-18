export interface OscillatorSpec {
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
  frequencyHz: number;
  frequencyMinHz: number;
  frequencyMaxHz: number;
  /** Provisional full-submersion half-range: how far the mass may move before it leaves the water. */
  immersionHalfRangeM: number;
}

/** Default water band, the provisional value used before the water level became adjustable. */
export const DEFAULT_IMMERSION_HALF_RANGE_M = 0.05;
/** Upper bound for the water band. It only sets a flag, so the bound is a sanity limit. */
export const MAX_IMMERSION_HALF_RANGE_M = 1;

export const MIN_STABLE_DT_SEC = 1e-6;

export function naturalFrequencyHz(massKg: number, stiffnessNpm: number): number {
  return Math.sqrt(stiffnessNpm / massKg) / (2 * Math.PI);
}

export function dampingRatio(
  massKg: number,
  stiffnessNpm: number,
  dampingKgPerS: number,
): number {
  return dampingKgPerS / (2 * Math.sqrt(stiffnessNpm * massKg));
}

/** Positive-frequency peak of the steady amplitude, or null when none exists. */
export function resonancePeakHz(
  massKg: number,
  stiffnessNpm: number,
  dampingKgPerS: number,
): number | null {
  const zeta = dampingRatio(massKg, stiffnessNpm, dampingKgPerS);
  if (!(zeta < 1 / Math.SQRT2)) {
    return null;
  }
  const inside =
    stiffnessNpm / massKg -
    (dampingKgPerS * dampingKgPerS) / (2 * massKg * massKg);
  if (!(inside > 0)) {
    return null;
  }
  return Math.sqrt(inside) / (2 * Math.PI);
}

/**
 * Steady absolute amplitude of x. Null when the denominator vanishes
 * (undamped motion at f0), never Infinity.
 */
export function steadyAmplitudeM(
  spec: Pick<OscillatorSpec, "massKg" | "stiffnessNpm" | "dampingKgPerS" | "strokeM" | "frequencyHz"> &
    Partial<OscillatorSpec>,
): number | null {
  const omega0 = Math.sqrt(spec.stiffnessNpm / spec.massKg);
  const omega = 2 * spec.frequencyHz * Math.PI;
  if (spec.dampingKgPerS === 0 && Math.abs(omega - omega0) <= 1e-9 * omega0) {
    return null;
  }
  const delta = spec.stiffnessNpm - spec.massKg * omega * omega;
  const dampingTerm = spec.dampingKgPerS * omega;
  const denom2 = delta * delta + dampingTerm * dampingTerm;
  if (!(denom2 > 0)) {
    return null;
  }
  const amplitude = (spec.stiffnessNpm * spec.strokeM) / Math.sqrt(denom2);
  if (!Number.isFinite(amplitude)) {
    return null;
  }
  return amplitude;
}

export function chooseDt(spec: Pick<OscillatorSpec, "massKg" | "stiffnessNpm" | "dampingKgPerS" | "frequencyHz">): number {
  const natural = naturalFrequencyHz(spec.massKg, spec.stiffnessNpm);
  const dominant = Math.max(spec.frequencyHz, natural);
  if (!(dominant > 0)) {
    return 0;
  }
  let dt = Math.min(1 / 1000, 1 / (100 * dominant));
  if (spec.dampingKgPerS > 0) {
    dt = Math.min(dt, spec.massKg / (50 * spec.dampingKgPerS));
  }
  return dt;
}

export function rejectConfig(spec: OscillatorSpec): string | null {
  if (!Number.isFinite(spec.massKg) || !(spec.massKg > 0)) {
    return "massKg must be finite and greater than 0";
  }
  if (!Number.isFinite(spec.stiffnessNpm) || !(spec.stiffnessNpm > 0)) {
    return "stiffnessNpm must be finite and greater than 0";
  }
  if (!Number.isFinite(spec.dampingKgPerS) || spec.dampingKgPerS < 0) {
    return "dampingKgPerS must be finite and greater than or equal to 0";
  }
  if (!Number.isFinite(spec.strokeM) || spec.strokeM < 0) {
    return "strokeM must be finite and greater than or equal to 0";
  }
  if (
    !Number.isFinite(spec.frequencyMinHz) ||
    !Number.isFinite(spec.frequencyMaxHz) ||
    spec.frequencyMinHz > spec.frequencyMaxHz
  ) {
    return "frequency range is invalid";
  }
  if (
    !Number.isFinite(spec.frequencyHz) ||
    spec.frequencyHz < spec.frequencyMinHz ||
    spec.frequencyHz > spec.frequencyMaxHz
  ) {
    return `frequencyHz is outside ${spec.frequencyMinHz}..${spec.frequencyMaxHz}`;
  }
  if (
    !Number.isFinite(spec.immersionHalfRangeM) ||
    !(spec.immersionHalfRangeM > 0) ||
    spec.immersionHalfRangeM > MAX_IMMERSION_HALF_RANGE_M
  ) {
    return `immersionHalfRangeM must be inside (0, ${MAX_IMMERSION_HALF_RANGE_M}]`;
  }
  const dt = chooseDt(spec);
  if (!(dt >= MIN_STABLE_DT_SEC)) {
    return "configuration needs a step below 1e-6 s and is unsupported";
  }
  return null;
}

export function resolveSpec(input: {
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
  frequencyHz: number;
  frequencyMinHz?: number;
  frequencyMaxHz?: number;
  immersionHalfRangeM?: number;
}): OscillatorSpec {
  return {
    massKg: input.massKg,
    stiffnessNpm: input.stiffnessNpm,
    dampingKgPerS: input.dampingKgPerS,
    strokeM: input.strokeM,
    frequencyHz: input.frequencyHz,
    frequencyMinHz: input.frequencyMinHz ?? 0,
    frequencyMaxHz: input.frequencyMaxHz ?? 50,
    immersionHalfRangeM: input.immersionHalfRangeM ?? DEFAULT_IMMERSION_HALF_RANGE_M,
  };
}
