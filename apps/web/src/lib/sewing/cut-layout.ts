export type LayoutPiece = {
  id: string;
  name: string;
  quantity: number;
  width: number;
  height: number;
  canRotate: boolean;
};

export type PlacedPiece = {
  id: string;
  name: string;
  copy: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotated: boolean;
};

export type UnplacedPiece = {
  id: string;
  name: string;
  quantity: number;
  reason: "too-wide" | "too-long" | "fits-if-rotated" | "too-big";
};

export type BoltLayout = {
  usableWidth: number;
  lengthInches: number;
  buyYards: number;
  usedArea: number;
  efficiency: number;
  placed: PlacedPiece[];
  unplaced: UnplacedPiece[];
};

export type SheetLayout = {
  sheetWidth: number;
  sheetLength: number;
  sheets: PlacedPiece[][];
  unplaced: UnplacedPiece[];
};

const FIT_EPS = 1e-9;
const ROUND_EPS = 1e-8;

type PieceMeta = {
  id: string;
  name: string;
};

type PackItem = {
  pieceIndex: number;
  copy: number;
  w: number;
  h: number;
  canRotate: boolean;
  fitUpright: boolean;
  fitRotated: boolean;
};

type PreparedItem = {
  pieceIndex: number;
  copy: number;
  w0: number;
  h0: number;
  rot0: boolean;
  hasAlt: boolean;
  w1: number;
  h1: number;
  rot1: boolean;
};

type RawPlacement = {
  pieceIndex: number;
  copy: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
};

type SubRow = {
  yOffset: number;
  height: number;
  usedWidth: number;
};

type Column = {
  x: number;
  width: number;
  usedHeight: number;
  subRows: SubRow[];
};

type Shelf = {
  y: number;
  height: number;
  usedWidth: number;
  columns: Column[];
};

type SortKey = "height" | "width" | "area" | "max-side";
type OrientationPolicy = "prefer-wide" | "prefer-tall" | "original" | "rotated";
type ShelfRule = "bhf" | "bwf" | "ff";

// kind: 0 = subrow, 1 = column, 2 = new-column
type SlotCandidate = {
  tier: number;
  primaryScore: number;
  secondaryScore: number;
  shelfIndex: number;
  kind: 0 | 1 | 2;
  colIndex: number;
  subRowIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
};

type BoltCandidateResult = {
  contentLength: number;
  shelfCount: number;
  columnCount: number;
  placements: RawPlacement[];
};

type SheetCandidateResult = {
  unplacedCount: number;
  sheetCount: number;
  lastSheetStripArea: number;
  totalStripArea: number;
  transposed: boolean;
  sheets: RawPlacement[][];
  unplacedItems: PreparedItem[];
};

const SORT_KEYS: readonly SortKey[] = ["height", "width", "area", "max-side"];
const ROTATABLE_BOLT_POLICIES: readonly OrientationPolicy[] = [
  "prefer-wide",
  "prefer-tall",
  "original",
  "rotated",
];
const ROTATABLE_SHEET_POLICIES: readonly OrientationPolicy[] = [
  "prefer-wide",
  "prefer-tall",
  "original",
];
const SINGLE_POLICY: readonly OrientationPolicy[] = ["original"];

function sanitizeNonNegative(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

function roundUpToEighthYard(lengthInches: number): number {
  if (lengthInches <= 0) return 0;
  const eighths = Math.ceil((lengthInches - ROUND_EPS) / 4.5);
  return Math.max(1, eighths) / 8;
}

function prepareItem(item: PackItem, policy: OrientationPolicy): PreparedItem {
  let rot0 = false;
  if (!item.fitRotated) {
    rot0 = false;
  } else if (!item.fitUpright) {
    rot0 = true;
  } else if (Math.abs(item.w - item.h) <= FIT_EPS) {
    rot0 = false;
  } else if (policy === "prefer-wide") {
    rot0 = item.h > item.w;
  } else if (policy === "prefer-tall") {
    rot0 = item.w > item.h;
  } else if (policy === "rotated") {
    rot0 = true;
  }

  const w0 = rot0 ? item.h : item.w;
  const h0 = rot0 ? item.w : item.h;
  const hasAlt =
    item.fitUpright && item.fitRotated && Math.abs(item.w - item.h) > FIT_EPS;

  return {
    pieceIndex: item.pieceIndex,
    copy: item.copy,
    w0,
    h0,
    rot0,
    hasAlt,
    w1: hasAlt ? h0 : w0,
    h1: hasAlt ? w0 : h0,
    rot1: hasAlt ? !rot0 : rot0,
  };
}

function prepareItems(
  items: PackItem[],
  policy: OrientationPolicy,
): PreparedItem[] {
  const out: PreparedItem[] = new Array(items.length);
  for (let i = 0; i < items.length; i += 1) {
    out[i] = prepareItem(items[i], policy);
  }
  return out;
}

function sortPreparedItems(
  prepared: PreparedItem[],
  sortKey: SortKey,
): PreparedItem[] {
  const copy = prepared.slice();
  copy.sort((a, b) => {
    let diff = 0;
    switch (sortKey) {
      case "height":
        diff = b.h0 - a.h0 || b.w0 - a.w0;
        break;
      case "width":
        diff = b.w0 - a.w0 || b.h0 - a.h0;
        break;
      case "area":
        diff =
          b.w0 * b.h0 - a.w0 * a.h0 ||
          Math.max(b.w0, b.h0) - Math.max(a.w0, a.h0);
        break;
      case "max-side":
        diff =
          Math.max(b.w0, b.h0) - Math.max(a.w0, a.h0) ||
          Math.min(b.w0, b.h0) - Math.min(a.w0, a.h0);
        break;
    }
    if (Math.abs(diff) > FIT_EPS) return diff;
    if (a.pieceIndex !== b.pieceIndex) return a.pieceIndex - b.pieceIndex;
    return a.copy - b.copy;
  });
  return copy;
}

function isBetterSlot(a: SlotCandidate, b: SlotCandidate | null): boolean {
  if (!b) return true;
  if (a.tier !== b.tier) return a.tier < b.tier;
  if (Math.abs(a.primaryScore - b.primaryScore) > FIT_EPS) {
    return a.primaryScore < b.primaryScore;
  }
  if (Math.abs(a.secondaryScore - b.secondaryScore) > FIT_EPS) {
    return a.secondaryScore < b.secondaryScore;
  }
  if (a.shelfIndex !== b.shelfIndex) return a.shelfIndex < b.shelfIndex;
  if (a.rotated !== b.rotated) return !a.rotated;
  return false;
}

function findBestSlotInShelves(
  shelves: Shelf[],
  containerWidth: number,
  maxContainerLength: number,
  gap: number,
  item: PreparedItem,
  rule: ShelfRule,
  allowExpandLast: boolean,
): SlotCandidate | null {
  let bestTier = 99;
  let bestPrimary = Number.POSITIVE_INFINITY;
  let bestSecondary = Number.POSITIVE_INFINITY;
  let bestShelfIndex = -1;
  let bestKind: 0 | 1 | 2 = 0;
  let bestColIndex = -1;
  let bestSubRowIndex = -1;
  let bestX = 0;
  let bestY = 0;
  let bestW = 0;
  let bestH = 0;
  let bestRotated = false;

  const lastIndex = shelves.length - 1;
  const orientCount = item.hasAlt ? 2 : 1;
  const isBwf = rule === "bwf";
  const isFf = rule === "ff";

  for (let si = 0; si < shelves.length; si += 1) {
    const shelf = shelves[si];
    const isLast = si === lastIndex;
    const cols = shelf.columns;

    // Tier 0: fit inside existing columns (existing sub-rows or stacked sub-rows)
    for (let ci = 0; ci < cols.length; ci += 1) {
      const col = cols[ci];
      const subRows = col.subRows;

      for (let ri = 0; ri < subRows.length; ri += 1) {
        const row = subRows[ri];
        const nextX = col.x + row.usedWidth + gap;
        const availRowW = col.width - (row.usedWidth + gap);
        if (availRowW > FIT_EPS) {
          for (let oi = 0; oi < orientCount; oi += 1) {
            const ow = oi === 0 ? item.w0 : item.w1;
            const oh = oi === 0 ? item.h0 : item.h1;
            if (oh <= row.height + FIT_EPS && ow <= availRowW + FIT_EPS) {
              const rot = oi === 0 ? item.rot0 : item.rot1;
              const hw = row.height - oh;
              const ww = availRowW - ow;
              const primary = hw > 0 ? hw : 0;
              const secondary = ww > 0 ? ww : 0;
              let better = false;
              if (0 < bestTier) {
                better = true;
              } else if (0 === bestTier) {
                const pDiff = primary - bestPrimary;
                if (pDiff < -FIT_EPS) {
                  better = true;
                } else if (pDiff <= FIT_EPS) {
                  const sDiff = secondary - bestSecondary;
                  if (sDiff < -FIT_EPS) {
                    better = true;
                  } else if (sDiff <= FIT_EPS) {
                    if (si < bestShelfIndex || (si === bestShelfIndex && !rot && bestRotated)) {
                      better = true;
                    }
                  }
                }
              }
              if (better) {
                bestTier = 0;
                bestPrimary = primary;
                bestSecondary = secondary;
                bestShelfIndex = si;
                bestKind = 0;
                bestColIndex = ci;
                bestSubRowIndex = ri;
                bestX = nextX;
                bestY = shelf.y + row.yOffset;
                bestW = ow;
                bestH = oh;
                bestRotated = rot;
              }
            }
          }
        }
      }

      const nextYOffset = col.usedHeight + gap;
      const availColH = shelf.height - nextYOffset;
      if (availColH > FIT_EPS) {
        for (let oi = 0; oi < orientCount; oi += 1) {
          const ow = oi === 0 ? item.w0 : item.w1;
          const oh = oi === 0 ? item.h0 : item.h1;
          if (ow <= col.width + FIT_EPS && oh <= availColH + FIT_EPS) {
            const rot = oi === 0 ? item.rot0 : item.rot1;
            const ww = col.width - ow;
            const hw = availColH - oh;
            const primary = ww > 0 ? ww : 0;
            const secondary = hw > 0 ? hw : 0;
            let better = false;
            if (0 < bestTier) {
              better = true;
            } else if (0 === bestTier) {
              const pDiff = primary - bestPrimary;
              if (pDiff < -FIT_EPS) {
                better = true;
              } else if (pDiff <= FIT_EPS) {
                const sDiff = secondary - bestSecondary;
                if (sDiff < -FIT_EPS) {
                  better = true;
                } else if (sDiff <= FIT_EPS) {
                  if (si < bestShelfIndex || (si === bestShelfIndex && !rot && bestRotated)) {
                    better = true;
                  }
                }
              }
            }
            if (better) {
              bestTier = 0;
              bestPrimary = primary;
              bestSecondary = secondary;
              bestShelfIndex = si;
              bestKind = 1;
              bestColIndex = ci;
              bestSubRowIndex = -1;
              bestX = col.x;
              bestY = shelf.y + nextYOffset;
              bestW = ow;
              bestH = oh;
              bestRotated = rot;
            }
          }
        }
      }
    }

    // Tier 1 & Tier 2: new column in this shelf
    if (bestTier > 0) {
      const nextColX = shelf.usedWidth + gap;
      const availShelfW = containerWidth - nextColX;
      if (availShelfW > FIT_EPS) {
        for (let oi = 0; oi < orientCount; oi += 1) {
          const ow = oi === 0 ? item.w0 : item.w1;
          if (ow > availShelfW + FIT_EPS) continue;
          const oh = oi === 0 ? item.h0 : item.h1;
          const rot = oi === 0 ? item.rot0 : item.rot1;

          if (oh <= shelf.height + FIT_EPS) {
            const hw = shelf.height - oh;
            const ww = availShelfW - ow;
            const hWaste = hw > 0 ? hw : 0;
            const wWaste = ww > 0 ? ww : 0;
            const primary = isBwf ? wWaste : hWaste;
            const secondary = isBwf ? hWaste : wWaste;
            let better = false;
            if (1 < bestTier) {
              better = true;
            } else if (1 === bestTier) {
              const pDiff = primary - bestPrimary;
              if (pDiff < -FIT_EPS) {
                better = true;
              } else if (pDiff <= FIT_EPS) {
                const sDiff = secondary - bestSecondary;
                if (sDiff < -FIT_EPS) {
                  better = true;
                } else if (sDiff <= FIT_EPS) {
                  if (si < bestShelfIndex || (si === bestShelfIndex && !rot && bestRotated)) {
                    better = true;
                  }
                }
              }
            }
            if (better) {
              bestTier = 1;
              bestPrimary = primary;
              bestSecondary = secondary;
              bestShelfIndex = si;
              bestKind = 2;
              bestColIndex = -1;
              bestSubRowIndex = -1;
              bestX = nextColX;
              bestY = shelf.y;
              bestW = ow;
              bestH = oh;
              bestRotated = rot;
            }
          } else if (
            bestTier >= 2 &&
            allowExpandLast &&
            isLast &&
            shelf.y + oh <= maxContainerLength + FIT_EPS
          ) {
            const ww = availShelfW - ow;
            const primary = oh - shelf.height;
            const secondary = ww > 0 ? ww : 0;
            let better = false;
            if (2 < bestTier) {
              better = true;
            } else if (2 === bestTier) {
              const pDiff = primary - bestPrimary;
              if (pDiff < -FIT_EPS) {
                better = true;
              } else if (pDiff <= FIT_EPS) {
                const sDiff = secondary - bestSecondary;
                if (sDiff < -FIT_EPS) {
                  better = true;
                } else if (sDiff <= FIT_EPS) {
                  if (si < bestShelfIndex || (si === bestShelfIndex && !rot && bestRotated)) {
                    better = true;
                  }
                }
              }
            }
            if (better) {
              bestTier = 2;
              bestPrimary = primary;
              bestSecondary = secondary;
              bestShelfIndex = si;
              bestKind = 2;
              bestColIndex = -1;
              bestSubRowIndex = -1;
              bestX = nextColX;
              bestY = shelf.y;
              bestW = ow;
              bestH = oh;
              bestRotated = rot;
            }
          }
        }
      }
    }

    if (isFf && bestTier <= 1) {
      break;
    }
  }

  if (bestShelfIndex < 0) return null;
  return {
    tier: bestTier,
    primaryScore: bestPrimary,
    secondaryScore: bestSecondary,
    shelfIndex: bestShelfIndex,
    kind: bestKind,
    colIndex: bestColIndex,
    subRowIndex: bestSubRowIndex,
    x: bestX,
    y: bestY,
    w: bestW,
    h: bestH,
    rotated: bestRotated,
  };
}

function applySlot(shelves: Shelf[], slot: SlotCandidate, gap: number): void {
  const shelf = shelves[slot.shelfIndex];
  if (slot.kind === 0) {
    const row = shelf.columns[slot.colIndex].subRows[slot.subRowIndex];
    row.usedWidth += gap + slot.w;
    return;
  }
  if (slot.kind === 1) {
    const col = shelf.columns[slot.colIndex];
    const yOffset = col.usedHeight + gap;
    col.subRows.push({
      yOffset,
      height: slot.h,
      usedWidth: slot.w,
    });
    col.usedHeight = yOffset + slot.h;
    return;
  }
  shelf.columns.push({
    x: slot.x,
    width: slot.w,
    usedHeight: slot.h,
    subRows: [{ yOffset: 0, height: slot.h, usedWidth: slot.w }],
  });
  shelf.usedWidth = slot.x + slot.w;
  if (slot.h > shelf.height) {
    shelf.height = slot.h;
  }
}

function openNewShelf(
  shelves: Shelf[],
  y: number,
  w: number,
  h: number,
): void {
  shelves.push({
    y,
    height: h,
    usedWidth: w,
    columns: [
      {
        x: 0,
        width: w,
        usedHeight: h,
        subRows: [{ yOffset: 0, height: h, usedWidth: w }],
      },
    ],
  });
}

function packBoltTrial(
  items: PreparedItem[],
  usableWidth: number,
  gap: number,
  rule: ShelfRule,
  allowExpandLast: boolean,
): BoltCandidateResult {
  const shelves: Shelf[] = [];
  const placements: RawPlacement[] = new Array(items.length);

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const slot = findBestSlotInShelves(
      shelves,
      usableWidth,
      Number.POSITIVE_INFINITY,
      gap,
      item,
      rule,
      allowExpandLast,
    );

    if (slot) {
      applySlot(shelves, slot, gap);
      placements[i] = {
        pieceIndex: item.pieceIndex,
        copy: item.copy,
        x: slot.x,
        y: slot.y,
        w: slot.w,
        h: slot.h,
        rotated: slot.rotated,
      };
    } else {
      const nextY =
        shelves.length === 0
          ? 0
          : shelves[shelves.length - 1].y + shelves[shelves.length - 1].height + gap;
      openNewShelf(shelves, nextY, item.w0, item.h0);
      placements[i] = {
        pieceIndex: item.pieceIndex,
        copy: item.copy,
        x: 0,
        y: nextY,
        w: item.w0,
        h: item.h0,
        rotated: item.rot0,
      };
    }
  }

  let contentLength = 0;
  let columnCount = 0;
  for (let si = 0; si < shelves.length; si += 1) {
    const shelf = shelves[si];
    const bottom = shelf.y + shelf.height;
    if (bottom > contentLength) contentLength = bottom;
    columnCount += shelf.columns.length;
  }

  return {
    contentLength,
    shelfCount: shelves.length,
    columnCount,
    placements,
  };
}

function isBetterBoltResult(
  a: BoltCandidateResult,
  b: BoltCandidateResult | null,
): boolean {
  if (!b) return true;
  if (Math.abs(a.contentLength - b.contentLength) > FIT_EPS) {
    return a.contentLength < b.contentLength;
  }
  if (a.shelfCount !== b.shelfCount) return a.shelfCount < b.shelfCount;
  if (a.columnCount !== b.columnCount) return a.columnCount < b.columnCount;
  return false;
}

type SheetState = {
  shelves: Shelf[];
  placements: RawPlacement[];
};

function sheetUsedLength(sheet: SheetState): number {
  if (sheet.shelves.length === 0) return 0;
  const last = sheet.shelves[sheet.shelves.length - 1];
  return last.y + last.height;
}

function pickNewShelfOrientation(
  nextY: number,
  containerLength: number,
  item: PreparedItem,
): 0 | 1 | -1 {
  if (nextY + item.h0 <= containerLength + FIT_EPS) return 0;
  if (item.hasAlt && nextY + item.h1 <= containerLength + FIT_EPS) return 1;
  return -1;
}

function packSheetsTrial(
  items: PreparedItem[],
  containerWidth: number,
  containerLength: number,
  gap: number,
  maxSheets: number,
  mode: "first-sheet-bhf" | "best-sheet-bwf" | "first-sheet-fixed",
  transposed: boolean,
): SheetCandidateResult {
  const sheets: SheetState[] = [];
  const unplacedItems: PreparedItem[] = [];
  const rule: ShelfRule = mode === "best-sheet-bwf" ? "bwf" : "bhf";
  const allowExpandLast = mode !== "first-sheet-fixed";

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    let placed = false;

    if (mode === "best-sheet-bwf") {
      let bestSheetIndex = -1;
      let bestSlot: SlotCandidate | null = null;

      for (let shi = 0; shi < sheets.length; shi += 1) {
        const candidate = findBestSlotInShelves(
          sheets[shi].shelves,
          containerWidth,
          containerLength,
          gap,
          item,
          rule,
          allowExpandLast,
        );
        if (candidate && isBetterSlot(candidate, bestSlot)) {
          bestSlot = candidate;
          bestSheetIndex = shi;
        }
      }

      if (bestSlot && bestSheetIndex >= 0) {
        const target = sheets[bestSheetIndex];
        applySlot(target.shelves, bestSlot, gap);
        target.placements.push({
          pieceIndex: item.pieceIndex,
          copy: item.copy,
          x: bestSlot.x,
          y: bestSlot.y,
          w: bestSlot.w,
          h: bestSlot.h,
          rotated: bestSlot.rotated,
        });
        placed = true;
      } else {
        let bestNewShelfSheet = -1;
        let bestOrient: 0 | 1 = 0;
        let bestRemainingLength = Number.POSITIVE_INFINITY;

        for (let shi = 0; shi < sheets.length; shi += 1) {
          const usedLen = sheetUsedLength(sheets[shi]);
          const nextY = sheets[shi].shelves.length === 0 ? 0 : usedLen + gap;
          const oi = pickNewShelfOrientation(nextY, containerLength, item);
          if (oi >= 0) {
            const oh = oi === 0 ? item.h0 : item.h1;
            const rem = containerLength - (nextY + oh);
            if (rem < bestRemainingLength - FIT_EPS) {
              bestRemainingLength = rem;
              bestNewShelfSheet = shi;
              bestOrient = oi as 0 | 1;
            }
          }
        }

        if (bestNewShelfSheet >= 0) {
          const target = sheets[bestNewShelfSheet];
          const usedLen = sheetUsedLength(target);
          const nextY = target.shelves.length === 0 ? 0 : usedLen + gap;
          const ow = bestOrient === 0 ? item.w0 : item.w1;
          const oh = bestOrient === 0 ? item.h0 : item.h1;
          const rot = bestOrient === 0 ? item.rot0 : item.rot1;
          openNewShelf(target.shelves, nextY, ow, oh);
          target.placements.push({
            pieceIndex: item.pieceIndex,
            copy: item.copy,
            x: 0,
            y: nextY,
            w: ow,
            h: oh,
            rotated: rot,
          });
          placed = true;
        }
      }
    } else {
      for (let shi = 0; shi < sheets.length; shi += 1) {
        const target = sheets[shi];
        const slot = findBestSlotInShelves(
          target.shelves,
          containerWidth,
          containerLength,
          gap,
          item,
          rule,
          allowExpandLast,
        );
        if (slot) {
          applySlot(target.shelves, slot, gap);
          target.placements.push({
            pieceIndex: item.pieceIndex,
            copy: item.copy,
            x: slot.x,
            y: slot.y,
            w: slot.w,
            h: slot.h,
            rotated: slot.rotated,
          });
          placed = true;
          break;
        }

        const usedLen = sheetUsedLength(target);
        const nextY = target.shelves.length === 0 ? 0 : usedLen + gap;
        const oi = pickNewShelfOrientation(nextY, containerLength, item);
        if (oi >= 0) {
          const ow = oi === 0 ? item.w0 : item.w1;
          const oh = oi === 0 ? item.h0 : item.h1;
          const rot = oi === 0 ? item.rot0 : item.rot1;
          openNewShelf(target.shelves, nextY, ow, oh);
          target.placements.push({
            pieceIndex: item.pieceIndex,
            copy: item.copy,
            x: 0,
            y: nextY,
            w: ow,
            h: oh,
            rotated: rot,
          });
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      if (sheets.length < maxSheets) {
        const newSheet: SheetState = { shelves: [], placements: [] };
        openNewShelf(newSheet.shelves, 0, item.w0, item.h0);
        newSheet.placements.push({
          pieceIndex: item.pieceIndex,
          copy: item.copy,
          x: 0,
          y: 0,
          w: item.w0,
          h: item.h0,
          rotated: item.rot0,
        });
        sheets.push(newSheet);
      } else {
        unplacedItems.push(item);
      }
    }
  }

  let totalStripArea = 0;
  let lastSheetStripArea = 0;
  for (let shi = 0; shi < sheets.length; shi += 1) {
    const area = sheetUsedLength(sheets[shi]) * containerWidth;
    totalStripArea += area;
    if (shi === sheets.length - 1) lastSheetStripArea = area;
  }

  return {
    unplacedCount: unplacedItems.length,
    sheetCount: sheets.length,
    lastSheetStripArea,
    totalStripArea,
    transposed,
    sheets: sheets.map((s) => s.placements),
    unplacedItems,
  };
}

function isBetterSheetResult(
  a: SheetCandidateResult,
  b: SheetCandidateResult | null,
): boolean {
  if (!b) return true;
  if (a.unplacedCount !== b.unplacedCount) {
    return a.unplacedCount < b.unplacedCount;
  }
  if (a.sheetCount !== b.sheetCount) {
    return a.sheetCount < b.sheetCount;
  }
  if (Math.abs(a.lastSheetStripArea - b.lastSheetStripArea) > FIT_EPS) {
    return a.lastSheetStripArea < b.lastSheetStripArea;
  }
  if (Math.abs(a.totalStripArea - b.totalStripArea) > FIT_EPS) {
    return a.totalStripArea < b.totalStripArea;
  }
  if (a.transposed !== b.transposed) return !a.transposed;
  return false;
}

function comparePlacedPieces(a: PlacedPiece, b: PlacedPiece): number {
  if (Math.abs(a.y - b.y) > FIT_EPS) return a.y - b.y;
  if (Math.abs(a.x - b.x) > FIT_EPS) return a.x - b.x;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return a.copy - b.copy;
}

function materializePlacements(
  raw: RawPlacement[],
  metas: PieceMeta[],
  transposed: boolean,
): PlacedPiece[] {
  const result: PlacedPiece[] = new Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    const r = raw[i];
    const meta = metas[r.pieceIndex];
    result[i] = transposed
      ? {
          id: meta.id,
          name: meta.name,
          copy: r.copy,
          x: r.y,
          y: r.x,
          width: r.h,
          height: r.w,
          rotated: r.rotated,
        }
      : {
          id: meta.id,
          name: meta.name,
          copy: r.copy,
          x: r.x,
          y: r.y,
          width: r.w,
          height: r.h,
          rotated: r.rotated,
        };
  }
  result.sort(comparePlacedPieces);
  return result;
}

function classifySheetUnplacedReason(
  width: number,
  height: number,
  canRotate: boolean,
  sheetWidth: number,
  sheetLength: number,
): UnplacedPiece["reason"] {
  const rotatedFits =
    height <= sheetWidth + FIT_EPS && width <= sheetLength + FIT_EPS;
  if (!canRotate) {
    if (rotatedFits) return "fits-if-rotated";
    const tooWide = width > sheetWidth + FIT_EPS;
    const tooLong = height > sheetLength + FIT_EPS;
    if (tooWide && tooLong) return "too-big";
    return tooWide ? "too-wide" : "too-long";
  }

  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);
  if (minDim > sheetWidth + FIT_EPS && maxDim <= sheetLength + FIT_EPS) {
    return "too-wide";
  }
  if (minDim > sheetLength + FIT_EPS && maxDim <= sheetWidth + FIT_EPS) {
    return "too-long";
  }
  return "too-big";
}

export function layoutOnBolt(
  pieces: LayoutPiece[],
  options: {
    fabricWidth: number;
    selvage?: number;
    gap?: number;
    squareUp?: number;
  },
): BoltLayout {
  const fabricWidth = sanitizeNonNegative(options.fabricWidth, 0);
  const selvage = sanitizeNonNegative(options.selvage, 1);
  const gap = sanitizeNonNegative(options.gap, 0.25);
  const squareUp = sanitizeNonNegative(options.squareUp, 1);
  const usableWidth = Math.max(0, fabricWidth - selvage * 2);

  const metas: PieceMeta[] = [];
  const items: PackItem[] = [];
  const unplaced: UnplacedPiece[] = [];
  const copyCounters = new Map<string, number>();
  let anyRotatable = false;

  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    if (
      !Number.isFinite(piece.quantity) ||
      !Number.isFinite(piece.width) ||
      !Number.isFinite(piece.height) ||
      piece.width <= 0 ||
      piece.height <= 0
    ) {
      continue;
    }
    const qty = Math.floor(piece.quantity);
    if (qty <= 0) continue;

    const fitUpright = piece.width <= usableWidth + FIT_EPS;
    const fitRotatedDim = piece.height <= usableWidth + FIT_EPS;
    const fitRotated = piece.canRotate && fitRotatedDim;

    if (!fitUpright && !fitRotated) {
      unplaced.push({
        id: piece.id,
        name: piece.name,
        quantity: qty,
        reason: !piece.canRotate && fitRotatedDim ? "fits-if-rotated" : "too-wide",
      });
      continue;
    }

    const pieceIndex = metas.length;
    metas.push({ id: piece.id, name: piece.name });
    if (fitUpright && fitRotated && Math.abs(piece.width - piece.height) > FIT_EPS) {
      anyRotatable = true;
    }

    const baseCopy = copyCounters.get(piece.id) ?? 0;
    copyCounters.set(piece.id, baseCopy + qty);

    for (let c = 1; c <= qty; c += 1) {
      items.push({
        pieceIndex,
        copy: baseCopy + c,
        w: piece.width,
        h: piece.height,
        canRotate: piece.canRotate,
        fitUpright,
        fitRotated,
      });
    }
  }

  if (items.length === 0) {
    return {
      usableWidth,
      lengthInches: 0,
      buyYards: 0,
      usedArea: 0,
      efficiency: 0,
      placed: [],
      unplaced,
    };
  }

  const policies = anyRotatable ? ROTATABLE_BOLT_POLICIES : SINGLE_POLICY;
  const rules: ReadonlyArray<{ rule: ShelfRule; expand: boolean }> = [
    { rule: "bhf", expand: false },
    { rule: "bwf", expand: true },
    { rule: "ff", expand: true },
  ];

  let best: BoltCandidateResult | null = null;

  for (let pi = 0; pi < policies.length; pi += 1) {
    const prepared = prepareItems(items, policies[pi]);
    for (let si = 0; si < SORT_KEYS.length; si += 1) {
      const sorted = sortPreparedItems(prepared, SORT_KEYS[si]);
      for (let ri = 0; ri < rules.length; ri += 1) {
        const { rule, expand } = rules[ri];
        const candidate = packBoltTrial(
          sorted,
          usableWidth,
          gap,
          rule,
          expand,
        );
        if (isBetterBoltResult(candidate, best)) {
          best = candidate;
        }
      }
    }
  }

  const placed = materializePlacements(best!.placements, metas, false);
  const lengthInches = best!.contentLength + squareUp;
  const buyYards = roundUpToEighthYard(lengthInches);

  let usedArea = 0;
  for (let i = 0; i < placed.length; i += 1) {
    usedArea += placed[i].width * placed[i].height;
  }

  const totalArea = usableWidth * lengthInches;
  const efficiency =
    totalArea > 0 ? Math.min(1, usedArea / totalArea) : 0;

  return {
    usableWidth,
    lengthInches,
    buyYards,
    usedArea,
    efficiency,
    placed,
    unplaced,
  };
}

export function layoutOnSheets(
  pieces: LayoutPiece[],
  options: {
    width: number;
    length: number;
    gap?: number;
    maxSheets?: number;
  },
): SheetLayout {
  const sheetWidth = sanitizeNonNegative(options.width, 0);
  const sheetLength = sanitizeNonNegative(options.length, 0);
  const gap = sanitizeNonNegative(options.gap, 0);
  const maxSheets = Math.floor(sanitizeNonNegative(options.maxSheets, 60));

  const metas: PieceMeta[] = [];
  const normalItems: PackItem[] = [];
  const transposedItems: PackItem[] = [];
  const unplaced: UnplacedPiece[] = [];
  const copyCounters = new Map<string, number>();
  let anyRotatable = false;

  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i];
    if (
      !Number.isFinite(piece.quantity) ||
      !Number.isFinite(piece.width) ||
      !Number.isFinite(piece.height) ||
      piece.width <= 0 ||
      piece.height <= 0
    ) {
      continue;
    }
    const qty = Math.floor(piece.quantity);
    if (qty <= 0) continue;

    const fitUpright =
      piece.width <= sheetWidth + FIT_EPS &&
      piece.height <= sheetLength + FIT_EPS;
    const fitRotatedDim =
      piece.height <= sheetWidth + FIT_EPS &&
      piece.width <= sheetLength + FIT_EPS;
    const fitRotated = piece.canRotate && fitRotatedDim;

    if (!fitUpright && !fitRotated) {
      unplaced.push({
        id: piece.id,
        name: piece.name,
        quantity: qty,
        reason: classifySheetUnplacedReason(
          piece.width,
          piece.height,
          piece.canRotate,
          sheetWidth,
          sheetLength,
        ),
      });
      continue;
    }

    if (maxSheets <= 0) {
      unplaced.push({
        id: piece.id,
        name: piece.name,
        quantity: qty,
        reason: "too-big",
      });
      continue;
    }

    const pieceIndex = metas.length;
    metas.push({ id: piece.id, name: piece.name });
    if (fitUpright && fitRotated && Math.abs(piece.width - piece.height) > FIT_EPS) {
      anyRotatable = true;
    }

    const baseCopy = copyCounters.get(piece.id) ?? 0;
    copyCounters.set(piece.id, baseCopy + qty);

    for (let c = 1; c <= qty; c += 1) {
      const copy = baseCopy + c;
      normalItems.push({
        pieceIndex,
        copy,
        w: piece.width,
        h: piece.height,
        canRotate: piece.canRotate,
        fitUpright,
        fitRotated,
      });
      transposedItems.push({
        pieceIndex,
        copy,
        w: piece.height,
        h: piece.width,
        canRotate: piece.canRotate,
        fitUpright,
        fitRotated,
      });
    }
  }

  if (normalItems.length === 0) {
    return {
      sheetWidth,
      sheetLength,
      sheets: [],
      unplaced,
    };
  }

  const policies = anyRotatable ? ROTATABLE_SHEET_POLICIES : SINGLE_POLICY;
  const modes: ReadonlyArray<
    "first-sheet-bhf" | "best-sheet-bwf"
  > = ["first-sheet-bhf", "best-sheet-bwf"];

  let best: SheetCandidateResult | null = null;

  // Input-order baseline pass guarantees we never lose to naive input-order shelf stacking
  const inputPrepared = prepareItems(normalItems, "original");
  best = packSheetsTrial(
    inputPrepared,
    sheetWidth,
    sheetLength,
    gap,
    maxSheets,
    "first-sheet-fixed",
    false,
  );

  const runs: ReadonlyArray<{
    items: PackItem[];
    cw: number;
    cl: number;
    transposed: boolean;
  }> = [
    { items: normalItems, cw: sheetWidth, cl: sheetLength, transposed: false },
    { items: transposedItems, cw: sheetLength, cl: sheetWidth, transposed: true },
  ];

  for (let ri = 0; ri < runs.length; ri += 1) {
    const run = runs[ri];
    for (let pi = 0; pi < policies.length; pi += 1) {
      const prepared = prepareItems(run.items, policies[pi]);
      for (let si = 0; si < SORT_KEYS.length; si += 1) {
        const sorted = sortPreparedItems(prepared, SORT_KEYS[si]);
        for (let mi = 0; mi < modes.length; mi += 1) {
          const candidate = packSheetsTrial(
            sorted,
            run.cw,
            run.cl,
            gap,
            maxSheets,
            modes[mi],
            run.transposed,
          );
          if (isBetterSheetResult(candidate, best)) {
            best = candidate;
          }
        }
      }
    }
  }

  if (best!.unplacedItems.length > 0) {
    const countsByPiece = new Map<number, number>();
    for (let i = 0; i < best!.unplacedItems.length; i += 1) {
      const idx = best!.unplacedItems[i].pieceIndex;
      countsByPiece.set(idx, (countsByPiece.get(idx) ?? 0) + 1);
    }
    for (const [pieceIndex, quantity] of countsByPiece.entries()) {
      const meta = metas[pieceIndex];
      unplaced.push({
        id: meta.id,
        name: meta.name,
        quantity,
        reason: "too-big",
      });
    }
  }

  const sheets = best!.sheets.map((rawSheet) =>
    materializePlacements(rawSheet, metas, best!.transposed),
  );

  return {
    sheetWidth,
    sheetLength,
    sheets,
    unplaced,
  };
}
