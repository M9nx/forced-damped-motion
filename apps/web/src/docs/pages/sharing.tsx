import { Callout, DocLink, Ext, Table } from "../parts";

export function PresentingPage() {
  return (
    <>
      <p className="lede">
        How to show this lab to a class, a committee, or a research group: what to say, what to click, which questions
        to expect, and which claims not to make.
      </p>
      <h2 id="message">The one-sentence version</h2>
      <Callout tone="tip" title="Say this first">
        <p>
          “It is a virtual bench where you shake a spring-mounted weight in water, wait for steady state, measure the
          swing, and build the resonance curve yourself. Every frame is integrated from the equation of motion, and the
          numbers are checked against the exact solution to 0.01 %.”
        </p>
      </Callout>
      <h2 id="demo">A five-minute live demo</h2>
      <ol className="steps">
        <li>
          <b>The question (30 s).</b> “If I shake the top of a spring, how far does the weight swing? Does it depend on
          how fast I shake?” Let the room guess.
        </li>
        <li>
          <b>Below resonance (1 min).</b> Type 3 Hz, press <kbd>Space</kbd>. Point at the transient, then the green
          Settled badge. Press <kbd>M</kbd>. “About 8 mm: a little more than the 5 mm stroke. The weight
          roughly follows the support.”
        </li>
        <li>
          <b>At resonance (1 min).</b> Click Drive at formula fr. Watch the swing grow to about 40 mm, eight times the 5
          mm stroke. Point at the magnifier and the lag between the support and the weight in the motion chart.
        </li>
        <li>
          <b>Above resonance (30 s).</b> Type 8 Hz. The weight swings only about 3 mm, less than the support, and
          moves against it: up while the support goes down.
        </li>
        <li>
          <b>The curve (1 min).</b> Press Find fr and Amax. The measured peak lands on the formula curve. Read out both
          numbers.
        </li>
        <li>
          <b>The twist (1 min).</b> Raise b to 0.15 kg/s (a new run starts) and press Find fr again: the peak is lower and
          broader. Then ask: “What would happen with no water at all?”
        </li>
      </ol>
      <h2 id="talk">A fifteen-minute talk</h2>
      <Table
        head={["Minutes", "Section", "Show"]}
        rows={[
          ["0–2", "The experiment and why resonance matters (bridges, engines, buildings, MRI)", "Title, then the bench"],
          ["2–5", "The model: support driven, water damped, the equation and A(f)", <DocLink to="how-it-works">How it works</DocLink>],
          ["5–10", "Live demo as above", "The lab"],
          ["10–12", "Is it right? Accuracy and solver order", <DocLink to="benchmarks">Benchmark matrix</DocLink>],
          ["12–14", "Where the model stops: water and string limits", <DocLink to="invalid-model">Invalid model</DocLink>],
          ["14–15", "What it is for, what it is not, next steps", "Closing slide"],
        ]}
      />
      <h2 id="audiences">Pitch it to the audience</h2>
      <Table
        head={["Audience", "Emphasise", "Skip"]}
        rows={[
          ["Students", "The procedure: wait, measure, repeat. The badge and the ruler.", "Workers, protocols, benchmarks"],
          ["Educators", "Manual and simulated readings side by side, CSV export, the tour, safe to repeat at home", "Solver internals"],
          ["Researchers", "Support-driven coupling, settling test, ±0.01 % accuracy, deterministic engine, reproducible bench", "UI tour"],
          ["Developers", "Pure engine, Zod protocol, worker transport, time-sliced sweeps, 32 commands/s limit", "Physics derivation"],
        ]}
      />
      <h2 id="questions">Questions you will be asked</h2>
      <dl className="qa">
        <dt>Is this real data?</dt>
        <dd>
          No. It is a simulation with illustrative constants. It shows how the system behaves and trains the procedure.
          Real numbers need a calibrated bench.
        </dd>
        <dt>Why not just plot the formula?</dt>
        <dd>
          The formula only gives the final steady swing. The lab shows the transient, the wait, the lag, and the
          measurement itself, which is what a student actually does at the bench.
        </dd>
        <dt>Why is the peak not exactly at f0?</dt>
        <dd>Damping moves it down: fr = √(f0² − b²/(8π²m²)). With the defaults 5.013 Hz against 5.033 Hz.</dd>
        <dt>How do you know the simulation is accurate?</dt>
        <dd>
          Every reading is compared with the exact steady solution across 0.5–50 Hz and five setups. Worst sweep error
          is about 0.01 %, and halving the step cuts the error 16-fold as RK4 should.
        </dd>
        <dt>What happens if the weight leaves the water?</dt>
        <dd>
          The lab flags “model invalid” instead of inventing splash physics. The drag law no longer applies, so the
          numbers are not trusted.
        </dd>
        <dt>Does it work offline?</dt>
        <dd>Yes, once served locally. There is no backend and no network call at run time.</dd>
      </dl>
      <h2 id="dont">Claims not to make</h2>
      <ul>
        <li>“Calibrated” or “matches the real apparatus”. It has not been compared with one.</li>
        <li>“Water simulation”. The water is a damping constant and a validity line, not a fluid model.</li>
        <li>“Live readings are exact”. Live readings are within the 1 % settling tolerance; sweeps are the precise ones.</li>
      </ul>
      <h2 id="class">Discussion prompts for a class</h2>
      <ul>
        <li>Why must you wait before measuring? What sets how long?</li>
        <li>Predict the effect of doubling the mass on f0 and on Amax, then test it.</li>
        <li>Your ruler readings and Measure A differ. Which is “right”, and what limits each?</li>
        <li>Where does the energy go at steady state? What happens to it when b = 0?</li>
        <li>Where would you put a car's suspension on this curve, and why?</li>
      </ul>
      <h2 id="tips">Practical tips</h2>
      <ul>
        <li>Run the dev server or a built copy before the talk. Opening the HTML file directly does not work.</li>
        <li>Prepare one CSV and the two chart PNGs in advance in case the projector is slow.</li>
        <li>Turn off the tour (“Don't show it again”) on the presentation machine, then use the Tour button on purpose.</li>
        <li>Use 0.25× speed so the audience can follow the transient.</li>
        <li>Link straight to a page of this wiki, for example <code>#/docs/benchmarks</code>.</li>
      </ul>
    </>
  );
}

export function ReferencesPage() {
  return (
    <>
      <p className="lede">Where the physics, the numerical method, and the ideas behind this lab come from.</p>
      <h2 id="physics">Physics of forced damped oscillation</h2>
      <ul className="refs">
        <li>
          J. R. Taylor, <i>Classical Mechanics</i>, University Science Books, 2005. Chapter 5, Oscillations: damped and
          driven oscillators, resonance, and the width of the peak.
        </li>
        <li>
          A. P. French, <i>Vibrations and Waves</i>, MIT Introductory Physics Series, W. W. Norton, 1971. Forced
          vibrations and resonance at an introductory level.
        </li>
        <li>
          S. T. Thornton and J. B. Marion, <i>Classical Dynamics of Particles and Systems</i>, 5th ed., Brooks/Cole,
          2004. Chapter 3, Oscillations.
        </li>
        <li>
          S. S. Rao, <i>Mechanical Vibrations</i>, Pearson. The chapter on harmonically excited vibration covers motion
          of the base (support excitation), the case this lab models.
        </li>
        <li>
          D. A. Russell, Resonance regions,{" "}
          <Ext href="https://www.acs.psu.edu/drussell/Demos/Resonance-Regions/Resonance.html">Penn State acoustics demos</Ext>.
          Force-driven figures. Note the force-driven numerator differs from the support-driven k·Y used here.
        </li>
      </ul>
      <h2 id="numerics">Numerical method</h2>
      <ul className="refs">
        <li>
          W. H. Press, S. A. Teukolsky, W. T. Vetterling, B. P. Flannery, <i>Numerical Recipes</i>, 3rd ed., Cambridge
          University Press, 2007. Chapter 17, Integration of ordinary differential equations.
        </li>
        <li>
          E. Hairer, S. P. Nørsett, G. Wanner, <i>Solving Ordinary Differential Equations I: Nonstiff Problems</i>, 2nd
          ed., Springer, 1993.
        </li>
      </ul>
      <h2 id="sims">Other simulations read during design</h2>
      <p>None of their code or artwork is copied. The coil shape is adapted from one MIT-licensed file, noted below.</p>
      <ul className="refs">
        <li>
          <Ext href="https://phet.colorado.edu/en/simulations/masses-and-springs">PhET Masses and Springs</Ext>,
          University of Colorado Boulder. A fixed-end spring with gravity; used only as interaction notes.
        </li>
        <li>
          <Ext href="https://github.com/phetsims/scenery-phet">scenery-phet</Ext> <code>ParametricSpringNode</code>{" "}
          (MIT). The coil geometry in <code>apps/web/src/scene/parametricSpring.ts</code> is adapted from it, with its
          notice.
        </li>
        <li>
          <Ext href="https://github.com/myphysicslab/myphysicslab">myPhysicsLab</Ext> by Erik Neumann (Apache-2.0).
          Its fixed-step RK4 and model/view split informed the design.
        </li>
      </ul>
      <h2 id="tools">Software</h2>
      <p>
        <Ext href="https://react.dev">React</Ext>, <Ext href="https://vite.dev">Vite</Ext>,{" "}
        <Ext href="https://github.com/pmndrs/zustand">Zustand</Ext>, <Ext href="https://zod.dev">Zod</Ext>,{" "}
        <Ext href="https://github.com/leeoniya/uPlot">uPlot</Ext>, <Ext href="https://vitest.dev">Vitest</Ext>,
        TypeScript. All MIT or Apache-2.0.
      </p>
      <h2 id="project">Project documents</h2>
      <Table
        head={["File", "Contents"]}
        rows={[
          [<code>forced-damped-lab-cursor-spec.md</code>, "The original specification: goal, apparatus, acceptance tests"],
          [<code>docs/physics.md</code>, "Locked equations, units, time step, measurement window"],
          [<code>docs/protocol.md</code>, "Every command and event between page and engine"],
          [<code>docs/architecture.md</code>, "Packages, worker, UI layout"],
          [<code>docs/verification.md</code>, "What the tests check and what they do not"],
          [<code>docs/licenses.md</code>, "Provenance of every outside source"],
        ]}
      />
    </>
  );
}

export function GlossaryPage() {
  return (
    <>
      <p className="lede">The words used on the bench, and the questions people ask most.</p>
      <h2 id="terms">Terms</h2>
      <dl className="glossary">
        <dt>Amplitude A</dt>
        <dd>Half the distance between the highest and lowest points of the swing. Not the full peak-to-peak.</dd>
        <dt>Transient</dt>
        <dd>The irregular start of the motion after any change. It dies away at a rate set by b/(2m).</dd>
        <dt>Steady state</dt>
        <dd>The regular swing left once the transient is gone, at the drive frequency f.</dd>
        <dt>Settled</dt>
        <dd>The lab's test for steady state: three drive periods agree within 1 %.</dd>
        <dt>Natural frequency f0</dt>
        <dd>How fast the weight would bounce on its own without water: (1/2π)√(k/m).</dd>
        <dt>Resonance frequency fr</dt>
        <dd>The drive frequency with the biggest swing. A little below f0 when there is damping.</dd>
        <dt>Damping ratio ζ</dt>
        <dd>b/(2√(km)). Below 0.707 there is a peak; at 1 the free motion stops bouncing.</dd>
        <dt>Stroke Y</dt>
        <dd>How far the crank moves the top of the spring either side of centre.</dd>
        <dt>Support</dt>
        <dd>The top of the spring, moved by the motor. Its position is q.</dd>
        <dt>Water level</dt>
        <dd>How far the weight may move from rest and stay fully under water.</dd>
        <dt>Sweep</dt>
        <dd>A series of settled readings across a frequency range, each on a fresh copy of the bench.</dd>
        <dt>RK4</dt>
        <dd>The fourth-order Runge–Kutta method that advances the equation step by step.</dd>
      </dl>
      <h2 id="faq">FAQ</h2>
      <dl className="qa">
        <dt>My ruler reading differs from Measure A.</dt>
        <dd>
          The pointers show the last 2.5 s, which may include some transient, and reading by eye has a resolution of
          about 0.25 mm (0.05 mm on the magnifier). That difference is the point of the exercise.
        </dd>
        <dt>It never says Settled.</dt>
        <dd>Check that b &gt; 0, the motor is on, and f is not tiny. With 250 g and b = 0.04 the wait is over a minute.</dd>
        <dt>Changing b wiped my motion.</dt>
        <dd>
          m, k, and b start a new run on purpose. See <DocLink to="inputs">Setting inputs</DocLink>.
        </dd>
        <dt>Find fr says “highest reading”.</dt>
        <dd>
          No peak inside the range. See <DocLink to="invalid-model">When the model is invalid</DocLink>.
        </dd>
        <dt>Where is my data stored?</dt>
        <dd>Only in this browser tab. Export the CSV before closing it. The tour preference is the only thing saved.</dd>
        <dt>The tab was hidden and the run paused.</dt>
        <dd>The lab pauses when the page is hidden, so no time passes unseen. Press Start to continue.</dd>
      </dl>
    </>
  );
}
