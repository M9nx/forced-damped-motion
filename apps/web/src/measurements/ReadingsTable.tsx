import { useEffect, useState } from "react";
import { readingsToCsv } from "./csv";
import { configKeyOf, type LabReading } from "./types";
import { useLabStore } from "../state/labStore";

function millimeters(meters: number | null, digits = 3): string {
  return meters === null ? "" : (meters * 1000).toFixed(digits);
}

function setupLabel(row: LabReading): string {
  return `${Number((row.massKg * 1000).toPrecision(6))} g · k ${Number(row.stiffnessNpm.toPrecision(6))} · b ${Number(row.dampingKgPerS.toPrecision(6))} · Y ${Number((row.strokeM * 1000).toPrecision(6))} mm`;
}

function ManualNumber({
  row,
  field,
}: {
  row: LabReading;
  field: "frequencyHz" | "amplitudeM";
}) {
  const shown = field === "frequencyHz" ? String(row.frequencyHz) : millimeters(row.amplitudeM);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const label = field === "frequencyHz" ? "frequency in Hz" : "amplitude in mm";
  return (
    <input
      aria-label={`Manual ${label}, row ${row.id}`}
      className="cell-input"
      value={text}
      inputMode="decimal"
      onChange={(event) => setText(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
      onBlur={() => {
        const trimmed = text.trim().replace(",", ".");
        const store = useLabStore.getState();
        if (field === "amplitudeM" && trimmed === "") {
          store.updateManualReading(row.id, { amplitudeM: null });
          return;
        }
        const value = Number(trimmed);
        if (!Number.isFinite(value) || (field === "frequencyHz" && value < 0)) {
          setText(shown);
          store.noteError(`Manual ${label} must be a finite number.`);
          return;
        }
        store.updateManualReading(
          row.id,
          field === "frequencyHz" ? { frequencyHz: value } : { amplitudeM: value / 1000 },
        );
      }}
    />
  );
}

export function ReadingsTable() {
  const readings = useLabStore((state) => state.readings);
  const frequencyHz = useLabStore((state) => state.frequencyHz);
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const settlingStatus = useLabStore((state) => state.settlingStatus);
  const onlyCurrentSetup = useLabStore((state) => state.onlyCurrentSetup);
  const store = useLabStore.getState;
  const [draftFrequency, setDraftFrequency] = useState(String(frequencyHz));
  const [frequencyTouched, setFrequencyTouched] = useState(false);
  const [draftAmplitudeMm, setDraftAmplitudeMm] = useState("");
  const [draftNote, setDraftNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // The f field follows the motor until the student types in it.
  useEffect(() => {
    if (!frequencyTouched) {
      setDraftFrequency(String(frequencyHz));
    }
  }, [frequencyHz, frequencyTouched]);

  const activeKey = configKeyOf({ massKg, stiffnessNpm, dampingKgPerS, strokeM });
  const shown = onlyCurrentSetup ? readings.filter((row) => row.configKey === activeKey) : readings;
  const setups = new Set(readings.map((row) => row.configKey)).size;
  const simulatedHere = readings.filter(
    (row) => row.source === "simulated" && row.configKey === activeKey,
  ).length;

  const addRow = () => {
    const frequency = Number(draftFrequency.trim().replace(",", "."));
    const amplitudeText = draftAmplitudeMm.trim().replace(",", ".");
    const amplitudeMm = amplitudeText === "" ? null : Number(amplitudeText);
    if (draftFrequency.trim() === "" || !Number.isFinite(frequency) || frequency < 0) {
      setFormError("Enter the frequency in Hz.");
      return;
    }
    if (amplitudeMm !== null && !Number.isFinite(amplitudeMm)) {
      setFormError("Amplitude must be blank or a number in mm.");
      return;
    }
    setFormError(null);
    store().addManualReading({
      frequencyHz: frequency,
      amplitudeM: amplitudeMm === null ? null : amplitudeMm / 1000,
      note: draftNote.trim(),
    });
    setDraftAmplitudeMm("");
    setFrequencyTouched(false);
  };

  const exportCsv = () => {
    const blob = new Blob([readingsToCsv(readings)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `forced-damped-readings-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="readings" aria-labelledby="readings-title">
      <div className="readings-toolbar" data-tour="readings-tools">
        <h2 id="readings-title">
          Readings <span className="count">{shown.length}</span>
          {setups > 1 ? <span className="count-note"> · {setups} setups</span> : null}
        </h2>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyCurrentSetup}
            onChange={(event) => store().setOnlyCurrentSetup(event.target.checked)}
          />
          Only this setup
        </label>
        <div className="button-row">
          <button type="button" onClick={exportCsv} disabled={readings.length === 0}>
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => store().clearSimulatedForConfig()}
            disabled={simulatedHere === 0}
            title="Remove simulated rows for the current m, k, b, and Y. Manual rows stay."
          >
            Clear simulated ({simulatedHere})
          </button>
          <button
            type="button"
            disabled={readings.length === 0}
            onClick={() => {
              if (window.confirm(`Delete all ${readings.length} readings? Export the CSV first if you need them.`)) {
                store().clearAllReadings();
              }
            }}
          >
            Delete all
          </button>
        </div>
      </div>

      <form
        className="manual-form"
        data-tour="manual"
        onSubmit={(event) => {
          event.preventDefault();
          addRow();
        }}
      >
        <span className="manual-title">Ruler reading</span>
        <label>
          f
          <span className="field-input">
            <input
              value={draftFrequency}
              inputMode="decimal"
              onChange={(event) => {
                setFrequencyTouched(true);
                setDraftFrequency(event.target.value);
              }}
            />
            <span className="unit">Hz</span>
          </span>
        </label>
        <label>
          A
          <span className="field-input">
            <input
              value={draftAmplitudeMm}
              inputMode="decimal"
              placeholder="½ p-p"
              onChange={(event) => setDraftAmplitudeMm(event.target.value)}
            />
            <span className="unit">mm</span>
          </span>
        </label>
        <label className="grow">
          Note
          <input
            value={draftNote}
            placeholder="optional"
            onChange={(event) => setDraftNote(event.target.value)}
          />
        </label>
        <button type="submit" className="primary">
          Add row
        </button>
        <span className={settlingStatus === "settled" ? "field-note ok" : "field-note warn"}>
          {settlingStatus === "settled" ? "Run is settled." : "Run is not settled: the row will say so."}
        </span>
      </form>
      {formError ? (
        <p className="field-note error" role="alert">
          {formError}
        </p>
      ) : null}

      <div className="table-wrap" data-tour="table">
        <table>
          <thead>
            <tr>
              <th scope="col">f (Hz)</th>
              <th scope="col">A (mm)</th>
              <th scope="col">Source</th>
              <th scope="col">Method</th>
              <th scope="col">Settled</th>
              <th scope="col">Setup</th>
              <th scope="col">Note</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={8} className="empty">
                  {readings.length === 0
                    ? "No readings yet. Press Measure A, run a sweep, or type a ruler reading above."
                    : "No readings for this setup. Untick “Only this setup” to see the others."}
                </td>
              </tr>
            ) : (
              shown.map((row) => (
                <tr
                  key={row.id}
                  data-source={row.source}
                  data-current={row.configKey === activeKey ? "true" : "false"}
                >
                  <td className="num">
                    {row.source === "manual" ? <ManualNumber row={row} field="frequencyHz" /> : row.frequencyHz.toFixed(4)}
                  </td>
                  <td className="num">
                    {row.source === "manual" ? (
                      <ManualNumber row={row} field="amplitudeM" />
                    ) : row.amplitudeM === null ? (
                      row.offsetM === null ? "—" : `offset ${millimeters(row.offsetM)}`
                    ) : (
                      millimeters(row.amplitudeM)
                    )}
                  </td>
                  <td>
                    <span className="badge" data-source={row.source}>
                      {row.source}
                    </span>
                  </td>
                  <td>{row.method}</td>
                  <td>{row.source === "theoretical" ? "—" : row.settled ? "yes" : "no"}</td>
                  <td className="setup">{setupLabel(row)}</td>
                  <td>
                    {row.source === "manual" ? (
                      <input
                        aria-label={`Note, row ${row.id}`}
                        className="cell-input wide"
                        defaultValue={row.note}
                        onBlur={(event) =>
                          store().updateManualReading(row.id, { note: event.target.value })
                        }
                      />
                    ) : (
                      row.note || "—"
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="icon"
                      aria-label={`Delete reading at ${row.frequencyHz} Hz`}
                      onClick={() => store().deleteReading(row.id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
