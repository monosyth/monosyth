"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

type Status = "idle" | "copied" | "failed";

export function CopyButton({ value, label, tone = "dark" }: { value: string; label: string; tone?: "dark" | "light" }) {
  const [status, setStatus] = useState<Status>("idle");
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  async function copy() {
    window.clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
      resetTimer.current = window.setTimeout(() => setStatus("idle"), 2000);
    } catch {
      setStatus("failed");
    }
  }

  return (
    <>
      <button type="button" className={tone === "light" ? `${styles.copy} ${styles.copyLight}` : styles.copy} onClick={copy} aria-label={`Copy ${label}`}>
        <span aria-live="polite">{status === "copied" ? "Copied" : "Copy"}</span>
      </button>
      <span className={styles.copyNote} role="status">
        {status === "failed" ? "Couldn’t copy here. Press and hold the text above to copy it." : ""}
      </span>
    </>
  );
}
