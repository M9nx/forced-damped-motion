import { naturalFrequencyHz } from "@forced-damped/engine";

/** Coarse intervals across the search range before the engine refines around the best point. */
export const RESONANCE_COARSE_INTERVALS = 20;
/** Each refinement re-samples ±1 step at a tenth of the spacing. Two levels: step / 100. */
export const RESONANCE_REFINE_LEVELS = 2;
const FREQUENCY_MIN_HZ = 0;
const FREQUENCY_MAX_HZ = 50;

/**
 * Coarse range for the resonance search: half to one and a half times the undamped natural
 * frequency, clipped to the motor range. f0 only places the search. The reported peak comes
 * from solver readings, and the engine flags it when it lands on an edge of the range.
 */
export function resonanceSearchRange(
  massKg: number,
  stiffnessNpm: number,
): { fromHz: number; toHz: number; stepHz: number; refine: number } {
  const f0 = naturalFrequencyHz(massKg, stiffnessNpm);
  // When f0 lies above the motor range the search covers the top of the range, and the engine
  // reports the highest reading as an edge value rather than a peak.
  const toHz = round6(Math.min(FREQUENCY_MAX_HZ, Math.max(FREQUENCY_MIN_HZ + 0.25, f0 * 1.5)));
  const fromHz = round6(Math.min(toHz - 0.2, Math.max(FREQUENCY_MIN_HZ + 0.05, f0 * 0.5)));
  const stepHz = (toHz - fromHz) / RESONANCE_COARSE_INTERVALS;
  return { fromHz, toHz, stepHz, refine: RESONANCE_REFINE_LEVELS };
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
