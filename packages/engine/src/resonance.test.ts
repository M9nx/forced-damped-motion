import { describe, expect, it } from "vitest";
import type { InitConfig, SimEvent, SweepProgressEvent } from "@forced-damped/contracts";
import { naturalFrequencyHz, resonancePeakHz, steadyAmplitudeM } from "./analysis";
import { ForcedDampedExperiment, ILLUSTRATIVE_MODEL } from "./experiments/forced-damped/experiment";
import { estimatePeak, planRefinement, type SweepPoint } from "./experiments/forced-damped/sweep";
import { createSession } from "./session";

let serial = 0;
function command(runId: string | null, body: Record<string, unknown>): Record<string, unknown> {
  serial += 1;
  return { protocolVersion: 1, commandId: `res-${serial}`, runId, ...body };
}

function started(config: InitConfig): {
  events: SimEvent[];
  session: ReturnType<typeof createSession>;
  runId: string;
} {
  const events: SimEvent[] = [];
  const session = createSession((event) => events.push(event));
  session.handle(command(null, { type: "init", config }));
  const ack = events.find((event) => event.type === "ack");
  if (!ack || ack.type !== "ack") {
    throw new Error("init failed");
  }
  return { events, session, runId: ack.runId };
}

function finished(events: SimEvent[]): SweepProgressEvent | undefined {
  const done = events.find((event) => event.type === "sweep.progress" && event.done);
  return done && done.type === "sweep.progress" ? done : undefined;
}

function search(config: InitConfig): SweepProgressEvent {
  const box = started(config);
  const f0 = naturalFrequencyHz(config.massKg, config.stiffnessNpm);
  const low = f0 * 0.5;
  const high = f0 * 1.5;
  box.session.handle(
    command(box.runId, {
      type: "sweep.start",
      frequencyStartHz: low,
      frequencyStopHz: high,
      stepHz: (high - low) / 20,
      refine: 2,
    }),
  );
  for (let tick = 0; tick < 2000 && !finished(box.events); tick += 1) {
    box.session.advance(1 / 60);
  }
  const done = finished(box.events);
  box.session.dispose();
  if (!done) {
    throw new Error("sweep did not finish");
  }
  return done;
}

const model: InitConfig = { ...ILLUSTRATIVE_MODEL, frequencyHz: 5 };

describe("resonance search", () => {
  it("measures fr and the peak amplitude from solver readings", () => {
    const done = search(model);
    const peak = done.peak;
    const fr = resonancePeakHz(model.massKg, model.stiffnessNpm, model.dampingKgPerS);
    expect(peak).toBeTruthy();
    expect(fr).not.toBeNull();
    if (!peak || fr === null) {
      return;
    }
    const amax = steadyAmplitudeM({ ...model, frequencyHz: fr });
    expect(amax).not.toBeNull();
    expect(peak.bracketed).toBe(true);
    expect(Math.abs(peak.frequencyHz - fr)).toBeLessThan(peak.resolutionHz);
    expect(Math.abs(peak.amplitudeM - (amax ?? 0)) / (amax ?? 1)).toBeLessThan(1e-3);
    expect(peak.amplitudeM).toBeGreaterThanOrEqual(peak.sampleAmplitudeM);
  });

  it("follows a change of damping", () => {
    const lightly = { ...model, dampingKgPerS: 0.01 };
    const done = search(lightly);
    const fr = resonancePeakHz(lightly.massKg, lightly.stiffnessNpm, lightly.dampingKgPerS);
    expect(done.peak && fr !== null && Math.abs(done.peak.frequencyHz - fr)).toBeLessThan(0.01);
  });

  it("does not claim a bracketed peak when the system has none", () => {
    const done = search({ ...model, dampingKgPerS: 0.5 });
    expect(resonancePeakHz(0.01, 10, 0.5)).toBeNull();
    expect(done.peak?.bracketed ?? false).toBe(false);
  });

  it("cancels in the middle of a slow point instead of after it", () => {
    const box = started({ ...model, massKg: 0.25, dampingKgPerS: 0.01, frequencyHz: 1 });
    box.session.handle(
      command(box.runId, {
        type: "sweep.start",
        frequencyStartHz: 0.5,
        frequencyStopHz: 1.5,
        stepHz: 0.25,
      }),
    );
    box.session.advance(1 / 60);
    expect(finished(box.events)).toBeUndefined();
    box.session.handle(command(box.runId, { type: "sweep.cancel" }));
    box.session.advance(1 / 60);
    expect(finished(box.events)?.cancelled).toBe(true);
    box.session.dispose();
  });
});

describe("resonance helpers", () => {
  const reading = (amplitudeM: number, settled = true) => ({
    frequencyHz: 0,
    amplitudeM,
    offsetM: 0,
    settled,
    settlingStatus: settled ? ("settled" as const) : ("settling" as const),
    timestamp: 0,
  });

  it("refines around the best settled point and flags an edge maximum", () => {
    const points: SweepPoint[] = [
      { frequencyHz: 1, reading: reading(1) },
      { frequencyHz: 2, reading: reading(3) },
      { frequencyHz: 3, reading: reading(9, false) },
    ];
    const refined = planRefinement(points, 1, 0, 50);
    expect(refined?.bracketed).toBe(true);
    expect(refined?.plan.frequenciesHz[0]).toBeCloseTo(1, 12);
    expect(refined?.plan.frequenciesHz.at(-1)).toBeCloseTo(3, 12);
    const edge = planRefinement([points[0]!, points[1]!], 1, 0, 50);
    expect(edge?.bracketed).toBe(false);
  });

  it("fits a parabola vertex inside the bracket", () => {
    const parabola = (f: number) => 10 - (f - 2.3) ** 2;
    const points = [1, 2, 3].map((f) => ({ frequencyHz: f, reading: reading(parabola(f)) }));
    const peak = estimatePeak(points, 1, true);
    expect(peak?.frequencyHz).toBeCloseTo(2.3, 9);
    expect(peak?.amplitudeM).toBeCloseTo(10, 9);
    expect(peak?.sampleFrequencyHz).toBe(2);
  });
});

describe("water band", () => {
  it("uses the configured band for the immersion flag without starting a new run", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize({ ...model, immersionHalfRangeM: 0.02 }, { x: 0.03, v: 0, theta: 0 });
    expect(experiment.snapshot().immersionValid).toBe(false);
    const applied = experiment.applyCommand({ type: "patch", patch: { immersionHalfRangeM: 0.04 } });
    expect(applied).toEqual({ ok: true, bumpRevision: true, newRun: false, status: "state" });
    expect(experiment.snapshot().immersionValid).toBe(true);
    expect(experiment.snapshot().massPositionM).toBe(0.03);
    expect(experiment.applyCommand({ type: "patch", patch: { immersionHalfRangeM: 0 } }).ok).toBe(
      false,
    );
  });
});
