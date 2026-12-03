import { describe, expect, it } from "vitest";
import { verticalSpringPaths } from "./parametricSpring";

describe("verticalSpringPaths", () => {
  it("draws a front wire and a back wire that grow with the span", () => {
    const short = verticalSpringPaths(100, 0, 80);
    const long = verticalSpringPaths(100, 0, 280);
    expect(short.front.startsWith("M ")).toBe(true);
    expect(short.back.length).toBeGreaterThan(10);
    expect(long.front.length).toBeGreaterThan(short.front.length);
  });
});