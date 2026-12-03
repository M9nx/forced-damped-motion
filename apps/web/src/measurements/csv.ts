import type { LabReading } from "./types";

function escapeCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function readingsToCsv(rows: LabReading[]): string {
  const header = [
    "frequency_Hz",
    "amplitude_m",
    "offset_m",
    "source",
    "settled",
    "mass_kg",
    "stiffness_N_per_m",
    "damping_kg_per_s",
    "stroke_m",
    "config_key",
    "note",
  ];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(
      [
        String(row.frequencyHz),
        row.amplitudeM === null ? "" : String(row.amplitudeM),
        row.offsetM === null ? "" : String(row.offsetM),
        row.source,
        row.settled ? "true" : "false",
        String(row.massKg),
        String(row.stiffnessNpm),
        String(row.dampingKgPerS),
        String(row.strokeM),
        row.configKey,
        escapeCell(row.note),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
