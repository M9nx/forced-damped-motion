import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import type { SettlingStatus, SnapshotEvent } from "@forced-damped/contracts";
import {
  interpolateMeters,
  interpolationAlpha,
  rememberSnapshot,
  type SnapshotSample,
} from "./interpolate";
import { verticalSpringPaths } from "./parametricSpring";
import { useLabStore } from "../state/labStore";
import { sampleExtremes } from "./extremes";

/** Fixed scale: 40 mm of motion is 240 px. Not a silent autoscale. */
const PIXELS_PER_METER = 6000;
const EQ_Y = 520;
const WHEEL_Y = 118;
const CENTER_X = 230;
const RULER_MIN_MM = -50;
const RULER_MAX_MM = 50;
const TANK_X = 96;
const TANK_W = 268;
const TANK_BOTTOM = 890;
const VIEW_W = 560;
const VIEW_H = 910;
/** Ruler column. */
const RULER_X = 408;
/** Magnifier: 5× the scene scale, so 0.1 mm ticks are 3 px apart. */
const LOUPE_ZOOM = 5;
const LOUPE_X = 470;
const LOUPE_W = 84;
const LOUPE_H = 230;
const LOUPE_Y = EQ_Y - LOUPE_H / 2;
const LOUPE_PX_PER_M = PIXELS_PER_METER * LOUPE_ZOOM;

function wavePath(x0: number, x1: number, y: number, amplitude: number, waves: number): string {
  const steps = 32;
  let path = `M ${x0} ${y.toFixed(1)}`;
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const x = x0 + (x1 - x0) * t;
    const crest = Math.sin(t * Math.PI * 2 * waves) * amplitude;
    path += ` L ${x.toFixed(1)} ${(y + crest).toFixed(1)}`;
  }
  return path;
}

function waterBody(x: number, width: number, surfaceY: number, bottom: number): string {
  const lip = wavePath(x + 6, x + width - 6, surfaceY, 3.2, 2.5);
  return `${lip} L ${x + width - 4} ${bottom - 8} Q ${x + width / 2} ${bottom} ${x + 4} ${bottom - 8} Z`;
}

/** Ruler graduations every 0.5 mm, in tenths of a millimetre to keep the arithmetic exact. */
const RULER_TENTHS = Array.from(
  { length: (RULER_MAX_MM - RULER_MIN_MM) * 2 + 1 },
  (_, index) => RULER_MIN_MM * 10 + index * 5,
);
/** Magnifier graduations every 0.1 mm, in tenths of a millimetre. */
const LOUPE_TENTHS = Array.from(
  { length: (RULER_MAX_MM - RULER_MIN_MM) * 10 + 1 },
  (_, index) => RULER_MIN_MM * 10 + index,
);

function rulerY(meters: number): number {
  return EQ_Y + meters * PIXELS_PER_METER;
}

/** Ruler ticks: 10 mm long, 5 mm medium, 1 mm short, 0.5 mm shortest. Labels every 5 mm. */
function RulerTicks() {
  return (
    <g aria-hidden="true">
      {RULER_TENTHS.map((tenths) => {
        const y = rulerY(tenths / 10000);
        const length =
          tenths % 100 === 0 ? 20 : tenths % 50 === 0 ? 14 : tenths % 10 === 0 ? 9 : 5;
        return (
          <g key={tenths}>
            <line
              className={tenths % 10 === 0 ? "ruler" : "ruler ruler-fine"}
              x1={RULER_X}
              x2={RULER_X + length}
              y1={y}
              y2={y}
            />
            {tenths % 50 === 0 ? (
              <text
                className={tenths % 100 === 0 ? "ruler-label" : "ruler-label ruler-label-minor"}
                x={RULER_X + 24}
                y={y + 4}
              >
                {tenths / 10}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

/** The magnified tape. It is translated so the mass reading sits on the loupe hairline. */
function LoupeTape() {
  return (
    <>
      {LOUPE_TENTHS.map((tenths) => {
        const y = (tenths / 10000) * LOUPE_PX_PER_M;
        const length = tenths % 10 === 0 ? 22 : tenths % 5 === 0 ? 15 : 9;
        return (
          <g key={tenths}>
            <line className="loupe-tick" x1={LOUPE_X} x2={LOUPE_X + length} y1={y} y2={y} />
            {tenths % 10 === 0 ? (
              <text className="loupe-label" x={LOUPE_X + 26} y={y + 4}>
                {tenths / 10}
              </text>
            ) : null}
          </g>
        );
      })}
    </>
  );
}

/**
 * Highest and lowest mass positions in the last plot batch (solver samples, not frames),
 * marked on the ruler like a pair of sliding pointers.
 */
function PeakMarkers() {
  const samples = useLabStore((state) => state.plotSamples);
  const extremes = useMemo(() => sampleExtremes(samples), [samples]);
  if (!extremes) {
    return null;
  }
  const top = rulerY(extremes.minM);
  const bottom = rulerY(extremes.maxM);
  return (
    <g className="peak-markers" data-role="peak-markers">
      <line className="peak-span" x1={RULER_X - 6} x2={RULER_X - 6} y1={top} y2={bottom} />
      <polygon className="peak-marker" points={`${RULER_X - 1},${top} ${RULER_X - 11},${top - 5} ${RULER_X - 11},${top + 5}`} />
      <polygon className="peak-marker" points={`${RULER_X - 1},${bottom} ${RULER_X - 11},${bottom - 5} ${RULER_X - 11},${bottom + 5}`} />
      <text className="peak-label" x={RULER_X - 14} y={top - 6} textAnchor="end">
        ↑ {(extremes.minM * 1000).toFixed(2)}
      </text>
      <text className="peak-label" x={RULER_X - 14} y={bottom + 14} textAnchor="end">
        ↓ {(extremes.maxM * 1000).toFixed(2)}
      </text>
      <text className="peak-label peak-amplitude" x={LOUPE_X} y={LOUPE_Y + LOUPE_H + 36}>
        A ≈ {(extremes.halfRangeM * 1000).toFixed(2)} mm
      </text>
    </g>
  );
}

export interface SceneHandle {
  pushSnapshot(snapshot: SnapshotEvent): void;
}

interface MassSceneProps {
  playbackRate: number;
  strokeM: number;
  massKg: number;
  /** Water band from the engine config. The surface is drawn where the mass top leaves it. */
  immersionHalfRangeM: number;
}

export const MASS_PRESETS_G = [10, 20, 50, 100, 250] as const;

export function hangingMassSize(massKg: number): { width: number; height: number; hook: number } {
  const grams = Math.max(1, massKg * 1000);
  const width = Math.min(124, 46 + Math.sqrt(grams) * 3.4);
  return { width, height: width * 1.08, hook: 22 };
}

function millimeters(meters: number, digits = 1): string {
  return (meters * 1000).toFixed(digits);
}

export const MassScene = forwardRef<SceneHandle, MassSceneProps>(function MassScene(
  { playbackRate, strokeM, massKg, immersionHalfRangeM },
  ref,
) {
  const massRef = useRef<SVGRectElement>(null);
  const hookRef = useRef<SVGPathElement>(null);
  const labelRef = useRef<SVGTextElement>(null);
  const springBackRef = useRef<SVGPathElement>(null);
  const springFrontRef = useRef<SVGPathElement>(null);
  const stringRef = useRef<SVGLineElement>(null);
  const pinRef = useRef<SVGCircleElement>(null);
  const spokeRef = useRef<SVGLineElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const displacementRef = useRef<HTMLParagraphElement>(null);
  const flagsRef = useRef<HTMLParagraphElement>(null);
  const markerRef = useRef<SVGGElement>(null);
  const rulerReadRef = useRef<SVGTextElement>(null);
  const loupeTapeRef = useRef<SVGGElement>(null);
  const loupeReadRef = useRef<SVGTextElement>(null);
  const bufferRef = useRef<readonly SnapshotSample[]>([]);
  const countRef = useRef(0);
  const phaseRef = useRef(0);
  const strokeRef = useRef(strokeM);
  const massKgRef = useRef(massKg);
  const flagsState = useRef({
    settling: "settling" as SettlingStatus,
    immersion: true,
    geometry: true,
  });
  strokeRef.current = strokeM;
  massKgRef.current = massKg;

  const paint = (now: number) => {
    const mass = massRef.current;
    const hook = hookRef.current;
    const label = labelRef.current;
    const springBack = springBackRef.current;
    const springFront = springFrontRef.current;
    const string = stringRef.current;
    const pin = pinRef.current;
    const spoke = spokeRef.current;
    const timeNode = timeRef.current;
    const displacement = displacementRef.current;
    const flags = flagsRef.current;
    const marker = markerRef.current;
    const rulerRead = rulerReadRef.current;
    const buffer = bufferRef.current;
    const older = buffer[0];
    const newer = buffer[1] ?? buffer[0];
    if (
      !mass ||
      !hook ||
      !label ||
      !springBack ||
      !springFront ||
      !string ||
      !pin ||
      !spoke ||
      !timeNode ||
      !displacement ||
      !flags ||
      !marker ||
      !rulerRead ||
      !newer
    ) {
      return;
    }
    const alpha = older ? interpolationAlpha(now, older, newer) : 1;
    const massM = older
      ? interpolateMeters(older.massPositionM, newer.massPositionM, alpha)
      : newer.massPositionM;
    const anchorM = older ? interpolateMeters(older.anchorM, newer.anchorM, alpha) : newer.anchorM;
    const phase = phaseRef.current;
    const radius = Math.max(18, strokeRef.current * PIXELS_PER_METER);
    const pinX = CENTER_X + radius * Math.sin(phase);
    const pinY = WHEEL_Y + anchorM * PIXELS_PER_METER;
    const size = hangingMassSize(massKgRef.current);
    const massCenterY = EQ_Y + massM * PIXELS_PER_METER;
    const massTop = massCenterY - size.height / 2;
    const hookRingY = massTop - 8;
    mass.setAttribute("x", (CENTER_X - size.width / 2).toFixed(2));
    mass.setAttribute("y", massTop.toFixed(3));
    mass.setAttribute("width", size.width.toFixed(2));
    mass.setAttribute("height", size.height.toFixed(2));
    mass.setAttribute("data-mass-m", String(massM));
    mass.setAttribute("data-sim-t", String(newer.tSec));
    mass.setAttribute("data-snapshot-count", String(countRef.current));
    hook.setAttribute(
      "d",
      `M ${CENTER_X} ${massTop} L ${CENTER_X} ${hookRingY} A 7 7 0 1 1 ${CENTER_X + 0.6} ${hookRingY}`,
    );
    label.setAttribute("x", String(CENTER_X));
    label.setAttribute("y", (massTop + size.height / 2 + 5).toFixed(2));
    label.textContent = `${Math.round(massKgRef.current * 1000)} g`;
    const springPaths = verticalSpringPaths(CENTER_X, pinY + 10, hookRingY - 7);
    springBack.setAttribute("d", springPaths.back);
    springFront.setAttribute("d", springPaths.front);
    marker.setAttribute("transform", `translate(0 ${massCenterY.toFixed(2)})`);
    rulerRead.textContent = `${millimeters(massM, 2)} mm`;
    loupeTapeRef.current?.setAttribute(
      "transform",
      `translate(0 ${(LOUPE_Y + LOUPE_H / 2 - massM * LOUPE_PX_PER_M).toFixed(2)})`,
    );
    if (loupeReadRef.current) {
      loupeReadRef.current.textContent = `${millimeters(massM, 2)} mm`;
    }
    string.setAttribute("x1", pinX.toFixed(2));
    string.setAttribute("y1", pinY.toFixed(2));
    string.setAttribute("x2", String(CENTER_X));
    string.setAttribute("y2", (pinY + 16).toFixed(2));
    pin.setAttribute("cx", pinX.toFixed(2));
    pin.setAttribute("cy", pinY.toFixed(2));
    spoke.setAttribute("x2", pinX.toFixed(2));
    spoke.setAttribute("y2", pinY.toFixed(2));
    timeNode.textContent = newer.tSec.toFixed(3);
    displacement.textContent = `Mass ${millimeters(massM, 2)} mm down from equilibrium. Support ${millimeters(anchorM, 2)} mm.`;
    const state = flagsState.current;
    const notes = [
      state.settling === "settled"
        ? "Settled"
        : state.settling === "static"
          ? "Static"
          : state.settling === "no_steady_state"
            ? "No steady amplitude"
            : "Still settling",
      state.immersion ? "Mass inside the water band" : "Mass left the water band",
      state.geometry ? "String taut" : "Slack geometry",
    ];
    flags.textContent = notes.join(". ");
    flags.dataset.immersion = state.immersion ? "valid" : "invalid";
    flags.dataset.geometry = state.geometry ? "valid" : "invalid";
  };

  useImperativeHandle(ref, () => ({
    pushSnapshot(snapshot) {
      const latest = bufferRef.current[bufferRef.current.length - 1];
      if (latest && snapshot.runId === latest.runId && snapshot.seq <= latest.seq) {
        return;
      }
      countRef.current += 1;
      phaseRef.current = snapshot.motorPhaseRad;
      flagsState.current = {
        settling: snapshot.settlingStatus,
        immersion: snapshot.immersionValid,
        geometry: snapshot.geometryValid,
      };
      bufferRef.current = rememberSnapshot(bufferRef.current, {
        runId: snapshot.runId,
        seq: snapshot.seq,
        tSec: snapshot.tSec,
        massPositionM: snapshot.massPositionM,
        anchorM: snapshot.anchorM,
        receivedAt: performance.now(),
      });
      paint(performance.now());
    },
  }));

  useEffect(() => {
    let frame = 0;
    const loop = (now: number) => {
      paint(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  const restSize = hangingMassSize(massKg);
  const restMassTop = EQ_Y - restSize.height / 2;
  // The flag says the mass is under water while |x| <= band, so the surface sits where the top
  // of the hanging mass is at x = -band. Raising the band raises the water in the drawing.
  const surfaceY = EQ_Y - immersionHalfRangeM * PIXELS_PER_METER - restSize.height / 2;
  const waterTop = surfaceY - 14;
  const rulerTicks = useMemo(() => <RulerTicks />, []);
  const loupeTape = useMemo(() => <LoupeTape />, []);

  return (
    <figure className="apparatus" data-tour="scene">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="Motor, spring, mass, and water" data-motion="worker-snapshots">
        <defs>
          <linearGradient id="mass-metal" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#c8ced3" />
            <stop offset="18%" stopColor="#f7f8f8" />
            <stop offset="62%" stopColor="#9aa1a6" />
            <stop offset="100%" stopColor="#6a7278" />
          </linearGradient>
          <linearGradient id="water-depth" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#d7f6fb" stopOpacity="0.35" />
            <stop offset="12%" stopColor="#7ec9d4" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#1f7f8c" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#08343c" stopOpacity="0.88" />
          </linearGradient>
          <linearGradient id="water-veil" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#e9fbff" stopOpacity="0.18" />
            <stop offset="30%" stopColor="#2f8f9b" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0b3e48" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="glass-edge" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="18%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="80%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#d7eef2" stopOpacity="0.35" />
          </linearGradient>
          <clipPath id="loupe-lens">
            <rect x={LOUPE_X - 4} y={LOUPE_Y} width={LOUPE_W} height={LOUPE_H} rx="10" />
          </clipPath>
          <clipPath id="below-surface">
            <rect x={TANK_X + 3} y={waterTop + 16} width={TANK_W - 6} height={TANK_BOTTOM - waterTop} />
          </clipPath>
        </defs>
        <rect className="wall" x="0" y="0" width={VIEW_W} height={VIEW_H} />
        <rect className="beam" x="70" y="28" width="320" height="18" rx="3" />
        <rect className="motor" x="150" y="46" width="160" height="48" rx="8" />
        <circle className="wheel" cx={CENTER_X} cy={WHEEL_Y} r="34" />
        <line ref={spokeRef} className="spoke" x1={CENTER_X} y1={WHEEL_Y} x2={CENTER_X} y2={WHEEL_Y - 30} />
        <circle ref={pinRef} className="pin" cx={CENTER_X} cy={WHEEL_Y - 30} r="7" />
        <line ref={stringRef} className="string" x1={CENTER_X} y1={WHEEL_Y - 30} x2={CENTER_X} y2={WHEEL_Y - 8} />
        <path ref={springBackRef} className="spring spring-back" d={verticalSpringPaths(CENTER_X, WHEEL_Y + 8, restMassTop - 10).back} />
        <path ref={springFrontRef} className="spring spring-front" d={verticalSpringPaths(CENTER_X, WHEEL_Y + 8, restMassTop - 10).front} />
        <path
          ref={hookRef}
          className="mass-hook"
          d={`M ${CENTER_X} ${restMassTop} L ${CENTER_X} ${restMassTop - 8} A 7 7 0 1 1 ${CENTER_X + 0.6} ${restMassTop - 8}`}
        />
        <rect
          className="glass"
          x={TANK_X}
          y={waterTop - 18}
          width={TANK_W}
          height={TANK_BOTTOM - waterTop + 18}
          rx="16"
        />
        <path className="water" d={waterBody(TANK_X, TANK_W, waterTop + 14, TANK_BOTTOM)} />
        <ellipse className="water-caustic" cx={TANK_X + 70} cy={waterTop + 90} rx="28" ry="8" />
        <ellipse className="water-caustic" cx={TANK_X + 150} cy={waterTop + 150} rx="36" ry="7" />
        <ellipse className="water-caustic" cx={TANK_X + 210} cy={waterTop + 220} rx="22" ry="5" />
        <path className="water-sheen" d={wavePath(TANK_X + 10, TANK_X + TANK_W - 10, waterTop + 11, 2.2, 2.5)} />
        <path className="waterline" d={wavePath(TANK_X + 6, TANK_X + TANK_W - 6, waterTop + 14, 3.2, 2.5)} />
        <line className="equilibrium" x1="110" x2="350" y1={EQ_Y} y2={EQ_Y} />
        {/* Tour frame around the ruler and magnifier. The magnifier's clipped tape is far
            taller than what shows, so the group's own box cannot be used. */}
        <rect
          data-tour="ruler"
          fill="none"
          stroke="none"
          x={RULER_X - 62}
          y={rulerY(RULER_MIN_MM / 1000) - 26}
          width={LOUPE_X + LOUPE_W + 8 - (RULER_X - 62)}
          height={rulerY(RULER_MAX_MM / 1000) - rulerY(RULER_MIN_MM / 1000) + 40}
        />
        <g>
        <line
          className="ruler-spine"
          x1={RULER_X}
          y1={rulerY(RULER_MIN_MM / 1000)}
          x2={RULER_X}
          y2={rulerY(RULER_MAX_MM / 1000)}
        />
        {rulerTicks}
        <text className="ruler-label" x={RULER_X} y={rulerY(RULER_MIN_MM / 1000) - 12}>
          mm down, 0.5 mm ticks
        </text>
        <PeakMarkers />
        <g className="loupe" aria-hidden="true">
          <rect className="loupe-glass" x={LOUPE_X - 4} y={LOUPE_Y} width={LOUPE_W} height={LOUPE_H} rx="10" />
          <g clipPath="url(#loupe-lens)">
            <g ref={loupeTapeRef} transform={`translate(0 ${LOUPE_Y + LOUPE_H / 2})`}>
              {loupeTape}
            </g>
          </g>
          <line
            className="loupe-hairline"
            x1={LOUPE_X - 4}
            x2={LOUPE_X - 4 + LOUPE_W}
            y1={LOUPE_Y + LOUPE_H / 2}
            y2={LOUPE_Y + LOUPE_H / 2}
          />
          <rect className="loupe-rim" x={LOUPE_X - 4} y={LOUPE_Y} width={LOUPE_W} height={LOUPE_H} rx="10" />
          <text className="loupe-caption" x={LOUPE_X - 4} y={LOUPE_Y - 8}>
            5×, 0.1 mm
          </text>
          <text ref={loupeReadRef} className="loupe-read" x={LOUPE_X - 4} y={LOUPE_Y + LOUPE_H + 18}>
            0.00 mm
          </text>
        </g>
        </g>
        <g ref={markerRef} transform={`translate(0 ${EQ_Y})`}>
          <line className="ruler-guide" x1="338" x2="408" y1="0" y2="0" />
          <polygon className="ruler-marker" points="404,0 392,-6 392,6" />
          <text ref={rulerReadRef} className="ruler-label" x="300" y="-8">
            0.00 mm
          </text>
        </g>
        <rect
          ref={massRef}
          className="mass"
          data-role="mass"
          data-mass-m="0"
          data-sim-t="0"
          data-snapshot-count="0"
          x={CENTER_X - restSize.width / 2}
          y={restMassTop}
          width={restSize.width}
          height={restSize.height}
          rx="3"
        />
        <text
          ref={labelRef}
          className="mass-label"
          x={CENTER_X}
          y={restMassTop + restSize.height / 2 + 5}
          textAnchor="middle"
        >
          {Math.round(massKg * 1000)} g
        </text>
        <rect
          className="water-veil"
          x={TANK_X + 3}
          y={waterTop + 16}
          width={TANK_W - 6}
          height={TANK_BOTTOM - (waterTop + 16)}
          clipPath="url(#below-surface)"
        />
        <rect
          className="glass-rim"
          x={TANK_X}
          y={waterTop - 18}
          width={TANK_W}
          height={TANK_BOTTOM - waterTop + 18}
          rx="16"
        />
      </svg>
      <div className="instrument">
        <p className="sim-time">
          Simulation time <span ref={timeRef}>0.000</span> s
          {playbackRate === 1 ? "" : ` · slow motion ${playbackRate}×`}
        </p>
        <p ref={displacementRef}>Mass 0.00 mm down from equilibrium. Support 5.00 mm.</p>
        <p ref={flagsRef} data-immersion="valid" data-geometry="valid">
          Still settling. Mass inside the water band. String taut.
        </p>
        <p className="scale-caption">
          The crank pin and the mass use the same 6000 px/m scale. This is not the PhET spring lab
          and it is not a calibrated ruler.
        </p>
      </div>
    </figure>
  );
});
