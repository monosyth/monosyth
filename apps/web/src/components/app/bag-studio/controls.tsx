"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { clamp, snapMeasurement } from "@/lib/sewing/bag-pattern";
import { fieldInches, inches, parseInches } from "./format";
import styles from "./studio.module.css";

/** A measurement you can type the way you would say it: 12, 12.5 or 12 1/2. */
export function InchField({ label, hint, value, min, max, step = 0.5, slider = false, onChange }: {
  label: string; hint?: string; value: number; min: number; max: number; step?: number; slider?: boolean; onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  const nudge = (direction: 1 | -1) => {
    const snapped = snapMeasurement(value, step);
    const next = Math.abs(snapped - value) < 0.001
      ? value + direction * step
      : direction > 0 ? Math.ceil(value / step - 0.001) * step : Math.floor(value / step + 0.001) * step;
    setDraft(null);
    setInvalid(false);
    onChange(clamp(next, min, max));
  };
  const commit = () => {
    if (draft === null) return;
    const parsed = parseInches(draft);
    if (parsed === null) { setInvalid(true); return; }
    setDraft(null);
    setInvalid(false);
    onChange(clamp(parsed, min, max));
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") commit();
    else if (event.key === "Escape") { setDraft(null); setInvalid(false); }
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); nudge(event.key === "ArrowUp" ? 1 : -1); }
  };

  return (
    <div className={styles.inchField} data-slider={slider || undefined}>
      <label htmlFor={id}>{label}{hint ? <small>{hint}</small> : null}</label>
      <div className={styles.inchControl} data-invalid={invalid || undefined}>
        <button type="button" tabIndex={-1} aria-label={`Smaller ${label.toLowerCase()}`} disabled={value <= min + 0.001} onClick={() => nudge(-1)}>−</button>
        <input
          id={id} type="text" inputMode="text" autoComplete="off" value={draft ?? fieldInches(value)}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => { setDraft(event.target.value); setInvalid(false); }}
          onBlur={() => { if (draft !== null && parseInches(draft) === null) { setDraft(null); setInvalid(false); } else commit(); }}
          onKeyDown={keys}
        />
        <span aria-hidden="true">in</span>
        <button type="button" tabIndex={-1} aria-label={`Larger ${label.toLowerCase()}`} disabled={value >= max - 0.001} onClick={() => nudge(1)}>+</button>
      </div>
      {slider ? (
        <input
          className={styles.slider} type="range" aria-label={`${label} slider`} aria-valuetext={inches(value)}
          min={min} max={max} step={step} value={clamp(value, min, max)} onChange={(event) => onChange(event.target.valueAsNumber)}
          style={{ "--fill": `${((clamp(value, min, max) - min) / Math.max(0.001, max - min)) * 100}%` } as React.CSSProperties}
        />
      ) : null}
      {invalid ? <p id={`${id}-error`} className={styles.fieldError}>Try a number like 12, 12.5 or 12 1/2.</p> : null}
    </div>
  );
}

export function CountField({ label, value, min = 2, max = 24, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (value: number) => void }) {
  return (
    <div className={styles.inchField} role="group" aria-label={label}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.inchControl}>
        <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output>{value}</output>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: ReadonlyArray<{ id: T; label: string }>; onChange: (value: T) => void;
}) {
  return (
    <div className={styles.segmented} role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={String(option.id)} aria-pressed={option.id === value} onClick={() => onChange(option.id)}>{option.label}</button>
      ))}
    </div>
  );
}

export function Choices<T extends string>({ label, value, options, columns = 2, compact, onChange }: {
  label: string; value: T; columns?: 1 | 2 | 3; compact?: boolean; onChange: (value: T) => void;
  options: ReadonlyArray<{ id: T; label: string; description?: string; art?: ReactNode; note?: string }>;
}) {
  return (
    <div className={styles.choices} role="group" aria-label={label} data-columns={columns} data-compact={compact || undefined}>
      {options.map((option) => (
        <button type="button" key={option.id} aria-pressed={option.id === value} className={styles.choice} onClick={() => onChange(option.id)}>
          {option.art ? <span className={styles.choiceArt} aria-hidden="true">{option.art}</span> : null}
          <span>
            <strong>{option.label}</strong>
            {option.description ? <small>{option.description}</small> : null}
            {option.note ? <em>{option.note}</em> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, detail, checked, onChange }: { label: string; detail?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={styles.toggle} onClick={() => onChange(!checked)}>
      <span><strong>{label}</strong>{detail ? <small>{detail}</small> : null}</span>
      <i aria-hidden="true" />
    </button>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <header><h3>{title}</h3>{aside}</header>
      {children}
    </section>
  );
}

export function More({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className={styles.more} open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
