"use client";

import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import styles from "@/components/app/studio-home.module.css";

type BackfillState =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "success"; observationCount: number; dailyRollupCount: number; latestObservationAt: string | null; source: string }
  | { kind: "error"; message: string };

export function WeatherBackfill() {
  const { user } = useAuth();
  const [state, setState] = useState<BackfillState>({ kind: "idle" });

  async function runBackfill() {
    if (!user) {
      setState({ kind: "error", message: "Sign in first. Rebuilding needs an administrator." });
      return;
    }
    setState({ kind: "running" });
    try {
      const token = await user.getIdToken();
      // force=1 makes the server walk every stored observation (instead of
      // taking the rollup-only fast path), so manual backfills always
      // rewrite each day's rollup doc, even days that already have one.
      const response = await fetch("/api/weather/backfill?force=1", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean; error?: string; observationCount?: number; dailyRollupCount?: number; latestObservationAt?: string | null; source?: string;
      };
      if (!response.ok || !body.ok) throw new Error(body.error ?? `The rebuild failed (${response.status}).`);
      setState({
        kind: "success",
        observationCount: body.observationCount ?? 0,
        dailyRollupCount: body.dailyRollupCount ?? 0,
        latestObservationAt: body.latestObservationAt ?? null,
        source: body.source ?? "rebuild",
      });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "The rebuild did not complete." });
    }
  }

  return (
    <div className={styles.stack}>
      <p>
        Rebuilds the daily summaries behind <Link href="/weather?tab=summaries">the weather summaries</Link> from every stored
        observation. Use it when past days look stale.
      </p>
      <button type="button" className={styles.primary} onClick={() => void runBackfill()} disabled={state.kind === "running"}>
        {state.kind === "running" ? "Rebuilding…" : "Rebuild summaries"}
      </button>
      <div aria-live="polite">
        {state.kind === "success" ? (
          <dl className={styles.account}>
            <div><dt>Observations</dt><dd>{state.observationCount.toLocaleString()}</dd></div>
            <div><dt>Daily summaries</dt><dd>{state.dailyRollupCount.toLocaleString()}</dd></div>
            <div><dt>Latest reading</dt><dd>{state.latestObservationAt ? new Date(state.latestObservationAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "None"}</dd></div>
            <div><dt>Source</dt><dd>{state.source}</dd></div>
          </dl>
        ) : null}
        {state.kind === "error" ? <p className={styles.error}>{state.message}</p> : null}
      </div>
    </div>
  );
}
