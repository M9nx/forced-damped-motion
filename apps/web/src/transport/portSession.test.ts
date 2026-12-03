import { MessageChannel, type MessagePort } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import type { SimEvent } from "@forced-damped/contracts";
import { createMessagePortTransport } from "./messagePortTransport";
import { openSessionPort, type SessionPort } from "./portSession";

function bindNodePort(port: MessagePort): SessionPort {
  const adapter: SessionPort = {
    postMessage(message) {
      port.postMessage(message);
    },
    onmessage: null,
  };
  port.on("message", (data: unknown) => {
    adapter.onmessage?.({ data });
  });
  return adapter;
}

describe("message port transport", () => {
  it("round-trips one init into a snapshot", async () => {
    const channel = new MessageChannel();
    const transport = createMessagePortTransport(channel.port1);
    const events: SimEvent[] = [];
    transport.subscribe((event) => {
      events.push(event);
    });
    openSessionPort(bindNodePort(channel.port2));
    await transport.connect();
    transport.send({
      protocolVersion: 1,
      commandId: "init-port",
      runId: null,
      type: "init",
      config: {
        massKg: 0.01,
        stiffnessNpm: 10,
        dampingKgPerS: 0.04,
        strokeM: 0.005,
        frequencyHz: 5,
      },
    });
    let snapshot: SimEvent | undefined;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      snapshot = events.find((event) => event.type === "state.snapshot");
      if (snapshot) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
    }
    if (!snapshot) {
      throw new Error("snapshot was not delivered");
    }
    expect(snapshot).toMatchObject({
      type: "state.snapshot",
      tSec: 0,
      massPositionM: 0,
      anchorM: 0.005,
      runId: "run-1",
    });
    expect(events.some((event) => event.type === "ack" && event.commandId === "init-port")).toBe(
      true,
    );
    transport.close();
    channel.port2.close();
  });
});
