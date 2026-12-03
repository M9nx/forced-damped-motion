import type { Command, SimEvent, SimulationTransport } from "@forced-damped/contracts";
import { parseWorkerPayload } from "./messages";

export class LocalWorkerTransport implements SimulationTransport {
  private worker: Worker | null = null;
  private readonly listeners = new Set<(event: SimEvent) => void>();
  private readonly failures = new Set<(message: string) => void>();
  private timer = 0;
  private frame = 0;
  private sawFrame = false;
  private lastNow = 0;
  private connectPromise: Promise<void> | null = null;

  connect(): Promise<void> {
    if (this.connectPromise) {
      return this.connectPromise;
    }
    const worker = new Worker(new URL("../workers/simulation.worker.ts", import.meta.url), {
      type: "module",
    });
    this.worker = worker;
    this.connectPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      worker.addEventListener("message", (event: MessageEvent<unknown>) => {
        const payload = parseWorkerPayload(event.data);
        if (payload.kind === "ready") {
          if (!settled) {
            settled = true;
            this.startClock();
            resolve();
          }
          return;
        }
        if (payload.kind === "event") {
          for (const listener of this.listeners) {
            listener(payload.event);
          }
        }
      });
      const fail = (message: string) => {
        if (!settled) {
          settled = true;
          reject(new Error(message));
          return;
        }
        this.reportFailure(message);
      };
      worker.addEventListener("error", () => {
        fail("The simulation worker stopped");
      });
      worker.addEventListener("messageerror", () => {
        fail("The simulation worker rejected a message");
      });
    });
    return this.connectPromise;
  }

  send(command: Command): void {
    this.worker?.postMessage(command);
  }

  subscribe(listener: (event: SimEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onFailure(listener: (message: string) => void): () => void {
    this.failures.add(listener);
    return () => {
      this.failures.delete(listener);
    };
  }

  close(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.worker?.terminate();
    this.worker = null;
    this.listeners.clear();
    this.failures.clear();
    this.connectPromise = null;
    this.sawFrame = false;
  }

  private startClock(): void {
    this.lastNow = performance.now();
    this.sawFrame = false;
    this.frame = requestAnimationFrame(this.onFrame);
    this.timer = window.setInterval(() => {
      if (this.sawFrame) {
        window.clearInterval(this.timer);
        this.timer = 0;
        return;
      }
      this.step(performance.now());
    }, 1000 / 60);
  }

  private readonly onFrame = (now: number): void => {
    this.sawFrame = true;
    this.step(now);
    if (this.worker) {
      this.frame = requestAnimationFrame(this.onFrame);
    }
  };

  private step(now: number): void {
    if (!this.worker) {
      return;
    }
    const dtSeconds = Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    this.worker.postMessage({ type: "host.advance", dtSeconds });
  }

  private reportFailure(message: string): void {
    for (const listener of this.failures) {
      listener(message);
    }
  }
}
