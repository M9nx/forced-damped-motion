import { describe, expect, it } from "vitest";
import { rk4Step } from "./rk4";

describe("rk4", () => {
  it("integrates a constant slope exactly", () => {
    const step = rk4Step(0, [2], 0.5, () => [4]);
    expect(step[0]).toBeCloseTo(4, 12);
  });
});
