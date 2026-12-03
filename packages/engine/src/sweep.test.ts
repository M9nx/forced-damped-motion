import { describe, expect, it } from "vitest";
import type { InitConfig, SimEvent } from "@forced-damped/contracts";
import { steadyAmplitudeM } from "./analysis";
import { ILLUSTRATIVE_MODEL } from "./experiments/forced-damped/experiment";
import { planSweep } from "./experiments/forced-damped/sweep";
import { createSession } from "./session";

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
function envelope(runId: string | null, body: Record<string, unknown>): Record<string, unknown> {
  serial += 1;
  return {
    protocolVersion: 1,
    commandId: `sweep-${serial}`,
    runId,
    ...body,
  };
}

describe("offline sweep", () => {
  it("plans inclusive frequency points without inventing values", () => {
    const planned = planSweep(1, 2, 0.5, 0, 50);
    expect(planned.ok).toBe(true);
    if (!planned.ok) {
      return;
    }
    expect(planned.plan.frequenciesHz).toEqual([1, 1.5, 2]);
  });

  it("emits simulated sweep points from the solver, not analytical amplitudes as state", () => {
    serial = 0;
    const box = harness();
    box.session.handle(
      envelope(null, {
        type: "init",
        config,
      }),
    );
    const ack = box.events.find((event) => event.type === "ack");
    if (!ack || ack.type !== "ack") {
      throw new Error("init failed");
    }
    const runId = ack.runId;
    box.session.handle(
      envelope(runId, {
        type: "sweep.start",
        frequencyStartHz: 4,
        frequencyStopHz: 6,
        stepHz: 1,
      }),
    );
    for (let tick = 0; tick < 20; tick += 1) {
      box.session.advance(1 / 60);
    }
    const progress = box.events.filter((event) => event.type === "sweep.progress");
    const measurements = box.events.filter((event) => event.type === "measurement.ready");
    const done = progress.find((event) => event.type === "sweep.progress" && event.done);
    expect(done && done.type === "sweep.progress" && done.cancelled).toBe(false);
    expect(measurements.length).toBeGreaterThanOrEqual(3);
    for (const event of measurements) {
      if (event.type !== "measurement.ready") {
        continue;
      }
      expect(event.source).toBe("simulated");
      const analytical = steadyAmplitudeM({
        ...ILLUSTRATIVE_MODEL,
        frequencyHz: event.frequencyHz,
        frequencyMinHz: 0,
        frequencyMaxHz: 50,
      });
      if (event.settled && event.amplitudeM !== null && analytical !== null) {
        expect(Math.abs(event.amplitudeM - analytical) / analytical).toBeLessThan(0.05);
      }
    }
    box.session.dispose();
  });

  it("returns a theoretical measurement without driving the live mass to that amplitude", () => {
    serial = 0;
    const box = harness();
    box.session.handle(envelope(null, { type: "init", config }));
    const ack = box.events.find((event) => event.type === "ack");
    if (!ack || ack.type !== "ack") {
      throw new Error("init failed");
    }
    box.session.handle(
      envelope(ack.runId, {
        type: "measurement.request",
        source: "theoretical",
      }),
    );
    const measurement = box.events.find((event) => event.type === "measurement.ready");
    const snapshot = [...box.events].reverse().find((event) => event.type === "state.snapshot");
    expect(measurement && measurement.type === "measurement.ready" && measurement.source).toBe(
      "theoretical",
    );
    expect(snapshot && snapshot.type === "state.snapshot" && snapshot.massPositionM).toBe(0);
    box.session.dispose();
  });
});
