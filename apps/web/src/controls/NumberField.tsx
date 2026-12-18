import { useEffect, useId, useRef, useState } from "react";

interface NumberFieldProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  /** Digits shown when the field is not being edited. */
  digits: number;
  disabled?: boolean;
  /** Short explanation under the field. */
  hint?: string;
  onCommit: (value: number) => void;
}

/**
 * Typed number with its unit always visible. It sends one command on Enter or when focus
 * leaves, never per keystroke, and refuses text that is not a finite number inside the range.
 * While the field is not focused it follows the value the engine reports.
 */
export function NumberField({
  label,
  unit,
  value,
  min,
  max,
  digits,
  disabled,
  hint,
  onCommit,
}: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(value.toFixed(digits));
  const [error, setError] = useState<string | null>(null);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) {
      setText(value.toFixed(digits));
      setError(null);
    }
  }, [value, digits]);

  const commit = () => {
    editing.current = false;
    const trimmed = text.trim().replace(",", ".");
    const parsed = Number(trimmed);
    if (trimmed === "" || !Number.isFinite(parsed)) {
      setError(`Enter a number in ${unit}.`);
      return;
    }
    if (parsed < min || parsed > max) {
      setError(`Use ${min}–${max} ${unit}.`);
      return;
    }
    setError(null);
    if (parsed !== value) {
      onCommit(parsed);
    } else {
      setText(value.toFixed(digits));
    }
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-input">
        <input
          id={id}
          inputMode="decimal"
          value={text}
          disabled={disabled}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          onFocus={() => {
            editing.current = true;
          }}
          onChange={(event) => {
            editing.current = true;
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            } else if (event.key === "Escape") {
              editing.current = false;
              setText(value.toFixed(digits));
              setError(null);
            }
          }}
          onBlur={commit}
        />
        <span className="unit">{unit}</span>
      </div>
      {error || hint ? (
        <p id={`${id}-note`} className={error ? "field-note error" : "field-note"}>
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
