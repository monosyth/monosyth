"use client";

import { useEffect, useRef, useState } from "react";
import type { BagProgress, BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import type { DerivedBag } from "./derive";
import { pretty } from "./format";
import { Icon } from "./glyphs";
import { StepDiagram } from "./step-diagram";
import styles from "./studio.module.css";

/** Keeps a tablet awake on the sewing table while this view is open. */
function useStayAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const request = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (live) lock = next; else await next.release();
      } catch { /* The browser may refuse on low battery. */ }
    };
    void request();
    const again = () => void request();
    document.addEventListener("visibilitychange", again);
    return () => { live = false; document.removeEventListener("visibilitychange", again); void lock?.release(); };
  }, []);
}

export function SewView({ snapshot, derived, progress, onToggle, onClear }: {
  snapshot: BagStudioSnapshot; derived: DerivedBag; progress: BagProgress;
  onToggle: (id: string, on?: boolean) => void; onClear: () => void;
}) {
  useStayAwake();
  const { steps } = derived;
  const done = (id: string) => progress.sewn.includes(id);
  const [selected, setSelected] = useState<string | null>(() => steps.find((step) => !progress.sewn.includes(step.id))?.id ?? steps[0]?.id ?? null);
  const index = Math.max(0, steps.findIndex((step) => step.id === selected));
  const step = steps[index];
  const [listOpen, setListOpen] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const card = useRef<HTMLElement>(null);
  const finished = steps.filter((item) => done(item.id)).length;
  const allDone = finished === steps.length;
  const phases = [...new Set(steps.map((item) => item.phase))];

  const go = (next: number) => {
    const target = steps[Math.min(steps.length - 1, Math.max(0, next))];
    if (!target) return;
    setSelected(target.id);
    setListOpen(false);
    setRestarting(false);
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "start" });
  };

  if (!step) return null;
  return (
    <div className={styles.sew}>
      <nav className={styles.sewList} aria-label="Sewing steps" data-open={listOpen || undefined}>
        <div className={styles.sewProgress}>
          <p>{allDone ? "Every step is done" : `${finished} of ${steps.length} done`}</p>
          <i aria-hidden="true"><b style={{ width: `${(finished / Math.max(1, steps.length)) * 100}%` }} /></i>
          <button type="button" className={styles.sewJump} aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>{listOpen ? "Hide steps" : "All steps"}</button>
        </div>
        {phases.map((phase) => (
          <div key={phase}>
            <h3>{phase}</h3>
            <ol>
              {steps.map((item, position) => item.phase === phase ? (
                <li key={item.id}>
                  <button type="button" aria-current={item.id === step.id ? "step" : undefined} data-done={done(item.id) || undefined} onClick={() => go(position)}>
                    <i>{done(item.id) ? <Icon name="check" /> : position + 1}</i>{pretty(item.title)}
                  </button>
                </li>
              ) : null)}
            </ol>
          </div>
        ))}
        {finished ? (
          <div className={styles.sewRestart}>
            {restarting
              ? <><span>Uncheck all {finished} steps?</span><button type="button" className={styles.textButton} onClick={() => { onClear(); go(0); }}>Start over</button><button type="button" className={styles.textButton} onClick={() => setRestarting(false)}>Keep them</button></>
              : <button type="button" className={styles.textButton} onClick={() => setRestarting(true)}>Start over</button>}
          </div>
        ) : null}
      </nav>
      <article className={styles.sewCard} ref={card} tabIndex={-1}>
        <div className={styles.sewArt}><StepDiagram kind={step.kind} snapshot={snapshot} derived={derived} fabrics={snapshot.fabrics ?? defaultFabrics} /></div>
        <div className={styles.sewText}>
          <p className={styles.sewCount}>Step {index + 1} of {steps.length}</p>
          <h2>{pretty(step.title)}</h2>
          {step.warning ? <p className={styles.sewWarning}><Icon name="alert" />{pretty(step.warning)}</p> : null}
          <ol>{step.body.map((line) => <li key={line}>{pretty(line)}</li>)}</ol>
          {step.checkpoint ? <p className={styles.sewCheck}><strong>Check</strong>{pretty(step.checkpoint)}</p> : null}
        </div>
        <footer className={styles.sewActions}>
          <button type="button" className={styles.quiet} disabled={index === 0} onClick={() => go(index - 1)}><Icon name="back" />Back</button>
          {done(step.id)
            ? <><button type="button" className={styles.quiet} onClick={() => onToggle(step.id, false)}>Mark not done</button><button type="button" className={styles.primary} disabled={index === steps.length - 1} onClick={() => go(index + 1)}>Next<Icon name="next" /></button></>
            : <button type="button" className={styles.primary} onClick={() => { onToggle(step.id, true); if (index < steps.length - 1) go(index + 1); }}><Icon name="check" />{index === steps.length - 1 ? "Finish the bag" : "Done, next step"}</button>}
        </footer>
      </article>
    </div>
  );
}
