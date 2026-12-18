import type {
  MeasurementEvent,
  SettlingStatus,
  RunStatusEvent,
  SamplesBatchEvent,
  SweepProgressEvent,
} from "@forced-damped/contracts";
import { create } from "zustand";
import { upsertReading } from "../measurements/readings";
import { configKeyOf, type LabReading, type ReadingMethod } from "../measurements/types";

export type SweepPeakResult = NonNullable<SweepProgressEvent["peak"]>;

export interface ResonanceResult {
  /** Config the search ran on. A result for another config is stale and is not shown. */
  configKey: string;
  peak: SweepPeakResult | null;
  searchedFromHz: number;
  searchedToHz: number;
}

export type SweepKind = "sweep" | "resonance";

interface LabState {
  connected: boolean;
  ready: boolean;
  running: boolean;
  playbackRate: number;
  frequencyHz: number;
  frequencyDraft: string;
  massKg: number;
  stiffnessNpm: number;
  dampingKgPerS: number;
  strokeM: number;
  immersionHalfRangeM: number;
  motorEnabled: boolean;
  /** Latest settling status from snapshots. Stored only when it changes. */
  settlingStatus: SettlingStatus;
  /** Show only readings taken with the current m, k, b, and Y. */
  onlyCurrentSetup: boolean;
  setOnlyCurrentSetup: (value: boolean) => void;
  noteSettling: (status: SettlingStatus) => void;

  clearAllReadings: () => void;
  error: string | null;
  notice: string | null;
  measurement: MeasurementEvent | null;
  readings: LabReading[];
  plotSamples: SamplesBatchEvent["samples"];
  sweep: {
    active: boolean;
    kind: SweepKind;
    index: number;
    total: number;
    cancelled: boolean;
    fromHz: number;
    toHz: number;
  } | null;
  /** Kind and range of the sweep just requested, applied when its first progress arrives. */
  pendingSweep: { kind: SweepKind; fromHz: number; toHz: number } | null;
  /** The live run was running when a sweep paused it, so it restarts when the sweep ends. */
  resumeAfterSweep: boolean;
  resonance: ResonanceResult | null;
  noteSweepRequest: (request: { kind: SweepKind; fromHz: number; toHz: number }) => void;
  setConnected: (connected: boolean) => void;
  setFrequencyDraft: (value: string) => void;
  noteError: (message: string | null) => void;
  noteNotice: (message: string | null) => void;
  noteStatus: (event: RunStatusEvent) => void;
  noteMeasurement: (event: MeasurementEvent) => void;
  noteSamples: (event: SamplesBatchEvent) => void;
  noteSweep: (event: SweepProgressEvent) => void;
  addManualReading: (input: {
    frequencyHz: number;
    amplitudeM: number | null;
    note: string;
  }) => void;
  updateManualReading: (
    id: string,
    patch: { frequencyHz?: number; amplitudeM?: number | null; note?: string },
  ) => void;
  deleteReading: (id: string) => void;
  clearSimulatedForConfig: () => void;
}

let readingSerial = 0;

function methodFor(source: "simulated" | "theoretical", sweep: SweepKind | null): ReadingMethod {
  if (source === "theoretical") {
    return "formula";
  }
  if (sweep === "resonance") {
    return "fr search";
  }
  return sweep === "sweep" ? "sweep" : "measure";
}

function nextId(prefix: string): string {
  readingSerial += 1;
  return `${prefix}-${readingSerial}`;
}

export const useLabStore = create<LabState>((set, get) => ({
  connected: false,
  ready: false,
  running: false,
  playbackRate: 1,
  frequencyHz: 5,
  frequencyDraft: "5",
  massKg: 0.01,
  stiffnessNpm: 10,
  dampingKgPerS: 0.04,
  strokeM: 0.005,
  immersionHalfRangeM: 0.04,
  motorEnabled: true,
  settlingStatus: "settling",
  onlyCurrentSetup: false,
  setOnlyCurrentSetup: (onlyCurrentSetup) => set({ onlyCurrentSetup }),
  noteSettling: (settlingStatus) => {
    if (get().settlingStatus !== settlingStatus) {
      set({ settlingStatus });
    }
  },
  clearAllReadings: () => set({ readings: [], resonance: null }),

  error: null,
  notice: null,
  measurement: null,
  readings: [],
  plotSamples: [],
  sweep: null,
  pendingSweep: null,
  resumeAfterSweep: false,
  resonance: null,
  noteSweepRequest: (pendingSweep) => set((state) => ({ pendingSweep, resumeAfterSweep: state.running })),
  setConnected: (connected) =>
    set(connected ? { connected: true } : { connected: false, ready: false }),
  setFrequencyDraft: (frequencyDraft) => set({ frequencyDraft }),
  noteError: (error) => set({ error }),
  noteNotice: (notice) => set({ notice }),
  noteStatus: (event) =>
    set((state) => ({
      ready: true,
      frequencyHz: event.frequencyHz,
      massKg: event.massKg,
      stiffnessNpm: event.stiffnessNpm,
      dampingKgPerS: event.dampingKgPerS,
      strokeM: event.strokeM,
      immersionHalfRangeM: event.immersionHalfRangeM,
      motorEnabled: event.motorEnabled,
      playbackRate: event.playbackRate,
      running: event.status === "reset" ? state.running : event.status === "running",
      plotSamples: event.status === "reset" ? [] : state.plotSamples,
      notice: event.status === "running" ? null : state.notice,
    })),
  noteMeasurement: (measurement) =>
    set((state) => {
      if (measurement.source === "manual") {
        return { measurement, error: null };
      }
      const key = configKeyOf({
        massKg: state.massKg,
        stiffnessNpm: state.stiffnessNpm,
        dampingKgPerS: state.dampingKgPerS,
        strokeM: state.strokeM,
      });
      const reading: LabReading = {
        id: nextId(measurement.source),
        frequencyHz: measurement.frequencyHz,
        amplitudeM: measurement.amplitudeM,
        offsetM: measurement.offsetM,
        source: measurement.source,
        method: methodFor(measurement.source, state.sweep?.kind ?? state.pendingSweep?.kind ?? null),
        settled: measurement.settled,
        simTimeSec: measurement.source === "theoretical" ? null : measurement.timestamp,
        recordedAt: new Date().toISOString(),
        configKey: key,
        massKg: state.massKg,
        stiffnessNpm: state.stiffnessNpm,
        dampingKgPerS: state.dampingKgPerS,
        strokeM: state.strokeM,
        note: measurement.settled ? "" : "not settled",
      };
      const live = reading.method === "measure" || reading.method === "formula";
      return {
        ...(live ? { measurement } : {}),
        readings: upsertReading(state.readings, reading),
      };
    }),
  noteSamples: (event) => set({ plotSamples: event.samples }),
  noteSweep: (event) =>
    set((state) => {
      const request = state.sweep ?? state.pendingSweep ?? { kind: "sweep" as const, fromHz: 0, toHz: 0 };
      if (!event.done) {
        return {
          pendingSweep: null,
          sweep: {
            active: true,
            kind: request.kind,
            index: event.index,
            total: event.total,
            cancelled: event.cancelled,
            fromHz: request.fromHz,
            toHz: request.toHz,
          },
        };
      }
      const finished = { sweep: null, pendingSweep: null };
      if (request.kind !== "resonance" || event.cancelled) {
        return finished;
      }
      return {
        ...finished,
        resonance: {
          configKey: configKeyOf(state),
          peak: event.peak ?? null,
          searchedFromHz: request.fromHz,
          searchedToHz: request.toHz,
        },
      };
    }),
  addManualReading: ({ frequencyHz, amplitudeM, note }) => {
    const state = get();
    const reading: LabReading = {
      id: nextId("manual"),
      frequencyHz,
      amplitudeM,
      offsetM: null,
      source: "manual",
      method: "manual",
      // The row records whether the live run was settled when the student read the ruler.
      settled: state.settlingStatus === "settled",
      simTimeSec: null,
      recordedAt: new Date().toISOString(),
      configKey: configKeyOf(state),
      massKg: state.massKg,
      stiffnessNpm: state.stiffnessNpm,
      dampingKgPerS: state.dampingKgPerS,
      strokeM: state.strokeM,
      note,
    };
    set({ readings: [...state.readings, reading], error: null });
  },
  updateManualReading: (id, patch) =>
    set((state) => ({
      readings: state.readings.map((row) => {
        if (row.id !== id || row.source !== "manual") {
          return row;
        }
        return {
          ...row,
          frequencyHz: patch.frequencyHz ?? row.frequencyHz,
          amplitudeM: patch.amplitudeM === undefined ? row.amplitudeM : patch.amplitudeM,
          note: patch.note ?? row.note,
        };
      }),
    })),
  deleteReading: (id) =>
    set((state) => ({
      readings: state.readings.filter((row) => row.id !== id),
    })),
  clearSimulatedForConfig: () =>
    set((state) => {
      const key = configKeyOf(state);
      return {
        readings: state.readings.filter(
          (row) => !(row.source === "simulated" && row.configKey === key),
        ),
      };
    }),
}));
