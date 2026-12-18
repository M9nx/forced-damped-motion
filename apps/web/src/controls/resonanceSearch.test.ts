import { describe, expect, it } from "vitest";
import { naturalFrequencyHz, planSweep } from "@forced-damped/engine";
import { resonanceSearchRange } from "./resonanceSearch";

describe("resonance search range", () => {
  it("brackets f0 inside the motor range and plans a valid sweep", () => {
    for (const massKg of [0.01, 0.05, 0.25]) {
      const range = resonanceSearchRange(massKg, 10);
      const f0 = naturalFrequencyHz(massKg, 10);
      expect(range.fromHz).toBeLessThan(f0);
      expect(range.toHz).toBeGreaterThan(f0);
      expect(range.refine).toBe(2);
      expect(planSweep(range.fromHz, range.toHz, range.stepHz, 0, 50).ok).toBe(true);
    }
  });

  it("stays inside 0–50 Hz for a stiff light setup", () => {
    const range = resonanceSearchRange(0.001, 1000);
    expect(range.toHz).toBeLessThanOrEqual(50);
    expect(planSweep(range.fromHz, range.toHz, range.stepHz, 0, 50).ok).toBe(true);
  });
});
