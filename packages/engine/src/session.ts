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
import { ForcedDampedExperiment } from "./experiments/forced-damped/experiment";
import { planSweep, type SweepPlan } from "./experiments/forced-damped/sweep";
import { rejectConfig, resolveSpec } from "./analysis";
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
const SWEEP_POINTS_PER_ADVANCE = 1;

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
  plan: SweepPlan;
  index: number;
  lastFrequencyHz: number;
  lastAmplitudeM: number | null;
  lastSettled: boolean;
  base: {
    massKg: number;
    stiffnessNpm: number;
    dampingKgPerS: number;
    strokeM: number;
    frequencyMinHz: number;
    frequencyMaxHz: number;
  };
  signature: string;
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

  function finishSweep(cancelled: boolean): void {
    const sweep = activeSweep;
    if (!sweep) {
      return;
    }
    const lastIndex = Math.max(0, Math.min(sweep.index, sweep.plan.frequenciesHz.length) - 1);
    const done: SweepProgressEvent = {
      protocolVersion: PROTOCOL_VERSION,
      type: "sweep.progress",
      commandId: sweep.commandId,
      runId: sweep.runId,
      configRevision,
      index: lastIndex,
      total: sweep.plan.frequenciesHz.length,
      frequencyHz: sweep.lastFrequencyHz,
      amplitudeM: sweep.lastAmplitudeM,
      settled: sweep.lastSettled,
      done: true,
      cancelled,
    };
    emit(done);
    ack(sweep.commandId, sweep.signature);
    activeSweep = null;
    sweepCancelRequested = false;
    emitStatus(paused ? "paused" : "running");
  }

  function processSweepPoints(): void {
    if (!activeSweep) {
      return;
    }
    let processed = 0;
    while (activeSweep && processed < SWEEP_POINTS_PER_ADVANCE) {
      if (sweepCancelRequested) {
        finishSweep(true);
        return;
      }
      const sweep = activeSweep;
      if (sweep.index >= sweep.plan.frequenciesHz.length) {
        finishSweep(false);
        return;
      }
      const frequencyHz = sweep.plan.frequenciesHz[sweep.index];
      if (frequencyHz === undefined) {
        sweep.index += 1;
        continue;
      }
      const config = {
        massKg: sweep.base.massKg,
        stiffnessNpm: sweep.base.stiffnessNpm,
        dampingKgPerS: sweep.base.dampingKgPerS,
        strokeM: sweep.base.strokeM,
        frequencyHz,
        frequencyMinHz: sweep.base.frequencyMinHz,
        frequencyMaxHz: sweep.base.frequencyMaxHz,
      };
      const spec = resolveSpec(config);
      const problem = rejectConfig(spec);
      if (problem) {
        fail(sweep.commandId, sweep.signature, "invalid_config", problem);
        activeSweep = null;
        sweepCancelRequested = false;
        return;
      }
      const probe = new ForcedDampedExperiment();
      const started = probe.initialize(config);
      if (!started.ok) {
        fail(sweep.commandId, sweep.signature, "invalid_config", started.message);
        probe.dispose();
        activeSweep = null;
        sweepCancelRequested = false;
        return;
      }
      const wait = spec.dampingKgPerS > 0 ? (10 * spec.massKg) / spec.dampingKgPerS : 0;
      const periodBudget = frequencyHz > 0 ? 8 / frequencyHz : 1;
      const reading = probe.settleOffline(Math.max(wait + periodBudget, 1));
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
        index: sweep.index,
        total: sweep.plan.frequenciesHz.length,
        frequencyHz,
        amplitudeM: reading.amplitudeM,
        settled: reading.settled,
        done: false,
        cancelled: false,
      };
      emit(progress);
      probe.dispose();
      sweep.index += 1;
      processed += 1;
      if (sweep.index >= sweep.plan.frequenciesHz.length) {
        finishSweep(false);
        return;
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
          patch.frequencyHz !== undefined;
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
        activeSweep = {
          commandId: command.commandId,
          runId: activeRunId,
          plan: planned.plan,
          index: 0,
          lastFrequencyHz: command.frequencyStartHz,
          lastAmplitudeM: null,
          lastSettled: false,
          base: {
            massKg: view.massKg,
            stiffnessNpm: view.stiffnessNpm,
            dampingKgPerS: view.dampingKgPerS,
            strokeM: view.strokeM,
            frequencyMinHz: view.frequencyMinHz,
            frequencyMaxHz: view.frequencyMaxHz,
          },
          signature,
        };
        sweepCancelRequested = false;
        paused = true;
        emitStatus("paused");
        processSweepPoints();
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
        processSweepPoints();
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
      activeSweep = null;
      experimentBox.current?.dispose();
      experimentBox.current = null;
    },
  };
}
