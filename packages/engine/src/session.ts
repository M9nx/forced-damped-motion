import { parseCommand, PROTOCOL_VERSION } from "@forced-damped/contracts";
import type {
  AckEvent,
  Command,
  ErrorCode,
  ErrorEvent,
  MeasurementEvent,
  RunStatusEvent,
  SamplesBatchEvent,
  SimEvent,
  SnapshotEvent,
  SweepProgressEvent,
} from "@forced-damped/contracts";
import {
  ForcedDampedExperiment,
  type MeasurementReading,
} from "./experiments/forced-damped/experiment";
import {
  createSweepProbe,
  estimatePeak,
  planRefinement,
  planSweep,
  RESONANCE_SETTLE_WAIT_FACTOR,
  type SweepBase,
  type SweepPeak,
  type SweepPoint,
} from "./experiments/forced-damped/sweep";
import { gramsToKilograms, UnitError } from "./units";

export const COMMAND_BURST = 32;
export const COMMAND_REFILL_PER_SEC = 32;
export const COMMAND_MEMORY = 64;
export const MAX_CATCH_UP_SEC = 0.25;
export const SNAPSHOT_PERIOD_SEC = 1 / 60;
export const PLOT_BATCH_PERIOD_SEC = 1 / 10;
export const PLOT_WINDOW_SEC = 2.5;
export const PLOT_MAX_POINTS = 800;
const MAX_STEPS_PER_ADVANCE = 400_000;
const MAX_PLAYBACK_RATE = 8;
/**
 * RK4 steps a sweep may take per host tick. A sweep point is integrated across as many ticks as
 * it needs, so cancel and other commands are handled between slices instead of after a point
 * that may need a minute of simulated time.
 */
export const SWEEP_STEPS_PER_ADVANCE = 20_000;

export interface Session {
  handle(command: unknown): void;
  advance(hostDtSeconds: number): void;
  dispose(): void;
}

interface MemoryEntry {
  signature: string;
  event: AckEvent | ErrorEvent;
}

interface ActiveSweep {
  commandId: string;
  runId: string;
  signature: string;
  base: SweepBase;
  settleWaitFactor: number;
  /** Frequencies of the level being measured. */
  level: number[];
  levelIndex: number;
  levelPoints: SweepPoint[];
  stepHz: number;
  refineLeft: number;
  bracketed: boolean;
  /** Readings already measured at a frequency, reused when a finer level revisits it. */
  cache: Map<number, MeasurementReading>;
  probe: { experiment: ForcedDampedExperiment; frequencyHz: number; deadlineSec: number } | null;
  completed: number;
  total: number;
  lastFrequencyHz: number;
  lastAmplitudeM: number | null;
  lastSettled: boolean;
}

export function createSession(emit: (event: SimEvent) => void): Session {
  const experimentBox: { current: ForcedDampedExperiment | null } = { current: null };
  let disposed = false;
  let paused = true;
  let playbackRate = 1;
  let tokens = COMMAND_BURST;
  let runSerial = 0;
  let runId: string | null = null;
  let configRevision = 0;
  let sequence = 0;
  let remainder = 0;
  let nextSnapshot = SNAPSHOT_PERIOD_SEC;
  let nextPlotBatch = PLOT_BATCH_PERIOD_SEC;
  let activeSweep: ActiveSweep | null = null;
  let sweepCancelRequested = false;
  const memory = new Map<string, MemoryEntry>();
  const memoryOrder: string[] = [];

  function clip(message: string): string {
    return message.length > 400 ? message.slice(0, 400) : message;
  }

  function errorEvent(commandId: string | null, code: ErrorCode, message: string): ErrorEvent {
    return {
      protocolVersion: PROTOCOL_VERSION,
      type: "error",
      commandId,
      runId,
      code,
      message: clip(message),
    };
  }

  function remember(commandId: string, signature: string, event: AckEvent | ErrorEvent): void {
    if (memory.has(commandId)) {
      return;
    }
    memory.set(commandId, { signature, event });
    memoryOrder.push(commandId);
    while (memoryOrder.length > COMMAND_MEMORY) {
      const oldest = memoryOrder.shift();
      if (oldest) {
        memory.delete(oldest);
      }
    }
  }

  function fail(commandId: string, signature: string, code: ErrorCode, message: string): void {
    const event = errorEvent(commandId, code, message);
    remember(commandId, signature, event);
    emit(event);
  }

  function beginRun(): void {
    runSerial += 1;
    runId = `run-${runSerial}`;
    remainder = 0;
    nextSnapshot = SNAPSHOT_PERIOD_SEC;
    nextPlotBatch = PLOT_BATCH_PERIOD_SEC;
  }

  function emitSnapshot(): void {
    const experiment = experimentBox.current;
    if (!experiment || !runId || configRevision < 1) {
      return;
    }
    sequence += 1;
    const body = experiment.snapshot();
    const event: SnapshotEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "state.snapshot",
      runId,
      seq: sequence,
      configRevision,
      ...body,
    };
    emit(event);
  }

  function emitSamplesBatch(): void {
    const experiment = experimentBox.current;
    if (!experiment || !runId || configRevision < 1) {
      return;
    }
    const event: SamplesBatchEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "samples.batch",
      runId,
      configRevision,
      samples: experiment.plotWindow(PLOT_WINDOW_SEC, PLOT_MAX_POINTS),
    };
    emit(event);
  }

  function emitStatus(status: RunStatusEvent["status"]): void {
    const experiment = experimentBox.current;
    const view = experiment?.view();
    if (!experiment || !view || !runId || configRevision < 1) {
      return;
    }
    const event: RunStatusEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "run.status",
      runId,
      status,
      tSec: experiment.time,
      configRevision,
      playbackRate,
      motorEnabled: view.motorEnabled,
      frequencyHz: view.frequencyHz,
      massKg: view.massKg,
      stiffnessNpm: view.stiffnessNpm,
      dampingKgPerS: view.dampingKgPerS,
      strokeM: view.strokeM,
      immersionHalfRangeM: view.immersionHalfRangeM,
    };
    emit(event);
  }

  function ack(commandId: string, signature: string): void {
    if (!runId || configRevision < 1) {
      fail(commandId, signature, "not_ready", "Session has not been initialized");
      return;
    }
    const event: AckEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "ack",
      commandId,
      runId,
      configRevision,
    };
    remember(commandId, signature, event);
    emit(event);
  }

  function finish(
    commandId: string,
    signature: string,
    applied: { bumpRevision: boolean; newRun: boolean; status: "reset" | "state" | "none" },
  ): void {
    if (applied.newRun) {
      beginRun();
    }
    if (applied.bumpRevision) {
      configRevision += 1;
    }
    if (applied.status === "reset") {
      emitSnapshot();
      emitSamplesBatch();
      emitStatus("reset");
    } else if (applied.status === "state") {
      emitSnapshot();
      emitSamplesBatch();
      emitStatus(paused ? "paused" : "running");
    }
    ack(commandId, signature);
  }

  function applyInit(command: Extract<Command, { type: "init" }>, signature: string): void {
    const created = new ForcedDampedExperiment();
    const applied = created.initialize(command.config);
    if (!applied.ok) {
      fail(command.commandId, signature, "invalid_config", applied.message);
      return;
    }
    experimentBox.current?.dispose();
    experimentBox.current = created;
    paused = true;
    playbackRate = 1;
    activeSweep?.probe?.experiment.dispose();
    activeSweep = null;
    sweepCancelRequested = false;
    configRevision = 1;
    beginRun();
    emitSnapshot();
    emitSamplesBatch();
    emitStatus("paused");
    ack(command.commandId, signature);
  }

  function emitMeasurement(
    commandId: string,
    activeRunId: string,
    source: "simulated" | "theoretical",
    reading: {
      frequencyHz: number;
      amplitudeM: number | null;
      offsetM: number | null;
      settled: boolean;
      settlingStatus: MeasurementEvent["settlingStatus"];
      timestamp: number;
    },
  ): void {
    const event: MeasurementEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "measurement.ready",
      commandId,
      runId: activeRunId,
      configRevision,
      frequencyHz: reading.frequencyHz,
      amplitudeM: reading.amplitudeM,
      offsetM: reading.offsetM,
      source,
      settled: reading.settled,
      timestamp: reading.timestamp,
      settlingStatus: reading.settlingStatus,
    };
    emit(event);
  }

  function finishSweep(cancelled: boolean, peak: SweepPeak | null): void {
    const sweep = activeSweep;
    if (!sweep) {
      return;
    }
    sweep.probe?.experiment.dispose();
    sweep.probe = null;
    const done: SweepProgressEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "sweep.progress",
      commandId: sweep.commandId,
      runId: sweep.runId,
      configRevision,
      index: Math.max(0, sweep.completed - 1),
      total: Math.max(1, sweep.total),
      frequencyHz: sweep.lastFrequencyHz,
      amplitudeM: sweep.lastAmplitudeM,
      settled: sweep.lastSettled,
      done: true,
      cancelled,
      peak,
    };
    emit(done);
    ack(sweep.commandId, sweep.signature);
    activeSweep = null;
    sweepCancelRequested = false;
    emitStatus(paused ? "paused" : "running");
  }

  function abortSweep(code: ErrorCode, message: string): void {
    const sweep = activeSweep;
    if (!sweep) {
      return;
    }
    sweep.probe?.experiment.dispose();
    fail(sweep.commandId, sweep.signature, code, message);
    activeSweep = null;
    sweepCancelRequested = false;
    emitStatus(paused ? "paused" : "running");
  }

  function recordSweepPoint(sweep: ActiveSweep, frequencyHz: number, reading: MeasurementReading): void {
    sweep.cache.set(frequencyHz, reading);
    sweep.levelPoints.push({ frequencyHz, reading });
    emitMeasurement(sweep.commandId, sweep.runId, "simulated", {
      frequencyHz,
      amplitudeM: reading.amplitudeM,
      offsetM: reading.offsetM,
      settled: reading.settled,
      settlingStatus: reading.settlingStatus,
      timestamp: reading.timestamp,
    });
    sweep.lastFrequencyHz = frequencyHz;
    sweep.lastAmplitudeM = reading.amplitudeM;
    sweep.lastSettled = reading.settled;
    const progress: SweepProgressEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "sweep.progress",
      commandId: sweep.commandId,
      runId: sweep.runId,
      configRevision,
      index: sweep.completed,
      total: sweep.total,
      frequencyHz,
      amplitudeM: reading.amplitudeM,
      settled: reading.settled,
      done: false,
      cancelled: false,
    };
    emit(progress);
    sweep.completed += 1;
    sweep.levelIndex += 1;
  }

  /** Move to the next refinement level, or finish. Returns false when the sweep ended. */
  function closeSweepLevel(sweep: ActiveSweep): boolean {
    const refined =
      sweep.refineLeft > 0
        ? planRefinement(
            sweep.levelPoints,
            sweep.stepHz,
            sweep.base.frequencyMinHz,
            sweep.base.frequencyMaxHz,
          )
        : null;
    if (!refined || refined.plan.frequenciesHz.length === 0) {
      finishSweep(false, estimatePeak(sweep.levelPoints, sweep.stepHz, sweep.bracketed));
      return false;
    }
    sweep.bracketed = sweep.bracketed && refined.bracketed;
    sweep.refineLeft -= 1;
    sweep.stepHz = refined.stepHz;
    sweep.level = refined.plan.frequenciesHz;
    sweep.levelIndex = 0;
    sweep.levelPoints = [];
    sweep.total += sweep.level.length;
    return true;
  }

  function processSweep(): void {
    let budget = SWEEP_STEPS_PER_ADVANCE;
    while (activeSweep && budget > 0) {
      const sweep = activeSweep;
      if (sweepCancelRequested) {
        finishSweep(true, null);
        return;
      }
      if (!sweep.probe) {
        if (sweep.levelIndex >= sweep.level.length) {
          if (!closeSweepLevel(sweep)) {
            return;
          }
          continue;
        }
        const frequencyHz = sweep.level[sweep.levelIndex];
        if (frequencyHz === undefined) {
          sweep.levelIndex += 1;
          continue;
        }
        const known = sweep.cache.get(frequencyHz);
        if (known) {
          recordSweepPoint(sweep, frequencyHz, known);
          continue;
        }
        const created = createSweepProbe(sweep.base, frequencyHz, sweep.settleWaitFactor);
        if (!created.ok) {
          abortSweep("invalid_config", created.message);
          return;
        }
        sweep.probe = {
          experiment: created.probe,
          frequencyHz,
          deadlineSec: created.deadlineSec,
        };
      }
      const probe = sweep.probe;
      const progress = probe.experiment.advanceSettle(probe.deadlineSec, budget);
      budget -= Math.max(1, progress.steps);
      if (progress.done) {
        probe.experiment.dispose();
        sweep.probe = null;
        recordSweepPoint(sweep, probe.frequencyHz, progress.reading);
      }
    }
  }

  function apply(command: Command, signature: string): void {
    const experiment = experimentBox.current;
    if (command.type === "init") {
      applyInit(command, signature);
      return;
    }
    if (!experiment || runId === null) {
      fail(command.commandId, signature, "not_ready", "Session has not been initialized");
      return;
    }
    const activeRunId = runId;
    if (command.runId !== activeRunId) {
      fail(command.commandId, signature, "stale_run", "runId does not match the active run");
      return;
    }
    switch (command.type) {
      case "config.patch": {
        const patch = command.patch;
        const hasField =
          patch.massKg !== undefined ||
          patch.stiffnessNpm !== undefined ||
          patch.dampingKgPerS !== undefined ||
          patch.strokeM !== undefined ||
          patch.frequencyHz !== undefined ||
          patch.immersionHalfRangeM !== undefined;
        if (!hasField) {
          fail(command.commandId, signature, "invalid_command", "config.patch needs at least one field");
          return;
        }
        const applied = experiment.applyCommand({ type: "patch", patch });
        if (!applied.ok) {
          fail(command.commandId, signature, "invalid_config", applied.message);
          return;
        }
        finish(command.commandId, signature, applied);
        return;
      }
      case "motor.setFrequency": {
        const applied = experiment.applyCommand({
          type: "frequency",
          frequencyHz: command.frequencyHz,
        });
        if (!applied.ok) {
          fail(command.commandId, signature, "invalid_config", applied.message);
          return;
        }
        finish(command.commandId, signature, applied);
        return;
      }
      case "motor.setEnabled": {
        const applied = experiment.applyCommand({ type: "motor", enabled: command.enabled });
        if (!applied.ok) {
          fail(command.commandId, signature, "invalid_config", applied.message);
          return;
        }
        finish(command.commandId, signature, applied);
        return;
      }
      case "mass.attach": {
        let massKg: number;
        try {
          massKg = gramsToKilograms(command.massG);
        } catch (error) {
          const message = error instanceof UnitError ? error.message : "massG is not a usable number";
          fail(command.commandId, signature, "invalid_command", message);
          return;
        }
        const applied = experiment.applyCommand({ type: "mass", massKg });
        if (!applied.ok) {
          fail(command.commandId, signature, "invalid_config", applied.message);
          return;
        }
        finish(command.commandId, signature, applied);
        return;
      }
      case "sim.start": {
        if (!paused) {
          ack(command.commandId, signature);
          return;
        }
        paused = false;
        emitStatus("running");
        emitSnapshot();
        ack(command.commandId, signature);
        return;
      }
      case "sim.pause": {
        if (paused) {
          ack(command.commandId, signature);
          return;
        }
        paused = true;
        emitStatus("paused");
        emitSnapshot();
        emitSamplesBatch();
        ack(command.commandId, signature);
        return;
      }
      case "sim.reset": {
        const applied = experiment.applyCommand({ type: "reset" });
        if (!applied.ok) {
          fail(command.commandId, signature, "invalid_config", applied.message);
          return;
        }
        finish(command.commandId, signature, applied);
        return;
      }
      case "sim.setPlaybackRate": {
        if (!(command.playbackRate > 0) || command.playbackRate > MAX_PLAYBACK_RATE) {
          fail(
            command.commandId,
            signature,
            "invalid_config",
            "playbackRate must be inside (0, 8]",
          );
          return;
        }
        if (command.playbackRate !== playbackRate) {
          playbackRate = command.playbackRate;
          emitStatus(paused ? "paused" : "running");
        }
        ack(command.commandId, signature);
        return;
      }
      case "measurement.request": {
        const source = command.source ?? "simulated";
        if (source === "manual") {
          fail(
            command.commandId,
            signature,
            "not_implemented",
            "manual readings are recorded in the UI table, not by the engine",
          );
          return;
        }
        const reading = source === "theoretical" ? experiment.theoretical() : experiment.measure();
        emitMeasurement(command.commandId, activeRunId, source, reading);
        ack(command.commandId, signature);
        return;
      }
      case "sweep.start": {
        if (activeSweep) {
          fail(command.commandId, signature, "invalid_command", "a sweep is already running");
          return;
        }
        const view = experiment.view();
        if (!view) {
          fail(command.commandId, signature, "not_ready", "Session has not been initialized");
          return;
        }
        const planned = planSweep(
          command.frequencyStartHz,
          command.frequencyStopHz,
          command.stepHz,
          view.frequencyMinHz,
          view.frequencyMaxHz,
        );
        if (!planned.ok) {
          fail(command.commandId, signature, "invalid_config", planned.message);
          return;
        }
        const refine = command.refine ?? 0;
        activeSweep = {
          commandId: command.commandId,
          runId: activeRunId,
          signature,
          base: {
            massKg: view.massKg,
            stiffnessNpm: view.stiffnessNpm,
            dampingKgPerS: view.dampingKgPerS,
            strokeM: view.strokeM,
            frequencyMinHz: view.frequencyMinHz,
            frequencyMaxHz: view.frequencyMaxHz,
            immersionHalfRangeM: view.immersionHalfRangeM,
          },
          // Sweep points are compared with each other and with the formula curve, so every sweep
          // waits 20 m/b (transient e^-10) rather than the 10 m/b a live reading needs.
          settleWaitFactor: RESONANCE_SETTLE_WAIT_FACTOR,
          level: planned.plan.frequenciesHz,
          levelIndex: 0,
          levelPoints: [],
          stepHz: command.stepHz,
          refineLeft: refine,
          bracketed: true,
          cache: new Map(),
          probe: null,
          completed: 0,
          total: planned.plan.frequenciesHz.length,
          lastFrequencyHz: command.frequencyStartHz,
          lastAmplitudeM: null,
          lastSettled: false,
        };
        sweepCancelRequested = false;
        paused = true;
        emitStatus("paused");
        processSweep();
        return;
      }
      case "sweep.cancel": {
        if (!activeSweep) {
          fail(command.commandId, signature, "invalid_command", "no sweep is running");
          return;
        }
        sweepCancelRequested = true;
        ack(command.commandId, signature);
        return;
      }
      case "mass.detach":
      case "ruler.move":
        fail(
          command.commandId,
          signature,
          "not_implemented",
          `${command.type} is not available in this slice`,
        );
        return;
      default: {
        const unreachable: never = command;
        return unreachable;
      }
    }
  }

  return {
    handle(input: unknown): void {
      if (disposed) {
        return;
      }
      const parsed = parseCommand(input);
      if (!parsed.ok) {
        emit(errorEvent(parsed.commandId, "invalid_command", parsed.message));
        return;
      }
      const command = parsed.command;
      const signature = JSON.stringify(command);
      const prior = memory.get(command.commandId);
      if (prior) {
        if (prior.signature === signature) {
          emit(prior.event);
          return;
        }
        emit(
          errorEvent(
            command.commandId,
            "duplicate_command_id",
            "commandId was already used with a different body",
          ),
        );
        return;
      }
      if (tokens < 1) {
        fail(command.commandId, signature, "rate_limited", "Command rate limit exceeded");
        return;
      }
      tokens -= 1;
      apply(command, signature);
    },

    advance(hostDtSeconds: number): void {
      if (disposed || !Number.isFinite(hostDtSeconds) || hostDtSeconds < 0) {
        return;
      }
      tokens = Math.min(COMMAND_BURST, tokens + hostDtSeconds * COMMAND_REFILL_PER_SEC);
      if (activeSweep) {
        processSweep();
        return;
      }
      const experiment = experimentBox.current;
      if (!experiment || paused) {
        return;
      }
      const dt = experiment.suggestedDt;
      if (!(dt > 0)) {
        return;
      }
      remainder += Math.min(hostDtSeconds * playbackRate, MAX_CATCH_UP_SEC);
      let steps = 0;
      while (remainder >= dt && steps < MAX_STEPS_PER_ADVANCE) {
        experiment.step(dt);
        remainder -= dt;
        steps += 1;
        if (experiment.time + 1e-12 >= nextSnapshot) {
          emitSnapshot();
          nextSnapshot += SNAPSHOT_PERIOD_SEC;
          while (experiment.time + 1e-12 >= nextSnapshot) {
            nextSnapshot += SNAPSHOT_PERIOD_SEC;
          }
        }
        if (experiment.time + 1e-12 >= nextPlotBatch) {
          emitSamplesBatch();
          nextPlotBatch += PLOT_BATCH_PERIOD_SEC;
          while (experiment.time + 1e-12 >= nextPlotBatch) {
            nextPlotBatch += PLOT_BATCH_PERIOD_SEC;
          }
        }
      }
    },

    dispose(): void {
      disposed = true;
      sweepCancelRequested = true;
      activeSweep?.probe?.experiment.dispose();
      activeSweep = null;
      experimentBox.current?.dispose();
      experimentBox.current = null;
    },
  };
}
