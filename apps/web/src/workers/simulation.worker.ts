import { openSessionPort, type SessionPort } from "../transport/portSession";

interface WorkerScope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as unknown as WorkerScope;
const port: SessionPort = {
  postMessage(message) {
    scope.postMessage(message);
  },
  onmessage: null,
};

scope.onmessage = (event) => {
  port.onmessage?.({ data: event.data });
};

openSessionPort(port);
