import type {
  MeasurementEvent,
  RunStatusEvent,
  SamplesBatchEvent,
  SweepProgressEvent,
} from "@forced-damped/contracts";
import { create } from "zustand";
import { upsertReading } from "../measurements/readings";
import { configKeyOf, type LabReading } from "../measurements/types";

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
  error: string | null;
  notice: string | null;
  measurement: MeasurementEvent | null;
  readings: LabReading[];
  plotSamples: SamplesBatchEvent["samples"];
  sweep: { active: boolean; index: number; total: number; cancelled: boolean } | null;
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
  error: null,
  notice: null,
  measurement: null,
  readings: [],
  plotSamples: [],
  sweep: null,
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
        settled: measurement.settled,
        configKey: key,
        massKg: state.massKg,
        stiffnessNpm: state.stiffnessNpm,
        dampingKgPerS: state.dampingKgPerS,
        strokeM: state.strokeM,
        note: measurement.settled ? "" : "not settled",
      };
      return {
        measurement,
        readings: upsertReading(state.readings, reading),
      };
    }),
  noteSamples: (event) => set({ plotSamples: event.samples }),
  noteSweep: (event) =>
    set({
      sweep: event.done
        ? null
        : {
            active: true,
            index: event.index,
            total: event.total,
            cancelled: event.cancelled,
          },
    }),
  addManualReading: ({ frequencyHz, amplitudeM, note }) => {
    const state = get();
    const reading: LabReading = {
      id: nextId("manual"),
      frequencyHz,
      amplitudeM,
      offsetM: null,
      source: "manual",
      settled: false,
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
