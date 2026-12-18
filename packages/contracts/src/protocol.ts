import { z } from "zod";

export const PROTOCOL_VERSION = 1 as const;

const commandIdSchema = z.string().min(1).max(80);
const runIdSchema = z.string().min(1).max(80).nullable();

export const settlingStatusSchema = z.enum([
  "settling",
  "settled",
  "static",
  "no_steady_state",
]);

export const measurementSourceSchema = z.enum([
  "manual",
  "simulated",
  "theoretical",
]);

export const initConfigSchema = z.strictObject({
  massKg: z.number(),
  stiffnessNpm: z.number(),
  dampingKgPerS: z.number(),
  strokeM: z.number(),
  frequencyHz: z.number(),
  frequencyMinHz: z.number().optional(),
  frequencyMaxHz: z.number().optional(),
  immersionHalfRangeM: z.number().optional(),
});

const envelope = {
  protocolVersion: z.literal(PROTOCOL_VERSION),
  commandId: commandIdSchema,
  runId: runIdSchema,
};

export const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...envelope,
    type: z.literal("init"),
    config: initConfigSchema,
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("config.patch"),
    patch: z.strictObject({
      massKg: z.number().optional(),
      stiffnessNpm: z.number().optional(),
      dampingKgPerS: z.number().optional(),
      strokeM: z.number().optional(),
      frequencyHz: z.number().optional(),
      immersionHalfRangeM: z.number().optional(),
    }),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("motor.setFrequency"),
    frequencyHz: z.number(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("motor.setEnabled"),
    enabled: z.boolean(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("mass.attach"),
    massG: z.number(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("mass.detach"),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("ruler.move"),
    positionM: z.number(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sim.start"),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sim.pause"),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sim.reset"),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sim.setPlaybackRate"),
    playbackRate: z.number(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("measurement.request"),
    source: measurementSourceSchema.optional(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sweep.start"),
    frequencyStartHz: z.number(),
    frequencyStopHz: z.number(),
    stepHz: z.number(),
    refine: z.number().int().min(0).max(3).optional(),
  }),
  z.strictObject({
    ...envelope,
    type: z.literal("sweep.cancel"),
  }),
]);

export const errorCodeSchema = z.enum([
  "invalid_command",
  "invalid_config",
  "rate_limited",
  "stale_run",
  "not_ready",
  "not_implemented",
  "duplicate_command_id",
]);

export const snapshotSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("state.snapshot"),
  runId: z.string().min(1).max(80),
  seq: z.number().int().positive(),
  tSec: z.number(),
  configRevision: z.number().int().positive(),
  motorPhaseRad: z.number(),
  anchorM: z.number(),
  massPositionM: z.number(),
  velocityMps: z.number(),
  accelerationMps2: z.number(),
  springExtensionM: z.number(),
  dampingForceN: z.number(),
  settlingStatus: settlingStatusSchema,
  immersionValid: z.boolean(),
  geometryValid: z.boolean(),
});

export const measurementSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("measurement.ready"),
  commandId: commandIdSchema,
  runId: z.string().min(1).max(80),
  configRevision: z.number().int().positive(),
  frequencyHz: z.number(),
  amplitudeM: z.number().nullable(),
  offsetM: z.number().nullable(),
  source: measurementSourceSchema,
  settled: z.boolean(),
  timestamp: z.number(),
  settlingStatus: settlingStatusSchema,
});

export const samplesBatchSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("samples.batch"),
  runId: z.string().min(1).max(80),
  configRevision: z.number().int().positive(),
  samples: z.array(
    z.strictObject({
      t: z.number(),
      x: z.number(),
      q: z.number(),
    }),
  ),
});

export const sweepProgressSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("sweep.progress"),
  commandId: commandIdSchema,
  runId: z.string().min(1).max(80),
  configRevision: z.number().int().positive(),
  index: z.number().int().nonnegative(),
  total: z.number().int().positive(),
  frequencyHz: z.number(),
  amplitudeM: z.number().nullable(),
  settled: z.boolean(),
  done: z.boolean(),
  cancelled: z.boolean(),
  peak: z
    .strictObject({
      frequencyHz: z.number(),
      amplitudeM: z.number(),
      sampleFrequencyHz: z.number(),
      sampleAmplitudeM: z.number(),
      resolutionHz: z.number().positive(),
      bracketed: z.boolean(),
    })
    .nullable()
    .optional(),
});

export const ackSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("ack"),
  commandId: commandIdSchema,
  runId: z.string().min(1).max(80),
  configRevision: z.number().int().positive(),
});

export const errorSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("error"),
  commandId: commandIdSchema.nullable(),
  runId: z.string().min(1).max(80).nullable(),
  code: errorCodeSchema,
  message: z.string().min(1).max(400),
});

export const runStatusSchema = z.strictObject({
  protocolVersion: z.literal(PROTOCOL_VERSION),
  type: z.literal("run.status"),
  runId: z.string().min(1).max(80),
  status: z.enum(["running", "paused", "reset"]),
  tSec: z.number(),
  configRevision: z.number().int().positive(),
  motorEnabled: z.boolean(),
  playbackRate: z.number(),
  frequencyHz: z.number(),
  massKg: z.number(),
  stiffnessNpm: z.number(),
  dampingKgPerS: z.number(),
  strokeM: z.number(),
  immersionHalfRangeM: z.number(),
});

export const simEventSchema = z.discriminatedUnion("type", [
  ackSchema,
  errorSchema,
  snapshotSchema,
  measurementSchema,
  runStatusSchema,
  samplesBatchSchema,
  sweepProgressSchema,
]);

export const hostAdvanceSchema = z.strictObject({
  type: z.literal("host.advance"),
  dtSeconds: z.number().min(0),
});

export const hostReadySchema = z.strictObject({
  type: z.literal("host.ready"),
});

export type Command = z.infer<typeof commandSchema>;
export type InitConfig = z.infer<typeof initConfigSchema>;
export type SimEvent = z.infer<typeof simEventSchema>;
export type SnapshotEvent = z.infer<typeof snapshotSchema>;
export type MeasurementEvent = z.infer<typeof measurementSchema>;
export type RunStatusEvent = z.infer<typeof runStatusSchema>;
export type SamplesBatchEvent = z.infer<typeof samplesBatchSchema>;
export type SweepProgressEvent = z.infer<typeof sweepProgressSchema>;
export type AckEvent = z.infer<typeof ackSchema>;
export type ErrorEvent = z.infer<typeof errorSchema>;
export type ErrorCode = z.infer<typeof errorCodeSchema>;
export type SettlingStatus = z.infer<typeof settlingStatusSchema>;
export type HostAdvance = z.infer<typeof hostAdvanceSchema>;

export type CommandParse =
  | { ok: true; command: Command }
  | { ok: false; commandId: string | null; message: string };

function commandIdFromUnknown(input: unknown): string | null {
  if (typeof input !== "object" || input === null || !("commandId" in input)) {
    return null;
  }
  const value = input.commandId;
  if (typeof value !== "string" || value.length < 1 || value.length > 80) {
    return null;
  }
  return value;
}

export function parseCommand(input: unknown): CommandParse {
  const parsed = commandSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, command: parsed.data };
  }
  const issue = parsed.error.issues[0];
  const path = issue?.path.join(".");
  const detail = issue?.message ?? "Invalid command envelope.";
  const message = path ? `${path}: ${detail}` : detail;
  return {
    ok: false,
    commandId: commandIdFromUnknown(input),
    message,
  };
}

export const UNIMPLEMENTED_COMMANDS = ["mass.detach", "ruler.move"] as const;

export type UnimplementedCommand = (typeof UNIMPLEMENTED_COMMANDS)[number];

export function isUnimplementedCommand(type: Command["type"]): type is UnimplementedCommand {
  return (UNIMPLEMENTED_COMMANDS as readonly string[]).includes(type);
}
