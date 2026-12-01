"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { defaultStudioSnapshot } from "@/components/app/bag-studio/constants";
import { readThumbnail } from "@/components/app/bag-studio/local-images";
import { parseBagStudioState, bagStudioStorageKey } from "@/lib/sewing/bag-studio-storage";
import styles from "@/components/app/studio-home.module.css";

type Recent = { id: string; name: string; picture: string | null };

/** The last few bags saved in this browser. Nothing shows until there is one. */
export function RecentBags({ owner }: { owner: string }) {
  const [bags, setBags] = useState<Recent[]>([]);
  useEffect(() => {
    if (!owner) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        const { savedBags } = parseBagStudioState(window.localStorage.getItem(bagStudioStorageKey(owner)), defaultStudioSnapshot);
        setBags([...savedBags]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 3)
          .map(({ id, name }) => ({ id, name, picture: readThumbnail(owner, id) })));
      } catch { /* Private browsing: the tile still links to the studio. */ }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [owner]);

  if (!bags.length) return null;
  return (
    <ul className={styles.recent} aria-label="Recent bags">
      {bags.map((bag) => (
        <li key={bag.id}>
          <Link href={`/app/bag-studio#open=${bag.id}`}>
            {/* Data URLs from this browser; nothing to optimize. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {bag.picture ? <img src={bag.picture} alt="" /> : <i aria-hidden="true" />}
            <span>{bag.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
