import { useEffect, useState } from "react";
import {
  dampingRatio,
  naturalFrequencyHz,
  planSweep,
  resonancePeakHz,
  steadyAmplitudeM,
} from "@forced-damped/engine";
import type { MeasurementEvent } from "@forced-damped/contracts";
import { configKeyOf } from "../measurements/types";
import { MASS_PRESETS_G } from "../scene/MassScene";
import { useLabStore } from "../state/labStore";
import { CONTROL_RANGES, PLAYBACK_RATES, type LabActions, type SweepRange } from "./actions";
import { CommitSlider } from "./CommitSlider";
import { NumberField } from "./NumberField";
import { resonanceSearchRange } from "./resonanceSearch";

function mm(meters: number | null, digits = 2): string {
  return meters === null ? "—" : `${(meters * 1000).toFixed(digits)} mm`;
}

function percent(measured: number, expected: number): string {
  const difference = ((measured - expected) / expected) * 100;
  const sign = difference >= 0 ? "+" : "−";
  return `${sign}${Math.abs(difference).toFixed(Math.abs(difference) < 0.1 ? 3 : 2)} %`;
}

function useLocked(): boolean {
  const ready = useLabStore((state) => state.ready);
  const sweep = useLabStore((state) => state.sweep);
  return !ready || Boolean(sweep);
}

function RunSection({ actions }: { actions: LabActions }) {
  const ready = useLabStore((state) => state.ready);
  const running = useLabStore((state) => state.running);
  const sweep = useLabStore((state) => state.sweep);
  const motorEnabled = useLabStore((state) => state.motorEnabled);
  const playbackRate = useLabStore((state) => state.playbackRate);
  const locked = useLocked();
  return (
    <fieldset className="panel-section" data-tour="run">
      <legend>Run</legend>
      <div className="button-row">
        <button
          type="button"
          className="primary"
          disabled={!ready || (Boolean(sweep) && !running)}
          onClick={running ? actions.pause : actions.start}
        >
          {running ? "Pause" : "Start"}
        </button>
        <button type="button" disabled={locked} onClick={actions.reset}>
          Reset
        </button>
        <button
          type="button"
          aria-pressed={motorEnabled}
          disabled={locked}
          onClick={() => actions.setMotor(!motorEnabled)}
          title="Stopping the motor freezes the crank where it is. It does not move the support to zero."
        >
          Motor {motorEnabled ? "on" : "off"}
        </button>
      </div>
      <div className="segmented" role="group" aria-label="Playback speed">
        <span className="segmented-label">Speed</span>
        {PLAYBACK_RATES.map((rate) => (
          <button
            key={rate}
            type="button"
            aria-pressed={playbackRate === rate}
            disabled={locked}
            onClick={() => actions.setPlayback(rate)}
          >
            {rate}×
          </button>
        ))}
      </div>
      <p className="field-note">
        Slow motion only slows the picture. f, the readings, and the charts stay in real
        simulated time.
      </p>
    </fieldset>
  );
}

function DriveSection({ actions }: { actions: LabActions }) {
  const frequencyHz = useLabStore((state) => state.frequencyHz);
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const locked = useLocked();
  const range = CONTROL_RANGES.frequencyHz;
  const peakHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const nudge = (delta: number) => {
    const next = Number(Math.min(range.max, Math.max(range.min, frequencyHz + delta)).toFixed(4));
    if (next !== frequencyHz) {
      actions.setFrequency(next);
    }
  };
  return (
    <fieldset className="panel-section" data-tour="drive">
      <legend>Drive frequency f</legend>
      <CommitSlider
        label="Motor"
        value={frequencyHz}
        min={range.min}
        max={range.max}
        step={range.step}
        disabled={locked}
        format={(value) => `${value.toFixed(2)} Hz`}
        onCommit={actions.setFrequency}
      />
      <NumberField
        label="Typed value"
        unit="Hz"
        value={frequencyHz}
        min={range.min}
        max={range.max}
        digits={3}
        disabled={locked}
        onCommit={actions.setFrequency}
      />
      <div className="button-row compact" role="group" aria-label="Fine frequency steps">
        {[-0.1, -0.01, 0.01, 0.1].map((delta) => (
          <button key={delta} type="button" disabled={locked} onClick={() => nudge(delta)}>
            {delta > 0 ? "+" : "−"}
            {Math.abs(delta)}
          </button>
        ))}
      </div>
      <div className="button-row">
        <button
          type="button"
          disabled={locked || peakHz === null}
          onClick={() => peakHz !== null && actions.setFrequency(Number(peakHz.toFixed(4)))}
          title="Sets f to the formula value of fr. Use Find fr to measure it."
        >
          Drive at formula fr
        </button>
      </div>
      <p className="field-note">
        Changing f keeps the motion and phase, so watch the transient before measuring.
      </p>
    </fieldset>
  );
}

function ApparatusSection({ actions }: { actions: LabActions }) {
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const immersionHalfRangeM = useLabStore((state) => state.immersionHalfRangeM);
  const locked = useLocked();
  const massG = massKg * 1000;
  const water = CONTROL_RANGES.waterMm;
  const waterMm = Math.round(immersionHalfRangeM * 1000);
  const zeta = dampingRatio(massKg, stiffnessNpm, dampingKgPerS);
  const peakHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const setWater = (nextMm: number) => {
    const bounded = Math.min(water.max, Math.max(water.min, Math.round(nextMm)));
    if (bounded !== waterMm) {
      actions.patch({ immersionHalfRangeM: bounded / 1000 });
    }
  };
  return (
    <fieldset className="panel-section" data-tour="apparatus">
      <legend>Apparatus</legend>
      <div className="field-stack" data-tour="build">
      <div className="field">
        <span className="field-label" id="mass-presets">
          Mass m
        </span>
        <div className="button-row compact" role="group" aria-labelledby="mass-presets">
          {MASS_PRESETS_G.map((grams) => (
            <button
              key={grams}
              type="button"
              aria-pressed={Math.abs(massG - grams) < 1e-9}
              disabled={locked}
              onClick={() => actions.attachMass(grams)}
            >
              {grams} g
            </button>
          ))}
        </div>
      </div>
      <NumberField
        label="Custom mass"
        unit="g"
        value={massG}
        min={CONTROL_RANGES.massG.min}
        max={CONTROL_RANGES.massG.max}
        digits={1}
        disabled={locked}
        onCommit={actions.attachMass}
      />
      <NumberField
        label="Spring stiffness k"
        unit="N/m"
        value={stiffnessNpm}
        min={CONTROL_RANGES.stiffnessNpm.min}
        max={CONTROL_RANGES.stiffnessNpm.max}
        digits={2}
        disabled={locked}
        onCommit={(value) => actions.patch({ stiffnessNpm: value })}
      />
      <NumberField
        label="Motor stroke Y"
        unit="mm"
        value={strokeM * 1000}
        min={CONTROL_RANGES.strokeMm.min}
        max={CONTROL_RANGES.strokeMm.max}
        digits={2}
        disabled={locked}
        hint="Support moves Y cos θ. A new Y ramps in over 0.25 s."
        onCommit={(value) => actions.patch({ strokeM: value / 1000 })}
      />
      </div>
      <div className="field-stack" data-tour="damping">
      <CommitSlider
        label="Water damping b"
        value={dampingKgPerS}
        min={CONTROL_RANGES.dampingKgPerS.min}
        max={CONTROL_RANGES.dampingKgPerS.max}
        step={CONTROL_RANGES.dampingKgPerS.step}
        disabled={locked}
        format={(value) => `${value.toFixed(3)} kg/s`}
        onCommit={(value) => actions.patch({ dampingKgPerS: value })}
      />
      <p className="field-note">
        ζ = {zeta.toFixed(3)} ·{" "}
        {dampingKgPerS === 0
          ? "no damping: the amplitude at f0 grows without limit."
          : peakHz === null
            ? "ζ ≥ 0.707, so there is no resonance peak."
            : `underdamped, peak expected near ${peakHz.toFixed(3)} Hz.`}
      </p>
      </div>
      <div className="field" data-tour="water">
        <label htmlFor="water-level">
          Water level <output htmlFor="water-level">{waterMm} mm</output>
        </label>
        <div className="button-row compact nowrap">
          <button
            type="button"
            aria-label="Remove water"
            disabled={locked || waterMm <= water.min}
            onClick={() => setWater(waterMm - water.nudge)}
          >
            −
          </button>
          <WaterSlider value={waterMm} disabled={locked} onCommit={setWater} />
          <button
            type="button"
            aria-label="Add water"
            disabled={locked || waterMm >= water.max}
            onClick={() => setWater(waterMm + water.nudge)}
          >
            +
          </button>
        </div>
        <p className="field-note">
          How far the mass can swing and stay fully under water. It does not change b.
        </p>
      </div>
      <p className="field-note emphasis">
        Changing m, k, or b starts a new run from rest. f, Y, and the water level keep the
        motion.
      </p>
    </fieldset>
  );
}

function WaterSlider({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  onCommit: (valueMm: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const water = CONTROL_RANGES.waterMm;
  return (
    <input
      id="water-level"
      type="range"
      min={water.min}
      max={water.max}
      step={water.step}
      value={draft}
      disabled={disabled}
      aria-valuetext={`${draft} mm`}
      onChange={(event) => setDraft(Number(event.target.value))}
      onPointerUp={() => onCommit(draft)}
      onKeyUp={(event) => {
        if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
          onCommit(draft);
        }
      }}
      onBlur={() => onCommit(draft)}
    />
  );
}

function MeasurementReadout({ measurement }: { measurement: MeasurementEvent | null }) {
  if (!measurement) {
    return (
      <p className="field-note">
        No reading yet. Start, wait for <strong>Settled</strong>, then measure.
      </p>
    );
  }
  return (
    <p className="readout" data-settled={measurement.settled ? "true" : "false"}>
      <strong>
        {measurement.amplitudeM === null
          ? `Offset ${mm(measurement.offsetM)}`
          : `A = ${mm(measurement.amplitudeM, 3)}`}
      </strong>{" "}
      at {measurement.frequencyHz.toFixed(3)} Hz · {measurement.source} ·{" "}
      {measurement.settled ? "settled" : "not settled"} · t = {measurement.timestamp.toFixed(2)} s
    </p>
  );
}

function SweepControls({ actions }: { actions: LabActions }) {
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const sweep = useLabStore((state) => state.sweep);
  const locked = useLocked();
  const around = () => {
    const range = resonanceSearchRange(massKg, stiffnessNpm);
    const stepHz = Number((Math.max(0.01, (range.toHz - range.fromHz) / 20)).toFixed(3));
    return { fromHz: Number(range.fromHz.toFixed(2)), toHz: Number(range.toHz.toFixed(2)), stepHz };
  };
  const [range, setRange] = useState<SweepRange>(around);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) {
      setRange(around());
    }
    // Follow the apparatus until the student edits the range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [massKg, stiffnessNpm, touched]);
  const planned = planSweep(range.fromHz, range.toHz, range.stepHz, 0, 50);
  const edit = (patch: Partial<SweepRange>) => {
    setTouched(true);
    setRange((current) => ({ ...current, ...patch }));
  };
  const running = sweep?.kind === "sweep";
  return (
    <div className="subsection" data-tour="sweep">
      <h3>Frequency sweep</h3>
      <div className="field-grid">
        <NumberField label="From (Hz)" unit="Hz" value={range.fromHz} min={0} max={50} digits={2} disabled={locked} onCommit={(fromHz) => edit({ fromHz })} />
        <NumberField label="To (Hz)" unit="Hz" value={range.toHz} min={0} max={50} digits={2} disabled={locked} onCommit={(toHz) => edit({ toHz })} />
        <NumberField label="Step (Hz)" unit="Hz" value={range.stepHz} min={0.001} max={50} digits={3} disabled={locked} onCommit={(stepHz) => edit({ stepHz })} />
      </div>
      <div className="button-row">
        <button type="button" disabled={locked || !planned.ok} onClick={() => actions.sweep(range)}>
          Run sweep{planned.ok ? ` (${planned.plan.frequenciesHz.length} points)` : ""}
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            setTouched(false);
            setRange(around());
          }}
        >
          Around f0
        </button>
        {running ? (
          <button type="button" onClick={actions.cancelSweep}>
            Cancel
          </button>
        ) : null}
      </div>
      {!planned.ok ? <p className="field-note error">{planned.message}</p> : null}
      {running ? (
        <p className="field-note" aria-live="polite">
          Point {Math.min(sweep.index + 1, sweep.total)} of {sweep.total}
          {sweep.cancelled ? ", canceling" : ""}
        </p>
      ) : (
        <p className="field-note">
          Each point starts from rest on a separate copy and is read after 20 m/b. The live run
          pauses meanwhile and continues afterwards.
        </p>
      )}
    </div>
  );
}

function ResonanceFinder({ actions }: { actions: LabActions }) {
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const resonance = useLabStore((state) => state.resonance);
  const sweep = useLabStore((state) => state.sweep);
  const locked = useLocked();
  const activeKey = configKeyOf({ massKg, stiffnessNpm, dampingKgPerS, strokeM });
  const current = resonance && resonance.configKey === activeKey ? resonance : null;
  const searching = sweep?.kind === "resonance";
  const peak = current?.peak ?? null;
  const formulaPeakHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const formulaAmaxM =
    formulaPeakHz === null
      ? null
      : steadyAmplitudeM({ massKg, stiffnessNpm, dampingKgPerS, strokeM, frequencyHz: formulaPeakHz });
  return (
    <div className="subsection" aria-live="polite" data-tour="resonance">
      <h3>Resonance</h3>
      <div className="button-row">
        <button type="button" className="primary" disabled={locked} onClick={actions.findResonance}>
          Find fr and Amax
        </button>
        {searching ? (
          <button type="button" onClick={actions.cancelSweep}>
            Cancel
          </button>
        ) : null}
      </div>
      {searching ? (
        <p className="field-note">
          Searching {sweep.fromHz.toFixed(2)}–{sweep.toHz.toFixed(2)} Hz · point{" "}
          {Math.min(sweep.index + 1, sweep.total)} of {sweep.total}
        </p>
      ) : current ? (
        peak ? (
          <dl className="result-grid">
            <dt>{peak.bracketed ? "fr measured" : "highest reading"}</dt>
            <dd>
              {peak.frequencyHz.toFixed(4)} Hz <small>± {peak.resolutionHz.toPrecision(2)}</small>
            </dd>
            <dt>{peak.bracketed ? "Amax measured" : "its amplitude"}</dt>
            <dd>{mm(peak.amplitudeM, 3)}</dd>
            <dt>formula</dt>
            <dd>
              {formulaPeakHz === null || formulaAmaxM === null ? (
                "no peak"
              ) : (
                <>
                  {formulaPeakHz.toFixed(4)} Hz ({percent(peak.frequencyHz, formulaPeakHz)})
                  <br />
                  {mm(formulaAmaxM, 3)} ({percent(peak.amplitudeM, formulaAmaxM)})
                </>
              )}
            </dd>
            {!peak.bracketed ? (
              <dd className="error wide">
                Highest reading at an edge of {current.searchedFromHz.toFixed(2)}–
                {current.searchedToHz.toFixed(2)} Hz: no peak in this range.
              </dd>
            ) : null}
          </dl>
        ) : (
          <p className="field-note">No settled reading in the search, so no peak was measured.</p>
        )
      ) : (
        <p className="field-note">
          Sweeps 0.5–1.5 × f0 with settled solver readings, then refines twice around the
          highest one. The formula is shown only for comparison.
        </p>
      )}
    </div>
  );
}

function MeasureSection({ actions }: { actions: LabActions }) {
  const ready = useLabStore((state) => state.ready);
  const sweep = useLabStore((state) => state.sweep);
  const measurement = useLabStore((state) => state.measurement);
  const busy = !ready || Boolean(sweep);
  return (
    <fieldset className="panel-section" data-tour="measure">
      <legend>Measure</legend>
      <div className="button-row">
        <button type="button" className="primary" disabled={busy} onClick={actions.measure}>
          Measure A
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={actions.formulaPoint}
          title="Adds the analytical steady amplitude at the current f. It is not a measurement."
        >
          Formula point
        </button>
      </div>
      <MeasurementReadout measurement={measurement} />
      <ResonanceFinder actions={actions} />
      <SweepControls actions={actions} />
    </fieldset>
  );
}

function ProcedureNotes() {
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const waitSec = dampingKgPerS > 0 ? (10 * massKg) / dampingKgPerS : null;
  return (
    <details className="panel-section procedure" data-tour="procedure">
      <summary>Procedure and model</summary>
      <ol>
        <li>Hang a mass and set the water level so the swing stays under water.</li>
        <li>Set f and press Start. The crank moves the top of the spring.</li>
        <li>
          Wait for <strong>Settled</strong>
          {waitSec === null ? "" : ` (about ${waitSec.toFixed(1)} s of simulated time after each change, 10 m/b)`}.
        </li>
        <li>Read the swing on the ruler or the magnifier and add it as a manual row, or press Measure A.</li>
        <li>Repeat across f. Compare your points with the formula curve, then Find fr.</li>
        <li>Export the CSV. Readings from different m, k, b, or Y are kept apart.</li>
      </ol>
      <p className="field-note">
        Shortcuts: <kbd>Space</kbd> start or pause, <kbd>M</kbd> measure A.
      </p>
      <p className="field-note">
        Model: support q = Y cos θ, m x″ = k (q − x) − b x′. f0 ={" "}
        {naturalFrequencyHz(massKg, stiffnessNpm).toFixed(3)} Hz. A is half the peak-to-peak.
        Constants are illustrative, not calibrated to a real apparatus.
      </p>
    </details>
  );
}

export function ControlPanel({ actions }: { actions: LabActions }) {
  return (
    <aside className="control-panel" aria-label="Experiment controls">
      <RunSection actions={actions} />
      <DriveSection actions={actions} />
      <ApparatusSection actions={actions} />
      <MeasureSection actions={actions} />
      <ProcedureNotes />
    </aside>
  );
}
