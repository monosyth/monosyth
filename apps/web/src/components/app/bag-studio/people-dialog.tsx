"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { BagClient } from "@/lib/bags/client";
import type { Person } from "@/lib/bags/people";
import styles from "./studio.module.css";

const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** Who can sign in. Only the owner ever sees this. */
export function People({ client, onNotice }: { client: BagClient; onNotice: (text: string) => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    client.people().then((list) => { if (live) setPeople(list); }, (reason: Error) => { if (live) setError(reason.message); });
    return () => { live = false; };
  }, [client]);

  async function change(action: "add" | "remove", address: string) {
    setBusy(true);
    setError("");
    try {
      setPeople(await client.changePeople(action, address));
      if (action === "add") { setEmail(""); onNotice("Invited. Now send them the link."); }
      setRemoving("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }
  const add = (event: FormEvent) => { event.preventDefault(); if (email.trim()) void change("add", email); };
  async function copyLink() {
    try { await navigator.clipboard.writeText(`${window.location.origin}/bag-studio`); onNotice("Link copied"); } catch { onNotice("Copying was blocked by the browser"); }
  }

  return (
    <div className={styles.people}>
      <p className={styles.lead}>Anyone here can sign in with Google and use the bag studio. Their bags are separate from yours, and the rest of your studio stays closed to them.</p>
      <form onSubmit={add}>
        <input type="email" aria-label="Gmail address" placeholder="Their Gmail address" value={email} maxLength={200} autoComplete="off" onChange={(event) => setEmail(event.target.value)} />
        <button type="submit" className={styles.primary} disabled={busy || !email.trim()}>Invite</button>
      </form>
      {error ? <p className={styles.gateError} role="alert">{error}</p> : null}
      {people === null && !error ? <p className={styles.lead}>Loading…</p> : null}
      {people?.length ? (
        <ul>
          {people.map((person) => (
            <li key={person.email}>
              <span><strong>{person.email}</strong><small>{person.joinedAt ? `Joined ${when.format(new Date(person.joinedAt))}` : "Has not signed in yet"}</small></span>
              {removing === person.email
                ? <><button type="button" className={styles.textButton} disabled={busy} onClick={() => void change("remove", person.email)}>Remove</button><button type="button" className={styles.textButton} onClick={() => setRemoving("")}>Keep</button></>
                : <button type="button" className={styles.textButton} aria-label={`Remove ${person.email}`} onClick={() => setRemoving(person.email)}>Remove</button>}
            </li>
          ))}
        </ul>
      ) : people ? <p className={styles.lead}>No one is invited yet.</p> : null}
      <div className={styles.peopleLink}>
        <span>monosyth.com/bag-studio</span>
        <button type="button" className={styles.quiet} onClick={() => void copyLink()}>Copy link</button>
      </div>
      <p className={styles.fine}>Inviting does not send an email. Removing someone stops their access right away and keeps their bags in case you invite them again.</p>
    </div>
  );
}
