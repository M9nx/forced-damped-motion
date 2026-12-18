import { describe, expect, it } from "vitest";
import { escapeCell, readingsToCsv } from "./csv";
import type { LabReading } from "./types";

describe("readingsToCsv", () => {
  it("includes units in headers and source/settled/config fields", () => {
    const row: LabReading = {
      id: "1",
      frequencyHz: 5,
      amplitudeM: 0.01,
      offsetM: 0,
      source: "simulated",
      method: "measure",
      settled: true,
      simTimeSec: 3.2,
      recordedAt: "2026-12-18T10:00:00.000Z",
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

  it("records how and when each reading was taken", () => {
    const csv = readingsToCsv([]);
    expect(csv.split("\n")[0]).toContain("method,settled,sim_time_s,recorded_at");
  });

  it("keeps free text from running as a spreadsheet formula", () => {
    expect(escapeCell("=1+1")).toBe("'=1+1");
    expect(escapeCell("-3 mm, low")).toBe(`"'-3 mm, low"`);
    expect(escapeCell("line\rbreak")).toBe('"line\rbreak"');
    expect(escapeCell("plain")).toBe("plain");
  });
});
