export {
  chooseDt,
  dampingRatio,
  DEFAULT_IMMERSION_HALF_RANGE_M,
  MAX_IMMERSION_HALF_RANGE_M,
  MIN_STABLE_DT_SEC,
  naturalFrequencyHz,
  rejectConfig,
  resonancePeakHz,
  steadyAmplitudeM,
} from "./analysis";
export type { OscillatorSpec } from "./analysis";
export {
  DEFAULT_SETTLE_WAIT_FACTOR,
  EQUILIBRIUM_SPRING_LENGTH_M,
  ForcedDampedExperiment,
  FULL_SUBMERSION_HALF_RANGE_M,
  ILLUSTRATIVE_MODEL,
  mechanicalEnergy,
  STROKE_RAMP_SEC,
} from "./experiments/forced-damped/experiment";
export type {
  ApplyResult,
  DynSnapshot,
  InitialState,
  MeasurementReading,
  PhysicsCommand,
} from "./experiments/forced-damped/experiment";
export {
  createSweepProbe,
  estimatePeak,
  MAX_SWEEP_POINTS,
  MAX_SWEEP_REFINE,
  planRefinement,
  planSweep,
  REFINE_DIVISIONS,
  RESONANCE_SETTLE_WAIT_FACTOR,
  runOfflineSweep,
} from "./experiments/forced-damped/sweep";
export type {
  SweepBase,
  SweepPeak,
  SweepPlan,
  SweepPoint,
} from "./experiments/forced-damped/sweep";
export { rk4Step } from "./integrators/rk4";
export { SampleRing } from "./sample-ring";
export type { SolverSample } from "./sample-ring";
export {
  COMMAND_BURST,
  COMMAND_MEMORY,
  COMMAND_REFILL_PER_SEC,
  createSession,
  MAX_CATCH_UP_SEC,
  PLOT_BATCH_PERIOD_SEC,
  PLOT_MAX_POINTS,
  PLOT_WINDOW_SEC,
  SNAPSHOT_PERIOD_SEC,
  SWEEP_STEPS_PER_ADVANCE,
} from "./session";
export type { Session } from "./session";
export {
  acceptFrequencyHz,
  acceptMassKilograms,
  DEFAULT_FREQUENCY_RANGE,
  gramsToKilograms,
  hertzToRadiansPerSecond,
  UnitError,
} from "./units";
export type { FrequencyRange } from "./units";