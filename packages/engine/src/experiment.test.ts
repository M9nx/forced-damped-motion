import { describe, expect, it } from "vitest";
import type { InitConfig } from "@forced-damped/contracts";
import {
  naturalFrequencyHz,
  resonancePeakHz,
  steadyAmplitudeM,
  type OscillatorSpec,
} from "./analysis";
import {
  ForcedDampedExperiment,
  ILLUSTRATIVE_MODEL,
  mechanicalEnergy,
  type MeasurementReading,
} from "./experiments/forced-damped/experiment";

const model: InitConfig = {
  ...ILLUSTRATIVE_MODEL,
  frequencyHz: 5,
};

function specFrom(config: InitConfig): OscillatorSpec {
  return {
    massKg: config.massKg,
    stiffnessNpm: config.stiffnessNpm,
    dampingKgPerS: config.dampingKgPerS,
    strokeM: config.strokeM,
    frequencyHz: config.frequencyHz,
    frequencyMinHz: config.frequencyMinHz ?? 0,
    frequencyMaxHz: config.frequencyMaxHz ?? 50,
    immersionHalfRangeM: config.immersionHalfRangeM ?? 0.05,
  };
}

function integrate(experiment: ForcedDampedExperiment, seconds: number): void {
  const dt = experiment.suggestedDt;
  const target = experiment.time + seconds;
  let guard = 0;
  while (experiment.time < target && guard < 2_000_000) {
    experiment.step(dt);
    guard += 1;
  }
}

function untilSettled(experiment: ForcedDampedExperiment, limitSec: number): MeasurementReading {
  const dt = experiment.suggestedDt;
  const target = experiment.time + limitSec;
  let guard = 0;
  let reading = experiment.measure();
  while (!reading.settled && experiment.time < target && guard < 2_000_000) {
    experiment.step(dt);
    guard += 1;
    if (guard % 20 === 0) {
      reading = experiment.measure();
    }
  }
  return experiment.measure();
}

function drivenPosition(t: number, config: InitConfig): number {
  const mass = config.massKg;
  const stiffness = config.stiffnessNpm;
  const damping = config.dampingKgPerS;
  const stroke = config.strokeM;
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * mass * omega0);
  const omega = 2 * config.frequencyHz * Math.PI;
  const delta = stiffness - mass * omega * omega;
  const denom = delta * delta + damping * damping * omega * omega;
  const cosine = (stiffness * stroke * delta) / denom;
  const sine = (stiffness * stroke * damping * omega) / denom;
  const dampedFreq = omega0 * Math.sqrt(1 - zeta * zeta);
  const homogeneousCos = -cosine;
  const homogeneousSin =
    -(sine * omega - zeta * omega0 * homogeneousCos) / dampedFreq;
  const decay = Math.exp(-zeta * omega0 * t);
  return (
    cosine * Math.cos(omega * t) +
    sine * Math.sin(omega * t) +
    decay * (homogeneousCos * Math.cos(dampedFreq * t) + homogeneousSin * Math.sin(dampedFreq * t))
  );
}

function trajectoryError(config: InitConfig, dt: number, seconds: number): number {
  const experiment = new ForcedDampedExperiment();
  const ready = experiment.initialize(config);
  expect(ready.ok).toBe(true);
  let worst = 0;
  const steps = Math.round(seconds / dt);
  for (let step = 1; step <= steps; step += 1) {
    experiment.step(dt);
    const error = Math.abs(experiment.snapshot().massPositionM - drivenPosition(experiment.time, config));
    if (error > worst) {
      worst = error;
    }
  }
  return worst;
}

describe("forced-damped experiment", () => {
  it("starts from rest against the cosine support", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(model);
    const shot = experiment.snapshot();
    expect(shot.tSec).toBe(0);
    expect(shot.massPositionM).toBe(0);
    expect(shot.anchorM).toBe(model.strokeM);
    expect(shot.accelerationMps2).toBeCloseTo(5, 12);
    expect(shot.immersionValid).toBe(true);
    expect(shot.geometryValid).toBe(true);
  });

  it("omits a damper-to-support term", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(model, { x: 0, v: 0, theta: Math.PI / 2 });
    expect(Math.abs(experiment.snapshot().accelerationMps2)).toBeLessThan(1e-8);
  });

  it("conserves mechanical energy without damping or drive", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(
      {
        massKg: 0.01,
        stiffnessNpm: 10,
        dampingKgPerS: 0,
        strokeM: 0,
        frequencyHz: 0,
      },
      { x: 0.02, v: 0, theta: 0 },
    );
    const initial = mechanicalEnergy(0.01, 10, 0.02, 0);
    const period = 1 / naturalFrequencyHz(0.01, 10);
    integrate(experiment, 20 * period);
    const shot = experiment.snapshot();
    const later = mechanicalEnergy(0.01, 10, shot.massPositionM, shot.velocityMps);
    expect(Math.abs(later - initial) / initial).toBeLessThan(1e-6);
  });

  it("decays mechanical energy when damping is positive and the support is fixed", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(
      {
        massKg: 0.01,
        stiffnessNpm: 10,
        dampingKgPerS: 0.04,
        strokeM: 0,
        frequencyHz: 0,
      },
      { x: 0.02, v: 0, theta: 0 },
    );
    const initial = mechanicalEnergy(0.01, 10, 0.02, 0);
    const period = 1 / naturalFrequencyHz(0.01, 10);
    integrate(experiment, 2 * period);
    const shot = experiment.snapshot();
    const later = mechanicalEnergy(0.01, 10, shot.massPositionM, shot.velocityMps);
    expect(later).toBeLessThan(initial);
  });

  it("matches the steady amplitude below, near, and above the peak", () => {
    const peak = resonancePeakHz(0.01, 10, 0.04);
    expect(peak).not.toBeNull();
    if (peak === null) {
      return;
    }
    for (const frequencyHz of [peak * 0.5, peak, peak * 1.5]) {
      const experiment = new ForcedDampedExperiment();
      const config = { ...model, frequencyHz };
      experiment.initialize(config);
      const reading = untilSettled(experiment, 40);
      const predicted = steadyAmplitudeM(specFrom(config));
      expect(reading.settled).toBe(true);
      expect(predicted).not.toBeNull();
      if (predicted === null || reading.amplitudeM === null) {
        throw new Error("missing amplitude");
      }
      expect(Math.abs(reading.amplitudeM - predicted) / predicted).toBeLessThan(0.01);
    }
  });

  it("reduces trajectory error when the step is halved", () => {
    const config = { ...model, frequencyHz: 2 };
    const coarse = trajectoryError(config, 0.02, 1);
    const fine = trajectoryError(config, 0.01, 1);
    expect(fine).toBeLessThan(coarse * 0.5);
    expect(fine).toBeLessThan(1e-4);
  });

  it("measures a 50 Hz amplitude from solver steps", () => {
    const experiment = new ForcedDampedExperiment();
    const config = { ...model, frequencyHz: 50 };
    experiment.initialize(config);
    const reading = untilSettled(experiment, 8);
    const predicted = steadyAmplitudeM(specFrom(config));
    expect(reading.settled).toBe(true);
    expect(predicted).not.toBeNull();
    if (predicted === null || reading.amplitudeM === null) {
      throw new Error("missing 50 Hz amplitude");
    }
    expect(Math.abs(reading.amplitudeM - predicted) / predicted).toBeLessThan(0.01);
    const solverSteps = Math.round(experiment.time / experiment.suggestedDt);
    const snapshotBudget = experiment.time * 60 + 2;
    expect(solverSteps).toBeGreaterThan(snapshotBudget * 10);
  });

  it("grows without a finite steady reading at undamped resonance", () => {
    const frequencyHz = naturalFrequencyHz(0.01, 10);
    const experiment = new ForcedDampedExperiment();
    experiment.initialize({
      ...model,
      dampingKgPerS: 0,
      frequencyHz,
    });
    integrate(experiment, 1);
    const early = experiment.measure();
    integrate(experiment, 3);
    const later = experiment.measure();
    expect(early.amplitudeM).not.toBeNull();
    expect(later.amplitudeM).not.toBeNull();
    if (early.amplitudeM === null || later.amplitudeM === null) {
      return;
    }
    expect(later.amplitudeM).toBeGreaterThan(early.amplitudeM * 2);
    expect(later.settled).toBe(false);
    expect(later.settlingStatus).toBe("no_steady_state");
    expect(Number.isFinite(later.amplitudeM)).toBe(true);
    const shot = experiment.snapshot();
    expect(Number.isFinite(shot.massPositionM)).toBe(true);
    expect(Number.isFinite(shot.velocityMps)).toBe(true);
    expect(Number.isFinite(shot.accelerationMps2)).toBe(true);
  });

  it("flags immersion and slack without pushing the mass back", () => {
    const wet = new ForcedDampedExperiment();
    wet.initialize(model, { x: 0.06, v: 0, theta: 0 });
    expect(wet.snapshot().immersionValid).toBe(false);
    expect(wet.snapshot().massPositionM).toBe(0.06);
    wet.step(wet.suggestedDt);
    expect(wet.snapshot().massPositionM).toBeGreaterThan(0.05);
    expect(wet.snapshot().massPositionM).toBeLessThan(0.06);
    expect(wet.snapshot().immersionValid).toBe(false);

    const slack = new ForcedDampedExperiment();
    slack.initialize(
      { ...model, strokeM: 0, frequencyHz: 0 },
      { x: -0.25, v: 0, theta: 0 },
    );
    expect(slack.snapshot().geometryValid).toBe(false);
    const before = slack.snapshot().massPositionM;
    slack.step(slack.suggestedDt);
    const after = slack.snapshot().massPositionM;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThan(-0.2);
    expect(slack.snapshot().geometryValid).toBe(false);
  });

  it("keeps phase and position when frequency changes", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(model);
    integrate(experiment, 0.4);
    const before = experiment.snapshot();
    const applied = experiment.applyCommand({ type: "frequency", frequencyHz: 12 });
    const after = experiment.snapshot();
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.newRun).toBe(false);
      expect(applied.bumpRevision).toBe(true);
    }
    expect(after.massPositionM).toBe(before.massPositionM);
    expect(after.motorPhaseRad).toBe(before.motorPhaseRad);
    const separated = [1, 8, 12, 20, 30].find((frequencyHz) => {
      const predicted = steadyAmplitudeM(specFrom({ ...model, frequencyHz }));
      return predicted !== null && Math.abs(before.massPositionM - predicted) > 1e-3;
    });
    expect(separated).toBeDefined();
    if (separated !== undefined) {
      const retuned = experiment.applyCommand({ type: "frequency", frequencyHz: separated });
      expect(retuned.ok).toBe(true);
      expect(experiment.snapshot().massPositionM).toBe(before.massPositionM);
    }
  });

  it("ramps stroke instead of jumping the anchor", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize({ ...model, frequencyHz: 0 });
    const applied = experiment.applyCommand({
      type: "patch",
      patch: { strokeM: 0.02 },
    });
    expect(applied.ok).toBe(true);
    expect(experiment.snapshot().anchorM).toBe(0.005);
    integrate(experiment, 0.25);
    expect(experiment.snapshot().anchorM).toBeCloseTo(0.02, 6);
    expect(experiment.snapshot().massPositionM).not.toBe(0);
  });

  it("reports a static offset at zero frequency", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize({ ...model, frequencyHz: 0 });
    const reading = untilSettled(experiment, 8);
    expect(reading.settled).toBe(true);
    expect(reading.settlingStatus).toBe("static");
    expect(reading.amplitudeM).toBeNull();
    expect(reading.offsetM).toBeCloseTo(model.strokeM, 4);
  });

  it("matches sample-for-sample after two resets", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(model);
    integrate(experiment, 0.3);
    const collect = (): number[] => {
      experiment.reset();
      const samples: number[] = [];
      const dt = experiment.suggestedDt;
      for (let index = 0; index < 300; index += 1) {
        experiment.step(dt);
        samples.push(experiment.snapshot().massPositionM);
      }
      return samples;
    };
    expect(collect()).toEqual(collect());
  });

  it("restarts the run when mass, stiffness, or damping changes", () => {
    const experiment = new ForcedDampedExperiment();
    experiment.initialize(model);
    integrate(experiment, 0.2);
    const applied = experiment.applyCommand({ type: "mass", massKg: 0.02 });
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.newRun).toBe(true);
    }
    const shot = experiment.snapshot();
    expect(shot.tSec).toBe(0);
    expect(shot.massPositionM).toBe(0);
    expect(shot.motorPhaseRad).toBe(0);
    expect(shot.accelerationMps2).toBeCloseTo((10 * 0.005) / 0.02, 12);
  });
});
