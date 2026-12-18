import { useEffect, useId, useState } from "react";

interface CommitSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  format: (value: number) => string;
  onCommit: (value: number) => void;
}

const COMMIT_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

/**
 * Range input that previews while dragging and sends one command on release. A command per
 * pixel would restart a run dozens of times (mass, k, b) and spend the session's rate limit.
 */
export function CommitSlider({
  label,
  value,
  min,
  max,
  step,
  disabled,
  format,
  onCommit,
}: CommitSliderProps) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    const snapped = Number((Math.round(draft / step) * step).toFixed(6));
    const bounded = Math.min(max, Math.max(min, snapped));
    if (bounded !== value) {
      onCommit(bounded);
    }
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label} <output htmlFor={id}>{format(draft)}</output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={draft}
        disabled={disabled}
        aria-valuetext={format(draft)}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={commit}
        onKeyUp={(event) => {
          if (COMMIT_KEYS.has(event.key)) {
            commit();
          }
        }}
        onBlur={commit}
      />
    </div>
  );
}
