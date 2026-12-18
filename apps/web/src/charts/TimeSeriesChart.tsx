import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { useLabStore } from "../state/labStore";
import { savePlotPng } from "./exportPng";
import { usePlotFrame } from "./usePlotFrame";

const AXIS = {
  stroke: "#142226",
  grid: { stroke: "#d5e0e3" },
  font: "13px Avenir Next, Segoe UI, sans-serif",
  labelFont: "14px Palatino, Georgia, serif",
  size: 28,
  labelSize: 14,
} as const;

function centeredRange(_self: uPlot, min: number, max: number): [number, number] {
  const span = Math.max(Math.abs(min), Math.abs(max), 2);
  const pad = span * 1.25;
  return [-pad, pad];
}

export function TimeSeriesChart() {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const samples = useLabStore((state) => state.plotSamples);
  const frame = usePlotFrame(hostRef);
  const [cursorText, setCursorText] = useState("Hover the wave");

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
        scales: {
          x: { time: false },
          y: { range: centeredRange },
        },
        series: [
          {},
          { label: "mass", stroke: "#a35a2a", width: 2.5 },
          { label: "support", stroke: "#1c6670", width: 2, dash: [7, 4] },
        ],
        axes: [
          { ...AXIS, label: "s" },
          { ...AXIS, label: "mm" },
        ],
        hooks: {
          setCursor: [
            (plot) => {
              const index = plot.cursor.idx;
              const time = index == null ? undefined : plot.data[0]?.[index];
              const mass = index == null ? undefined : plot.data[1]?.[index];
              const support = index == null ? undefined : plot.data[2]?.[index];
              if (time == null || mass == null || support == null) {
                setCursorText("Hover the wave");
                return;
              }
              setCursorText(
                `${time.toFixed(2)} s · mass ${mass.toFixed(1)} mm · support ${support.toFixed(1)} mm`,
              );
            },
          ],
        },
      },
      [[], [], []],
      host,
    );
    plotRef.current = plot;
    return () => {
      plot.destroy();
      plotRef.current = null;
    };
    // Created once; size updates are separate.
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
    const t: number[] = [];
    const x: number[] = [];
    const q: number[] = [];
    for (const sample of samples) {
      t.push(sample.t);
      x.push(sample.x * 1000);
      q.push(sample.q * 1000);
    }
    plot.setData([t, x, q]);
  }, [samples]);

  return (
    <section className="chart-panel" aria-label="Time series" data-tour="motion-chart">
      <header className="chart-heading">
        <h2>Motion, last 2.5 s</h2>
        <p>
          <span className="swatch swatch-mass" /> mass x
          <span className="swatch swatch-support" /> support q
          <span className="cursor-readout">{cursorText}</span>
        </p>
        <button
          type="button"
          className="icon"
          onClick={() =>
            plotRef.current &&
            savePlotPng(plotRef.current, "motion", "Mass x and support q (mm, down positive) vs simulated time (s)")
          }
        >
          PNG
        </button>
      </header>
      <div className="chart-host" ref={hostRef} />
    </section>
  );
}
