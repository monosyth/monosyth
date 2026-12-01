"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { SavedBagDesign } from "@/lib/sewing/bag-studio-storage";
import { starters } from "./constants";
import { planFor } from "./derive";
import { inches } from "./format";
import { PanelGlyph } from "./glyphs";
import { THUMBNAIL_EVENT, readThumbnail } from "./local-images";
import styles from "./studio.module.css";

const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

export function BagGrid({ bags, owner, openId, onOpen, onDuplicate, onRemove, full }: {
  bags: SavedBagDesign[]; owner: string; openId?: string | null; full: boolean;
  onOpen: (id: string) => void; onDuplicate: (id: string) => void; onRemove: (bag: SavedBagDesign) => void;
}) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh((count) => count + 1);
    window.addEventListener(THUMBNAIL_EVENT, update);
    return () => window.removeEventListener(THUMBNAIL_EVENT, update);
  }, []);
  return (
    <ul className={styles.bagGrid}>
      {bags.map((bag) => {
        const plan = planFor(bag.snapshot);
        const picture = readThumbnail(owner, bag.id);
        return (
          <li key={bag.id} className={styles.bagCard} data-open={bag.id === openId || undefined}>
            <button type="button" className={styles.bagOpen} onClick={() => onOpen(bag.id)}>
              {/* Saved in this browser as a data URL, so there is nothing for the image optimizer to fetch. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className={styles.bagPicture}>{picture ? <img src={picture} alt="" /> : <PanelGlyph snapshot={bag.snapshot} />}</span>
              <strong>{bag.name}</strong>
              <small>{inches(plan.finishedBaseWidth)} × {inches(plan.finishedHeight)} × {inches(plan.finishedDepth)}<i>{bag.id === openId ? "Open now" : when.format(new Date(bag.updatedAt))}</i></small>
            </button>
            <div>
              <button type="button" disabled={full} onClick={() => onDuplicate(bag.id)} aria-label={`Make a copy of ${bag.name}`}>Copy</button>
              <button type="button" onClick={() => onRemove(bag)} aria-label={`Delete ${bag.name}`}>Delete</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function StarterGrid({ onStart, disabled }: { onStart: (id: string) => void; disabled?: boolean }) {
  return (
    <ul className={styles.starterGrid}>
      {starters.map((starter) => (
        <li key={starter.id}>
          <button type="button" disabled={disabled} onClick={() => onStart(starter.id)}>
            <span className={styles.bagPicture}><Image src={`/app/bag-studio/${starter.id}.webp`} alt="" width={440} height={440} unoptimized /></span>
            <strong>{starter.name}</strong>
            <small>{starter.size}<i>{starter.detail}</i></small>
          </button>
        </li>
      ))}
    </ul>
  );
}
