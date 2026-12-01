"use client";

import { useEffect, useMemo, useState } from "react";
import type { BagFabrics } from "@/lib/sewing/fabric-look";

/** Fabric photos and bag thumbnails stay in this browser, beside the saved bags. */
const photoKey = (id: string) => `monosyth:bag-studio:fabric-photo:${id}`;
const thumbKey = (owner: string, id: string) => `monosyth:bag-studio:thumb:${owner}:${id}`;
export const THUMBNAIL_EVENT = "bag-studio-thumbnail";

function read(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export function readPhoto(id: string) {
  const value = read(photoKey(id));
  return value?.startsWith("data:image/") ? value : null;
}

/** Shrinks the photo first: a fabric swatch does not need camera resolution. */
export async function savePhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 640;
  const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const id = `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  window.localStorage.setItem(photoKey(id), canvas.toDataURL("image/jpeg", 0.82));
  return id;
}

export function readThumbnail(owner: string, id: string) {
  const value = read(thumbKey(owner, id));
  return value?.startsWith("data:image/") ? value : null;
}

export function saveThumbnail(owner: string, id: string, data: string) {
  try {
    window.localStorage.setItem(thumbKey(owner, id), data);
    window.dispatchEvent(new CustomEvent(THUMBNAIL_EVENT, { detail: id }));
  } catch { /* A missing thumbnail falls back to a drawing. */ }
}

export function deleteThumbnail(owner: string, id: string) {
  try { window.localStorage.removeItem(thumbKey(owner, id)); } catch { /* nothing to remove */ }
}

export type FabricPhotos = Record<string, HTMLImageElement>;

/** Decoded photos for the looks in use. Unreadable ones simply fall back to the base color. */
export function useFabricPhotos(fabrics: BagFabrics): FabricPhotos {
  const [loaded, setLoaded] = useState<FabricPhotos>({});
  const ids = [fabrics.outer, fabrics.lining, fabrics.contrast]
    .map((look) => (look.print === "photo" ? look.photoId ?? "" : ""))
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    let live = true;
    for (const id of ids ? ids.split(",") : []) {
      const source = readPhoto(id);
      if (!source) continue;
      const image = new Image();
      image.onload = () => { if (live) setLoaded((old) => (old[id] ? old : { ...old, [id]: image })); };
      image.src = source;
    }
    return () => { live = false; };
  }, [ids]);
  return useMemo(() => Object.fromEntries((ids ? ids.split(",") : []).flatMap((id) => (loaded[id] ? [[id, loaded[id]]] : []))), [ids, loaded]);
}
