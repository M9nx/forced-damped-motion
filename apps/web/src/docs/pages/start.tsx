import { Callout, DocLink, Eq, Table } from "../parts";

export function OverviewPage() {
  return (
    <>
      <p className="lede">
        A virtual bench for one classic experiment: a weight on a spring, hanging in water, shaken from above by a motor.
        You set the shaking frequency, wait for the motion to settle, read how far the weight swings, and repeat until the
        resonance curve appears.
      </p>
      <h2 id="what">What you are looking at</h2>
      <p>
        A motor turns a crank. The crank lifts and lowers the top of a spring by a small stroke <i>Y</i>. A weight of
        mass <i>m</i> hangs from the spring inside a tank of water, which slows it with a drag <i>b</i>. Shake slowly and
        the weight follows the support. Shake fast and it hardly moves. Somewhere in between, at the resonance frequency{" "}
        <i>fr</i>, it swings far more than the support itself.
      </p>
      <Eq>{"m x'' = k (q − x) − b x'        q = Y cos(2π f t)"}</Eq>
      <p>
        Every position you see is computed step by step from this equation, about a thousand times per simulated second.
        Nothing is animated with a pre-written formula. See <DocLink to="how-it-works">How it works</DocLink>.
      </p>
      <h2 id="who">Who it is for</h2>
      <Table
        head={["You are", "Start with", "You will get"]}
        rows={[
          ["A student", <DocLink to="quick-start">Your first experiment</DocLink>, "A guided path from first reading to a resonance curve and a CSV."],
          ["An educator", <DocLink to="presenting">Presenting the project</DocLink>, "A demo script, class questions, and honest limits to state."],
          ["A researcher", <DocLink to="benchmarks">Benchmark matrix</DocLink>, "Accuracy against the closed form, solver order, and timings."],
        ]}
      />
      <h2 id="honest">The honest part</h2>
      <Callout tone="warn" title="Provisional model, not a calibrated apparatus">
        <p>
          The constants (10 g, 10 N/m, 0.04 kg/s, 5 mm) are illustrative. They were not measured on a real bench. The
          lab is good for learning how forced damped motion behaves and for practising the measurement procedure. It is
          not a source of apparatus data. Say so whenever you show its numbers.
        </p>
      </Callout>
      <h2 id="map">Map of this wiki</h2>
      <ul>
        <li>
          <DocLink to="inputs">Setting inputs</DocLink>: every control, its range, and what resets the run.
        </li>
        <li>
          <DocLink to="readings">Taking readings</DocLink>: Measure A, the ruler, Find fr, sweeps, and the logbook.
        </li>
        <li>
          <DocLink to="invalid-model">When the model is invalid</DocLink>: the red warnings and the cases with no
          steady state.
        </li>
        <li>
          <DocLink to="references">References</DocLink> and <DocLink to="glossary">Glossary and FAQ</DocLink>.
        </li>
      </ul>
    </>
  );
}

export function QuickStartPage() {
  return (
    <>
      <p className="lede">Twenty minutes from a blank page to a resonance curve you measured yourself.</p>
      <h2 id="before">Before you start</h2>
      <p>
        Leave the defaults: 10 g, k = 10 N/m, Y = 5 mm, b = 0.04 kg/s, water level 40 mm. The top bar shows what to
        expect: f0 = 5.033 Hz, formula fr = 5.013 Hz, formula Amax = 39.61 mm. Treat these as predictions to test.
      </p>
      <h2 id="steps">The procedure</h2>
      <ol className="steps">
        <li>
          <b>Pick a frequency well below the peak</b>, for example type <code>3</code> in Typed value and press Enter.
        </li>
        <li>
          <b>Press Start</b> (or <kbd>Space</kbd>). The weight stumbles at first: that is the transient.
        </li>
        <li>
          <b>Wait for the green Settled badge.</b> It turns green when three drive periods in a row agree within 1 %.
          With the defaults the lab waits 10·m/b = 2.5 simulated seconds, then needs three
          steady periods. A heavier weight or less damping makes the wait longer.
        </li>
        <li>
          <b>Read the amplitude.</b> Either press <b>Measure A</b> (<kbd>M</kbd>), or read the two orange pointers on the
          ruler, halve the gap, and type it into the Ruler reading row. Do both and compare.
        </li>
        <li>
          <b>Move f</b> and repeat. Take coarse steps (0.5 Hz) far from the peak and fine steps (0.01–0.05 Hz) near
          it. Use the ±0.01 buttons to creep up on the top.
        </li>
        <li>
          <b>Watch the resonance chart</b> fill in. Your points should sit on the black formula curve.
        </li>
        <li>
          <b>Press Find fr and Amax</b> to let the lab search for the peak. Compare its answer with your own.
        </li>
        <li>
          <b>Export CSV</b> and plot it in your own tool. The file carries the setup with every row.
        </li>
      </ol>
      <Callout tone="tip" title="Then change one thing">
        <p>
          Double b, or switch to 20 g, and repeat. Readings from different setups are kept apart in the table and the
          chart, so the two curves can be compared side by side.
        </p>
      </Callout>
      <h2 id="report">What to write in a report</h2>
      <ul>
        <li>The setup (m, k, b, Y) and the fact that the constants are illustrative.</li>
        <li>For each point: f, A, how it was read (ruler, Measure A, sweep), and whether it was settled.</li>
        <li>Your measured fr and Amax against the formula values, with the step size you used near the peak.</li>
        <li>How the peak changes when you change b. That is the heart of the experiment.</li>
      </ul>
    </>
  );
}
