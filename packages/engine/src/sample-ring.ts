export interface SolverSample {
  t: number;
  x: number;
  q: number;
}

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

  values(): SolverSample[] {
    const out: SolverSample[] = [];
    if (this.count < this.capacity) {
      for (let index = 0; index < this.count; index += 1) {
        const sample = this.buffer[index];
        if (sample) {
          out.push({ t: sample.t, x: sample.x, q: sample.q });
        }
      }
      return out;
    }
    for (let index = 0; index < this.capacity; index += 1) {
      const sample = this.buffer[(this.head + index) % this.capacity];
      if (sample) {
        out.push({ t: sample.t, x: sample.x, q: sample.q });
      }
    }
    return out;
  }

  /** Evenly spaced subset for plot transport. Never invents values. */
  downsample(maxPoints: number): SolverSample[] {
    return decimate(this.values(), maxPoints);
  }

  /** Recent samples only, then decimated. Stretching the whole history aliases a 5 Hz wave. */
  trailing(spanSec: number, maxPoints: number): SolverSample[] {
    const all = this.values();
    const last = all[all.length - 1];
    if (!last || !(spanSec > 0)) {
      return decimate(all, maxPoints);
    }
    const start = last.t - spanSec;
    const slice = all.filter((sample) => sample.t >= start);
    return decimate(slice, maxPoints);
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
