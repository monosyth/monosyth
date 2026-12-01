"use client";

import { useState } from "react";

import type { EditableUserProfile } from "@/lib/firebase/profiles";
import { useAuth } from "@/components/auth/auth-provider";
import styles from "@/components/app/studio-home.module.css";

type FormState = { bio: string; handle: string; linksText: string; theme: EditableUserProfile["theme"] };

function toFormState(profile: EditableUserProfile | null, fallbackHandle: string): FormState {
  return {
    bio: profile?.bio ?? "",
    handle: profile?.handle ?? fallbackHandle,
    linksText: profile?.links.join("\n") ?? "",
    // No longer shown, but kept so saving never changes the stored preference.
    theme: profile?.theme ?? "ember",
  };
}

export function ProfileEditor() {
  const { profile, profileError, profileSaveState, profileSaveMessage, saveProfile, user } = useAuth();
  const [form, setForm] = useState<FormState>(() =>
    toFormState(profile, user?.email?.split("@")[0] ?? user?.displayName ?? "monosyth"),
  );
  const set = (change: Partial<FormState>) => setForm((current) => ({ ...current, ...change }));

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveProfile({ bio: form.bio, handle: form.handle, links: form.linksText.split("\n"), theme: form.theme });
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <label>
        <span>Notes</span>
        <textarea value={form.bio} rows={4} onChange={(event) => set({ bio: event.target.value })} />
      </label>
      <label>
        <span>Links <small>one per line, up to 8</small></span>
        <textarea value={form.linksText} rows={4} placeholder={"https://monosyth.com"} onChange={(event) => set({ linksText: event.target.value })} />
      </label>
      <label>
        <span>Short name</span>
        <input value={form.handle} onChange={(event) => set({ handle: event.target.value })} />
      </label>
      <div className={styles.formActions}>
        <button type="submit" className={styles.primary} disabled={profileSaveState === "saving"}>
          {profileSaveState === "saving" ? "Saving…" : "Save"}
        </button>
        <p role="status">{profileSaveMessage}</p>
      </div>
      {profileError ? <p className={styles.error} role="alert">{profileError}</p> : null}
    </form>
  );
}
