export type ReadingSource = "manual" | "simulated" | "theoretical";

/** How a reading was taken, for the table and the CSV. */
export type ReadingMethod = "measure" | "sweep" | "fr search" | "formula" | "manual";

export interface LabReading {
  id: string;
  frequencyHz: number;
  amplitudeM: number | null;
  offsetM: number | null;
  source: ReadingSource;
  method: ReadingMethod;
  settled: boolean;
  /** Simulated time of the reading (s), or null for a manual row. */
  simTimeSec: number | null;
  /** Wall-clock time the row was recorded, ISO 8601. */
  recordedAt: string;
  configKey: string;
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
  note: string;
}

export function configKeyOf(parts: {
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
}): string {
  return [
    parts.massKg.toPrecision(12),
    parts.stiffnessNpm.toPrecision(12),
    parts.dampingKgPerS.toPrecision(12),
    parts.strokeM.toPrecision(12),
  ].join("|");
}
