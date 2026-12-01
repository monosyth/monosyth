"use client";

import { useMemo } from "react";
import type { PlacedPiece } from "@/lib/sewing/cut-layout";
import type { BagProgress, BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics, type BagFabrics } from "@/lib/sewing/fabric-look";
import { InchField, Segmented, Toggle } from "./controls";
import { activeDraft, fabricNeeds, shoppingList, type DerivedBag, type FabricNeed } from "./derive";
import { inches } from "./format";
import { withDraft } from "./sizing";
import type { CutGroup } from "./types";
import styles from "./studio.module.css";

type Edit = (change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key?: string) => void;

const groupOrder: CutGroup[] = ["outer", "patchwork", "contrast", "lining", "interfacing", "strap"];
const groupNames: Record<CutGroup, string> = {
  outer: "Outer fabric", patchwork: "Patchwork fabrics", contrast: "Contrast fabric", lining: "Lining fabric", interfacing: "Interfacing", strap: "Webbing",
};

/** Cloth color for a group. Prints use whichever of their two colors reads more strongly. */
export function groupColor(group: CutGroup, fabrics: BagFabrics, patch = 0) {
  const look = group === "lining" ? fabrics.lining : group === "contrast" ? fabrics.contrast : fabrics.outer;
  if (group === "interfacing") return "#b9b2a4";
  if (group === "strap") return fabrics.straps;
  if (group === "patchwork") return fabrics.patches[patch % fabrics.patches.length];
  const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
  return look.print !== "solid" && look.print !== "linen" && look.print !== "photo" && light(look.color) > 205 ? look.accent : look.color;
}

export function CutView({ snapshot, derived, progress, onEdit, onToggle, onClear, onSew }: {
  snapshot: BagStudioSnapshot; derived: DerivedBag; progress: BagProgress; onEdit: Edit;
  onToggle: (id: string) => void; onClear: () => void; onSew: () => void;
}) {
  const needs = useMemo(() => fabricNeeds(snapshot, derived), [snapshot, derived]);
  const shopping = useMemo(() => shoppingList(snapshot, derived, needs), [snapshot, derived, needs]);
  const fabrics = snapshot.fabrics ?? defaultFabrics;
  const settings = snapshot.fabricSettings;
  const draft = activeDraft(snapshot);
  const done = derived.pieces.filter((piece) => progress.cut.includes(piece.id)).length;
  const setFabric = (change: Partial<typeof settings>, key?: string) => onEdit((old) => ({ ...old, fabricSettings: { ...old.fabricSettings, ...change } }), key);

  return (
    <div className={styles.page}>
      {derived.problems.length ? <div className={styles.problems} role="alert"><div>{derived.problems.map((problem) => <p key={problem}>{problem}</p>)}</div></div> : null}

      <section className={styles.shopping} aria-labelledby="shopping-title">
        <h2 id="shopping-title">What to buy</h2>
        <ul>
          {shopping.map((item) => (
            <li key={item.id}>
              <span>{item.patch === undefined ? null : <i style={{ background: groupColor("patchwork", fabrics, item.patch) }} />}{item.label}</span>
              <strong>{item.amount}</strong>
              <small>{item.detail}</small>
            </li>
          ))}
        </ul>
      </section>

      <div className={styles.cutColumns}>
        <section className={styles.cutList} aria-labelledby="cut-title">
          <header>
            <h2 id="cut-title">What to cut</h2>
            <p>{done === derived.pieces.length ? "All cut" : `${done} of ${derived.pieces.length} cut`}</p>
            {done ? <button type="button" className={styles.textButton} onClick={onClear}>Uncheck all</button> : null}
          </header>
          {groupOrder.map((group) => {
            const pieces = derived.pieces.filter((piece) => piece.group === group);
            if (!pieces.length) return null;
            return (
              <div key={group} className={styles.cutGroup}>
                <h3>{group === "patchwork" ? null : <i style={{ background: groupColor(group, fabrics) }} />}{groupNames[group]}</h3>
                {pieces.map((piece) => (
                  <label key={piece.id} data-done={progress.cut.includes(piece.id) || undefined}>
                    <input type="checkbox" checked={progress.cut.includes(piece.id)} onChange={() => onToggle(piece.id)} />
                    <span>
                      <strong>{piece.patch === undefined ? null : <i style={{ background: groupColor("patchwork", fabrics, piece.patch) }} />}{piece.name}</strong>
                      <small>{piece.note}</small>
                    </span>
                    <b><em>Cut {piece.quantity}</em>{inches(piece.width)} × {inches(piece.height)}</b>
                  </label>
                ))}
              </div>
            );
          })}
          <button type="button" className={styles.primary} onClick={onSew}>Start sewing</button>
        </section>

        <section className={styles.layouts} aria-labelledby="layout-title">
          <header>
            <h2 id="layout-title">How it lays out</h2>
            <Segmented label="Fabric comes as" value={settings.source} options={[{ id: "bolt", label: "Yardage" }, { id: "fat-quarters", label: "Fat quarters" }]} onChange={(source) => setFabric({ source })} />
          </header>
          <div className={styles.layoutControls}>
            {settings.source === "bolt" ? (
              <InchField label="Fabric width" value={draft.fabricWidth} min={20} max={120} step={1} onChange={(fabricWidth) => onEdit((old) => withDraft(old, { ...activeDraft(old), fabricWidth }), "bolt")} />
            ) : (
              <>
                <InchField label="Usable width" value={settings.fatQuarterWidth} min={6} max={30} step={0.5} onChange={(fatQuarterWidth) => setFabric({ fatQuarterWidth }, "fqw")} />
                <InchField label="Usable length" value={settings.fatQuarterLength} min={6} max={30} step={0.5} onChange={(fatQuarterLength) => setFabric({ fatQuarterLength }, "fql")} />
              </>
            )}
            <Toggle label="Pieces can turn sideways" detail="Off keeps every print upright" checked={settings.allowFatQuarterRotation} onChange={(allowFatQuarterRotation) => setFabric({ allowFatQuarterRotation })} />
          </div>
          {needs.map((need) => <Layout key={need.id} need={need} widest={Math.max(...needs.map((item) => item.bolt?.usableWidth ?? 0))} color={groupColor(need.group, fabrics, need.patch)} />)}
          <p className={styles.fine}>Amounts include 1″ for squaring up and round up to the next eighth of a yard. Add more for shrinkage, or to match a large print.</p>
        </section>
      </div>
    </div>
  );
}

export function Layout({ need, color, widest }: { need: FabricNeed; color: string; widest: number }) {
  const sheets: { width: number; length: number; placed: PlacedPiece[] }[] = need.bolt
    ? need.bolt.placed.length ? [{ width: need.bolt.usableWidth, length: need.bolt.lengthInches, placed: need.bolt.placed }] : []
    : (need.sheets?.sheets ?? []).map((placed) => ({ width: need.sheets?.sheetWidth ?? 1, length: need.sheets?.sheetLength ?? 1, placed }));
  return (
    <article className={styles.layout}>
      <header><h3>{need.label}</h3><strong>{need.amount}</strong></header>
      {need.problem ? <p className={styles.layoutProblem}>{need.problem}</p> : null}
      <div className={styles.sheets} data-many={sheets.length > 1 || undefined}>
        {sheets.map((sheet, index) => <Sheet key={index} sheet={sheet} share={need.bolt && widest ? sheet.width / widest : 1} color={color} label={`${need.label}${sheets.length > 1 ? `, sheet ${index + 1}` : ""}`} />)}
      </div>
    </article>
  );
}

function Sheet({ sheet, share, color, label }: { share: number; sheet: { width: number; length: number; placed: PlacedPiece[] }; color: string; label: string }) {
  // Every bolt is drawn to the same scale, so a narrow interfacing looks narrow.
  const full = 640 * share;
  const scale = full / sheet.width;
  const height = sheet.length * scale;
  return (
    <svg viewBox={`-1 -28 ${full + 2} ${height + 29}`} style={{ width: `${share * 100}%` }} role="img" aria-label={`${label}: ${sheet.placed.length} pieces on ${inches(sheet.width)} by ${inches(sheet.length)}`} className={styles.sheet}>
      <rect width={full} height={height} rx="3" className={styles.sheetCloth} />
      <g className={styles.sheetAxis}>
        <text x={full} y={-9} textAnchor="end">{inches(sheet.width)}{full > 420 ? " usable width" : " wide"}</text>
        <text x={0} y={-9}>{inches(sheet.length)} long{full > 420 ? ", grain runs down" : ""}</text>
      </g>
      {sheet.placed.map((piece) => {
        const w = piece.width * scale, h = piece.height * scale;
        const tall = h > w * 1.6 && w < 110;
        const room = tall ? h : w;
        const thick = tall ? w : h;
        const cx = (piece.x + piece.width / 2) * scale, cy = (piece.y + piece.height / 2) * scale;
        return (
          <g key={`${piece.id}-${piece.copy}`}>
            <rect x={piece.x * scale} y={piece.y * scale} width={w} height={h} fill={color} fillOpacity=".24" stroke={color} strokeWidth="1.5" />
            <g transform={tall ? `rotate(-90 ${cx} ${cy})` : undefined}>
              {room > 96 && thick > 20 ? <text x={cx} y={cy + (thick > 46 ? -4 : 5)} className={styles.sheetName}>{piece.name}</text> : null}
              {room > 96 && thick > 46 ? <text x={cx} y={cy + 16} className={styles.sheetSize}>{inches(piece.width)} × {inches(piece.height)}</text> : null}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
