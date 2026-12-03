import { describe, expect, it } from "vitest";
import { readingsToCsv } from "./csv";
import type { LabReading } from "./types";

describe("readingsToCsv", () => {
  it("includes units in headers and source/settled/config fields", () => {
    const row: LabReading = {
      id: "1",
      frequencyHz: 5,
      amplitudeM: 0.01,
      offsetM: 0,
      source: "simulated",
      settled: true,
      configKey: "a|b|c|d",
      massKg: 0.01,
      stiffnessNpm: 10,
      dampingKgPerS: 0.04,
      strokeM: 0.005,
      note: 'settled, "provisional"',
    };
    const csv = readingsToCsv([row]);
    expect(csv).toContain("frequency_Hz");
    expect(csv).toContain("amplitude_m");
    expect(csv).toContain("source");
    expect(csv).toContain("settled");
    expect(csv).toContain("simulated");
    expect(csv).toContain("true");
    expect(csv).toContain('"settled, ""provisional"""');
  });
});
