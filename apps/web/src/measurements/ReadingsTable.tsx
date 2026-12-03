import { useState } from "react";
import type { LabReading } from "./types";
import { readingsToCsv } from "./csv";
import { useLabStore } from "../state/labStore";

function millimeters(meters: number | null): string {
  if (meters === null) {
    return "";
  }
  return (meters * 1000).toFixed(3);
}

function ManualFrequency({ row }: { row: LabReading }) {
  const [text, setText] = useState(String(row.frequencyHz));
  return (
    <input
      aria-label={`Manual frequency ${row.id}`}
      value={text}
      inputMode="decimal"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const frequency = Number(text);
        if (!Number.isFinite(frequency)) {
          setText(String(row.frequencyHz));
          useLabStore.getState().noteError("Manual frequency must be a finite number in hertz.");
          return;
        }
        useLabStore.getState().updateManualReading(row.id, { frequencyHz: frequency });
      }}
    />
  );
}

function ManualAmplitude({ row }: { row: LabReading }) {
  const [text, setText] = useState(millimeters(row.amplitudeM));
  return (
    <input
      aria-label={`Manual amplitude ${row.id}`}
      value={text}
      inputMode="decimal"
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        const trimmed = text.trim();
        if (trimmed === "") {
          useLabStore.getState().updateManualReading(row.id, { amplitudeM: null });
          return;
        }
        const millimetersValue = Number(trimmed);
        if (!Number.isFinite(millimetersValue)) {
          setText(millimeters(row.amplitudeM));
          useLabStore.getState().noteError("Manual amplitude must be blank or a finite number in mm.");
          return;
        }
        useLabStore.getState().updateManualReading(row.id, { amplitudeM: millimetersValue / 1000 });
      }}
    />
  );
}

export function ReadingsTable() {
  const readings = useLabStore((state) => state.readings);
  const frequencyHz = useLabStore((state) => state.frequencyHz);
  const addManualReading = useLabStore((state) => state.addManualReading);
  const updateManualReading = useLabStore((state) => state.updateManualReading);
  const deleteReading = useLabStore((state) => state.deleteReading);
  const [draftFrequency, setDraftFrequency] = useState(String(frequencyHz));
  const [draftAmplitudeMm, setDraftAmplitudeMm] = useState("");
  const [draftNote, setDraftNote] = useState("manual ruler reading");
  const [formError, setFormError] = useState<string | null>(null);

  const addRow = () => {
    const frequency = Number(draftFrequency);
    const amplitudeMm = draftAmplitudeMm.trim() === "" ? null : Number(draftAmplitudeMm);
    if (!Number.isFinite(frequency)) {
      setFormError("Manual frequency must be a finite number in hertz.");
      return;
    }
    if (amplitudeMm !== null && !Number.isFinite(amplitudeMm)) {
      setFormError("Manual amplitude must be blank or a finite number in mm.");
      return;
    }
    setFormError(null);
    addManualReading({
      frequencyHz: frequency,
      amplitudeM: amplitudeMm === null ? null : amplitudeMm / 1000,
      note: draftNote,
    });
  };

  const exportCsv = () => {
    const blob = new Blob([readingsToCsv(readings)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "forced-damped-readings.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="readings" aria-label="Measurement table">
      <div className="manual-form">
        <h2>Readings</h2>
        <label>
          f (Hz)
          <input
            value={draftFrequency}
            onChange={(event) => setDraftFrequency(event.target.value)}
            inputMode="decimal"
          />
        </label>
        <label>
          A (mm)
          <input
            value={draftAmplitudeMm}
            onChange={(event) => setDraftAmplitudeMm(event.target.value)}
            inputMode="decimal"
          />
        </label>
        <label>
          Note
          <input value={draftNote} onChange={(event) => setDraftNote(event.target.value)} />
        </label>
        <button type="button" onClick={addRow}>
          Add manual row
        </button>
        <button type="button" onClick={exportCsv} disabled={readings.length === 0}>
          Export CSV
        </button>
      </div>
      {formError ? (
        <p className="error" role="alert">
          {formError}
        </p>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">f (Hz)</th>
              <th scope="col">A (mm)</th>
              <th scope="col">Source</th>
              <th scope="col">Settled</th>
              <th scope="col">Note</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {readings.length === 0 ? (
              <tr>
                <td colSpan={6}>No readings yet.</td>
              </tr>
            ) : (
              readings.map((row) => (
                <tr key={row.id} data-source={row.source}>
                  <td>{row.source === "manual" ? <ManualFrequency row={row} /> : row.frequencyHz}</td>
                  <td>
                    {row.source === "manual" ? (
                      <ManualAmplitude row={row} />
                    ) : (
                      millimeters(row.amplitudeM) || "—"
                    )}
                  </td>
                  <td>{row.source}</td>
                  <td>{row.settled ? "yes" : "no"}</td>
                  <td>
                    {row.source === "manual" ? (
                      <input
                        aria-label={`Manual note ${row.id}`}
                        defaultValue={row.note}
                        onBlur={(event) => updateManualReading(row.id, { note: event.target.value })}
                      />
                    ) : (
                      row.note || "—"
                    )}
                  </td>
                  <td>
                    <button type="button" onClick={() => deleteReading(row.id)}>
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
