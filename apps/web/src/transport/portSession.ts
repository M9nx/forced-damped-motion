import { createSession } from "@forced-damped/engine";
import { dispatchHostMessage } from "./messages";

export interface SessionPort {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export function openSessionPort(port: SessionPort): void {
  const session = createSession((event) => {
    port.postMessage(event);
  });
  port.onmessage = (event) => {
    dispatchHostMessage(event.data, session);
  };
  port.postMessage({ type: "host.ready" });
}
