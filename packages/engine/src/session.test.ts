import { describe, expect, it } from "vitest";
import type { InitConfig, SimEvent, SnapshotEvent } from "@forced-damped/contracts";
import { steadyAmplitudeM } from "./analysis";
import { ILLUSTRATIVE_MODEL } from "./experiments/forced-damped/experiment";
import { COMMAND_BURST, createSession, MAX_CATCH_UP_SEC } from "./session";

const config: InitConfig = {
  ...ILLUSTRATIVE_MODEL,
  frequencyHz: 5,
};

function harness(): { events: SimEvent[]; session: ReturnType<typeof createSession> } {
  const events: SimEvent[] = [];
  const session = createSession((event) => {
    events.push(event);
  });
  return { events, session };
}

let serial = 0;
function envelope(
  runId: string | null,
  body: Record<string, unknown>,
): Record<string, unknown> {
  serial += 1;
  return {
    protocolVersion: 1,
    commandId: `cmd-${serial}`,
    runId,
    ...body,
  };
}

function initSession(
  box: ReturnType<typeof harness>,
  overrides: Partial<InitConfig> = {},
): string {
  box.session.handle(
    envelope(null, {
      type: "init",
      config: { ...config, ...overrides },
    }),
  );
  const ack = box.events.find((event) => event.type === "ack");
  if (!ack || ack.type !== "ack") {
    throw new Error("init did not ack");
  }
  return ack.runId;
}

function snapshots(events: SimEvent[]): SnapshotEvent[] {
  return events.filter((event): event is SnapshotEvent => event.type === "state.snapshot");
}

function lastSnapshot(events: SimEvent[]): SnapshotEvent {
  const frames = snapshots(events);
  const frame = frames[frames.length - 1];
  if (!frame) {
    throw new Error("no snapshot");
  }
  return frame;
}

describe("createSession", () => {
  it("is deterministic for the same command list", () => {
    const drive = (): string[] => {
      serial = 0;
      const box = harness();
      const runId = initSession(box);
      box.session.handle(envelope(runId, { type: "sim.start" }));
      box.session.advance(1 / 60);
      box.session.handle(envelope(runId, { type: "motor.setFrequency", frequencyHz: 8 }));
      box.session.advance(1 / 60);
      box.session.handle(envelope(runId, { type: "sim.pause" }));
      box.session.advance(0.2);
      box.session.handle(envelope(runId, { type: "sim.reset" }));
      const reset = [...box.events].reverse().find((event) => event.type === "ack");
      const nextRun = reset && reset.type === "ack" ? reset.runId : runId;
      box.session.advance(1 / 60);
      box.session.handle(envelope(nextRun, { type: "measurement.request" }));
      box.session.dispose();
      return box.events.map((event) => JSON.stringify(event));
    };
    expect(drive()).toEqual(drive());
  });

  it("freezes simulation time while paused", () => {
    const box = harness();
    const runId = initSession(box);
    box.session.handle(envelope(runId, { type: "sim.start" }));
    box.session.advance(0.2);
    const moving = lastSnapshot(box.events).tSec;
    expect(moving).toBeGreaterThan(0);
    box.session.handle(envelope(runId, { type: "sim.pause" }));
    const frozen = lastSnapshot(box.events).tSec;
    const count = snapshots(box.events).length;
    box.session.advance(5);
    expect(lastSnapshot(box.events).tSec).toBe(frozen);
    expect(snapshots(box.events)).toHaveLength(count);
    expect(frozen).toBeGreaterThanOrEqual(moving);
  });

  it("keeps phase on a frequency edit and does not adopt the analytical amplitude", () => {
    const box = harness();
    const runId = initSession(box);
    box.session.handle(envelope(runId, { type: "sim.start" }));
    box.session.advance(0.45);
    box.session.handle(envelope(runId, { type: "sim.pause" }));
    const before = lastSnapshot(box.events);
    box.session.handle(envelope(runId, { type: "motor.setFrequency", frequencyHz: 12 }));
    const after = lastSnapshot(box.events);
    expect(after.runId).toBe(before.runId);
    expect(after.configRevision).toBe(before.configRevision + 1);
    expect(after.massPositionM).toBe(before.massPositionM);
    expect(after.motorPhaseRad).toBe(before.motorPhaseRad);
    expect(after.tSec).toBe(before.tSec);
    const separated = [1, 8, 12, 20, 30].find((frequencyHz) => {
      const predicted = steadyAmplitudeM({
        massKg: 0.01,
        stiffnessNpm: 10,
        dampingKgPerS: 0.04,
        strokeM: 0.005,
        frequencyHz,
        frequencyMinHz: 0,
        frequencyMaxHz: 50,
      });
      return predicted !== null && Math.abs(before.massPositionM - predicted) > 1e-3;
    });
    expect(separated).toBeDefined();
    if (separated === undefined) {
      return;
    }
    box.session.handle(envelope(runId, { type: "motor.setFrequency", frequencyHz: separated }));
    const held = lastSnapshot(box.events);
    expect(held.massPositionM).toBe(before.massPositionM);
    expect(held.motorPhaseRad).toBe(before.motorPhaseRad);
    expect(held.runId).toBe(before.runId);
  });

  it("accepts 50 Hz and 10 g unchanged", () => {
    const box = harness();
    const runId = initSession(box, { massKg: 0.02, frequencyHz: 0 });
    expect(lastSnapshot(box.events).accelerationMps2).toBeCloseTo(2.5, 12);
    box.session.handle(envelope(runId, { type: "mass.attach", massG: 10 }));
    const attached = lastSnapshot(box.events);
    expect(attached.runId).not.toBe(runId);
    expect(attached.tSec).toBe(0);
    expect(attached.accelerationMps2).toBeCloseTo(5, 12);
    const nextRun = attached.runId;
    box.session.handle(envelope(nextRun, { type: "motor.setFrequency", frequencyHz: 50 }));
    const status = [...box.events].reverse().find((event) => event.type === "run.status");
    expect(status && status.type === "run.status" ? status.frequencyHz : null).toBe(50);
    const before = snapshots(box.events).length;
    box.session.handle(envelope(nextRun, { type: "motor.setFrequency", frequencyHz: 50.1 }));
    const error = box.events[box.events.length - 1];
    expect(error?.type).toBe("error");
    if (error?.type === "error") {
      expect(error.code).toBe("invalid_config");
    }
    expect(snapshots(box.events)).toHaveLength(before);
    box.session.handle(envelope(nextRun, { type: "mass.attach", massG: 10.5 }));
    expect(lastSnapshot(box.events).accelerationMps2).toBeCloseTo(0.05 / 0.0105, 8);
  });

  it("rejects malformed, stale, and over-rate commands without changing state", () => {
    const box = harness();
    const runId = initSession(box);
    const before = JSON.stringify(lastSnapshot(box.events));
    box.session.handle({
      protocolVersion: 1,
      commandId: "nan-frequency",
      runId,
      type: "motor.setFrequency",
      frequencyHz: Number.NaN,
    });
    expect(box.events[box.events.length - 1]).toMatchObject({
      type: "error",
      code: "invalid_command",
    });
    expect(JSON.stringify(lastSnapshot(box.events))).toBe(before);
    box.session.handle(envelope("run-999", { type: "sim.pause" }));
    expect(box.events[box.events.length - 1]).toMatchObject({ type: "error", code: "stale_run" });
    expect(JSON.stringify(lastSnapshot(box.events))).toBe(before);

    for (let index = 0; index < COMMAND_BURST - 1; index += 1) {
      box.session.handle(envelope(runId, { type: "sim.pause" }));
    }
    const parked = JSON.stringify(lastSnapshot(box.events));
    box.session.handle(envelope(runId, { type: "motor.setFrequency", frequencyHz: 9 }));
    expect(box.events[box.events.length - 1]).toMatchObject({ type: "error", code: "rate_limited" });
    expect(JSON.stringify(lastSnapshot(box.events))).toBe(parked);
  });

  it("measures 50 Hz from the session independently of the 60 Hz snapshots", () => {
    const box = harness();
    const runId = initSession(box, { frequencyHz: 50 });
    box.session.handle(envelope(runId, { type: "sim.start" }));
    const frames = 6 * 60;
    for (let index = 0; index < frames; index += 1) {
      box.session.advance(1 / 60);
    }
    box.session.handle(envelope(runId, { type: "measurement.request" }));
    const reading = [...box.events].reverse().find((event) => event.type === "measurement.ready");
    expect(reading?.type).toBe("measurement.ready");
    if (reading?.type !== "measurement.ready" || reading.amplitudeM === null) {
      throw new Error("missing session measurement");
    }
    const predicted = steadyAmplitudeM({
      massKg: 0.01,
      stiffnessNpm: 10,
      dampingKgPerS: 0.04,
      strokeM: 0.005,
      frequencyHz: 50,
      frequencyMinHz: 0,
      frequencyMaxHz: 50,
    });
    expect(predicted).not.toBeNull();
    if (predicted === null) {
      return;
    }
    expect(reading.settled).toBe(true);
    expect(Math.abs(reading.amplitudeM - predicted) / predicted).toBeLessThan(0.01);
    const framesAfterStart = snapshots(box.events).filter((frame) => frame.tSec > 0);
    expect(framesAfterStart.length).toBeLessThan(400);
    expect(framesAfterStart.length).toBeGreaterThan(300);
    const tail = framesAfterStart.filter((frame) => frame.tSec >= 4).map((frame) => frame.massPositionM);
    const halfPeak = (values: number[]): number =>
      (Math.max(...values) - Math.min(...values)) / 2;
    const even = tail.filter((_, index) => index % 2 === 0);
    const odd = tail.filter((_, index) => index % 2 === 1);
    const evenError = Math.abs(halfPeak(even) - predicted) / predicted;
    const oddError = Math.abs(halfPeak(odd) - predicted) / predicted;
    expect(Math.max(evenError, oddError)).toBeGreaterThan(0.05);
    expect(Math.abs(reading.amplitudeM - predicted) / predicted).toBeLessThan(0.01);
  });

  it("caps catch-up and scales playback without changing frequency", () => {
    const capped = harness();
    const cappedRun = initSession(capped);
    capped.session.handle(envelope(cappedRun, { type: "sim.start" }));
    capped.session.advance(2);
    const open = harness();
    const openRun = initSession(open);
    open.session.handle(envelope(openRun, { type: "sim.start" }));
    open.session.advance(MAX_CATCH_UP_SEC);
    expect(
      Math.abs(lastSnapshot(capped.events).tSec - lastSnapshot(open.events).tSec),
    ).toBeLessThan(0.002);

    const slow = harness();
    const slowRun = initSession(slow);
    slow.session.handle(envelope(slowRun, { type: "sim.setPlaybackRate", playbackRate: 0.25 }));
    const status = [...slow.events].reverse().find((event) => event.type === "run.status");
    expect(status && status.type === "run.status" ? status.playbackRate : null).toBe(0.25);
    expect(status && status.type === "run.status" ? status.frequencyHz : null).toBe(5);
    slow.session.handle(envelope(slowRun, { type: "sim.start" }));
    slow.session.advance(1);
    expect(lastSnapshot(slow.events).tSec).toBeGreaterThan(0.2);
    expect(lastSnapshot(slow.events).tSec).toBeLessThan(0.27);
  });

  it("replays an identical command id and rejects a reused id with a new body", () => {
    const box = harness();
    const first = {
      protocolVersion: 1,
      commandId: "same-init",
      runId: null,
      type: "init",
      config,
    };
    box.session.handle(first);
    const afterFirst = box.events.length;
    box.session.handle(first);
    expect(box.events).toHaveLength(afterFirst + 1);
    expect(box.events[box.events.length - 1]).toMatchObject({ type: "ack", runId: "run-1" });
    expect(snapshots(box.events)).toHaveLength(1);
    box.session.handle({ ...first, config: { ...config, frequencyHz: 9 } });
    expect(box.events[box.events.length - 1]).toMatchObject({
      type: "error",
      code: "duplicate_command_id",
    });
    expect(snapshots(box.events)).toHaveLength(1);
  });

  it("holds the anchor when the motor stops", () => {
    const box = harness();
    const runId = initSession(box);
    box.session.handle(envelope(runId, { type: "sim.start" }));
    box.session.advance(0.3);
    box.session.handle(envelope(runId, { type: "motor.setEnabled", enabled: false }));
    const held = lastSnapshot(box.events);
    box.session.advance(0.4);
    const later = lastSnapshot(box.events);
    expect(later.motorPhaseRad).toBe(held.motorPhaseRad);
    expect(later.anchorM).toBeCloseTo(held.anchorM, 12);
    expect(later.anchorM).not.toBe(0);
    expect(later.tSec).toBeGreaterThan(held.tSec);
  });
});
