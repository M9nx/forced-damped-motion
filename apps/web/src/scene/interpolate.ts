export interface SnapshotSample {
  runId: string;
  seq: number;
  tSec: number;
  massPositionM: number;
  anchorM: number;
  receivedAt: number;
}

export function interpolationAlpha(
  now: number,
  previous: SnapshotSample,
  latest: SnapshotSample,
): number {
  if (latest.tSec === previous.tSec) {
    return 1;
  }
  const span = latest.receivedAt - previous.receivedAt;
  if (!(span > 0)) {
    return 1;
  }
  const raw = (now - latest.receivedAt) / span;
  if (raw <= 0) {
    return 0;
  }
  if (raw >= 1) {
    return 1;
  }
  return raw;
}

/** Blend two solver positions. Values outside 0..1 stay on the newer or older sample. */
export function interpolateMeters(older: number, newer: number, alpha: number): number {
  const span = alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha;
  return older + (newer - older) * span;
}

export function rememberSnapshot(
  buffer: readonly SnapshotSample[],
  next: SnapshotSample,
): readonly SnapshotSample[] {
  const latest = buffer[buffer.length - 1];
  if (!latest || next.runId !== latest.runId) {
    return [next, next];
  }
  if (next.seq <= latest.seq) {
    return buffer;
  }
  return [latest, next];
}
