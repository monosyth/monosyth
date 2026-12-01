import type { OuterPanelComposition, OuterPiecingMode } from "./panel-composition";

export const MIN_PATCH_COLORS = 2;
export const MAX_PATCH_COLORS = 12;

/** Which color sits where. Every color is used, and no two that touch along a seam match. */
export function patchIndex(mode: OuterPiecingMode, row: number, column: number, colors: number) {
  if (mode === "horizontal-strips") return row % colors;
  if (mode === "vertical-strips") return column % colors;
  // Each row steps along by an amount that shares no factor with the count, so the colors come out even.
  const step = colors % 2 ? (colors === 3 ? 1 : 2) : colors === 8 || colors === 10 ? 3 : colors === 12 ? 5 : 1;
  return (row * step + column) % colors;
}

const extras = ["#c98f57", "#557a5a", "#b5423b", "#3f6685", "#d9b45b", "#69557f", "#8fb3a6", "#5c2f3d", "#e6b2a4", "#34383d", "#a8b98a", "#f0e0c4"];

/** Keeps the colors there are, and adds ones not already in use. */
export function resizePatches(patches: string[], count: number) {
  const size = Math.min(MAX_PATCH_COLORS, Math.max(MIN_PATCH_COLORS, Math.round(count)));
  const next = patches.slice(0, size);
  for (const color of [...extras, ...extras]) if (next.length < size && (!next.includes(color) || next.length >= extras.length)) next.push(color);
  return next;
}

export type PatchPiece = { patch: number; kind: "square" | "patch" | "edge strip" | "center strip"; quantity: number; width: number; height: number };

/** How many of each piece to cut from each color, over every pieced side of the bag. */
export function patchPieces(composition: OuterPanelComposition, colors: number): PatchPiece[] {
  const { design: { mode, rows, columns }, piecedPanelCount: sides, cutPieces } = composition;
  if (mode === "solid" || !sides) return [];
  const across = mode === "horizontal-strips" ? 1 : columns, down = mode === "vertical-strips" ? 1 : rows;
  const patch = Math.abs(composition.blockCutSize - composition.blockCutHeight) < 0.001 ? "square" : "patch";
  const counts = new Map<string, number>();
  const last = mode === "vertical-strips" ? across - 1 : down - 1;
  for (let row = 0; row < down; row += 1) for (let column = 0; column < across; column += 1) {
    const along = mode === "vertical-strips" ? column : row;
    const kind = mode === "block-grid" ? patch : along === 0 || along === last ? "edge strip" : "center strip";
    const key = `${patchIndex(mode, row, column, colors)}:${kind}`;
    counts.set(key, (counts.get(key) ?? 0) + sides);
  }
  const sizeOf = (kind: PatchPiece["kind"]) => cutPieces.find((piece) =>
    kind === "square" || kind === "patch" ? piece.name === "Patchwork square"
      : kind === "edge strip" ? piece.name === "Outer edge strip" || piece.name === "Outer top / bottom strip"
        : piece.name === "Outer center strip");
  return Array.from({ length: colors }, (_, color) => (["square", "patch", "edge strip", "center strip"] as const).flatMap((kind): PatchPiece[] => {
    const quantity = counts.get(`${color}:${kind}`), size = sizeOf(kind);
    return quantity && size ? [{ patch: color, kind, quantity, width: size.width, height: size.height }] : [];
  })).flat();
}
