import { defaultStudioSnapshot } from "@/components/app/bag-studio/constants";
import { normalizeBagStudioSnapshot, normalizeProgress, type SavedBagDesign } from "@/lib/sewing/bag-studio-storage";

/** One line of the change feed. A null bag means it was deleted. */
export type BagItem = { id: string; rev: number; seq: number; bag: SavedBagDesign | null };
export type BagChange = { id: string; baseRev: number; bag: SavedBagDesign | null };
export type Feed = { seq: number; bags: BagItem[]; thumbs: string[] };
export type PushResult = { seq: number; applied: { id: string; rev: number }[]; conflicts: BagItem[]; full: string[] };
export type ImageKind = "photo" | "thumb";

export class BagError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export const MAX_CHANGES = 60;
export const MAX_LIVE_BAGS = 240;
export const MAX_PHOTOS = 120;
/** Every bag id an account has ever used, deleted ones included. */
export const MAX_BAG_RECORDS = 2_000;
export const MAX_WRITES_PER_DAY = 6_000;
export const MAX_BODY_BYTES = 900_000;
const MAX_BAG_BYTES = 24_000;
const imageBytes: Record<ImageKind, number> = { photo: 420_000, thumb: 120_000 };

export const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9-]{0,119}$/.test(id);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function date(value: unknown) {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) throw new BagError("A bag is missing its date.");
  return new Date(time).toISOString();
}

/** Rebuilds a bag from known fields only, so nothing unexpected is ever stored. */
export function cleanBag(value: unknown, id: string): SavedBagDesign {
  if (!isRecord(value) || !isRecord(value.snapshot)) throw new BagError("A bag could not be read.");
  const name = typeof value.name === "string" ? value.name.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const bag: SavedBagDesign = {
    id,
    name: name || "Untitled bag",
    createdAt: date(value.createdAt),
    updatedAt: date(value.updatedAt),
    snapshot: normalizeBagStudioSnapshot(value.snapshot, defaultStudioSnapshot),
    ...(value.progress ? { progress: normalizeProgress(value.progress) } : {}),
  };
  if (new TextEncoder().encode(JSON.stringify(bag)).length > MAX_BAG_BYTES) throw new BagError("A bag is too large to save.", 413);
  return bag;
}

export function readChanges(body: unknown): BagChange[] {
  if (!isRecord(body) || !Array.isArray(body.changes)) throw new BagError("Send a list of changes.");
  if (!body.changes.length || body.changes.length > MAX_CHANGES) throw new BagError(`Send 1 to ${MAX_CHANGES} changes at a time.`);
  const seen = new Set<string>();
  return body.changes.map((change) => {
    if (!isRecord(change) || !validId(change.id) || seen.has(change.id)) throw new BagError("A change could not be read.");
    if (!Number.isSafeInteger(change.baseRev) || (change.baseRev as number) < 0) throw new BagError("A change has no revision.");
    seen.add(change.id);
    return { id: change.id, baseRev: change.baseRev as number, bag: change.bag === null ? null : cleanBag(change.bag, change.id) };
  });
}

export function readImage(body: unknown): { kind: ImageKind; id: string; data: string } {
  if (!isRecord(body) || (body.kind !== "photo" && body.kind !== "thumb") || !validId(body.id)) throw new BagError("That picture could not be read.");
  const { kind, id, data } = body;
  if (typeof data !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BagError("Send a JPEG, PNG or WebP picture.");
  if (data.length > imageBytes[kind]) throw new BagError("That picture is too large.", 413);
  return { kind, id, data };
}
