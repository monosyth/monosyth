import { createSavedBagId, type BagProgress, type SavedBagDesign } from "@/lib/sewing/bag-studio-storage";
import { MAX_BODY_BYTES, MAX_CHANGES, validId, type BagChange, type BagItem, type Feed, type PushResult } from "./model";

/**
 * Keeps this device's bags and the account's in step.
 *
 * The device's own storage always works first, online or not. `base` is the last version both sides
 * agreed on, so a change can be told apart from being out of date, and two changes can be merged.
 * Deletions are only ever sent when someone asked for one: a bag that is merely missing is restored.
 */
export type SyncMeta = {
  /** Where to read the feed from next. */
  seq: number;
  /** The furthest the account is known to have reached. Only a restored or emptied one is ever behind it. */
  top: number;
  bags: Record<string, { rev: number; base: SavedBagDesign | null }>;
  /** Asked to be deleted here, not yet confirmed by the account. */
  deleted: string[];
};

export const emptyMeta = (): SyncMeta => ({ seq: 0, top: 0, bags: {}, deleted: [] });

const key = (value: unknown): string =>
  Array.isArray(value) ? `[${value.map(key).join()}]`
    : value && typeof value === "object"
      ? `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, item]) => `${name}:${key(item)}`).join()}}`
      : JSON.stringify(value) ?? "";
export const same = (left: unknown, right: unknown) => key(left) === key(right);

const none: BagProgress = { cut: [], sewn: [] };
const design = (bag: SavedBagDesign) => ({ ...bag.snapshot, previewYaw: 0 });
/** Turning the model is remembered, but it is not a change worth sending or arguing over. */
const content = (bag: SavedBagDesign) => ({ name: bag.name, design: design(bag), progress: bag.progress ?? none });
export const sameBag = (left: SavedBagDesign, right: SavedBagDesign) => same(content(left), content(right));

/** What each side added or took away since `base`, applied together. */
function mergeList(base: string[], mine: string[], theirs: string[]) {
  const kept = theirs.filter((item) => mine.includes(item) || !base.includes(item));
  return [...kept, ...mine.filter((item) => !theirs.includes(item) && !base.includes(item))];
}

export type Merged = { bag: SavedBagDesign; copy: SavedBagDesign | null };

/**
 * Three-way merge. When both sides redesigned the same bag, theirs keeps the name and mine becomes
 * a separate copy, because neither is safe to throw away.
 */
export function mergeBag(base: SavedBagDesign | null, mine: SavedBagDesign, theirs: SavedBagDesign, newId: () => string): Merged {
  const pick = <T>(was: T | undefined, left: T, right: T) => (base && same(was, left) ? right : left);
  const progressOf = (bag: SavedBagDesign | null) => bag?.progress ?? none;
  const progress = {
    cut: mergeList(progressOf(base).cut, progressOf(mine).cut, progressOf(theirs).cut),
    sewn: mergeList(progressOf(base).sewn, progressOf(mine).sewn, progressOf(theirs).sewn),
  };
  const mineChanged = !base || !same(design(base), design(mine));
  const theirsChanged = !base || !same(design(base), design(theirs));
  const clash = mineChanged && theirsChanged && !same(design(mine), design(theirs));
  const snapshot = mineChanged && !theirsChanged ? mine.snapshot : theirs.snapshot;
  const updatedAt = mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt;
  return {
    bag: { ...theirs, name: clash ? theirs.name : pick(base?.name, mine.name, theirs.name), snapshot: { ...snapshot, previewYaw: mine.snapshot.previewYaw }, progress, updatedAt },
    copy: clash ? { ...mine, id: newId(), name: `${mine.name.slice(0, 60)} (other version)` } : null,
  };
}

type Local = { bags: SavedBagDesign[]; meta: SyncMeta };

/** Takes one incoming item into the device's copy. Returns whether the visible bags changed. */
export function receive({ bags, meta }: Local, item: BagItem, newId: () => string = createSavedBagId): Local & { changed: boolean; copy?: string } {
  const known = meta.bags[item.id];
  const mine = bags.find((bag) => bag.id === item.id);
  const next: SyncMeta = { ...meta, bags: { ...meta.bags }, deleted: meta.deleted };
  const put = (bag: SavedBagDesign) => (mine ? bags.map((old) => (old.id === bag.id ? bag : old)) : [bag, ...bags]);
  if (known && item.rev !== 0 && known.rev >= item.rev) return { bags, meta, changed: false };

  if (!item.bag) {
    next.deleted = meta.deleted.filter((id) => id !== item.id);
    if (mine && (!known?.base || !sameBag(known.base, mine))) {
      // Deleted there, changed here: the work wins, and goes back up as new.
      next.bags[item.id] = { rev: item.rev, base: null };
      return { bags, meta: next, changed: false };
    }
    delete next.bags[item.id];
    return { bags: bags.filter((bag) => bag.id !== item.id), meta: next, changed: Boolean(mine) };
  }

  next.bags[item.id] = { rev: item.rev, base: item.bag };
  next.deleted = meta.deleted.filter((id) => id !== item.id);
  if (!mine) {
    // Deleted here, but changed there since: bring it back.
    return { bags: put(item.bag), meta: next, changed: true };
  }
  if (sameBag(mine, item.bag)) return { bags, meta: next, changed: false };
  if (known?.base && sameBag(known.base, mine)) {
    return { bags: put({ ...item.bag, snapshot: { ...item.bag.snapshot, previewYaw: mine.snapshot.previewYaw } }), meta: next, changed: true };
  }
  const { bag, copy } = mergeBag(known?.base ?? null, mine, item.bag, newId);
  return { bags: copy ? [copy, ...put(bag)] : put(bag), meta: next, changed: true, ...(copy ? { copy: copy.name } : {}) };
}

/** Bags that were in step and have gone missing without being deleted, such as after damaged storage. */
export function restoreMissing({ bags, meta }: Local): SavedBagDesign[] {
  const here = new Set(bags.map((bag) => bag.id));
  return Object.entries(meta.bags).flatMap(([id, { base }]) => (base && !here.has(id) && !meta.deleted.includes(id) ? [base] : []));
}

export function outgoing({ bags, meta }: Local): BagChange[] {
  const changes: BagChange[] = bags.filter((bag) => validId(bag.id)).flatMap((bag) => {
    const known = meta.bags[bag.id];
    return known?.base && sameBag(known.base, bag) ? [] : [{ id: bag.id, baseRev: known?.rev ?? 0, bag }];
  });
  for (const id of meta.deleted) {
    if (validId(id) && !bags.some((bag) => bag.id === id)) changes.push({ id, baseRev: meta.bags[id]?.rev ?? 0, bag: null });
  }
  return changes;
}

/** As many changes as fit in one request. At least one, so nothing is ever stuck behind a large one. */
export function batch(changes: BagChange[]): BagChange[] {
  let bytes = 0;
  return changes.slice(0, MAX_CHANGES).filter((change, index) => {
    bytes += new TextEncoder().encode(JSON.stringify(change)).length + 1;
    return index === 0 || bytes < MAX_BODY_BYTES * 0.6;
  });
}

/** Marks what the account accepted. A bag edited again meanwhile still differs from `base`, so it is sent next time. */
export function accepted(meta: SyncMeta, sent: BagChange[], applied: PushResult["applied"]): SyncMeta {
  const next: SyncMeta = { ...meta, bags: { ...meta.bags }, deleted: [...meta.deleted] };
  for (const { id, rev } of applied) {
    const change = sent.find((item) => item.id === id);
    // Sent as a living bag, so an older request to delete it no longer stands.
    if (change?.bag) { next.bags[id] = { rev, base: change.bag }; next.deleted = next.deleted.filter((item) => item !== id); }
    else if (change) {
      delete next.bags[id];
      next.deleted = next.deleted.filter((item) => item !== id);
    }
  }
  return next;
}

export type SyncDevice = {
  /** Writes anything still held in memory, then reads what this device has. Never awaits. */
  load: () => Local;
  /** Saves both, or neither. False when the device is out of room. */
  store: (local: Local, bagsChanged: boolean) => boolean;
};
export type SyncAccount = {
  feed: (after: number) => Promise<Feed>;
  push: (changes: BagChange[]) => Promise<PushResult>;
};
export type SyncOutcome = { synced: boolean; thumbs: string[]; full: boolean; received: string[]; copies: string[] };

/**
 * One exchange. Everything between a network reply and saving it happens without a pause, against
 * a fresh read, so edits made while waiting are never overwritten.
 */
export async function syncOnce(device: SyncDevice, account: SyncAccount): Promise<SyncOutcome> {
  const outcome: SyncOutcome = { synced: false, thumbs: [], full: false, received: [], copies: [] };

  const take = (items: BagItem[], seq: number | null) => {
    let local = device.load(), changed = false;
    // The account has gone back in time, as after a restored backup. Agree on everything afresh, losing nothing.
    if (seq !== null && seq < local.meta.top) local = { ...local, meta: { ...emptyMeta(), deleted: local.meta.deleted } };
    for (const item of items) {
      const result = receive(local, item);
      local = { bags: result.bags, meta: result.meta };
      if (result.copy) outcome.copies.push(result.copy);
      if (result.changed) { changed = true; outcome.received.push(item.id); }
    }
    const missing = seq === null ? [] : restoreMissing(local);
    if (missing.length) { local = { ...local, bags: [...local.bags, ...missing] }; changed = true; }
    if (seq !== null) local = { ...local, meta: { ...local.meta, seq: Math.max(local.meta.seq, seq), top: Math.max(local.meta.top, seq) } };
    return device.store(local, changed);
  };

  const feed = await account.feed(device.load().meta.seq);
  outcome.thumbs = feed.thumbs;
  if (!take(feed.bags, feed.seq)) return outcome;

  const refused = new Set<string>();
  for (let round = 0; round < 16; round += 1) {
    const local = device.load();
    const changes = batch(outgoing(local).filter((change) => !refused.has(change.id)));
    if (!changes.length) { outcome.synced = !refused.size; outcome.full = refused.size > 0; return outcome; }
    // The sequence is not advanced here: another device's changes may sit between ours, and the next feed brings them.
    const result = await account.push(changes);
    result.full.forEach((id) => refused.add(id));
    const now = device.load();
    if (!device.store({ ...now, meta: { ...accepted(now.meta, changes, result.applied), top: Math.max(now.meta.top, result.seq) } }, false)) return outcome;
    if (result.conflicts.length && !take(result.conflicts, null)) return outcome;
  }
  return outcome;
}
