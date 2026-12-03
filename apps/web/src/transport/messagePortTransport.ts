import type { Command, SimEvent, SimulationTransport } from "@forced-damped/contracts";
import { parseWorkerPayload } from "./messages";

export interface MessagePortLike {
  postMessage(message: unknown): void;
  on(event: "message", listener: (data: unknown) => void): void;
  start?: () => void;
  close?: () => void;
}

export function createMessagePortTransport(port: MessagePortLike): SimulationTransport {
  const listeners = new Set<(event: SimEvent) => void>();
  let resolveReady: (() => void) | null = null;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  port.start?.();
  port.on("message", (data) => {
    const payload = parseWorkerPayload(data);
    if (payload.kind === "ready") {
      resolveReady?.();
      resolveReady = null;
      return;
    }
    if (payload.kind === "event") {
      for (const listener of listeners) {
        listener(payload.event);
      }
    }
  });

  return {
    connect(): Promise<void> {
      return ready;
    },
    send(command: Command): void {
      port.postMessage(command);
    },
    subscribe(listener: (event: SimEvent) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close(): void {
      listeners.clear();
      port.close?.();
    },
  };
}
