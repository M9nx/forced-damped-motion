import { useEffect, useMemo, useRef } from "react";
import type { Command } from "@forced-damped/contracts";
import { ResonanceChart } from "./charts/ResonanceChart";
import { TimeSeriesChart } from "./charts/TimeSeriesChart";
import type { LabActions } from "./controls/actions";
import { ControlPanel } from "./controls/ControlPanel";
import { HeaderBar } from "./controls/HeaderBar";
import { resonanceSearchRange } from "./controls/resonanceSearch";
import { ReadingsTable } from "./measurements/ReadingsTable";
import { MassScene, type SceneHandle } from "./scene/MassScene";
import { useLabStore } from "./state/labStore";
import { DocsWiki } from "./docs/DocsWiki";
import { Tour } from "./tour/Tour";
import { LocalWorkerTransport } from "./transport/LocalWorkerTransport";

const INITIAL_CONFIG = {
  massKg: 0.01,
  stiffnessNpm: 10,
  dampingKgPerS: 0.04,
  strokeM: 0.005,
  frequencyHz: 5,
  immersionHalfRangeM: 0.04,
} as const;

type EnvelopeKey = "protocolVersion" | "commandId" | "runId";
type WithoutEnvelope<C> = C extends unknown ? Omit<C, EnvelopeKey> : never;
/** A protocol command without its envelope. App adds the id and the current run. */
type CommandBody = WithoutEnvelope<Command>;

export function App() {
  const sceneRef = useRef<SceneHandle>(null);
  const transportRef = useRef<LocalWorkerTransport | null>(null);
  const runIdRef = useRef<string | null>(null);
  const commandSerial = useRef(0);
  const playbackRate = useLabStore((state) => state.playbackRate);
  const strokeM = useLabStore((state) => state.strokeM);
  const massKg = useLabStore((state) => state.massKg);
  const immersionHalfRangeM = useLabStore((state) => state.immersionHalfRangeM);

  const sendRef = useRef((body: CommandBody) => {
    const transport = transportRef.current;
    if (!transport) {
      return;
    }
    commandSerial.current += 1;
    // The worker validates every command with the shared Zod schema before applying it.
    const command = {
      protocolVersion: 1 as const,
      commandId: `ui-${commandSerial.current}`,
      runId: body.type === "init" ? null : runIdRef.current,
      ...body,
    } as Command;
    transport.send(command);
  });

  const actions = useMemo<LabActions>(() => {
    const send = (body: CommandBody) => sendRef.current(body);
    return {
      start: () => send({ type: "sim.start" }),
      pause: () => send({ type: "sim.pause" }),
      reset: () => send({ type: "sim.reset" }),
      setMotor: (enabled) => send({ type: "motor.setEnabled", enabled }),
      setPlayback: (playbackRate) => send({ type: "sim.setPlaybackRate", playbackRate }),
      setFrequency: (frequencyHz) => send({ type: "motor.setFrequency", frequencyHz }),
      attachMass: (massG) => send({ type: "mass.attach", massG }),
      patch: (patch) => send({ type: "config.patch", patch: { ...patch } }),
      measure: () => send({ type: "measurement.request", source: "simulated" }),
      formulaPoint: () => send({ type: "measurement.request", source: "theoretical" }),
      sweep: ({ fromHz, toHz, stepHz }) => {
        useLabStore.getState().noteSweepRequest({ kind: "sweep", fromHz, toHz });
        send({ type: "sweep.start", frequencyStartHz: fromHz, frequencyStopHz: toHz, stepHz });
      },
      findResonance: () => {
        const state = useLabStore.getState();
        const range = resonanceSearchRange(state.massKg, state.stiffnessNpm);
        state.noteSweepRequest({ kind: "resonance", fromHz: range.fromHz, toHz: range.toHz });
        send({
          type: "sweep.start",
          frequencyStartHz: range.fromHz,
          frequencyStopHz: range.toHz,
          stepHz: range.stepHz,
          refine: range.refine,
        });
      },
      cancelSweep: () => send({ type: "sweep.cancel" }),
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const send = sendRef.current;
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
      const store = useLabStore.getState();
      switch (event.type) {
        case "state.snapshot":
          sceneRef.current?.pushSnapshot(event);
          store.noteSettling(event.settlingStatus);
          return;
        case "samples.batch":
          store.noteSamples(event);
          return;
        case "run.status":
          store.noteStatus(event);
          return;
        case "measurement.ready":
          store.noteMeasurement(event);
          return;
        case "sweep.progress": {
          const resume = event.done && store.resumeAfterSweep;
          store.noteSweep(event);
          if (resume) {
            useLabStore.setState({ resumeAfterSweep: false });
            send({ type: "sim.start" });
          }
          return;
        }
        case "error":
          store.noteError(event.message);
          return;
        default:
          return;
      }
    });
    const onVisibility = () => {
      if (document.hidden && runIdRef.current && useLabStore.getState().running) {
        send({ type: "sim.pause" });
        useLabStore
          .getState()
          .noteNotice("Paused because this tab was hidden. Press Start to continue.");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    // Demo shortcuts. Ignored while typing, and when a button or slider has focus, so Space
    // still presses the focused control.
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        document.body.dataset.tour === "open" ||
        document.body.dataset.docs === "open" ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (target && target.closest("input, textarea, select, button, summary, [contenteditable]"))
      ) {
        return;
      }
      const state = useLabStore.getState();
      if (!state.ready || state.sweep) {
        return;
      }
      if (event.key === " ") {
        event.preventDefault();
        send({ type: state.running ? "sim.pause" : "sim.start" });
      } else if (event.key === "m" || event.key === "M") {
        send({ type: "measurement.request", source: "simulated" });
      }
    };
    window.addEventListener("keydown", onKey);
    void transport
      .connect()
      .then(() => {
        if (cancelled) {
          return;
        }
        useLabStore.getState().setConnected(true);
        send({ type: "init", config: { ...INITIAL_CONFIG } });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          useLabStore
            .getState()
            .noteError(error instanceof Error ? error.message : "The worker did not start");
        }
      });
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKey);
      stopFailure();
      unsubscribe();
      transport.close();
      if (transportRef.current === transport) {
        transportRef.current = null;
      }
    };
  }, []);

  return (
    <main className="bench">
      <HeaderBar />
      <ControlPanel actions={actions} />
      <section className="scene-column" aria-label="Apparatus">
        <MassScene
          ref={sceneRef}
          playbackRate={playbackRate}
          strokeM={strokeM}
          massKg={massKg}
          immersionHalfRangeM={immersionHalfRangeM}
        />
      </section>
      <div className="graph-stack">
        <TimeSeriesChart />
        <ResonanceChart />
      </div>
      <ReadingsTable />
      <Tour />
      <DocsWiki />
    </main>
  );
}
