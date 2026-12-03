import { describe, expect, it } from "vitest";
import { commandSchema, parseCommand } from "./protocol";

const validInit = {
  protocolVersion: 1,
  commandId: "init-1",
  runId: null,
  type: "init",
  config: {
    massKg: 0.01,
    stiffnessNpm: 10,
    dampingKgPerS: 0.04,
    strokeM: 0.005,
    frequencyHz: 5,
  },
};

describe("command envelopes", () => {
  it("accepts a protocol version 1 init and keeps 10 g and 50 Hz unclamped", () => {
    const frequency = commandSchema.parse({
      protocolVersion: 1,
      commandId: "f",
      runId: "run-1",
      type: "motor.setFrequency",
      frequencyHz: 50,
    });
    const mass = commandSchema.parse({
      protocolVersion: 1,
      commandId: "m",
      runId: "run-1",
      type: "mass.attach",
      massG: 10,
    });
    if (frequency.type !== "motor.setFrequency" || mass.type !== "mass.attach") {
      throw new Error("parsed the wrong command");
    }
    expect(frequency.frequencyHz).toBe(50);
    expect(mass.massG).toBe(10);
    expect(commandSchema.safeParse(validInit).success).toBe(true);
  });

  it("rejects the wrong protocol version", () => {
    expect(parseCommand({ ...validInit, protocolVersion: 2 }).ok).toBe(false);
  });

  it("rejects a missing command id", () => {
    const { commandId: _ignored, ...rest } = validInit;
    expect(parseCommand(rest).ok).toBe(false);
  });

  it("rejects NaN and Infinity frequencies", () => {
    const nan = parseCommand({
      protocolVersion: 1,
      commandId: "bad-nan",
      runId: "run-1",
      type: "motor.setFrequency",
      frequencyHz: Number.NaN,
    });
    const infinite = parseCommand({
      protocolVersion: 1,
      commandId: "bad-inf",
      runId: "run-1",
      type: "motor.setFrequency",
      frequencyHz: Number.POSITIVE_INFINITY,
    });
    expect(nan.ok).toBe(false);
    expect(infinite.ok).toBe(false);
    if (!nan.ok) {
      expect(nan.commandId).toBe("bad-nan");
    }
  });

  it("rejects an unknown command name", () => {
    expect(
      parseCommand({
        protocolVersion: 1,
        commandId: "nope",
        runId: null,
        type: "sim.explode",
      }).ok,
    ).toBe(false);
  });

  it("rejects a non-object body and unknown fields", () => {
    expect(parseCommand(null).ok).toBe(false);
    expect(parseCommand("init").ok).toBe(false);
    expect(parseCommand({ ...validInit, extra: true }).ok).toBe(false);
  });
});
