import bench from "../benchmarks.json";
import { Callout, DocLink, Eq, Ext, Table } from "../parts";

/** Relative error as a percentage; anything under 0.001 % is shown as such rather than as a long decimal. */
const pct = (relative: number | null) => {
  if (relative === null) {
    return "—";
  }
  if (Math.abs(relative) < 1e-5) {
    return "< 0.001 %";
  }
  return `${(relative * 100).toPrecision(2).replace("-", "−")} %`;
};
const sci = (value: number) => value.toExponential(1).replaceAll("-", "−").replace("e+", "e");
const num = (value: number | null, digits: number) => (value === null ? "—" : value.toFixed(digits));

/** The formula value above, in grey, and the value the lab found below it. */
function Pair({ formula, found }: { formula: string; found: string }) {
  return (
    <>
      <span className="muted">{formula}</span>
      <br />
      {found}
    </>
  );
}

export function HowItWorksPage() {
  return (
    <>
      <p className="lede">
        From the moment you press Start to the number in the table: the physics, the solver, how the steady state is
        detected, and how the program is put together.
      </p>
      <h2 id="model">1. The physical model</h2>
      <p>
        The motor moves the <i>top</i> of the spring (the support), not the weight. The water drags on the weight
        relative to still water. With x the weight's downward displacement from rest and q the support's:
      </p>
      <Eq>{`q  = Y cos θ,      θ' = 2π f
x' = v
v' = ( k (q − x) − b v ) / m`}</Eq>
      <p>
        There is deliberately no b·q′ term: the damper is the water, which does not move with the support. Gravity and
        buoyancy only shift the rest position, so they cancel out of x while the weight stays submerged. The steady
        solution of this equation is the closed form used for the black curve:
      </p>
      <Eq>{"A(f) = k Y / √((k − m ω²)² + (b ω)²)"}</Eq>
      <h2 id="solver">2. The solver</h2>
      <p>
        Classical fourth-order Runge–Kutta (RK4) with a fixed step on [x, v, θ]. The step is chosen from the setup so
        that every period gets at least 100 steps and damping is resolved:
      </p>
      <Eq>{"dt = min( 1 ms,  1 / (100 · max(f, f0)),  m / (50 b) )"}</Eq>
      <p>
        Every step is stored in a 65 536-sample history. The picture is drawn about 60 times a second from snapshots,
        but measurements use every solver step, so a 50 Hz motion is never aliased by the screen rate.
      </p>
      <h2 id="settle">3. Detecting the steady state</h2>
      <ol>
        <li>Wait 10·m/b after the last change (five decay times of the transient, 5/(ζω0)).</li>
        <li>Cut the motion into drive periods of 1/f.</li>
        <li>For each period take (max − min)/2, with each extreme refined by a parabola through its neighbours.</li>
        <li>Settled when three periods in a row agree within 1 %. A = their mean.</li>
      </ol>
      <p>
        Sweeps wait twice as long (20·m/b) on a separate copy of the bench, which brings readings to within about
        0.01 % of the closed form.
      </p>
      <h2 id="peak">4. Finding the peak</h2>
      <p>
        A coarse sweep over 0.5–1.5·f0 in 20 intervals, then two refinements of ±1 step at a tenth of the spacing around
        the best point, then the vertex of a parabola through the three best points. Already-measured frequencies are
        reused. If the best point is at the edge, there is no bracketed peak and the result says so.
      </p>
      <h2 id="arch">5. The program</h2>
      <Eq>{`  Controls (React)  ──commands──▶  Web Worker: session ─▶ RK4 engine
        ▲                (Zod-checked)            │
        └──── snapshots · sample batches · readings ┘
                     ▼
      Scene (SVG) · Charts (uPlot) · Logbook (Zustand store)`}</Eq>
      <ul>
        <li>
          <code>packages/engine</code>: pure TypeScript physics. It has no clock, no randomness, and no browser APIs,
          enforced by a test, so the same commands always give the same numbers.
        </li>
        <li>
          <code>packages/contracts</code>: the message protocol, validated with Zod on both sides.
        </li>
        <li>
          <code>apps/web</code>: React, Vite, Zustand, uPlot. The engine runs in a Web Worker so the page stays smooth.
        </li>
      </ul>
      <p>
        The session accepts at most 32 commands per second, so sliders apply on release and fields on Enter. Long sweeps
        run in slices of 20 000 steps so the worker keeps sending frames. The repository files{" "}
        <code>docs/physics.md</code>, <code>docs/protocol.md</code>, and <code>docs/architecture.md</code> hold the full
        specification.
      </p>
      <p>
        Next: <DocLink to="benchmarks">Benchmark matrix</DocLink>.
      </p>
    </>
  );
}

export function BenchmarksPage() {
  const { accuracy, resonance, numerics, performance, machine, generatedAt } = bench;
  return (
    <>
      <p className="lede">
        How close the simulated readings are to the closed-form answer, across five setups chosen to stress different
        corners of the model. Every number on this page comes from <code>pnpm bench</code>.
      </p>
      <Callout title="What these numbers do and do not show">
        <p>
          They check the solver and the measurement procedure against the model's own exact solution. They say nothing
          about how well the model matches a real tank of water. That would need a calibrated bench.
        </p>
      </Callout>
      <h2 id="sweep">Sweep accuracy, 0.5–50 Hz</h2>
      <p>
        100 points per setup at 0.5 Hz steps. Worst relative error of A against the formula, split by band: below 0.9·f0,
        near f0, above 1.1·f0. “Live reading” is a single Measure A at 0.8, 1, and 1.2·fr after the shorter 10·m/b wait.
      </p>
      <Table
        numeric
        head={["Setup", "ζ", "f0 (Hz)", "Settled", "Below", "Near", "Above", "Live reading"]}
        rows={accuracy.map((row) => [
          row.setup,
          row.zeta.toFixed(3),
          row.f0Hz.toFixed(3),
          `${row.settled}/${row.points}`,
          pct(row.sweepWorstRel.below),
          pct(row.sweepWorstRel.near),
          pct(row.sweepWorstRel.above),
          pct(row.liveWorstRel),
        ])}
      />
      <p>
        Sweeps stay within 0.01 %. A live reading is within 1 %, which is the settling tolerance it was designed for: it
        is good enough for a student reading, and the sweep exists for when it is not.
      </p>
      <h2 id="resonance">Find fr and Amax</h2>
      <Table
        numeric
        head={["Setup", "fr: formula / found (Hz)", "fr error", "Amax: formula / found", "Amax error", "Cost"]}
        rows={resonance.map((row) => [
          row.setup,
          <Pair
            formula={row.formulaFrHz === null ? "no peak" : num(row.formulaFrHz, 6)}
            found={row.bracketed ? num(row.measuredFrHz, 6) : `${num(row.measuredFrHz, 2)} (edge)`}
          />,
          row.frErrorHz === null || !row.bracketed ? "—" : `${sci(row.frErrorHz)} Hz`,
          <Pair
            formula={row.formulaAmaxMm === null ? "—" : `${row.formulaAmaxMm.toFixed(2)} mm`}
            found={row.measuredAmaxMm === null ? "—" : `${row.measuredAmaxMm.toFixed(2)} mm`}
          />,
          row.bracketed ? pct(row.amaxRel) : "—",
          <>
            {row.points} points
            <br />
            {row.ms} ms
          </>,
        ])}
      />
      <p>
        When the peak is inside the motor range, fr is found to within 10⁻⁴ Hz and Amax to within about 0.005 %. The two
        “edge” rows are correct refusals: heavy damping has no peak, and the stiff spring's f0 (≈ 71 Hz) is beyond the
        50 Hz motor.
      </p>
      <h2 id="numerics">Solver checks</h2>
      <Table
        numeric
        head={["Step dt", "Error at t = 1 s (free motion)"]}
        rows={numerics.convergence.map((row) => [`${row.dtSec * 1000} ms`, `${sci(row.errorM)} m`])}
      />
      <p>
        Halving dt divides the error by 2^{numerics.order.map((value) => value.toFixed(2)).join(" and 2^")}, the
        fourth-order rate RK4 promises. With no damping and no drive, energy drifts by{" "}
        {sci(numerics.energyDrift20Periods)} of its value over 20 periods.
      </p>
      <h2 id="speed">Speed</h2>
      <Table
        head={["Measure", "Result"]}
        rows={[
          ["RK4 steps per second, one core", performance.stepsPerSec.toLocaleString("en")],
          ["60 snapshots with a full 65 536-sample history", `${performance.snapshots60FullHistoryMs} ms`],
          ["One settled point, 250 g at 1 Hz (≈ 70 s simulated)", `${performance.heavyPointSettleMs} ms`],
        ]}
      />
      <p className="muted">
        Timings depend on the machine. Measured {generatedAt.slice(0, 10)} on {machine.cpu}, {machine.platform}, Node{" "}
        {machine.node}. Accuracy figures are deterministic and repeat exactly.
      </p>
      <h2 id="reproduce">Reproduce</h2>
      <Eq>{`pnpm install
pnpm bench        # rewrites apps/web/src/docs/benchmarks.json
pnpm test         # unit tests, including the accuracy checks`}</Eq>
      <p>
        The script is <code>packages/engine/bench/matrix.run.ts</code>. See also{" "}
        <Ext href="https://en.wikipedia.org/wiki/Runge%E2%80%93Kutta_methods">Runge–Kutta methods</Ext>.
      </p>
    </>
  );
}
