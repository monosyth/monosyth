import { startEdges, type OuterPanelComposition, type OuterPiecingMode } from "./panel-composition";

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

/** The color at a spot on the trimmed panel, which may start partway into the grid. The first color goes where the patchwork starts. */
export function patchAt({ design, hiddenRows, hiddenColumns }: Pick<OuterPanelComposition, "design" | "hiddenRows" | "hiddenColumns">, row: number, column: number, colors: number) {
  const { across, down } = startEdges(design.mode === "block-grid" ? design.patchStart : "center");
  const r = row + hiddenRows, c = column + hiddenColumns;
  if (!down) return patchIndex(design.mode, r, c, colors);
  const fromMiddle = c - Math.floor(design.columns / 2);
  return patchIndex(design.mode,
    down === "bottom" ? design.rows - 1 - r : r,
    across === "left" ? c : across === "right" ? design.columns - 1 - c : ((fromMiddle % colors) + colors) % colors,
    colors);
}

const extras = ["#c98f57", "#557a5a", "#b5423b", "#3f6685", "#d9b45b", "#69557f", "#8fb3a6", "#5c2f3d", "#e6b2a4", "#34383d", "#a8b98a", "#f0e0c4"];

/** Keeps the colors there are, and adds ones not already in use. */
export function resizePatches(patches: string[], count: number) {
  const size = Math.min(MAX_PATCH_COLORS, Math.max(MIN_PATCH_COLORS, Math.round(count)));
  const next = patches.slice(0, size);
  for (const color of [...extras, ...extras]) if (next.length < size && (!next.includes(color) || next.length >= extras.length)) next.push(color);
  return next;
}

export type PatchPiece = { patch: number; kind: "square" | "patch" | "narrow patch" | "short patch" | "corner patch" | "edge strip" | "center strip"; quantity: number; width: number; height: number };

const pieceOrder: PatchPiece["kind"][] = ["square", "patch", "narrow patch", "short patch", "corner patch", "edge strip", "center strip"];

/** How many of each piece to cut from each color, over every pieced side of the bag. */
export function patchPieces(composition: OuterPanelComposition, colors: number): PatchPiece[] {
  const { design: { mode, rows, columns }, piecedPanelCount: sides, cutPieces, columnCuts, rowCuts, blockCutSize, blockCutHeight } = composition;
  if (mode === "solid" || !sides) return [];
  const pieces = new Map<string, PatchPiece>();
  const add = (patch: number, kind: PatchPiece["kind"], width: number, height: number) => {
    const key = `${patch}:${kind}:${width.toFixed(3)}:${height.toFixed(3)}`;
    const piece = pieces.get(key) ?? { patch, kind, quantity: 0, width, height };
    pieces.set(key, { ...piece, quantity: piece.quantity + sides });
  };
  if (mode === "block-grid") {
    const whole = Math.abs(blockCutSize - blockCutHeight) < 0.001 ? "square" : "patch";
    rowCuts.forEach((height, row) => columnCuts.forEach((width, column) => {
      const narrow = width < blockCutSize - 0.001, short = height < blockCutHeight - 0.001;
      add(patchAt(composition, row, column, colors), narrow && short ? "corner patch" : narrow ? "narrow patch" : short ? "short patch" : whole, width, height);
    }));
  } else {
    const count = mode === "vertical-strips" ? columns : rows;
    for (let along = 0; along < count; along += 1) {
      const kind = along === 0 || along === count - 1 ? "edge strip" as const : "center strip" as const;
      const size = cutPieces.find((piece) => kind === "edge strip" ? piece.name === "Outer edge strip" || piece.name === "Outer top / bottom strip" : piece.name === "Outer center strip");
      if (size) add(patchIndex(mode, along, along, colors), kind, size.width, size.height);
    }
  }
  return [...pieces.values()].sort((a, b) => a.patch - b.patch || pieceOrder.indexOf(a.kind) - pieceOrder.indexOf(b.kind) || b.width * b.height - a.width * a.height);
}

/** How many whole patches of each color it takes, cutting the smaller ones two or more from one where they fit. */
export function wholePatches(composition: OuterPanelComposition, colors: number): number[] {
  const { blockCutSize: w, blockCutHeight: h } = composition;
  const needed = Array.from({ length: colors }, () => 0);
  if (composition.design.mode !== "block-grid" || w <= 0 || h <= 0) return needed;
  const turn = Math.abs(w - h) < 0.001, eps = 0.001;
  const free: { w: number; h: number }[][] = needed.map(() => []);
  // Biggest first, each into the smallest leftover it fits, leaving the two longest offcuts.
  const pieces = patchPieces(composition, colors).sort((a, b) => b.width * b.height - a.width * a.height);
  for (const piece of pieces) for (let copy = 0; copy < piece.quantity; copy += 1) {
    const spots = free[piece.patch];
    let best: { index: number; w: number; h: number; left: number } | null = null;
    spots.forEach((spot, index) => {
      for (const [pw, ph] of turn ? [[piece.width, piece.height], [piece.height, piece.width]] : [[piece.width, piece.height]]) {
        const left = spot.w * spot.h - pw * ph;
        if (pw <= spot.w + eps && ph <= spot.h + eps && (!best || left < best.left - eps)) best = { index, w: pw, h: ph, left };
      }
    });
    const chosen = best as { index: number; w: number; h: number } | null;
    const spot = chosen ? spots.splice(chosen.index, 1)[0] : { w, h };
    const [pw, ph] = chosen ? [chosen.w, chosen.h] : [piece.width, piece.height];
    if (!chosen) needed[piece.patch] += 1;
    const rightFirst = (spot.w - pw) * spot.h > (spot.h - ph) * spot.w;
    const right = { w: spot.w - pw, h: rightFirst ? spot.h : ph }, below = { w: rightFirst ? pw : spot.w, h: spot.h - ph };
    for (const rest of [right, below]) if (rest.w > eps && rest.h > eps) spots.push(rest);
  }
  return needed;
}
