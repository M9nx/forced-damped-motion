import { describe, expect, it } from "vitest";
import {
  acceptFrequencyHz,
  acceptMassKilograms,
  gramsToKilograms,
  hertzToRadiansPerSecond,
  UnitError,
} from "./units";

describe("units", () => {
  it("converts 10 g and 50 Hz without clamping in-range values", () => {
    expect(gramsToKilograms(10)).toBe(0.01);
    expect(gramsToKilograms(10.5)).toBe(10.5 / 1000);
    expect(gramsToKilograms(10.5)).not.toBe(0.01);
    expect(hertzToRadiansPerSecond(50)).toBe(100 * Math.PI);
    expect(acceptFrequencyHz(50)).toBe(50);
    expect(acceptFrequencyHz(0)).toBe(0);
    expect(acceptMassKilograms(0.01)).toBe(0.01);
    expect(acceptMassKilograms(0.0105)).toBe(0.0105);
  });

  it("rejects out-of-range and non-finite values instead of clamping them", () => {
    expect(() => acceptFrequencyHz(50.1)).toThrow(UnitError);
    expect(() => acceptFrequencyHz(-0.1)).toThrow(UnitError);
    expect(() => acceptFrequencyHz(Number.NaN)).toThrow(UnitError);
    expect(() => acceptFrequencyHz(Number.POSITIVE_INFINITY)).toThrow(UnitError);
    expect(() => acceptMassKilograms(0)).toThrow(UnitError);
    expect(() => acceptMassKilograms(-0.01)).toThrow(UnitError);
    expect(() => gramsToKilograms(Number.NaN)).toThrow(UnitError);
    expect(() => hertzToRadiansPerSecond(Number.POSITIVE_INFINITY)).toThrow(UnitError);
  });
});
