import { useEffect, useRef } from "react";
import type { Command } from "@forced-damped/contracts";
import { ResonanceChart } from "./charts/ResonanceChart";
import { TimeSeriesChart } from "./charts/TimeSeriesChart";
import { LabControls } from "./controls/LabControls";
import { ReadingsTable } from "./measurements/ReadingsTable";
import { MassScene, type SceneHandle } from "./scene/MassScene";
import { useLabStore } from "./state/labStore";
import { LocalWorkerTransport } from "./transport/LocalWorkerTransport";

const INITIAL_CONFIG = {
  massKg: 0.01,
  stiffnessNpm: 10,
  dampingKgPerS: 0.04,
  strokeM: 0.005,
  frequencyHz: 5,
} as const;

type UiCommand =
  | { type: "init" }
  | { type: "motor.setFrequency"; frequencyHz: number }
  | { type: "mass.attach"; massG: number }
  | { type: "sim.start" }
  | { type: "sim.pause" }
  | { type: "sim.reset" }
  | { type: "measurement.request"; source?: "simulated" | "theoretical" }
  | { type: "sweep.start" }
  | { type: "sweep.cancel" }
  | { type: "sim.setPlaybackRate"; playbackRate: number };

export function App() {
  const sceneRef = useRef<SceneHandle>(null);
  const transportRef = useRef<LocalWorkerTransport | null>(null);
  const runIdRef = useRef<string | null>(null);
  const commandSerial = useRef(0);
  const running = useLabStore((state) => state.running);
  const playbackRate = useLabStore((state) => state.playbackRate);
  const strokeM = useLabStore((state) => state.strokeM);
  const massKg = useLabStore((state) => state.massKg);

  const send = (body: UiCommand) => {
    const transport = transportRef.current;
    if (!transport) {
      return;
    }
    commandSerial.current += 1;
    const envelope = {
      protocolVersion: 1 as const,
      commandId: `ui-${commandSerial.current}`,
      runId: body.type === "init" ? null : runIdRef.current,
    };
    let command: Command;
    switch (body.type) {
      case "init":
        command = { ...envelope, type: "init", config: { ...INITIAL_CONFIG } };
        break;
      case "motor.setFrequency":
        command = { ...envelope, type: "motor.setFrequency", frequencyHz: body.frequencyHz };
        break;
      case "mass.attach":
        command = { ...envelope, type: "mass.attach", massG: body.massG };
        break;
      case "sim.start":
        command = { ...envelope, type: "sim.start" };
        break;
      case "sim.pause":
        command = { ...envelope, type: "sim.pause" };
        break;
      case "sim.reset":
        command = { ...envelope, type: "sim.reset" };
        break;
      case "measurement.request":
        command = {
          ...envelope,
          type: "measurement.request",
          source: body.source ?? "simulated",
        };
        break;
      case "sweep.start":
        command = {
          ...envelope,
          type: "sweep.start",
          frequencyStartHz: 1,
          frequencyStopHz: 10,
          stepHz: 0.5,
        };
        break;
      case "sweep.cancel":
        command = { ...envelope, type: "sweep.cancel" };
        break;
      case "sim.setPlaybackRate":
        command = { ...envelope, type: "sim.setPlaybackRate", playbackRate: body.playbackRate };
        break;
      default: {
        const unreachable: never = body;
        return unreachable;
      }
    }
    transport.send(command);
  };

  useEffect(() => {
    let cancelled = false;
    const transport = new LocalWorkerTransport();
    transportRef.current = transport;
    const stopFailure = transport.onFailure((message) => {
      if (!cancelled) {
        useLabStore.getState().setConnected(false);
        useLabStore.getState().noteError(message);
      }
    });
    const unsubscribe = transport.subscribe((event) => {
      if ("runId" in event && event.runId) {
        runIdRef.current = event.runId;
      }
      if (event.type === "state.snapshot") {
        sceneRef.current?.pushSnapshot(event);
        return;
      }
      if (event.type === "samples.batch") {
        useLabStore.getState().noteSamples(event);
        return;
      }
      if (event.type === "run.status") {
        useLabStore.getState().noteStatus(event);
        return;
      }
      if (event.type === "measurement.ready") {
        useLabStore.getState().noteMeasurement(event);
        return;
      }
      if (event.type === "sweep.progress") {
        useLabStore.getState().noteSweep(event);
        return;
      }
      if (event.type === "error") {
        useLabStore.getState().noteError(event.message);
      }
    });
    const onVisibility = () => {
      if (document.hidden && runIdRef.current) {
        send({ type: "sim.pause" });
        useLabStore.getState().noteNotice("Paused because this tab was hidden. Press Start to continue.");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    void transport
      .connect()
      .then(() => {
        if (cancelled) {
          return;
        }
        useLabStore.getState().setConnected(true);
        send({ type: "init" });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          useLabStore.getState().noteError(
            error instanceof Error ? error.message : "The worker did not start",
          );
        }
      });
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stopFailure();
      unsubscribe();
      transport.close();
      if (transportRef.current === transport) {
        transportRef.current = null;
      }
    };
  }, []);

  return (
    <main className="bench" data-paused={running ? "false" : "true"}>
      <header className="nav">
        <div className="nav-brand">
          <h1>Forced damped bench</h1>
          <p>Provisional model, not calibrated. Support Y cos(θ), damping −bv.</p>
        </div>
        <LabControls
          onSetFrequency={(frequencyHz) => send({ type: "motor.setFrequency", frequencyHz })}
          onAttach={(massG) => send({ type: "mass.attach", massG })}
          onStart={() => send({ type: "sim.start" })}
          onPause={() => send({ type: "sim.pause" })}
          onReset={() => send({ type: "sim.reset" })}
          onMeasure={() => send({ type: "measurement.request", source: "simulated" })}
          onTheoretical={() => send({ type: "measurement.request", source: "theoretical" })}
          onSweepStart={() => send({ type: "sweep.start" })}
          onSweepCancel={() => send({ type: "sweep.cancel" })}
          onPlayback={(playbackRate) => send({ type: "sim.setPlaybackRate", playbackRate })}
        />
      </header>
      <div className="stage">
        <MassScene ref={sceneRef} playbackRate={playbackRate} strokeM={strokeM} massKg={massKg} />
        <div className="graph-stack">
          <TimeSeriesChart />
          <ResonanceChart />
        </div>
      </div>
      <ReadingsTable />
    </main>
  );
}
