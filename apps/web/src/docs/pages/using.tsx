import { Callout, DocLink, Eq, Table } from "../parts";

export function InputsPage() {
  return (
    <>
      <p className="lede">
        Every control on the left panel, what it changes in the equation, its range, and what happens to the motion
        when you change it.
      </p>
      <h2 id="commit">How a value is applied</h2>
      <ul>
        <li>
          <b>Sliders</b> preview while you drag and apply when you let go.
        </li>
        <li>
          <b>Typed fields</b> apply on Enter or when you click away. Esc puts back the old value. A value outside the
          range turns the field red and is not sent.
        </li>
        <li>
          Nothing is silently rounded. 50 Hz stays 50 Hz and 10 g stays 10 g.
        </li>
      </ul>
      <h2 id="controls">Controls</h2>
      <Table
        head={["Control", "Symbol", "Range on the page", "Changing it"]}
        rows={[
          ["Motor slider, Typed value, ±0.01, ±0.1", "f", "0 – 50 Hz", "Keeps the motion going. A new transient starts from the current state."],
          ["Drive at formula fr", "f", "—", "Sets f to the formula peak, rounded to 0.0001 Hz."],
          ["Mass presets, Custom mass", "m", "1 – 1000 g", "Starts a new run from rest."],
          ["Spring stiffness", "k", "0.5 – 200 N/m", "Starts a new run from rest."],
          ["Motor stroke", "Y", "0 – 10 mm", "Keeps the motion. The stroke ramps to the new value over 0.25 s."],
          ["Water damping slider", "b", "0 – 0.5 kg/s", "Starts a new run from rest. The note below it gives ζ."],
          ["Water level, −/+", "band", "5 – 50 mm", "Keeps the motion. Only moves the line where the model stops being valid."],
          ["Motor on / off", "—", "—", "Off freezes the crank where it is. The support is not moved back to zero."],
          ["Speed 0.1× / 0.25× / 1×", "—", "—", "Slow motion of the picture only. f and the readings are in simulated time."],
          ["Start / Pause / Reset", "—", "—", "Reset returns to rest with the same settings."],
        ]}
      />
      <Callout title="Why some changes restart the run">
        <p>
          Changing m, k, or b changes the oscillator itself, so mixing the old motion with the new parameters would
          describe no real experiment. Changing f, Y, or the water level is something you could do to a running bench,
          so the motion carries on and a fresh transient begins.
        </p>
      </Callout>
      <h2 id="derived">Numbers derived from your inputs</h2>
      <p>The top bar recomputes these whenever the setup changes:</p>
      <Eq>{`f0 = (1/2π) √(k/m)                   natural frequency
ζ  = b / (2 √(k m))                   damping ratio
fr = (1/2π) √(k/m − b²/(2m²))         peak frequency (only if ζ < 0.707)
A(f) = k Y / √((k − m ω²)² + (b ω)²)   steady amplitude, ω = 2π f`}</Eq>
      <p>
        <b>swing A</b> in the top bar is different: it is half the peak-to-peak of the last 2.5 s of the actual motion,
        so it changes while the transient dies out.
      </p>
      <h2 id="keys">Keyboard</h2>
      <Table
        head={["Key", "Action"]}
        rows={[
          [<kbd>Space</kbd>, "Start or pause"],
          [<kbd>M</kbd>, "Measure A"],
          [<kbd>Enter</kbd>, "Apply a typed value"],
          [<kbd>Esc</kbd>, "Undo an unapplied typed value"],
        ]}
      />
      <p>Shortcuts do nothing while you type in a field, or while the tour or this wiki is open.</p>
      <p>
        Next: <DocLink to="readings">Taking readings</DocLink>.
      </p>
    </>
  );
}

export function ReadingsPage() {
  return (
    <>
      <p className="lede">
        Five ways to get an amplitude onto the table, from reading the ruler by eye to letting the lab hunt the peak.
        Each row records how it was taken, so they can be compared honestly.
      </p>
      <h2 id="settled">First: is it settled?</h2>
      <p>The badge in the top bar tells you whether a reading now means anything:</p>
      <Table
        head={["Badge", "Meaning", "What to do"]}
        rows={[
          ["Settling (amber)", "The transient is still dying out.", "Wait. Readings now are marked not settled."],
          ["Settled (green)", "Three drive periods agree within 1 %.", "Read the amplitude."],
          ["Static", "f = 0 or the motor is off: no oscillation.", "Read the offset, not an amplitude."],
          ["No steady state", "b = 0: nothing removes energy, so it never settles.", "Add damping, or treat readings as snapshots."],
        ]}
      />
      <h2 id="ruler">1. By eye: the ruler and magnifier</h2>
      <p>
        The ruler is marked every 0.5 mm with labels every 5 mm, positive downward. Two orange pointers mark the
        highest and lowest points of the last 2.5 s. The 5× magnifier beside it, marked every 0.1 mm, follows the
        weight with a red hairline.
      </p>
      <Eq>{"A = (lowest − highest) / 2         amplitude is half the peak-to-peak"}</Eq>
      <p>
        Type f and A into <b>Ruler reading</b> and press Add row. f follows the motor until you edit it. The row records
        whether the run was settled at that moment, so an early reading is visible as such.
      </p>
      <h2 id="measure">2. Measure A</h2>
      <p>
        Reads the live run from every solver step (not from screen frames): the mean half peak-to-peak of the last
        three drive periods, with each extreme refined between steps. Use it to check your ruler readings. It is marked
        settled only if those three periods agree within 1 %.
      </p>
      <h2 id="formula">3. Formula point</h2>
      <p>
        Adds A(f) from the closed-form equation at the current f. It is a prediction, not a measurement, and is drawn
        as a hollow marker.
      </p>
      <h2 id="sweep">4. Frequency sweep</h2>
      <p>
        Choose From, To, and Step (Around f0 fills a sensible range). For every point the lab starts a separate copy of
        the bench from rest, runs it for 20·m/b so the transient is gone, then measures. The live run pauses meanwhile
        and continues afterwards. Up to 401 points; Cancel stops it.
      </p>
      <h2 id="find">5. Find fr and Amax</h2>
      <p>
        A sweep from 0.5·f0 to 1.5·f0 in 20 steps, then two refinements around the highest point, each ten times finer,
        then a parabola through the three best points. The result shows the measured fr and Amax next to the formula
        values, and the resolution in Hz.
      </p>
      <Callout tone="warn" title="When it says “highest reading” instead of fr">
        <p>
          If the top lies at the edge of the searched range there is no peak inside it. This happens when ζ ≥ 0.707
          (no peak exists) or when f0 is above the 50 Hz motor limit. The lab then reports the highest reading and does
          not call it fr.
        </p>
      </Callout>
      <h2 id="table">The logbook</h2>
      <Table
        head={["Column", "Meaning"]}
        rows={[
          ["f, A", "Drive frequency and amplitude (half peak-to-peak) in mm."],
          ["Source", "simulated, manual, or theoretical. Manual is what you typed."],
          ["Method", "measure, sweep, fr search, formula, or manual."],
          ["Settled", "Whether the steady-state test passed when the reading was taken."],
          ["Setup", "m, k, b, Y. Rows from other setups are greyed and kept apart on the chart."],
        ]}
      />
      <p>
        <b>Export CSV</b> writes SI units (Hz, m, kg, N/m, kg/s) plus source, method, settled, simulated time, wall
        time, setup, and your note. <b>Clear simulated</b> removes the simulated rows of the current setup and keeps your
        manual rows. <b>Delete all</b> asks first. The PNG
        buttons on both charts save the plot as an image for a report.
      </p>
      <p>
        Next: <DocLink to="invalid-model">When the model is invalid</DocLink>.
      </p>
    </>
  );
}

export function InvalidModelPage() {
  return (
    <>
      <p className="lede">
        The equation is a simplification. When the motion leaves the region where its assumptions hold, the top bar
        shows a red “model invalid” warning. The motion keeps running, but its numbers no longer describe a real bench.
      </p>
      <h2 id="water">Mass leaves the water</h2>
      <p>
        The drag −b·v assumes the weight is fully under water. The water level sets how far the weight may move from
        rest and stay submerged. If any solver step of the last batch goes past it, the warning appears.
      </p>
      <Eq>{"invalid when  |x| > water level"}</Eq>
      <p>
        <b>Fix:</b> add water (+), lower the stroke Y, add damping, or move f away from the peak. With the defaults
        Amax is 39.6 mm, so the 40 mm starting water level just covers the peak.
      </p>
      <h2 id="slack">String slack</h2>
      <p>
        The weight hangs from a string and spring that is 0.20 m long at rest. A string can pull but cannot push. If the
        weight rises so far above the support that the length would drop below zero, the model would need a push.
      </p>
      <Eq>{"invalid when  x − q < −0.20 m"}</Eq>
      <p>
        This needs a very large swing. Example: b = 0.005 kg/s gives Amax ≈ 316 mm at fr, which breaks both the water
        and the string conditions.
      </p>
      <Callout title="The warnings never move the weight">
        <p>
          They are flags, not forces. The lab does not bounce the weight off the surface or clamp it to the string
          length, because that would be a different (and unverified) model. Readings taken while a warning shows should
          be discarded or reported as outside the model.
        </p>
      </Callout>
      <h2 id="other">Other cases with no ordinary reading</h2>
      <Table
        head={["Case", "What happens", "Why"]}
        rows={[
          ["b = 0", "No steady state; readings are not settled. At exactly f0 the swing grows forever.", "Nothing removes energy."],
          ["ζ ≥ 0.707", "No peak: A only falls as f rises. Find fr reports the highest reading.", "Damping is too strong for resonance."],
          ["f0 above 50 Hz", "The peak is beyond the motor. Find fr reports the 50 Hz edge.", "Stiff spring with a light mass."],
          ["f = 0 or motor off", "Static: an offset, no amplitude.", "The support is not moving."],
          ["Very low f", "May never be marked settled.", "Three periods must fit in the 65 536-step history."],
        ]}
      />
      <h2 id="rejected">Inputs the lab refuses</h2>
      <p>
        These are rejected with a message and the previous setup is kept: m, k ≤ 0; b, Y &lt; 0; f outside 0–50 Hz;
        any NaN or infinity; a setup so stiff or light that a stable step would be below 1 µs.
      </p>
      <p>
        Next: <DocLink to="how-it-works">How it works</DocLink>.
      </p>
    </>
  );
}
