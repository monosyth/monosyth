"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BAG_STUDIO_SCHEMA_VERSION, MAX_SAVED_BAGS, MAX_STORED_BAGS, bagStudioStorageKey, createSavedBagId, decodeBagStudioShare,
  readBagStudioState, writeBagStudioState,
  type BagProgress, type BagStudioSnapshot, type BagStudioStoredState, type SavedBagDesign,
} from "@/lib/sewing/bag-studio-storage";
import { defaultStudioSnapshot } from "./constants";
import { SYNCED_EVENT, markDeleted } from "@/lib/bags/local";
import { deleteThumbnail } from "./local-images";

const HISTORY_LIMIT = 100;
const COALESCE_MS = 900;
const noProgress: BagProgress = { cut: [], sewn: [] };

type Current = {
  id: string | null;
  name: string;
  snapshot: BagStudioSnapshot;
  progress: BagProgress;
  updatedAt: string;
};

type StudioState = {
  /** The open bag, or nothing while the starting gallery is showing. */
  current: Current | null;
  bags: SavedBagDesign[];
  past: BagStudioSnapshot[];
  future: BagStudioSnapshot[];
};

export type SaveStatus = "saving" | "saved" | "full" | "error";

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, 80);

function freshName(base: string, bags: SavedBagDesign[]) {
  const taken = new Set(bags.map((bag) => bag.name.toLocaleLowerCase()));
  if (!taken.has(base.toLocaleLowerCase())) return base;
  let count = 2;
  while (taken.has(`${base} ${count}`.toLocaleLowerCase())) count += 1;
  return `${base} ${count}`;
}

function asSaved(current: Current, createdAt: string): SavedBagDesign {
  return {
    id: current.id ?? "", name: cleanName(current.name) || "Untitled bag", createdAt,
    updatedAt: current.updatedAt, snapshot: current.snapshot, progress: current.progress,
  };
}

/** Folds the open bag back into the shelf. */
function shelve(state: StudioState): SavedBagDesign[] {
  const { current, bags } = state;
  if (!current?.id) return bags;
  const existing = bags.find((bag) => bag.id === current.id);
  const saved = asSaved(current, existing?.createdAt ?? current.updatedAt);
  return existing ? bags.map((bag) => (bag.id === saved.id ? saved : bag)) : [saved, ...bags];
}

function opened(bags: SavedBagDesign[], name: string, snapshot: BagStudioSnapshot, progress = noProgress): StudioState {
  const id = bags.length < MAX_SAVED_BAGS ? createSavedBagId() : null;
  const state: StudioState = {
    current: { id, name, snapshot, progress, updatedAt: new Date().toISOString() },
    bags, past: [], future: [],
  };
  return { ...state, bags: shelve(state) };
}

function initialState(ownerId: string, hash: string): StudioState {
  const stored = readBagStudioState(defaultStudioSnapshot, ownerId);
  const shared = hash.startsWith("#bag=") ? decodeBagStudioShare(hash.slice(5), defaultStudioSnapshot) : null;
  const { workingCopy } = stored;
  const empty: StudioState = { current: null, bags: stored.savedBags, past: [], future: [] };
  const active = stored.savedBags.find((bag) => bag.id === workingCopy.activeSavedBagId);

  let restored = empty;
  if (active && (workingCopy.autosave || (same(active.snapshot, workingCopy.snapshot) && [active.name, ""].includes(workingCopy.name.trim())))) {
    restored = {
      ...empty,
      current: { id: active.id, name: active.name, snapshot: active.snapshot, progress: active.progress ?? noProgress, updatedAt: active.updatedAt },
    };
  } else if (workingCopy.autosave) {
    // A bag that had no room on the full shelf is kept here until there is.
    if (workingCopy.name.trim()) restored = opened(stored.savedBags, workingCopy.name, workingCopy.snapshot, workingCopy.progress);
  } else if (active || !isUntouchedLegacy(workingCopy.snapshot, workingCopy.name)) {
    // From before bags saved themselves: keep unsaved changes as their own bag, never over the original.
    const typed = workingCopy.name.trim();
    const name = active && (!typed || typed === active.name) ? `${active.name} (changes)` : typed || "My bag";
    restored = opened(stored.savedBags, freshName(name, stored.savedBags), workingCopy.snapshot);
  }
  const wanted = hash.startsWith("#open=") ? hash.slice(6) : "";
  const bag = stored.savedBags.find((item) => item.id === wanted);
  if (bag && bag.id !== restored.current?.id) {
    return {
      bags: shelve(restored), past: [], future: [],
      current: { id: bag.id, name: bag.name, snapshot: bag.snapshot, progress: bag.progress ?? noProgress, updatedAt: bag.updatedAt },
    };
  }
  if (shared) return opened(shelve(restored), freshName(cleanName(shared.name) || "Shared bag", restored.bags), shared.snapshot);
  return restored;
}

function isUntouchedLegacy(snapshot: BagStudioSnapshot, name: string) {
  if (name.trim()) return false;
  const plain = (value: BagStudioSnapshot) => ({ ...value, previewYaw: 0, basis: "", handlesEnabled: "", fabrics: "" });
  return same(plain(snapshot), plain(defaultStudioSnapshot));
}

export function useStudio(ownerId: string) {
  const [state, setRendered] = useState<StudioState>(() => initialState(ownerId, typeof window === "undefined" ? "" : window.location.hash));
  const [status, setStatus] = useState<SaveStatus>("saved");
  const coalesce = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  // The newest state, ahead of rendering, so a sync never reads a bag without its latest edit.
  const latest = useRef(state);
  const setState = useCallback((update: (old: StudioState) => StudioState) => {
    const next = update(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setRendered(next);
  }, []);
  // What this tab has changed since its last write. Everything else on the shelf belongs to storage,
  // so another tab's newer copy or deletion is never overwritten from here.
  const pending = useRef({ any: true, bags: new Set<string>(), removed: new Set<string>() });
  // Ids seen in storage. One that vanishes from there was deleted in another tab.
  const known = useRef(new Set<string>());
  // Counts changes worth sending to the account.
  const [version, setVersion] = useState(0);
  const touched = useCallback((id: string | null | undefined) => {
    pending.current.any = true;
    if (id) { pending.current.bags.add(id); setVersion((value) => value + 1); }
  }, []);

  useEffect(() => {
    if (/^#(bag|open)=/.test(window.location.hash)) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  const persist = useCallback((value: StudioState) => {
    const { any, bags: changed, removed } = pending.current;
    const mine = shelve(value);
    const stored = readBagStudioState(defaultStudioSnapshot, ownerId).savedBags;
    // Bags made in this tab, plus the first write of a migrated or shared one.
    const fresh = mine.filter((bag) => !stored.some((item) => item.id === bag.id) && (changed.has(bag.id) || (bag.id === value.current?.id && !known.current.has(bag.id))));
    if (!any && !fresh.length) return true;
    const kept = stored
      .filter((bag) => !removed.has(bag.id))
      .map((bag) => (changed.has(bag.id) ? mine.find((item) => item.id === bag.id) ?? bag : bag));
    const next: BagStudioStoredState = {
      schemaVersion: BAG_STUDIO_SCHEMA_VERSION,
      workingCopy: {
        name: value.current ? value.current.name.trim() || "Untitled bag" : "",
        activeSavedBagId: value.current?.id ?? null,
        activeTab: "studio",
        snapshot: value.current?.snapshot ?? defaultStudioSnapshot,
        autosave: true,
        progress: value.current?.progress ?? noProgress,
      },
      savedBags: [...fresh, ...kept].slice(0, MAX_STORED_BAGS),
    };
    const written = writeBagStudioState(next, ownerId);
    if (written) {
      for (const bag of next.savedBags) known.current.add(bag.id);
      pending.current = { any: false, bags: new Set(), removed: new Set() };
    }
    return written;
  }, [ownerId]);
  useEffect(() => {
    for (const bag of readBagStudioState(defaultStudioSnapshot, ownerId).savedBags) known.current.add(bag.id);
  }, [ownerId]);

  const flush = useCallback(() => persist(latest.current), [persist]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const written = persist(state);
      setStatus(!written ? "error" : state.current && !state.current.id ? "full" : "saved");
    }, 250);
    return () => window.clearTimeout(timer);
  }, [persist, state]);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [flush]);

  // Another tab or another device saved. Follow it, unless this tab has its own newer change to the same bag.
  useEffect(() => {
    const merge = () => {
      const incoming = readBagStudioState(defaultStudioSnapshot, ownerId).savedBags
        .filter((bag) => !pending.current.removed.has(bag.id));
      const arrived = new Set(incoming.map((bag) => bag.id));
      const seen = new Set(known.current);
      for (const id of arrived) known.current.add(id);
      setState((old) => {
        const { bags: changed } = pending.current;
        // Changed here and gone there: the work wins over the deletion, and goes back on the shelf.
        const unsaved = old.bags.filter((bag) => changed.has(bag.id) && !arrived.has(bag.id));
        const bags = [...unsaved, ...incoming.map((bag) => (changed.has(bag.id) ? old.bags.find((item) => item.id === bag.id) ?? bag : bag))];
        const id = old.current?.id;
        if (!old.current || !id || changed.has(id)) return { ...old, bags };
        const theirs = incoming.find((bag) => bag.id === id);
        if (!theirs) return seen.has(id) ? { current: null, bags, past: [], future: [] } : { ...old, bags };
        if (same(theirs.snapshot, old.current.snapshot)) {
          return { ...old, bags, current: { ...old.current, name: theirs.name, progress: theirs.progress ?? noProgress, updatedAt: theirs.updatedAt } };
        }
        return {
          bags, future: [], past: [...old.past.slice(1 - HISTORY_LIMIT), old.current.snapshot],
          current: { ...old.current, name: theirs.name, snapshot: theirs.snapshot, progress: theirs.progress ?? noProgress, updatedAt: theirs.updatedAt },
        };
      });
    };
    const otherTab = (event: StorageEvent) => { if (event.key === bagStudioStorageKey(ownerId) && event.newValue) merge(); };
    window.addEventListener("storage", otherTab);
    window.addEventListener(SYNCED_EVENT, merge);
    return () => {
      window.removeEventListener("storage", otherTab);
      window.removeEventListener(SYNCED_EVENT, merge);
    };
  }, [ownerId, setState]);

  /** One change. Quick repeats with the same key become one undo step; a whole drag always does. */
  const edit = useCallback((change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key = "") => {
    const now = Date.now();
    const joined = key !== "" && coalesce.current.key === key && (key.startsWith("drag-") || now - coalesce.current.at < COALESCE_MS);
    coalesce.current = { key, at: now };
    setStatus("saving");
    setState((old) => {
      if (!old.current) return old;
      const snapshot = change(old.current.snapshot);
      if (snapshot === old.current.snapshot || same(snapshot, old.current.snapshot)) return { ...old };
      touched(old.current.id);
      return {
        ...old,
        current: { ...old.current, snapshot, updatedAt: new Date(now).toISOString() },
        past: joined && old.past.length ? old.past : [...old.past.slice(1 - HISTORY_LIMIT), old.current.snapshot],
        future: [],
      };
    });
  }, [setState, touched]);

  /** A change that should not become an undo step, such as turning the model. */
  const tweak = useCallback((change: Partial<BagStudioSnapshot>) => {
    setState((old) => {
      if (!old.current) return old;
      touched(old.current.id);
      return { ...old, current: { ...old.current, snapshot: { ...old.current.snapshot, ...change } } };
    });
  }, [setState, touched]);

  const step = useCallback((direction: "undo" | "redo") => {
    coalesce.current = { key: "", at: 0 };
    setState((old) => {
      const from = direction === "undo" ? old.past : old.future;
      if (!old.current || !from.length) return old;
      touched(old.current.id);
      const snapshot = direction === "undo" ? from[from.length - 1] : from[0];
      const now = { ...snapshot, previewYaw: old.current.snapshot.previewYaw };
      return {
        ...old,
        current: { ...old.current, snapshot: now, updatedAt: new Date().toISOString() },
        past: direction === "undo" ? old.past.slice(0, -1) : [...old.past, old.current.snapshot],
        future: direction === "undo" ? [old.current.snapshot, ...old.future] : old.future.slice(1),
      };
    });
  }, [setState, touched]);

  const actions = useMemo(() => {
    /** Opens a new bag with room on the shelf. Callers check `full` first; this keeps it true. */
    const begin = (old: StudioState, name: string, snapshot: BagStudioSnapshot) => {
      const bags = shelve(old);
      if (bags.length >= MAX_SAVED_BAGS) return old;
      const next = opened(bags, freshName(name, bags), snapshot);
      touched(next.current?.id);
      return next;
    };
    const change = (update: (current: Current) => Current) => setState((old) => {
      if (!old.current) return old;
      touched(old.current.id);
      return { ...old, current: update(old.current) };
    });
    return {
      edit,
      tweak,
      undo: () => step("undo"),
      redo: () => step("redo"),
      rename: (name: string) => change((current) => ({ ...current, name: name.slice(0, 80), updatedAt: new Date().toISOString() })),
      toggleProgress: (list: keyof BagProgress, id: string, on?: boolean) => change((current) => {
        const items = current.progress[list];
        const rest = items.filter((item) => item !== id);
        return { ...current, progress: { ...current.progress, [list]: on ?? !items.includes(id) ? [...rest, id] : rest } };
      }),
      clearProgress: (list: keyof BagProgress) => change((current) => ({ ...current, progress: { ...current.progress, [list]: [] } })),
      start: (name: string, snapshot: BagStudioSnapshot) => {
        persist(latest.current);
        coalesce.current = { key: "", at: 0 };
        setState((old) => begin(old, name, snapshot));
      },
      open: (id: string) => {
        persist(latest.current);
        coalesce.current = { key: "", at: 0 };
        touched(null);
        setState((old) => {
          const bags = shelve(old);
          const bag = bags.find((item) => item.id === id);
          return bag
            ? { bags, past: [], future: [], current: { id: bag.id, name: bag.name, snapshot: bag.snapshot, progress: bag.progress ?? noProgress, updatedAt: bag.updatedAt } }
            : old;
        });
      },
      duplicate: (id: string) => setState((old) => {
        const bag = shelve(old).find((item) => item.id === id);
        return bag ? begin(old, `${bag.name} copy`, bag.snapshot) : old;
      }),
      remove: (id: string) => {
        pending.current.any = true;
        pending.current.removed.add(id);
        deleteThumbnail(ownerId, id);
        markDeleted(ownerId, id);
        setVersion((value) => value + 1);
        setState((old) => {
          const bags = shelve(old).filter((bag) => bag.id !== id);
          if (old.current?.id === id) return { current: null, bags, past: [], future: [] };
          // Room has opened up for a bag that could not be shelved before.
          if (old.current && !old.current.id) {
            const current = { ...old.current, id: createSavedBagId() };
            touched(current.id);
            return { ...old, current, bags: shelve({ ...old, current, bags }) };
          }
          return { ...old, bags };
        });
      },
      close: () => {
        persist(latest.current);
        touched(null);
        setState((old) => ({ current: null, bags: shelve(old), past: [], future: [] }));
      },
    };
  }, [edit, ownerId, persist, setState, step, touched, tweak]);

  const bags = useMemo(() => [...shelve(state)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [state]);

  return {
    current: state.current,
    bags,
    status,
    full: bags.length >= MAX_SAVED_BAGS,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    flush,
    version,
    ...actions,
  };
}

export type Studio = ReturnType<typeof useStudio>;
