"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BagRequestError, type BagClient } from "@/lib/bags/client";
import { SYNCED_EVENT, readImageMeta, readMeta, storeSynced, writeAccess, writeImageMeta, type Access } from "@/lib/bags/local";
import { validId } from "@/lib/bags/model";
import { outgoing, syncOnce, type SyncDevice } from "@/lib/bags/sync";
import { readBagStudioState, type SavedBagDesign } from "@/lib/sewing/bag-studio-storage";
import { defaultStudioSnapshot } from "./constants";
import { THUMBNAIL_EVENT, readPhoto, readThumbnail, saveThumbnail, storePhoto } from "./local-images";

/** waiting: something here has not reached the account yet. offline: it could not, and will be tried again. */
export type SyncState = "waiting" | "synced" | "offline" | "full" | "device-full" | "denied";

const IDLE_MS = 30_000;
const AFTER_EDIT_MS = 1_500;
const MAX_BACKOFF_MS = 300_000;

export const photosUsed = (bags: SavedBagDesign[]) => [...new Set(bags.flatMap(({ snapshot: { fabrics } }) =>
  fabrics ? [fabrics.outer, fabrics.lining, fabrics.contrast].flatMap((look) => (look.print === "photo" && look.photoId ? [look.photoId] : [])) : []))];

function fingerprint(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

/** One tab of one browser talks to the account at a time. */
function alone<T>(owner: string, run: () => Promise<T>): Promise<T> {
  return "locks" in navigator ? navigator.locks.request(`bag-studio-sync:${owner}`, run) as Promise<T> : run();
}

const bagsHere = (owner: string) => readBagStudioState(defaultStudioSnapshot, owner).savedBags;

async function syncImages(owner: string, client: BagClient, arrived: string[], tried: Set<string>, sent: Set<string>) {
  const here = () => new Set(bagsHere(owner).map((bag) => bag.id));
  // Pictures first from the account, then to it. A failed one is left for the next visit and never blocks the rest.
  for (const id of here()) {
    const wanted = arrived.includes(id) && !sent.delete(id);
    if (!wanted && (readThumbnail(owner, id) || tried.has(`thumb:${id}`))) continue;
    tried.add(`thumb:${id}`);
    const data = await client.image("thumb", id);
    if (!data || !here().has(id)) continue;
    const meta = readImageMeta(owner);
    writeImageMeta(owner, { ...meta, thumbs: { ...meta.thumbs, [id]: fingerprint(data) } });
    saveThumbnail(owner, id, data);
  }
  for (const id of here()) {
    const data = readThumbnail(owner, id);
    if (!data || !readMeta(owner).bags[id]?.base || readImageMeta(owner).thumbs[id] === fingerprint(data)) continue;
    sent.add(id);
    await client.saveImage("thumb", id, data);
    const meta = readImageMeta(owner);
    writeImageMeta(owner, { ...meta, thumbs: { ...meta.thumbs, [id]: fingerprint(data) } });
  }
  for (const id of photosUsed(bagsHere(owner)).filter(validId)) {
    if (tried.has(`photo:${id}`)) continue;
    const data = readPhoto(id);
    if (data && readImageMeta(owner).photos.includes(id)) continue;
    tried.add(`photo:${id}`);
    if (data) {
      await client.saveImage("photo", id, data).catch((error: unknown) => {
        // No room for it will not change by asking again; anything else might.
        if (!(error instanceof BagRequestError && error.status === 409)) tried.delete(`photo:${id}`);
        throw error;
      });
    } else {
      const fetched = await client.image("photo", id);
      if (!fetched || !storePhoto(id, fetched)) continue;
    }
    const meta = readImageMeta(owner);
    writeImageMeta(owner, { ...meta, photos: [...new Set([...meta.photos, id])] });
  }
}

export function useSync({ owner, client, flush, version, onAccess, onDenied, onCopy }: {
  owner: string;
  client: BagClient;
  /** Writes this tab's unsaved edits to the device. False when there is no room. */
  flush: () => boolean;
  /** Changes whenever this tab has something new to send. */
  version: unknown;
  onAccess: (access: Access) => void;
  onDenied: (message: string, expired: boolean) => void;
  /** Both devices redesigned a bag, so this one's version was kept under another name. */
  onCopy: (name: string) => void;
}) {
  const [state, setState] = useState<SyncState>("waiting");
  const tried = useRef(new Set<string>());
  const sent = useRef(new Set<string>());
  const failures = useRef(0);
  const nextTry = useRef(0);
  const live = useRef(true);
  const callbacks = useRef({ flush, onAccess, onDenied, onCopy });
  useEffect(() => { callbacks.current = { flush, onAccess, onDenied, onCopy }; }, [flush, onAccess, onDenied, onCopy]);

  const clean = useCallback(() => outgoing({ bags: bagsHere(owner), meta: readMeta(owner) }).length === 0, [owner]);

  /** Photos on this device that the account does not have yet. */
  const photosSafe = useCallback(() => {
    const { photos } = readImageMeta(owner);
    return photosUsed(bagsHere(owner)).every((id) => photos.includes(id) || !readPhoto(id));
  }, [owner]);

  /** True when everything on this device, photos included, is in the account. */
  const run = useCallback(async (): Promise<boolean> => {
    let deviceFull = false;
    const device: SyncDevice = {
      load: () => {
        // Signing out may have cleared this device while a reply was on its way.
        if (!live.current) throw new Error("This studio has closed.");
        if (!callbacks.current.flush()) { deviceFull = true; throw new Error("This device is out of room."); }
        return { bags: bagsHere(owner), meta: readMeta(owner) };
      },
      store: (local, changed) => { const saved = storeSynced(owner, local.bags, local.meta, changed); deviceFull ||= !saved; return saved; },
    };
    try {
      return await alone(owner, async () => {
        const outcome = await syncOnce(device, {
          feed: async (after) => {
            const feed = await client.feed(after);
            const access = { owner: feed.owner, admin: feed.admin };
            writeAccess(owner, access);
            if (live.current) callbacks.current.onAccess(access);
            return feed;
          },
          push: client.push,
        });
        if (outcome.copies.length && live.current) callbacks.current.onCopy(outcome.copies[0]);
        failures.current = 0;
        nextTry.current = 0;
        // Pictures are a nicety: the bags are already safe, so trouble here is not reported.
        await syncImages(owner, client, outcome.thumbs, tried.current, sent.current).catch(() => undefined);
        const done = outcome.synced && clean();
        if (live.current) setState(deviceFull ? "device-full" : outcome.full ? "full" : done ? "synced" : "waiting");
        return done && photosSafe();
      });
    } catch (error) {
      failures.current += 1;
      nextTry.current = Date.now() + Math.min(MAX_BACKOFF_MS, 4_000 * 2 ** failures.current);
      if (!live.current) return false;
      if (error instanceof BagRequestError && (error.status === 403 || error.status === 401)) {
        writeAccess(owner, null);
        setState("denied");
        callbacks.current.onDenied(error.message, error.status === 401);
      } else setState(deviceFull ? "device-full" : "offline");
      return false;
    }
  }, [clean, client, owner, photosSafe]);

  useEffect(() => {
    live.current = true;
    const now = () => { nextTry.current = 0; void run(); };
    const visible = () => { if (document.visibilityState === "visible") now(); };
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() >= nextTry.current) void run();
    }, IDLE_MS);
    now();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", now);
    return () => {
      live.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", now);
    };
  }, [run]);

  // After an edit, wait for a pause before sending it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const timer = window.setTimeout(() => { if (Date.now() >= nextTry.current) void run(); }, AFTER_EDIT_MS);
    return () => window.clearTimeout(timer);
  }, [run, version]);

  useEffect(() => {
    // A new picture was taken of a bag: let it ride along with a quiet exchange.
    let timer = 0;
    const later = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { if (Date.now() >= nextTry.current) void run(); }, 4_000); };
    const fresh = (event: Event) => {
      const id = (event as CustomEvent<string>).detail, data = readThumbnail(owner, id);
      if (data && readImageMeta(owner).thumbs[id] !== fingerprint(data)) later();
    };
    window.addEventListener(THUMBNAIL_EVENT, fresh);
    return () => { window.clearTimeout(timer); window.removeEventListener(THUMBNAIL_EVENT, fresh); };
  }, [owner, run]);

  return { state, run };
}

export { SYNCED_EVENT };
