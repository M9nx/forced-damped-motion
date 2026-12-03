import type { Command, SimEvent } from "./protocol";

export interface SimulationTransport {
  connect(): Promise<void>;
  send(command: Command): void;
  subscribe(listener: (event: SimEvent) => void): () => void;
  close(): void;
}
