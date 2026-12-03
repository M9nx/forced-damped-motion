import { hostAdvanceSchema, hostReadySchema, simEventSchema } from "@forced-damped/contracts";
import type { SimEvent } from "@forced-damped/contracts";
import type { Session } from "@forced-damped/engine";

export type WorkerPayload =
  | { kind: "ready" }
  | { kind: "event"; event: SimEvent }
  | { kind: "ignore" };

export function parseWorkerPayload(data: unknown): WorkerPayload {
  if (hostReadySchema.safeParse(data).success) {
    return { kind: "ready" };
  }
  const parsed = simEventSchema.safeParse(data);
  if (!parsed.success) {
    return { kind: "ignore" };
  }
  return { kind: "event", event: parsed.data };
}

export function dispatchHostMessage(data: unknown, session: Session): void {
  const tick = hostAdvanceSchema.safeParse(data);
  if (tick.success) {
    session.advance(tick.data.dtSeconds);
    return;
  }
  session.handle(data);
}
