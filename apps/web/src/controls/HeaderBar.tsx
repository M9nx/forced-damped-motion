import { useMemo } from "react";
import {
  EQUILIBRIUM_SPRING_LENGTH_M,
  naturalFrequencyHz,
  resonancePeakHz,
  steadyAmplitudeM,
} from "@forced-damped/engine";
import { modelViolations, sampleExtremes } from "../scene/extremes";
import { useLabStore } from "../state/labStore";
import { docsHref } from "../docs/route";
import { useTourStore } from "../tour/tourStore";

const SETTLING_TEXT = {
  settling: { label: "Settling", hint: "Transient still decaying. Readings now are not steady-state." },
  settled: { label: "Settled", hint: "Three drive periods agree within 1 %. Safe to read the amplitude." },
  static: { label: "Static", hint: "No oscillation. Read the offset, not an amplitude." },
  no_steady_state: {
    label: "No steady state",
    hint: "b = 0: the amplitude never settles. Readings are marked not settled.",
  },
} as const;

export function HeaderBar() {
  const connected = useLabStore((state) => state.connected);
  const ready = useLabStore((state) => state.ready);
  const running = useLabStore((state) => state.running);
  const sweep = useLabStore((state) => state.sweep);
  const settlingStatus = useLabStore((state) => state.settlingStatus);
  const frequencyHz = useLabStore((state) => state.frequencyHz);
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const plotSamples = useLabStore((state) => state.plotSamples);
  const error = useLabStore((state) => state.error);
  const notice = useLabStore((state) => state.notice);
  const noteError = useLabStore((state) => state.noteError);
  const noteNotice = useLabStore((state) => state.noteNotice);
  const immersionHalfRangeM = useLabStore((state) => state.immersionHalfRangeM);
  const startTour = useTourStore((state) => state.start);

  const swing = useMemo(() => sampleExtremes(plotSamples), [plotSamples]);
  // Judged over the last plot batch, not per snapshot, so the warning holds steady while the
  // mass crosses the surface twice a cycle.
  const violations = useMemo(
    () => modelViolations(plotSamples, immersionHalfRangeM, EQUILIBRIUM_SPRING_LENGTH_M),
    [plotSamples, immersionHalfRangeM],
  );
  const peakHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const amaxM =
    peakHz === null
      ? null
      : steadyAmplitudeM({ massKg, stiffnessNpm, dampingKgPerS, strokeM, frequencyHz: peakHz });
  const status = !connected
    ? "Connecting"
    : !ready
      ? "Starting"
      : sweep
        ? sweep.kind === "resonance"
          ? "Finding fr"
          : "Sweeping"
        : running
          ? "Running"
          : "Paused";
  const settling = SETTLING_TEXT[settlingStatus];

  return (
    <header className="topbar">
      <div className="brand">
        <h1>Forced damped oscillator</h1>
        <p>Simulated bench · illustrative constants, not a calibrated apparatus</p>
      </div>
      <div className="topbar-pills" data-tour="status">
      <p className="pill" data-state={running ? "running" : sweep ? "busy" : "paused"} role="status">
        {status}
      </p>
      <p className="pill settling" data-status={settlingStatus} title={settling.hint} aria-live="polite">
        {settling.label}
      </p>
      {violations.leftWater ? (
        <p className="pill warning" role="status" title="The swing goes past the water level. Add water, lower Y, or move f away from resonance. The −bv damping model assumes a fully submerged mass.">
          Mass leaves the water: model invalid
        </p>
      ) : null}
      {violations.slack ? (
        <p className="pill warning" role="status" title="The spring would have to push. A string cannot, so the motion shown is not physical.">
          String slack: model invalid
        </p>
      ) : null}
      </div>
      <dl className="topbar-stats" data-tour="stats">
        <div>
          <dt>f</dt>
          <dd>{frequencyHz.toFixed(3)} Hz</dd>
        </div>
        <div>
          <dt>swing A</dt>
          <dd title="Half the peak-to-peak of the last 2.5 s of solver samples">
            {swing ? `${(swing.halfRangeM * 1000).toFixed(2)} mm` : "—"}
          </dd>
        </div>
        <div>
          <dt>f0</dt>
          <dd>{naturalFrequencyHz(massKg, stiffnessNpm).toFixed(3)} Hz</dd>
        </div>
        <div>
          <dt>formula fr</dt>
          <dd>{peakHz === null ? "no peak" : `${peakHz.toFixed(3)} Hz`}</dd>
        </div>
        <div>
          <dt>formula Amax</dt>
          <dd>{amaxM === null ? "—" : `${(amaxM * 1000).toFixed(2)} mm`}</dd>
        </div>
      </dl>
      <nav className="topbar-help" aria-label="Help">
        <button type="button" className="tour-launch" onClick={startTour}>
          Tour
        </button>
        <a className="tour-launch" href={docsHref()}>
          Docs
        </a>
      </nav>
      <div className="topbar-messages" aria-live="polite">
        {error ? (
          <p className="message message-error" role="alert">
            {error}
            <button type="button" onClick={() => noteError(null)} aria-label="Dismiss error">
              ×
            </button>
          </p>
        ) : notice ? (
          <p className="message">
            {notice}
            <button type="button" onClick={() => noteNotice(null)} aria-label="Dismiss notice">
              ×
            </button>
          </p>
        ) : null}
      </div>
    </header>
  );
}
