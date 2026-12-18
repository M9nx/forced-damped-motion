/**
 * The guided tour, told as a short story. Each step points at an element tagged with
 * `data-tour="<target>"`. A step whose target is not on the page is skipped.
 */
export interface TourStep {
  /** `data-tour` value to spotlight. Omitted for the opening and closing cards. */
  target?: string;
  title: string;
  body: string[];
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: "A weight, a spring, and a motor",
    body: [
      "Picture a small weight hanging from a spring, dipped in a tank of water. Above it a motor turns a crank that nudges the top of the spring up and down.",
      "Push at just the right rhythm and the weight swings far more than the crank moves. That rhythm is resonance, and you are about to go looking for it.",
      "This walk-through takes about two minutes. Skip whenever you like.",
    ],
  },
  {
    target: "scene",
    title: "Meet the bench",
    body: [
      "Here is your apparatus. The crank at the top moves the spring's support by Y cos θ. The weight feels the spring pulling one way and the water holding it back.",
      "Nothing here is a drawn-on animation. Every position comes from the solver's numbers, frame after frame.",
    ],
  },
  {
    target: "ruler",
    title: "The ruler and its magnifier",
    body: [
      "Every good experiment needs a ruler. This one is marked every 0.5 mm, and two orange pointers slide to the highest and lowest points of the last 2.5 seconds. Half the gap between them is the amplitude A.",
      "For finer work, look through the 5× magnifier. Its red hairline follows the weight to a tenth of a millimetre.",
    ],
  },
  {
    target: "status",
    title: "Is it settled yet?",
    body: [
      "Change anything and the weight does not obey at once. It stumbles through a transient before it finds its steady swing.",
      "Watch this badge. Amber means still settling. Green means Settled, and it is fair to measure. If the weight ever swings out of the water, a red warning appears here, because the damping model no longer holds.",
    ],
  },
  {
    target: "stats",
    title: "Notes in the margin",
    body: [
      "These numbers ride along at the top: the drive frequency f, the swing you are seeing right now, the natural frequency f0, and what the formula predicts for the peak.",
      "Treat the formula as a rumour to check, not as the answer.",
    ],
  },
  {
    target: "run",
    title: "Set the story in motion",
    body: [
      "Start sets the motor turning, Pause freezes time, and Reset puts the weight back at rest. Motor off stops the crank exactly where it stands.",
      "Too fast to follow? Slow the picture to 0.25× or 0.1×. The physics and the readings stay in real simulated time. Space starts and pauses, too.",
    ],
  },
  {
    target: "drive",
    title: "Choose the rhythm",
    body: [
      "This is the motor frequency f, the heart of the experiment. Drag the slider for a rough setting, type an exact value, or nudge by 0.01 Hz as you close in on the peak.",
      "Changing f keeps the weight moving, so each change brings a fresh transient. Wait for green before you trust a reading.",
    ],
  },
  {
    target: "build",
    title: "Build your oscillator",
    body: [
      "Hang a heavier or lighter mass, fit a stiffer spring k, or lengthen the crank's stroke Y. Heavier masses and softer springs slow the natural rhythm down.",
      "A new mass or spring starts a fresh run from rest, just as swapping parts would on a real bench.",
    ],
  },
  {
    target: "damping",
    title: "How thick is the water?",
    body: [
      "Damping b is the water's grip on the weight. Little damping gives a tall, sharp peak and a long wait to settle. More damping flattens the peak.",
      "Past ζ = 0.707 the peak disappears completely. The note under the slider tells you which world you are in.",
    ],
  },
  {
    target: "water",
    title: "Mind the water level",
    body: [
      "The model assumes the weight stays fully under water. If the swing grows past this level, the top bar warns you.",
      "Near resonance the swing gets big, so top up the tank before you go hunting.",
    ],
  },
  {
    target: "measure",
    title: "Take a reading",
    body: [
      "Once the badge turns green, press Measure A, or M on the keyboard. The solver reads three full periods and reports half the peak-to-peak.",
      "Formula point adds what theory expects at this f, so you can hold the two side by side.",
    ],
  },
  {
    target: "resonance",
    title: "Hunt for the peak",
    body: [
      "Want to know where the weight swings hardest? Find fr and Amax takes settled readings around f0, then zooms in twice on the highest one.",
      "It reports the measured fr and Amax beside the formula, and it tells you plainly if the peak was not inside the range it searched.",
    ],
  },
  {
    target: "sweep",
    title: "Sweep a whole range",
    body: [
      "For a full curve, choose where to start, where to stop, and how big each step is.",
      "Each point starts from rest on its own copy of the bench. Your live run pauses meanwhile and picks up again afterwards.",
    ],
  },
  {
    target: "motion-chart",
    title: "Watch the motion",
    body: [
      "The last 2.5 seconds, as a graph: the weight in copper, the support dashed in teal.",
      "Drive near resonance and see the weight swing far wider than the support, about a quarter cycle behind it. Hover to read values; PNG saves the plot.",
    ],
  },
  {
    target: "resonance-chart",
    title: "The resonance curve",
    body: [
      "Every reading for this setup lands here: solver points in teal, your ruler readings in copper, formula points as small rings, and the measured peak as a large red ring. The black line is the formula.",
      "Readings from a different mass, spring, damping, or stroke are kept off this curve, so no line ever mixes two experiments.",
    ],
  },
  {
    target: "manual",
    title: "Write it down yourself",
    body: [
      "A lab is about your own readings. Read the ruler or the magnifier, type f and A here, and add a row.",
      "If the run is not settled when you add it, the row says so honestly.",
    ],
  },
  {
    target: "table",
    title: "Your logbook",
    body: [
      "Every reading lives here with its source, its method, and the exact setup it came from. Your own rows can be corrected in place.",
    ],
  },
  {
    target: "readings-tools",
    title: "Take your data home",
    body: [
      "Export CSV for your report, show only the current setup, or clear the simulated rows and begin again.",
    ],
  },
  {
    target: "procedure",
    title: "When you need a reminder",
    body: [
      "The full procedure, the settling time for your current setup, the keyboard shortcuts, and the equation behind it all are folded up here.",
    ],
  },
  {
    title: "Your turn",
    body: [
      "That is the whole bench. A good first experiment: press Start, wait for green, measure, then creep f toward the peak and watch the swing grow.",
      "Would you like this tour to greet you the next time you open the page? You can always reopen it from the Tour button at the top.",
    ],
  },
];
