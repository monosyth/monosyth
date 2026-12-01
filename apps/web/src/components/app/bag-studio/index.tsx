"use client";

import Image from "next/image";
import Link from "next/link";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { getBagAuth } from "@/lib/bags/auth";
import { BagRequestError, createBagClient } from "@/lib/bags/client";
import { escapeHref, inAppBrowser } from "@/lib/bags/in-app";
import { clearDevice, readAccess, readMeta, writeAccess, type Access } from "@/lib/bags/local";
import { getGoogleProvider } from "@/lib/firebase/client";
import { BagWorkspace } from "./workspace";
import styles from "./studio.module.css";

/** The bags-only sign-in. `undefined` until Firebase has answered. */
function useMember() {
  const [member, setMember] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    const auth = getBagAuth();
    if (!auth) {
      const frame = window.requestAnimationFrame(() => setMember(null));
      return () => window.cancelAnimationFrame(frame);
    }
    return onAuthStateChanged(auth, setMember);
  }, []);
  return member;
}

/** Anyone invited signs in here. Someone already signed in to /app walks straight in. */
export function BagPatternStudio() {
  const member = useMember();
  const studio = useAuth();
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const user = member ?? (studio.status === "signed_in" ? studio.user : null);
  const settled = member !== undefined && (Boolean(member) || studio.status !== "loading");

  async function signIn() {
    const auth = getBagAuth();
    if (!auth) { setMessage("Sign-in is not set up on this copy of the site."); return; }
    setWorking(true);
    setMessage("");
    try {
      await signInWithPopup(auth, getGoogleProvider());
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (code === "auth/popup-blocked") setMessage("Your browser blocked the Google window. Allow pop-ups for monosyth.com, then try again.");
      else if (code !== "auth/cancelled-popup-request") setMessage("Google sign-in did not finish. If you opened this link inside another app, such as Instagram or Messenger, open it in Safari or Chrome instead.");
    } finally {
      setWorking(false);
    }
  }

  if (!settled) return <main className={styles.gate}><p role="status">Opening the bag studio…</p></main>;
  const trapped = user || anyway ? null : inAppBrowser(window.navigator.userAgent);
  if (trapped) return <OpenElsewhere kind={trapped} onAnyway={() => setAnyway(true)} />;
  if (user) return <Account key={user.uid} user={user} member={Boolean(member)} />;
  return (
    <Welcome title="Bag studio" message={message}>
      <p>Design a bag, see it in 3D, then get the pattern, the cutting layout and every sewing step.</p>
      <button type="button" className={styles.primary} disabled={working} onClick={() => void signIn()}>{working ? "Opening Google…" : "Sign in with Google"}</button>
      <small>By invitation. Your bags are saved to your account, so they are there on your phone, tablet and computer.</small>
    </Welcome>
  );
}

/** For a link opened inside Messenger or Instagram, where Google will not sign anyone in. */
function OpenElsewhere({ kind, onAnyway }: { kind: "ios" | "android"; onAnyway: () => void }) {
  const [copied, setCopied] = useState("");
  const [blocked, setBlocked] = useState(false);
  const browser = kind === "ios" ? "Safari" : "Chrome";
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied("Link copied. Paste it into your browser."); } catch { setBlocked(true); setCopied("Copying was blocked. Press and hold the address above to copy it."); }
  };
  return (
    <Welcome title={`Open in ${browser}`}>
      <p>This link opened inside another app, and Google does not allow signing in there. Open it in {browser} to use the bag studio.</p>
      <a href={escapeHref(kind, window.location.href)} className={styles.primary}>Open in {browser}</a>
      <button type="button" className={styles.quiet} onClick={() => void copy()}>Copy link</button>
      {blocked ? <input className={styles.address} readOnly aria-label="Address of this page" value={window.location.href} onFocus={(event) => event.target.select()} /> : null}
      <p role="status">{copied || (kind === "ios" ? "If nothing happens, tap the ••• or the compass in this window, then choose Open in browser." : "If nothing happens, tap the ⋮ at the top of this window, then choose Open in Chrome.")}</p>
      <button type="button" className={styles.textButton} onClick={onAnyway}>Try here anyway</button>
    </Welcome>
  );
}

function Welcome({ title, message, children }: { title: string; message?: string; children: React.ReactNode }) {
  return (
    <main className={styles.welcomeGate}>
      <div>
        <h1>{title}</h1>
        {children}
        {message ? <p className={styles.gateError} role="alert">{message}</p> : null}
      </div>
      <span aria-hidden="true"><Image src="/app/bag-studio/patchwork.webp" alt="" width={560} height={560} unoptimized priority /></span>
    </main>
  );
}

type Standing = { kind: "checking" } | { kind: "in"; access: Access } | { kind: "denied"; message: string } | { kind: "expired" } | { kind: "unreachable" };

function Account({ user, member }: { user: User; member: boolean }) {
  const owner = user.uid;
  const client = useMemo(() => createBagClient(() => user.getIdToken()), [user]);
  // A device let in before opens at once, online or not. The first sync checks again.
  const [standing, setStanding] = useState<Standing>(() => {
    const access = readAccess(owner);
    return access ? { kind: "in", access } : { kind: "checking" };
  });
  const checking = standing.kind === "checking";

  useEffect(() => {
    if (!checking) return;
    let live = true;
    client.feed(readMeta(owner).seq).then(
      (feed) => {
        const access = { owner: feed.owner, admin: feed.admin };
        writeAccess(owner, access);
        if (live) setStanding({ kind: "in", access });
      },
      (error: unknown) => {
        if (!live) return;
        const code = error instanceof BagRequestError ? error.status : 0;
        setStanding(code === 403 ? { kind: "denied", message: (error as Error).message } : code === 401 ? { kind: "expired" } : { kind: "unreachable" });
      },
    );
    return () => { live = false; };
  }, [checking, client, owner]);

  const onAccess = useCallback((access: Access) => setStanding((old) =>
    old.kind === "in" && old.access.owner === access.owner && old.access.admin === access.admin ? old : { kind: "in", access }), []);
  const onDenied = useCallback((message: string, expired: boolean) => setStanding(expired ? { kind: "expired" } : { kind: "denied", message }), []);

  const leave = useCallback(async (forget: { photos: string[]; bags: string[] } | null) => {
    const auth = getBagAuth();
    if (auth) await signOut(auth);
    // The workspace has closed by now, so nothing writes these back.
    if (forget) window.setTimeout(() => clearDevice(owner, forget.photos, forget.bags), 300);
  }, [owner]);

  if (standing.kind === "checking") return <main className={styles.gate}><p role="status">Finding your bags…</p></main>;
  if (standing.kind === "unreachable") {
    return (
      <Welcome title="Bag studio">
        <p>The studio could not be reached. Check your connection and try again.</p>
        <button type="button" className={styles.primary} onClick={() => setStanding({ kind: "checking" })}>Try again</button>
      </Welcome>
    );
  }
  if (standing.kind === "expired") {
    return (
      <Welcome title="Welcome back">
        <p>Your sign-in has ended. Sign in again to pick up where you left off. Anything not yet sent is still on this device.</p>
        {member
          ? <button type="button" className={styles.primary} onClick={() => void leave(null)}>Continue</button>
          : <Link href="/app" className={styles.primary}>Sign in</Link>}
      </Welcome>
    );
  }
  if (standing.kind === "denied") {
    return (
      <Welcome title="Not invited yet">
        <p>{standing.message} You are signed in as <strong>{user.email}</strong>. Ask whoever sent you here to add that address.</p>
        <button type="button" className={styles.primary} onClick={() => setStanding({ kind: "checking" })}>Check again</button>
        {member ? <button type="button" className={styles.quiet} onClick={() => void leave(null)}>Use a different account</button> : <Link href="/" className={styles.quiet}>Back to monosyth.com</Link>}
      </Welcome>
    );
  }
  return (
    <BagWorkspace
      owner={owner}
      account={{ client, email: user.email ?? "", access: standing.access, signOut: member ? leave : null }}
      onAccess={onAccess} onDenied={onDenied}
    />
  );
}
