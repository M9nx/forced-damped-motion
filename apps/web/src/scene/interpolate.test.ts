import { describe, expect, it } from "vitest";
import {
  interpolateMeters,
  interpolationAlpha,
  rememberSnapshot,
  type SnapshotSample,
} from "./interpolate";

function sample(overrides: Partial<SnapshotSample>): SnapshotSample {
  return {
    runId: "run-1",
    seq: 1,
    tSec: 0,
    massPositionM: 0,
    anchorM: 0.005,
    receivedAt: 1000,
    ...overrides,
  };
}

describe("snapshot interpolation", () => {
  it("stays between the two solver samples", () => {
    expect(interpolateMeters(0.01, 0.03, 0)).toBe(0.01);
    expect(interpolateMeters(0.01, 0.03, 0.25)).toBe(0.015);
    expect(interpolateMeters(0.01, 0.03, 1)).toBe(0.03);
    expect(interpolateMeters(0.01, 0.03, 4)).toBe(0.03);
    expect(interpolateMeters(0.01, 0.03, -1)).toBe(0.01);
  });

  it("holds the newest sample when simulation time is not advancing", () => {
    const previous = sample({ seq: 1, tSec: 0.2, massPositionM: 0.01, receivedAt: 1000 });
    const latest = sample({ seq: 2, tSec: 0.2, massPositionM: 0.01, receivedAt: 1020 });
    expect(interpolationAlpha(1100, previous, latest)).toBe(1);
  });

  it("drops the previous run when the solver resets", () => {
    const older = sample({ seq: 4, massPositionM: 0.02, receivedAt: 1000 });
    const reset = sample({ runId: "run-2", seq: 5, tSec: 0, massPositionM: 0, receivedAt: 1100 });
    const buffer = rememberSnapshot([older, older], reset);
    expect(buffer[0]?.massPositionM).toBe(0);
    expect(buffer[1]?.runId).toBe("run-2");
  });
});
