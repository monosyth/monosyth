"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { BagWorkspace } from "./workspace";
import styles from "./studio.module.css";

/** Keeps the private studio behind the same sign-in as the rest of /app. */
export function BagPatternStudio() {
  const { status, user } = useAuth();
  const [mounted, setMounted] = useState(false);
  // Saved bags live in the browser, so the workspace only renders there.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  if (status === "loading" || !mounted) {
    return <main className={styles.gate}><p role="status">Opening the bag studio…</p></main>;
  }
  if (status !== "signed_in" || !user?.uid) {
    return (
      <main className={styles.gate}>
        <div>
          <h1>Bag studio</h1>
          <p>Sign in to design bags and open the ones you have saved.</p>
          <Link href="/app" className={styles.primary}>Sign in</Link>
        </div>
      </main>
    );
  }
  return <BagWorkspace key={user.uid} owner={user.uid} />;
}
