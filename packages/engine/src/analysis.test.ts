import { describe, expect, it } from "vitest";
import {
  chooseDt,
  dampingRatio,
  naturalFrequencyHz,
  rejectConfig,
  resonancePeakHz,
  steadyAmplitudeM,
  type OscillatorSpec,
} from "./analysis";

const base: OscillatorSpec = {
  massKg: 0.01,
  stiffnessNpm: 10,
  dampingKgPerS: 0.04,
  strokeM: 0.005,
  frequencyHz: 5,
  frequencyMinHz: 0,
  frequencyMaxHz: 50,
  immersionHalfRangeM: 0.05,
};

function withZeta(zeta: number): OscillatorSpec {
  return {
    ...base,
    dampingKgPerS: zeta * 2 * Math.sqrt(base.stiffnessNpm * base.massKg),
  };
}

describe("analysis", () => {
  it("evaluates the illustrative natural frequency and peak", () => {
    expect(naturalFrequencyHz(0.01, 10)).toBeCloseTo(5.032921, 6);
    expect(resonancePeakHz(0.01, 10, 0.04)).toBeCloseTo(5.012749, 6);
    expect(dampingRatio(0.01, 10, 0.04)).toBeLessThan(1 / Math.SQRT2);
  });

  it("reports no positive-frequency peak at and above zeta = 1/sqrt(2)", () => {
    expect(resonancePeakHz(0.01, 10, withZeta(0.9).dampingKgPerS)).toBeNull();
    expect(resonancePeakHz(0.01, 10, withZeta(2).dampingKgPerS)).toBeNull();
    expect(resonancePeakHz(0.01, 10, 0)).toBeCloseTo(naturalFrequencyHz(0.01, 10), 12);
  });

  it("returns null rather than Infinity for undamped resonance", () => {
    const f0 = naturalFrequencyHz(0.01, 10);
    expect(
      steadyAmplitudeM({
        ...base,
        dampingKgPerS: 0,
        frequencyHz: f0,
      }),
    ).toBeNull();
  });

  it("uses the dt heuristic and rejects an unsupported stiff configuration", () => {
    expect(chooseDt(base)).toBeCloseTo(0.001, 12);
    expect(chooseDt({ ...base, frequencyHz: 50 })).toBeCloseTo(0.0002, 12);
    const rejected = rejectConfig({ ...base, dampingKgPerS: 10_000 });
    expect(rejected).toContain("1e-6");
    expect(rejectConfig({ ...base, frequencyHz: 50 })).toBeNull();
    expect(rejectConfig({ ...base, frequencyHz: 50.1 })).toContain("outside");
  });
});
