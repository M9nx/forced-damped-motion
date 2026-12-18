/**
 * Benchmark matrix for the docs wiki. Run with `pnpm bench` from the repository root.
 * Accuracy figures are deterministic. Timings depend on the machine and are labelled so.
 * Output: apps/web/src/docs/benchmarks.json, which the wiki renders as tables.
 */
import { writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import type { SimEvent } from "@forced-damped/contracts";
import {
  createSession,
  dampingRatio,
  ForcedDampedExperiment,
  mechanicalEnergy,
  naturalFrequencyHz,
  resonancePeakHz,
  steadyAmplitudeM,
} from "../src/index";

const SETUPS = [
  { name: "Illustrative default", massKg: 0.01, stiffnessNpm: 10, dampingKgPerS: 0.04, strokeM: 0.005 },
  { name: "Heavy mass, 250 g", massKg: 0.25, stiffnessNpm: 10, dampingKgPerS: 0.04, strokeM: 0.005 },
  { name: "Light damping", massKg: 0.01, stiffnessNpm: 10, dampingKgPerS: 0.005, strokeM: 0.005 },
  { name: "Heavy damping (no peak)", massKg: 0.01, stiffnessNpm: 10, dampingKgPerS: 0.5, strokeM: 0.005 },
  { name: "Stiff light spring", massKg: 0.001, stiffnessNpm: 200, dampingKgPerS: 0.02, strokeM: 0.002 },
] as const;

type Setup = (typeof SETUPS)[number];

function config(setup: Setup, frequencyHz: number) {
  return {
    massKg: setup.massKg,
    stiffnessNpm: setup.stiffnessNpm,
    dampingKgPerS: setup.dampingKgPerS,
    strokeM: setup.strokeM,
    frequencyHz,
  };
}

let serial = 0;
function runSweep(setup: Setup, body: Record<string, unknown>): { events: SimEvent[]; ms: number } {
  const events: SimEvent[] = [];
  const session = createSession((event) => events.push(event));
  serial += 1;
  session.handle({ protocolVersion: 1, commandId: `i${serial}`, runId: null, type: "init", config: config(setup, 1) });
  const ack = events.find((event) => event.type === "ack");
  if (!ack || ack.type !== "ack") {
    throw new Error(`init failed for ${setup.name}`);
  }
  const started = performance.now();
  session.handle({ protocolVersion: 1, commandId: `s${serial}`, runId: ack.runId, type: "sweep.start", ...body });
  for (let tick = 0; tick < 200_000; tick += 1) {
    if (events.some((event) => event.type === "sweep.progress" && event.done)) {
      break;
    }
    session.advance(1 / 60);
  }
  const ms = performance.now() - started;
  session.dispose();
  return { events, ms };
}

function round(value: number, digits: number): number {
  return Number(value.toPrecision(digits));
}

test("benchmark matrix", () => {
  const accuracy = SETUPS.map((setup) => {
    const f0 = naturalFrequencyHz(setup.massKg, setup.stiffnessNpm);
    const { events } = runSweep(setup, { frequencyStartHz: 0.5, frequencyStopHz: 50, stepHz: 0.5 });
    const bands = { below: 0, near: 0, above: 0 };
    const counts = { below: 0, near: 0, above: 0 };
    let settled = 0;
    let total = 0;
    for (const event of events) {
      if (event.type !== "measurement.ready") {
        continue;
      }
      total += 1;
      const expected = steadyAmplitudeM({ ...config(setup, event.frequencyHz) });
      if (!event.settled || event.amplitudeM === null || expected === null) {
        continue;
      }
      settled += 1;
      const relative = Math.abs(event.amplitudeM - expected) / expected;
      const band = event.frequencyHz < 0.9 * f0 ? "below" : event.frequencyHz > 1.1 * f0 ? "above" : "near";
      bands[band] = Math.max(bands[band], relative);
      counts[band] += 1;
    }
    // A single live reading, default 10 m/b wait, at three frequencies around the peak.
    const live = [0.8, 1, 1.2].map((ratio) => {
      // Keep inside the 0–50 Hz motor range (the stiff setup has f0 near 71 Hz).
      const centre = Math.min(40, resonancePeakHz(setup.massKg, setup.stiffnessNpm, setup.dampingKgPerS) ?? f0);
      const frequencyHz = centre * ratio;
      const experiment = new ForcedDampedExperiment();
      const started = experiment.initialize(config(setup, frequencyHz));
      if (!started.ok) {
        throw new Error(`${setup.name} at ${frequencyHz} Hz: ${started.message}`);
      }
      const reading = experiment.settleOffline((10 * setup.massKg) / setup.dampingKgPerS + 10 / frequencyHz);
      const expected = steadyAmplitudeM(config(setup, frequencyHz));
      return reading.amplitudeM === null || expected === null ? null : Math.abs(reading.amplitudeM - expected) / expected;
    });
    return {
      setup: setup.name,
      zeta: round(dampingRatio(setup.massKg, setup.stiffnessNpm, setup.dampingKgPerS), 4),
      f0Hz: round(f0, 6),
      points: total,
      settled,
      // null: no sweep point fell in that band (for example f0 above the 50 Hz motor range).
      sweepWorstRel: {
        below: counts.below ? round(bands.below, 3) : null,
        near: counts.near ? round(bands.near, 3) : null,
        above: counts.above ? round(bands.above, 3) : null,
      },
      liveWorstRel: round(Math.max(...live.map((value) => value ?? 0)), 3),
    };
  });

  const resonance = SETUPS.map((setup) => {
    const f0 = naturalFrequencyHz(setup.massKg, setup.stiffnessNpm);
    // Same range rule as the page's Find fr button.
    const toHz = Math.min(50, Math.max(0.25, f0 * 1.5));
    const fromHz = Math.min(toHz - 0.2, Math.max(0.05, f0 * 0.5));
    const { events, ms } = runSweep(setup, {
      frequencyStartHz: fromHz,
      frequencyStopHz: toHz,
      stepHz: (toHz - fromHz) / 20,
      refine: 2,
    });
    const done = events.find((event) => event.type === "sweep.progress" && event.done);
    const peak = done && done.type === "sweep.progress" ? done.peak ?? null : null;
    const frHz = resonancePeakHz(setup.massKg, setup.stiffnessNpm, setup.dampingKgPerS);
    const amaxM = frHz === null ? null : steadyAmplitudeM(config(setup, frHz));
    return {
      setup: setup.name,
      formulaFrHz: frHz === null ? null : round(frHz, 7),
      measuredFrHz: peak ? round(peak.frequencyHz, 7) : null,
      frErrorHz: peak && frHz !== null ? round(peak.frequencyHz - frHz, 3) : null,
      resolutionHz: peak ? round(peak.resolutionHz, 3) : null,
      formulaAmaxMm: amaxM === null ? null : round(amaxM * 1000, 6),
      measuredAmaxMm: peak ? round(peak.amplitudeM * 1000, 6) : null,
      amaxRel: peak && amaxM !== null ? round((peak.amplitudeM - amaxM) / amaxM, 3) : null,
      bracketed: peak?.bracketed ?? false,
      points: done && done.type === "sweep.progress" ? done.total : 0,
      ms: Math.round(ms),
    };
  });

  // RK4 order: free undamped motion from x0 against the closed form x0 cos(w0 t) at t = 1 s.
  const x0 = 0.01;
  const omega0 = Math.sqrt(10 / 0.01);
  const free = { massKg: 0.01, stiffnessNpm: 10, dampingKgPerS: 0, strokeM: 0, frequencyHz: 0 };
  const errorAt = (dt: number) => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(free, { x: x0, v: 0, theta: 0 });
    const steps = Math.round(1 / dt);
    for (let index = 0; index < steps; index += 1) {
      experiment.step(dt);
    }
    return Math.abs(experiment.snapshot().massPositionM - x0 * Math.cos(omega0 * steps * dt));
  };
  const convergence = [1e-3, 5e-4, 2.5e-4].map((dt) => ({ dtSec: dt, errorM: round(errorAt(dt), 3) }));
  const order = convergence.slice(1).map((row, index) => round(Math.log2((convergence[index]?.errorM ?? 0) / row.errorM), 3));
  const energy = (() => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(free, { x: x0, v: 0, theta: 0 });
    const start = mechanicalEnergy(0.01, 10, x0, 0);
    const steps = Math.round((20 * 2 * Math.PI) / omega0 / experiment.suggestedDt);
    for (let index = 0; index < steps; index += 1) {
      experiment.step(experiment.suggestedDt);
    }
    const shot = experiment.snapshot();
    return round(Math.abs(mechanicalEnergy(0.01, 10, shot.massPositionM, shot.velocityMps) - start) / start, 3);
  })();

  // Timings (machine dependent).
  const full = new ForcedDampedExperiment();
  full.initialize(config(SETUPS[0], 5));
  let started = performance.now();
  for (let index = 0; index < 70_000; index += 1) {
    full.step(full.suggestedDt);
  }
  const stepsPerSec = Math.round(70_000 / ((performance.now() - started) / 1000));
  started = performance.now();
  for (let index = 0; index < 60; index += 1) {
    full.snapshot();
  }
  const snapshotsMs = round(performance.now() - started, 3);
  const heavy = new ForcedDampedExperiment();
  heavy.initialize(config(SETUPS[1], 1));
  started = performance.now();
  heavy.settleOffline((10 * 0.25) / 0.04 + 8);
  const heavyPointMs = Math.round(performance.now() - started);

  const result = {
    generatedAt: new Date().toISOString(),
    machine: { node: process.version, cpu: os.cpus()[0]?.model ?? "unknown", platform: `${os.platform()} ${os.arch()}` },
    accuracy,
    resonance,
    numerics: { convergence, order, energyDrift20Periods: energy },
    performance: { stepsPerSec, snapshots60FullHistoryMs: snapshotsMs, heavyPointSettleMs: heavyPointMs },
  };
  const here = path.dirname(fileURLToPath(import.meta.url));
  const target = path.resolve(here, "../../../apps/web/src/docs/benchmarks.json");
  writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
});
