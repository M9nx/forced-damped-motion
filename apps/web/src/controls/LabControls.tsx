import { useMemo, useState } from "react";
import type { MeasurementEvent } from "@forced-damped/contracts";
import { resonancePeakHz, steadyAmplitudeM } from "@forced-damped/engine";
import { MASS_PRESETS_G } from "../scene/MassScene";
import { useLabStore } from "../state/labStore";

interface LabControlsProps {
  onSetFrequency: (frequencyHz: number) => void;
  onAttach: (massG: number) => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onMeasure: () => void;
  onTheoretical: () => void;
  onSweepStart: () => void;
  onSweepCancel: () => void;
  onPlayback: (playbackRate: number) => void;
}

function millimeters(meters: number | null): string {
  if (meters === null) {
    return "—";
  }
  return `${(meters * 1000).toFixed(2)} mm`;
}

function MeasurementReadout({ measurement }: { measurement: MeasurementEvent | null }) {
  if (!measurement) {
    return <p>No reading yet. Start the motor, wait, then measure.</p>;
  }
  return (
    <div>
      <p>
        {measurement.amplitudeM === null
          ? `Offset ${millimeters(measurement.offsetM)}`
          : `Amplitude ${millimeters(measurement.amplitudeM)}`}
      </p>
      <p>
        {measurement.settled ? "Settled" : "Not settled"} · {measurement.source} ·{" "}
        {measurement.frequencyHz} Hz · t = {measurement.timestamp.toFixed(3)} s
      </p>
    </div>
  );
}

export function LabControls({
  onSetFrequency,
  onAttach,
  onStart,
  onPause,
  onReset,
  onMeasure,
  onTheoretical,
  onSweepStart,
  onSweepCancel,
  onPlayback,
}: LabControlsProps) {
  const connected = useLabStore((state) => state.connected);
  const ready = useLabStore((state) => state.ready);
  const running = useLabStore((state) => state.running);
  const playbackRate = useLabStore((state) => state.playbackRate);
  const frequencyHz = useLabStore((state) => state.frequencyHz);
  const frequencyDraft = useLabStore((state) => state.frequencyDraft);
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const plotSamples = useLabStore((state) => state.plotSamples);
  const error = useLabStore((state) => state.error);
  const notice = useLabStore((state) => state.notice);
  const measurement = useLabStore((state) => state.measurement);
  const sweep = useLabStore((state) => state.sweep);
  const setFrequencyDraft = useLabStore((state) => state.setFrequencyDraft);
  const [frequencyError, setFrequencyError] = useState<string | null>(null);
  const locked = !ready || Boolean(sweep);
  const resonanceHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const maxAmplitudeM =
    resonanceHz === null
      ? null
      : steadyAmplitudeM({
          massKg,
          stiffnessNpm,
          dampingKgPerS,
          strokeM,
          frequencyHz: resonanceHz,
          frequencyMinHz: 0,
          frequencyMaxHz: 50,
        });
  const seenAmplitudeM = useMemo(() => {
    if (plotSamples.length < 2) {
      return null;
    }
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    for (const sample of plotSamples) {
      low = Math.min(low, sample.x);
      high = Math.max(high, sample.x);
    }
    return (high - low) / 2;
  }, [plotSamples]);

  const submitFrequency = () => {
    const frequency = Number(frequencyDraft);
    if (!Number.isFinite(frequency)) {
      setFrequencyError("Enter a finite frequency in hertz.");
      return;
    }
    setFrequencyError(null);
    onSetFrequency(frequency);
  };

  return (
    <section className="controls" aria-label="Experiment controls">
      <p className="status-pill" data-state={running ? "running" : "paused"}>
        {!connected ? "Connecting" : ready ? (sweep ? "Sweep" : running ? "Running" : "Paused") : "Starting"}
        {ready ? ` · ${frequencyHz} Hz` : ""}
      </p>

      <div className="nav-group">
        <label htmlFor="frequency">Hz</label>
        <input
          id="frequency"
          inputMode="decimal"
          value={frequencyDraft}
          disabled={locked}
          onChange={(event) => {
            setFrequencyDraft(event.target.value);
            setFrequencyError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submitFrequency();
            }
          }}
        />
        <button type="button" onClick={submitFrequency} disabled={locked}>
          Set
        </button>
        <div className="mass-shelf" role="group" aria-label="Hang a mass">
          {MASS_PRESETS_G.map((grams) => (
            <button
              key={grams}
              type="button"
              className="mass-choice"
              aria-pressed={Math.round(massKg * 1000) === grams}
              disabled={locked}
              onClick={() => onAttach(grams)}
            >
              {grams} g
            </button>
          ))}
        </div>
      </div>

      <div className="nav-group">
        <button type="button" onClick={onStart} disabled={!ready || Boolean(sweep)}>
          Start
        </button>
        <button type="button" onClick={onPause} disabled={!ready}>
          Pause
        </button>
        <button type="button" onClick={onReset} disabled={locked}>
          Reset
        </button>
        <button
          type="button"
          aria-pressed={playbackRate === 0.25}
          disabled={!ready || Boolean(sweep)}
          onClick={() => onPlayback(playbackRate === 0.25 ? 1 : 0.25)}
        >
          {playbackRate === 0.25 ? "0.25×" : "1×"}
        </button>
      </div>

      <div className="nav-group nav-stats">
        <span>{resonanceHz === null ? "no fr" : `fr ${resonanceHz.toFixed(3)} Hz`}</span>
        <span>{maxAmplitudeM === null ? "no peak" : `Amax ${millimeters(maxAmplitudeM)}`}</span>
        <span>{seenAmplitudeM === null ? "swing —" : `swing ${millimeters(seenAmplitudeM)}`}</span>
        <button
          type="button"
          disabled={locked || resonanceHz === null}
          onClick={() => {
            if (resonanceHz === null) {
              return;
            }
            setFrequencyDraft(resonanceHz.toFixed(4));
            onSetFrequency(resonanceHz);
          }}
        >
          Drive at fr
        </button>
        <button type="button" className="measure" onClick={onMeasure} disabled={!ready || Boolean(sweep)}>
          Measure
        </button>
        <button type="button" onClick={onSweepStart} disabled={!ready || Boolean(sweep)}>
          Sweep
        </button>
        <button type="button" onClick={onSweepCancel} disabled={!sweep}>
          Cancel
        </button>
        <button type="button" onClick={onTheoretical} disabled={!ready || Boolean(sweep)}>
          Formula point
        </button>
      </div>

      <div className="nav-readout" aria-live="polite">
        {frequencyError ? <p className="error">{frequencyError}</p> : null}
        {notice ? <p className="notice">{notice}</p> : null}
        {error ? (
          <p className="error">
            {error}{" "}
            <button type="button" onClick={() => useLabStore.getState().noteError(null)}>
              Dismiss
            </button>
          </p>
        ) : (
          <MeasurementReadout measurement={measurement} />
        )}
        {sweep ? (
          <p>
            Sweep {Math.min(sweep.index + 1, sweep.total)}/{sweep.total}
            {sweep.cancelled ? " canceling" : ""}
          </p>
        ) : null}
      </div>
    </section>
  );
}
