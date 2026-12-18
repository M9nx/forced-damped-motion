export interface SolverSample {
  t: number;
  x: number;
  q: number;
}

/**
 * Fixed-capacity history of solver samples, oldest first.
 * Sample times must be non-decreasing between clears; windowed reads rely on that
 * to find their start by binary search instead of copying the whole buffer.
 */
export class SampleRing {
  private readonly buffer: SolverSample[] = [];
  private head = 0;
  private count = 0;

  constructor(private readonly capacity: number) {
    if (!(capacity >= 1)) {
      throw new Error("sample capacity must be positive");
    }
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.buffer.length = 0;
    this.head = 0;
    this.count = 0;
  }

  push(t: number, x: number, q: number): void {
    if (this.count < this.capacity) {
      this.buffer.push({ t, x, q });
      this.count += 1;
      return;
    }
    const slot = this.buffer[this.head];
    if (!slot) {
      return;
    }
    slot.t = t;
    slot.x = x;
    slot.q = q;
    this.head = (this.head + 1) % this.capacity;
  }

  /** Sample at logical index (0 = oldest). The returned object is live: do not keep it. */
  at(index: number): SolverSample | undefined {
    if (index < 0 || index >= this.count) {
      return undefined;
    }
    if (this.count < this.capacity) {
      return this.buffer[index];
    }
    return this.buffer[(this.head + index) % this.capacity];
  }

  /** Logical index of the first sample with `t >= tStart`, or `size` when none. */
  firstIndexAtOrAfter(tStart: number): number {
    let low = 0;
    let high = this.count;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const sample = this.at(middle);
      if (sample && sample.t < tStart) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }

  /** Visit samples with `t >= tStart`, oldest first, without allocating copies. */
  forEachSince(tStart: number, visit: (t: number, x: number, q: number) => void): void {
    for (let index = this.firstIndexAtOrAfter(tStart); index < this.count; index += 1) {
      const sample = this.at(index);
      if (sample) {
        visit(sample.t, sample.x, sample.q);
      }
    }
  }

  values(): SolverSample[] {
    return this.copyFrom(0);
  }

  /** Evenly spaced subset for plot transport. Never invents values. */
  downsample(maxPoints: number): SolverSample[] {
    return decimate(this.values(), maxPoints);
  }

  /** Recent samples only, then decimated. Stretching the whole history aliases a 5 Hz wave. */
  trailing(spanSec: number, maxPoints: number): SolverSample[] {
    const last = this.at(this.count - 1);
    if (!last || !(spanSec > 0)) {
      return decimate(this.values(), maxPoints);
    }
    return decimate(this.copyFrom(this.firstIndexAtOrAfter(last.t - spanSec)), maxPoints);
  }

  private copyFrom(start: number): SolverSample[] {
    const out: SolverSample[] = [];
    for (let index = start; index < this.count; index += 1) {
      const sample = this.at(index);
      if (sample) {
        out.push({ t: sample.t, x: sample.x, q: sample.q });
      }
    }
    return out;
  }
}

function decimate(samples: SolverSample[], maxPoints: number): SolverSample[] {
  if (samples.length <= maxPoints || maxPoints < 2) {
    return samples;
  }
  const out: SolverSample[] = [];
  const last = samples.length - 1;
  for (let index = 0; index < maxPoints; index += 1) {
    const source = Math.round((index * last) / (maxPoints - 1));
    const sample = samples[source];
    if (sample) {
      out.push(sample);
    }
  }
  return out;
}
