import { describe, expect, it } from "vitest";
import { upsertReading } from "./readings";
import type { LabReading } from "./types";

function row(overrides: Partial<LabReading>): LabReading {
  return {
    id: "new",
    frequencyHz: 5,
    amplitudeM: 0.01,
    offsetM: 0,
    source: "simulated",
    method: "measure",
    settled: true,
    simTimeSec: 3.2,
    recordedAt: "2026-12-18T10:00:00.000Z",
    configKey: "same",
    massKg: 0.01,
    stiffnessNpm: 10,
    dampingKgPerS: 0.04,
    strokeM: 0.005,
    note: "",
    ...overrides,
  };
}

describe("upsertReading", () => {
  it("replaces the same source, config, and frequency instead of stacking rows", () => {
    const first = row({ id: "keep", amplitudeM: 0.01, settled: false, note: "not settled" });
    const next = row({ id: "new", amplitudeM: 0.039, settled: true, note: "" });
    const rows = upsertReading([first], next);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("keep");
    expect(rows[0]?.amplitudeM).toBe(0.039);
    expect(rows[0]?.settled).toBe(true);
  });

  it("keeps a different frequency and a manual row at the same frequency", () => {
    const simulated = row({ id: "s" });
    const manual = row({ id: "m", source: "manual" });
    const other = row({ id: "o", frequencyHz: 6, amplitudeM: 0.02 });
    expect(upsertReading([simulated, manual], other)).toHaveLength(3);
  });

  it("keeps a live reading when a sweep measures the same frequency", () => {
    const live = row({ id: "live", method: "measure" });
    const swept = row({ id: "swept", method: "sweep", amplitudeM: 0.0394 });
    const rows = upsertReading([live], swept);
    expect(rows.map((entry) => entry.id)).toEqual(["live", "swept"]);
  });
});
