import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseDocsHash } from "../docs/route";
import { useLabStore } from "../state/labStore";
import { TOUR_STEPS } from "./tourSteps";
import { readTourPreference, useTourStore, writeTourPreference } from "./tourStore";

const PAD = 6;
const GAP = 14;
const CARD_WIDTH = 360;
const NARROW = 700;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

function targetOf(index: number): Element | null {
  const target = TOUR_STEPS[index]?.target;
  return target ? document.querySelector(`[data-tour="${target}"]`) : null;
}

/** The next step in `direction` whose target is on the page (cards without a target always are). */
function nextAvailable(from: number, direction: 1 | -1): number {
  for (let index = from; index >= 0 && index < TOUR_STEPS.length; index += direction) {
    if (!TOUR_STEPS[index]?.target || targetOf(index)) {
      return index;
    }
  }
  return from;
}

function visibleBox(element: Element): Box | null {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return null;
  }
  const top = Math.max(4, rect.top - PAD);
  const left = Math.max(4, rect.left - PAD);
  const bottom = Math.min(window.innerHeight - 4, rect.bottom + PAD);
  const right = Math.min(window.innerWidth - 4, rect.right + PAD);
  return { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Beside the spotlight where it fits (right, left, below, above), clamped to the viewport. */
function placeCard(spot: Box | null, card: { width: number; height: number }): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampTop = (top: number) => Math.min(Math.max(8, top), Math.max(8, vh - card.height - 8));
  const clampLeft = (left: number) => Math.min(Math.max(8, left), Math.max(8, vw - card.width - 8));
  if (!spot) {
    return { top: clampTop((vh - card.height) / 2), left: clampLeft((vw - card.width) / 2) };
  }
  if (vw < NARROW) {
    // Phone: the card sits at whichever end of the screen the spotlight leaves free.
    const below = spot.top + spot.height / 2 < vh / 2;
    return { top: below ? vh - card.height - 8 : 8, left: 8 };
  }
  const middleTop = clampTop(spot.top + spot.height / 2 - card.height / 2);
  if (spot.left + spot.width + GAP + card.width <= vw - 8) {
    return { top: middleTop, left: spot.left + spot.width + GAP };
  }
  if (spot.left - GAP - card.width >= 8) {
    return { top: middleTop, left: spot.left - GAP - card.width };
  }
  const middleLeft = clampLeft(spot.left + spot.width / 2 - card.width / 2);
  if (spot.top + spot.height + GAP + card.height <= vh - 8) {
    return { top: spot.top + spot.height + GAP, left: middleLeft };
  }
  if (spot.top - GAP - card.height >= 8) {
    return { top: spot.top - GAP - card.height, left: middleLeft };
  }
  // Nothing free around a large target: float over its lower part.
  return { top: clampTop(vh - card.height - 16), left: middleLeft };
}

export function Tour() {
  const open = useTourStore((state) => state.open);
  const step = useTourStore((state) => state.step);
  const goTo = useTourStore((state) => state.goTo);
  const close = useTourStore((state) => state.close);
  const start = useTourStore((state) => state.start);
  const ready = useLabStore((state) => state.ready);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<Element | null>(null);
  const autoStarted = useRef(false);
  const [spot, setSpot] = useState<Box | null>(null);
  const [cardPos, setCardPos] = useState({ top: -9999, left: -9999 });

  const last = TOUR_STEPS.length - 1;
  const current = TOUR_STEPS[step];
  const isEnd = step === last;

  // Open by itself once the bench is ready, unless the student asked not to.
  useEffect(() => {
    if (ready && !autoStarted.current) {
      autoStarted.current = true;
      // Someone who arrived on a shared handbook link came to read, not for the tour.
      if (readTourPreference() === "show" && parseDocsHash(window.location.hash) === null) {
        start();
      }
    }
  }, [ready, start]);

  const next = useCallback(() => goTo(nextAvailable(Math.min(last, step + 1), 1)), [goTo, last, step]);
  const back = useCallback(() => goTo(nextAvailable(Math.max(0, step - 1), -1)), [goTo, step]);
  const skip = useCallback(() => goTo(last), [goTo, last]);
  const finish = useCallback(
    (preference: "show" | "hide") => {
      writeTourPreference(preference);
      close();
    },
    [close],
  );

  // Remember where focus was, mark the page so demo shortcuts stand down, restore on close.
  useEffect(() => {
    if (!open) {
      return;
    }
    returnFocus.current = document.activeElement;
    document.body.dataset.tour = "open";
    return () => {
      delete document.body.dataset.tour;
      if (returnFocus.current instanceof HTMLElement) {
        returnFocus.current.focus();
      }
    };
  }, [open]);

  // Bring the target into view when the step changes, then focus the main button.
  useEffect(() => {
    if (!open) {
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // On a phone the card docks at the bottom, so the target goes to the top of the screen.
    const block = window.innerWidth < NARROW ? "start" : "center";
    targetOf(step)?.scrollIntoView({ block, inline: "nearest", behavior: reduce ? "auto" : "smooth" });
    primaryRef.current?.focus({ preventScroll: true });
  }, [open, step]);

  // Follow the target every frame: panels scroll, charts resize, the window changes size.
  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    let frame = 0;
    const track = () => {
      const target = targetOf(step);
      const box = target ? visibleBox(target) : null;
      setSpot((prior) =>
        prior &&
        box &&
        Math.abs(prior.top - box.top) < 0.5 &&
        Math.abs(prior.left - box.left) < 0.5 &&
        Math.abs(prior.width - box.width) < 0.5 &&
        Math.abs(prior.height - box.height) < 0.5
          ? prior
          : box,
      );
      const card = cardRef.current;
      if (card) {
        const placed = placeCard(box, { width: card.offsetWidth, height: card.offsetHeight });
        setCardPos((prior) =>
          Math.abs(prior.top - placed.top) < 0.5 && Math.abs(prior.left - placed.left) < 0.5 ? prior : placed,
        );
      }
      frame = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(frame);
  }, [open, step]);

  if (!open || !current) {
    return null;
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (isEnd) {
        close();
      } else {
        skip();
      }
    } else if (event.key === "ArrowRight" && !isEnd) {
      event.preventDefault();
      next();
    } else if (event.key === "ArrowLeft" && step > 0) {
      event.preventDefault();
      back();
    } else if (event.key === "Tab") {
      // Keep focus inside the card while the tour is open.
      const focusable = cardRef.current?.querySelectorAll<HTMLElement>("button");
      if (!focusable || focusable.length === 0) {
        return;
      }
      const first = focusable[0];
      const lastButton = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        lastButton?.focus();
      } else if (!event.shiftKey && document.activeElement === lastButton) {
        event.preventDefault();
        first?.focus();
      }
    }
  };

  const titleId = "tour-title";
  return createPortal(
    <div className="tour" onKeyDown={onKeyDown}>
      <div className="tour-blocker" aria-hidden="true" />
      <div
        className={spot ? "tour-spotlight" : "tour-spotlight tour-spotlight-none"}
        aria-hidden="true"
        style={spot ? { top: spot.top, left: spot.left, width: spot.width, height: spot.height } : undefined}
      />
      <div
        ref={cardRef}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby="tour-body"
        style={{ top: cardPos.top, left: cardPos.left, width: `min(${CARD_WIDTH}px, calc(100vw - 16px))` }}
      >
        <p className="tour-progress">
          {step === 0 ? "Guided tour" : isEnd ? "The end" : `${step} of ${last - 1}`}
        </p>
        <div className="tour-bar" aria-hidden="true">
          <span style={{ width: `${(step / last) * 100}%` }} />
        </div>
        <h2 id={titleId}>{current.title}</h2>
        <div id="tour-body">
          {current.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        {isEnd ? (
          <div className="tour-actions tour-actions-end">
            <button ref={primaryRef} type="button" className="primary" onClick={() => finish("show")}>
              Yes, show it next time
            </button>
            <button type="button" onClick={() => finish("hide")}>
              No, don’t show it again
            </button>
            <button type="button" className="tour-link" onClick={() => goTo(0)}>
              Replay the tour now
            </button>
          </div>
        ) : (
          <div className="tour-actions">
            <button type="button" className="tour-link" onClick={skip}>
              Skip tour
            </button>
            <span className="tour-spacer" />
            {step > 0 ? (
              <button type="button" onClick={back}>
                Back
              </button>
            ) : null}
            <button ref={primaryRef} type="button" className="primary" onClick={next}>
              {step === 0 ? "Begin" : "Continue"}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
