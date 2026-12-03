export class UnitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnitError";
  }
}

export interface FrequencyRange {
  minHz: number;
  maxHz: number;
}

export const DEFAULT_FREQUENCY_RANGE: FrequencyRange = {
  minHz: 0,
  maxHz: 50,
};

/** Grams to kilograms. 10 g is 0.01 kg, with no preset snapping. */
export function gramsToKilograms(grams: number): number {
  if (!Number.isFinite(grams)) {
    throw new UnitError("grams must be finite");
  }
  return grams / 1000;
}

/** Hertz to rad/s. 50 Hz is 100π because the factor of two is applied before π. */
export function hertzToRadiansPerSecond(hertz: number): number {
  if (!Number.isFinite(hertz)) {
    throw new UnitError("hertz must be finite");
  }
  return 2 * hertz * Math.PI;
}

/** Returns the same number when it lies inside the range. Does not clamp. */
export function acceptFrequencyHz(
  hertz: number,
  range: FrequencyRange = DEFAULT_FREQUENCY_RANGE,
): number {
  if (!Number.isFinite(hertz)) {
    throw new UnitError("frequency must be finite");
  }
  if (hertz < range.minHz || hertz > range.maxHz) {
    throw new UnitError(`frequencyHz is outside ${range.minHz}..${range.maxHz}`);
  }
  return hertz;
}

/** Returns the same kilogram value when it is finite and positive. Does not clamp. */
export function acceptMassKilograms(massKg: number): number {
  if (!Number.isFinite(massKg) || !(massKg > 0)) {
    throw new UnitError("mass must be a finite number greater than zero");
  }
  return massKg;
}
