import type { LabReading } from "./types";

const SAME_FREQUENCY_HZ = 1e-6;

export function upsertReading(rows: LabReading[], next: LabReading): LabReading[] {
  const index = rows.findIndex(
    (row) =>
      row.source === next.source &&
      row.method === next.method &&
      row.configKey === next.configKey &&
      Math.abs(row.frequencyHz - next.frequencyHz) < SAME_FREQUENCY_HZ,
  );
  if (index < 0) {
    return [...rows, next];
  }
  const prior = rows[index];
  if (!prior) {
    return [...rows, next];
  }
  const copy = rows.slice();
  copy[index] = { ...next, id: prior.id };
  return copy;
}
