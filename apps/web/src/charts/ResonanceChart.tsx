import { useEffect, useMemo, useRef, useState } from "react";
import { resonancePeakHz, steadyAmplitudeM } from "@forced-damped/engine";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { configKeyOf } from "../measurements/types";
import { useLabStore } from "../state/labStore";
import { savePlotPng } from "./exportPng";
import { usePlotFrame } from "./usePlotFrame";

function peakWindow(peakHz: number | null, frequencies: number[]): { min: number; max: number } {
  if (peakHz === null || !(peakHz > 0)) {
    const top = frequencies.reduce((max, value) => Math.max(max, value), 8);
    return { min: 0, max: Math.min(50, Math.max(8, top)) };
  }
  let min = Math.max(0, peakHz - Math.max(0.8, peakHz * 0.55));
  let max = peakHz + Math.max(1.2, peakHz * 0.7);
  for (const frequency of frequencies) {
    min = Math.min(min, Math.max(0, frequency - 0.15));
    max = Math.max(max, frequency + 0.15);
  }
  if (max - min < 1.2) {
    max = min + 1.2;
  }
  return { min, max: Math.min(50, max) };
}

function theoreticalCurve(
  spec: {
    massKg: number;
    stiffnessNpm: number;
    dampingKgPerS: number;
    strokeM: number;
  },
  minHz: number,
  maxHz: number,
): { f: number[]; a: number[] } {
  const f: number[] = [];
  const a: number[] = [];
  const steps = 280;
  for (let index = 0; index <= steps; index += 1) {
    const frequencyHz = minHz + ((maxHz - minHz) * index) / steps;
    const amplitude = steadyAmplitudeM({
      ...spec,
      frequencyHz,
      frequencyMinHz: 0,
      frequencyMaxHz: 50,
    });
    if (amplitude === null) {
      continue;
    }
    f.push(frequencyHz);
    a.push(amplitude * 1000);
  }
  return { f, a };
}

export function ResonanceChart() {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const frame = usePlotFrame(hostRef);
  const [cursorText, setCursorText] = useState("Hover the curve");
  const readings = useLabStore((state) => state.readings);
  const massKg = useLabStore((state) => state.massKg);
  const stiffnessNpm = useLabStore((state) => state.stiffnessNpm);
  const dampingKgPerS = useLabStore((state) => state.dampingKgPerS);
  const strokeM = useLabStore((state) => state.strokeM);
  const resonance = useLabStore((state) => state.resonance);

  const activeKey = configKeyOf({ massKg, stiffnessNpm, dampingKgPerS, strokeM });
  const group = useMemo(
    () => readings.filter((row) => row.configKey === activeKey && row.amplitudeM !== null),
    [readings, activeKey],
  );
  const peakHz = resonancePeakHz(massKg, stiffnessNpm, dampingKgPerS);
  const measuredPeak =
    resonance && resonance.configKey === activeKey && resonance.peak?.bracketed
      ? resonance.peak
      : null;
  const windowHz = useMemo(
    () => peakWindow(peakHz, group.map((row) => row.frequencyHz)),
    [group, peakHz],
  );
  const theory = useMemo(
    () =>
      theoreticalCurve(
        { massKg, stiffnessNpm, dampingKgPerS, strokeM },
        windowHz.min,
        windowHz.max,
      ),
    [massKg, stiffnessNpm, dampingKgPerS, strokeM, windowHz.max, windowHz.min],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const plot = new uPlot(
      {
        width: frame.width,
        height: frame.height,
        title: "",
        legend: { show: false },
        cursor: { drag: { x: false, y: false } },
        hooks: {
          setCursor: [
            (plot) => {
              const index = plot.cursor.idx;
              const frequency = index == null ? undefined : plot.data[0]?.[index];
              const amplitude = index == null ? undefined : plot.data[1]?.[index];
              if (frequency == null || amplitude == null) {
                setCursorText("Hover the curve");
                return;
              }
              setCursorText(`${frequency.toFixed(3)} Hz · ${amplitude.toFixed(1)} mm`);
            },
          ],
        },
        scales: { x: { time: false }, y: { range: (_u, min, max) => {
          if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
            return [0, 20];
          }
          return [0, max * 1.12];
        } } },
        series: [
          {},
          { label: "formula (mm)", stroke: "#142226", width: 2 },
          {
            label: "simulated (mm)",
            stroke: "#1c6670",
            width: 0,
            points: { show: true, size: 11, fill: "#1c6670" },
          },
          {
            label: "manual (mm)",
            stroke: "#a35a2a",
            width: 0,
            points: { show: true, size: 12, fill: "#a35a2a" },
          },
          {
            label: "formula point (mm)",
            stroke: "#8a3b32",
            width: 0,
            points: { show: true, size: 8, stroke: "#8a3b32", fill: "#f7fbfb" },
          },
          {
            label: "measured peak (mm)",
            stroke: "#b3261e",
            width: 0,
            points: { show: true, size: 16, width: 2.5, stroke: "#b3261e", fill: "#f7fbfb" },
          },
        ],
        axes: [
          {
            label: "frequency (Hz)",
            stroke: "#142226",
            grid: { stroke: "#d5e0e3" },
            font: "13px Avenir Next, Segoe UI, sans-serif",
            labelFont: "14px Palatino, Georgia, serif",
            size: 28,
            labelSize: 14,
          },
          {
            label: "amplitude (mm)",
            stroke: "#142226",
            grid: { stroke: "#d5e0e3" },
            font: "13px Avenir Next, Segoe UI, sans-serif",
            labelFont: "14px Palatino, Georgia, serif",
            size: 36,
            labelSize: 14,
          },
        ],
      },
      [[], [], [], [], [], []],
      host,
    );
    plotRef.current = plot;
    return () => {
      plot.destroy();
      plotRef.current = null;
    };
    // The plot is created once; later size changes go through setSize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    plotRef.current?.setSize({ width: frame.width, height: frame.height });
  }, [frame.height, frame.width]);

  useEffect(() => {
    const plot = plotRef.current;
    if (!plot) {
      return;
    }
    const simulated = group.filter((row) => row.source === "simulated");
    const manual = group.filter((row) => row.source === "manual");
    const theoreticalPts = group.filter((row) => row.source === "theoretical");
    const xs = [
      ...theory.f,
      ...simulated.map((row) => row.frequencyHz),
      ...manual.map((row) => row.frequencyHz),
      ...theoreticalPts.map((row) => row.frequencyHz),
      ...(measuredPeak ? [measuredPeak.frequencyHz] : []),
    ];
    const uniqueX = [...new Set(xs)].sort((left, right) => left - right);
    const theoryY = uniqueX.map((frequency) => {
      const amplitude = steadyAmplitudeM({
        massKg,
        stiffnessNpm,
        dampingKgPerS,
        strokeM,
        frequencyHz: frequency,
        frequencyMinHz: 0,
        frequencyMaxHz: 50,
      });
      return amplitude === null ? null : amplitude * 1000;
    });
    const simulatedY = uniqueX.map((frequency) => {
      const hit = simulated.find((row) => row.frequencyHz === frequency);
      return hit?.amplitudeM === null || hit === undefined ? null : hit.amplitudeM * 1000;
    });
    const manualY = uniqueX.map((frequency) => {
      const hit = manual.find((row) => row.frequencyHz === frequency);
      return hit?.amplitudeM === null || hit === undefined ? null : hit.amplitudeM * 1000;
    });
    const theoreticalY = uniqueX.map((frequency) => {
      const hit = theoreticalPts.find((row) => row.frequencyHz === frequency);
      return hit?.amplitudeM === null || hit === undefined ? null : hit.amplitudeM * 1000;
    });
    const peakY = uniqueX.map((frequency) =>
      measuredPeak && frequency === measuredPeak.frequencyHz ? measuredPeak.amplitudeM * 1000 : null,
    );
    plot.setData([uniqueX, theoryY, simulatedY, manualY, theoreticalY, peakY]);
  }, [group, theory, measuredPeak, massKg, stiffnessNpm, dampingKgPerS, strokeM]);

  const maxSim = group
    .filter((row) => row.source === "simulated" && row.settled && row.amplitudeM !== null)
    .reduce<{ frequencyHz: number; amplitudeM: number } | null>((best, row) => {
      if (row.amplitudeM === null) {
        return best;
      }
      if (!best || row.amplitudeM > best.amplitudeM) {
        return { frequencyHz: row.frequencyHz, amplitudeM: row.amplitudeM };
      }
      return best;
    }, null);

  const caption = `Amplitude vs frequency · m ${(massKg * 1000).toPrecision(4)} g, k ${stiffnessNpm} N/m, b ${dampingKgPerS} kg/s, Y ${(strokeM * 1000).toPrecision(3)} mm`;

  return (
    <section className="chart-panel" aria-label="Resonance curve" data-tour="resonance-chart">
      <header className="chart-heading">
        <h2>Amplitude vs frequency</h2>
        <p>
          {measuredPeak
            ? `measured fr ${measuredPeak.frequencyHz.toFixed(4)} Hz, Amax ${(measuredPeak.amplitudeM * 1000).toFixed(2)} mm`
            : maxSim
              ? `highest settled reading at ${maxSim.frequencyHz.toFixed(2)} Hz`
              : peakHz === null
                ? "formula: no peak"
                : `formula fr ${peakHz.toFixed(3)} Hz`}
          <span className="cursor-readout">{cursorText}</span>
        </p>
        <button
          type="button"
          className="icon"
          onClick={() => plotRef.current && savePlotPng(plotRef.current, "resonance-curve", caption)}
        >
          PNG
        </button>
      </header>
      <ul className="chart-legend" aria-label="Legend">
        <li><span className="key key-line" /> formula A(f)</li>
        <li><span className="key key-dot" data-series="simulated" /> simulated</li>
        <li><span className="key key-dot" data-series="manual" /> manual</li>
        <li><span className="key key-ring" data-series="formula" /> formula point</li>
        <li><span className="key key-ring big" data-series="peak" /> measured peak</li>
        <li className="legend-note">This setup only · {windowHz.min.toFixed(2)}–{windowHz.max.toFixed(2)} Hz</li>
      </ul>
      <div className="chart-host" ref={hostRef} />
    </section>
  );
}
