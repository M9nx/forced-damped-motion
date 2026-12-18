import { describe, expect, it } from "vitest";
import { modelViolations, sampleExtremes } from "./extremes";

describe("ruler peak markers", () => {
  it("reports the top, the bottom, and half the peak-to-peak", () => {
    expect(sampleExtremes([{ x: 0.001 }, { x: -0.004 }, { x: 0.006 }])).toEqual({
      minM: -0.004,
      maxM: 0.006,
      halfRangeM: 0.005,
    });
  });

  it("shows nothing without a swing to read", () => {
    expect(sampleExtremes([])).toBeNull();
    expect(sampleExtremes([{ x: 0 }])).toBeNull();
    expect(sampleExtremes([{ x: Number.NaN }, { x: Number.NaN }])).toBeNull();
  });

  it("holds the out-of-water warning over the whole batch", () => {
    const swing = [
      { x: 0.004, q: 0 },
      { x: -0.006, q: 0 },
      { x: 0.001, q: 0 },
    ];
    expect(modelViolations(swing, 0.005, 0.2)).toEqual({ leftWater: true, slack: false });
    expect(modelViolations(swing, 0.01, 0.2)).toEqual({ leftWater: false, slack: false });
    expect(modelViolations([{ x: -0.25, q: 0 }], 1, 0.2).slack).toBe(true);
  });
});
