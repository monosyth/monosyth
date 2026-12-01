import { defaultStudioSnapshot } from "@/components/app/bag-studio/constants";
import {
  BAG_STUDIO_SCHEMA_VERSION, bagStudioStorageKey, readBagStudioState, writeBagStudioState, type SavedBagDesign,
} from "@/lib/sewing/bag-studio-storage";
import { validId } from "./model";
import { emptyMeta, type SyncMeta } from "./sync";

/** Fired in the tab that synced. Other tabs hear the browser's own storage event. */
export const SYNCED_EVENT = "bag-studio-synced";
const metaKey = (owner: string) => `monosyth:bag-studio:sync:${owner}`;
const imagesKey = (owner: string) => `monosyth:bag-studio:sync-images:${owner}`;
const accessKey = (owner: string) => `monosyth:bag-studio:access:${owner}`;

function readJson<T>(key: string): Partial<T> | null {
  try { return JSON.parse(window.localStorage.getItem(key) ?? "null"); } catch { return null; }
}
function writeJson(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
const record = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0);

export function readMeta(owner: string): SyncMeta {
  const value = readJson<SyncMeta>(metaKey(owner));
  if (!value) return emptyMeta();
  return {
    seq: count(value.seq), top: count(value.top),
    bags: record(value.bags) as SyncMeta["bags"],
    deleted: Array.isArray(value.deleted) ? value.deleted.filter(validId) : [],
  };
}

/** Records that this bag was deleted on purpose. Only a recorded deletion ever reaches the account. */
export function markDeleted(owner: string, id: string) {
  const meta = readMeta(owner);
  if (!meta.deleted.includes(id)) writeJson(metaKey(owner), { ...meta, deleted: [...meta.deleted, id] });
}

export function storeSynced(owner: string, bags: SavedBagDesign[], meta: SyncMeta, bagsChanged: boolean) {
  if (bagsChanged) {
    const { workingCopy } = readBagStudioState(defaultStudioSnapshot, owner);
    const open = bags.find((bag) => bag.id === workingCopy.activeSavedBagId);
    const closed = workingCopy.activeSavedBagId && !open;
    const before = window.localStorage.getItem(bagStudioStorageKey(owner));
    const written = writeBagStudioState({
      schemaVersion: BAG_STUDIO_SCHEMA_VERSION,
      workingCopy: closed
        ? { name: "", activeSavedBagId: null, activeTab: "studio", snapshot: defaultStudioSnapshot, autosave: true }
        : open ? { ...workingCopy, name: open.name, snapshot: open.snapshot, progress: open.progress, autosave: true } : workingCopy,
      savedBags: bags,
    }, owner);
    if (!written) return false;
    // The two records only make sense together, so a half-finished save is undone.
    if (!writeJson(metaKey(owner), meta)) {
      try { if (before === null) window.localStorage.removeItem(bagStudioStorageKey(owner)); else window.localStorage.setItem(bagStudioStorageKey(owner), before); } catch { /* it fit a moment ago */ }
      return false;
    }
    window.dispatchEvent(new CustomEvent(SYNCED_EVENT));
    return true;
  }
  return writeJson(metaKey(owner), meta);
}

export type ImageMeta = { thumbs: Record<string, string>; photos: string[] };
export function readImageMeta(owner: string): ImageMeta {
  const value = readJson<ImageMeta>(imagesKey(owner));
  return { thumbs: record(value?.thumbs) as ImageMeta["thumbs"], photos: Array.isArray(value?.photos) ? value.photos : [] };
}
export const writeImageMeta = (owner: string, meta: ImageMeta) => writeJson(imagesKey(owner), meta);

/** Remembers a yes, so the studio opens without a connection on a device that has been let in before. */
export type Access = { owner: boolean; admin: boolean };
export function readAccess(owner: string): Access | null {
  const value = readJson<Access>(accessKey(owner));
  return value ? { owner: value.owner === true, admin: value.admin === true } : null;
}
export function writeAccess(owner: string, access: Access | null) {
  if (access) writeJson(accessKey(owner), access);
  else try { window.localStorage.removeItem(accessKey(owner)); } catch { /* nothing to forget */ }
}

/** For signing out on a borrowed computer, once everything is safely in the account. */
export function clearDevice(owner: string, photoIds: string[], bagIds: string[]) {
  const keys = [bagStudioStorageKey(owner), metaKey(owner), imagesKey(owner), accessKey(owner),
    ...photoIds.map((id) => `monosyth:bag-studio:fabric-photo:${id}`), ...bagIds.map((id) => `monosyth:bag-studio:thumb:${owner}:${id}`)];
  for (const key of keys) try { window.localStorage.removeItem(key); } catch { /* keep going */ }
}
