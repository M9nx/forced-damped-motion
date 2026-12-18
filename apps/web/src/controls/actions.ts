export interface ApparatusPatch {
  stiffnessNpm?: number;
  strokeM?: number;
  dampingKgPerS?: number;
  immersionHalfRangeM?: number;
}

export interface SweepRange {
  fromHz: number;
  toHz: number;
  stepHz: number;
}

/** Everything the controls can ask the session to do. App turns these into protocol commands. */
export interface LabActions {
  start: () => void;
  pause: () => void;
  reset: () => void;
  setMotor: (enabled: boolean) => void;
  setPlayback: (rate: number) => void;
  setFrequency: (frequencyHz: number) => void;
  attachMass: (massG: number) => void;
  patch: (patch: ApparatusPatch) => void;
  measure: () => void;
  formulaPoint: () => void;
  sweep: (range: SweepRange) => void;
  findResonance: () => void;
  cancelSweep: () => void;
}

/** Ranges offered by the controls. The engine accepts wider ones; these keep the scene legible. */
export const CONTROL_RANGES = {
  frequencyHz: { min: 0, max: 50, step: 0.01 },
  massG: { min: 1, max: 1000 },
  stiffnessNpm: { min: 0.5, max: 200 },
  strokeMm: { min: 0, max: 10 },
  dampingKgPerS: { min: 0, max: 0.5, step: 0.005 },
  waterMm: { min: 5, max: 50, step: 1, nudge: 5 },
} as const;

/** Slow motion as the spec lists it. Playback never changes f or a measurement. */
export const PLAYBACK_RATES = [0.1, 0.25, 1] as const;
