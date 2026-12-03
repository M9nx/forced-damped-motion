export type ReadingSource = "manual" | "simulated" | "theoretical";

export interface LabReading {
  id: string;
  frequencyHz: number;
  amplitudeM: number | null;
  offsetM: number | null;
  source: ReadingSource;
  settled: boolean;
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
