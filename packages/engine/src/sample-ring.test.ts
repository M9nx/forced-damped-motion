import { describe, expect, it } from "vitest";
import { SampleRing } from "./sample-ring";

describe("sample ring", () => {
  it("keeps the newest samples once the capacity is full", () => {
    const ring = new SampleRing(3);
    ring.push(0, 0, 0);
    ring.push(1, 1, 0.1);
    ring.push(2, 2, 0.2);
    ring.push(3, 3, 0.3);
    expect(ring.values()).toEqual([
      { t: 1, x: 1, q: 0.1 },
      { t: 2, x: 2, q: 0.2 },
      { t: 3, x: 3, q: 0.3 },
    ]);
  });

  it("keeps a trailing window dense enough to show oscillation", () => {
    const ring = new SampleRing(20);
    for (let index = 0; index < 10; index += 1) {
      ring.push(index, index, index);
    }
    expect(ring.trailing(2.5, 100).map((sample) => sample.t)).toEqual([7, 8, 9]);
  });

  it("downsamples without inventing points", () => {
    const ring = new SampleRing(10);
    for (let index = 0; index < 5; index += 1) {
      ring.push(index, index, index * 0.1);
    }
    expect(ring.downsample(3)).toEqual([
      { t: 0, x: 0, q: 0 },
      { t: 2, x: 2, q: 0.2 },
      { t: 4, x: 4, q: 0.4 },
    ]);
  });
});

describe("sample ring spans", () => {
  it("finds a time span after the buffer wraps, without copying it", () => {
    const ring = new SampleRing(4);
    for (let index = 0; index < 10; index += 1) {
      ring.push(index, index * 2, 0);
    }
    expect(ring.firstIndexAtOrAfter(7.5)).toBe(2);
    const seen: number[] = [];
    ring.forEachSince(7, (t) => seen.push(t));
    expect(seen).toEqual([7, 8, 9]);
    expect(ring.trailing(1.5, 10).map((sample) => sample.t)).toEqual([8, 9]);
    expect(ring.at(0)?.t).toBe(6);
    expect(ring.at(4)).toBeUndefined();
  });
});
