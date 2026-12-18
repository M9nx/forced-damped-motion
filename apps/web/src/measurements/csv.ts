import type { LabReading } from "./types";

/**
 * Quote cells with separators, quotes, or line breaks. Free text that starts with a formula
 * character gets a leading apostrophe so a spreadsheet shows it instead of evaluating it.
 */
export function escapeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function readingsToCsv(rows: LabReading[]): string {
  const header = [
    "frequency_Hz",
    "amplitude_m",
    "offset_m",
    "source",
    "method",
    "settled",
    "sim_time_s",
    "recorded_at",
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
        row.method,
        row.settled ? "true" : "false",
        row.simTimeSec === null ? "" : String(Number(row.simTimeSec.toFixed(9))),
        row.recordedAt,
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
