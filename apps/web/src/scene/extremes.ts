/**
 * Highest and lowest mass positions among solver samples, as the ruler peak markers show them.
 * `minM` is the top of the swing (x is positive downward). Null with fewer than two samples.
 */
export function sampleExtremes(
  samples: readonly { x: number }[],
): { minM: number; maxM: number; halfRangeM: number } | null {
  if (samples.length < 2) {
    return null;
  }
  let minM = Number.POSITIVE_INFINITY;
  let maxM = Number.NEGATIVE_INFINITY;
  for (const sample of samples) {
    if (!Number.isFinite(sample.x)) {
      continue;
    }
    minM = Math.min(minM, sample.x);
    maxM = Math.max(maxM, sample.x);
  }
  if (!(maxM >= minM)) {
    return null;
  }
  return { minM, maxM, halfRangeM: (maxM - minM) / 2 };
}

/**
 * Whether the recent motion broke the model's assumptions: the mass left the water band
 * (`|x| > band`) or the string went slack (`x - q < -L`). Same tests as the engine's snapshot
 * flags, applied to every solver sample of the batch instead of one instant.
 */
export function modelViolations(
  samples: readonly { x: number; q: number }[],
  immersionHalfRangeM: number,
  springLengthM: number,
): { leftWater: boolean; slack: boolean } {
  let leftWater = false;
  let slack = false;
  for (const sample of samples) {
    if (Math.abs(sample.x) > immersionHalfRangeM) {
      leftWater = true;
    }
    if (sample.x - sample.q < -springLengthM) {
      slack = true;
    }
  }
  return { leftWater, slack };
}
