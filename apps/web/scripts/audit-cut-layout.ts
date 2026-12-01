import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  layoutOnBolt,
  layoutOnSheets,
  type BoltLayout,
  type LayoutPiece,
  type PlacedPiece,
  type SheetLayout,
} from "../src/lib/sewing/cut-layout";

const EPS = 1e-6;
let checks = 0;

function check(condition: unknown, message: string): void {
  assert.ok(condition, message);
  checks += 1;
}

function checkEqual<T>(actual: T, expected: T, message: string): void {
  assert.deepStrictEqual(actual, expected, message);
  checks += 1;
}

function checkClose(
  actual: number,
  expected: number,
  message: string,
  tol = EPS,
): void {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${message}: expected ${expected}, got ${actual}`,
  );
  checks += 1;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertValidPlacements(
  placements: PlacedPiece[],
  pieces: LayoutPiece[],
  containerWidth: number,
  containerLength: number,
  gap: number,
  context: string,
): void {
  const byId = new Map<string, LayoutPiece>();
  for (const p of pieces) {
    if (
      Number.isFinite(p.quantity) &&
      Math.floor(p.quantity) > 0 &&
      Number.isFinite(p.width) &&
      p.width > 0 &&
      Number.isFinite(p.height) &&
      p.height > 0
    ) {
      byId.set(p.id, p);
    }
  }

  for (let i = 0; i < placements.length; i += 1) {
    const a = placements[i];
    const spec = byId.get(a.id);
    assert.ok(spec, `${context}: unknown piece id ${a.id}`);
    assert.ok(a.x >= -EPS, `${context}: x < 0 (${a.x})`);
    assert.ok(a.y >= -EPS, `${context}: y < 0 (${a.y})`);
    assert.ok(
      a.x + a.width <= containerWidth + EPS,
      `${context}: x+w (${a.x + a.width}) > width (${containerWidth})`,
    );
    assert.ok(
      a.y + a.height <= containerLength + EPS,
      `${context}: y+h (${a.y + a.height}) > length (${containerLength})`,
    );

    if (a.rotated) {
      assert.ok(spec.canRotate, `${context}: rotated non-rotatable piece ${a.id}`);
      assert.ok(
        Math.abs(a.width - spec.height) <= EPS &&
          Math.abs(a.height - spec.width) <= EPS,
        `${context}: rotated dims mismatch for ${a.id}`,
      );
    } else {
      assert.ok(
        Math.abs(a.width - spec.width) <= EPS &&
          Math.abs(a.height - spec.height) <= EPS,
        `${context}: upright dims mismatch for ${a.id}`,
      );
    }

    for (let j = i + 1; j < placements.length; j += 1) {
      const b = placements[j];
      const separated =
        a.x + a.width + gap <= b.x + EPS ||
        b.x + b.width + gap <= a.x + EPS ||
        a.y + a.height + gap <= b.y + EPS ||
        b.y + b.height + gap <= a.y + EPS;
      assert.ok(
        separated,
        `${context}: overlap/gap violation between ${a.id}#${a.copy} (${a.x},${a.y},${a.width}x${a.height}) and ${b.id}#${b.copy} (${b.x},${b.y},${b.width}x${b.height}) with gap=${gap}`,
      );
    }
  }
}

function assertCopiesConserved(
  pieces: LayoutPiece[],
  placed: PlacedPiece[],
  unplaced: { id: string; quantity: number }[],
  context: string,
): void {
  const requested = new Map<string, number>();
  for (const p of pieces) {
    if (
      !Number.isFinite(p.quantity) ||
      !Number.isFinite(p.width) ||
      !Number.isFinite(p.height) ||
      p.width <= 0 ||
      p.height <= 0
    ) {
      continue;
    }
    const q = Math.floor(p.quantity);
    if (q <= 0) continue;
    requested.set(p.id, (requested.get(p.id) ?? 0) + q);
  }

  const seenCopy = new Set<string>();
  const actual = new Map<string, number>();
  for (const p of placed) {
    const key = `${p.id}::${p.copy}`;
    assert.ok(!seenCopy.has(key), `${context}: duplicate copy ${key}`);
    seenCopy.add(key);
    actual.set(p.id, (actual.get(p.id) ?? 0) + 1);
  }
  for (const u of unplaced) {
    assert.ok(u.quantity > 0, `${context}: non-positive unplaced quantity`);
    actual.set(u.id, (actual.get(u.id) ?? 0) + u.quantity);
  }

  assert.equal(actual.size, requested.size, `${context}: piece id set mismatch`);
  for (const [id, qty] of requested.entries()) {
    assert.equal(actual.get(id), qty, `${context}: copy count mismatch for ${id}`);
  }
}

function naiveBoltLength(
  pieces: LayoutPiece[],
  usableWidth: number,
  gap: number,
  squareUp: number,
  preferShortHeight: boolean,
): number {
  let count = 0;
  let totalHeight = 0;
  for (const p of pieces) {
    if (
      !Number.isFinite(p.quantity) ||
      !Number.isFinite(p.width) ||
      !Number.isFinite(p.height) ||
      p.width <= 0 ||
      p.height <= 0
    ) {
      continue;
    }
    const q = Math.floor(p.quantity);
    if (q <= 0) continue;
    const fitU = p.width <= usableWidth + 1e-9;
    const fitR = p.canRotate && p.height <= usableWidth + 1e-9;
    if (!fitU && !fitR) continue;

    let h: number;
    if (fitU && fitR) {
      h = preferShortHeight ? Math.min(p.width, p.height) : p.height;
    } else if (fitU) {
      h = p.height;
    } else {
      h = p.width;
    }
    totalHeight += h * q;
    count += q;
  }
  if (count === 0) return 0;
  return totalHeight + (count - 1) * gap + squareUp;
}

function naiveSheetCount(
  pieces: LayoutPiece[],
  sheetWidth: number,
  sheetLength: number,
  gap: number,
): number {
  let sheets = 0;
  let usedY = 0;
  for (const p of pieces) {
    if (
      !Number.isFinite(p.quantity) ||
      !Number.isFinite(p.width) ||
      !Number.isFinite(p.height) ||
      p.width <= 0 ||
      p.height <= 0
    ) {
      continue;
    }
    const q = Math.floor(p.quantity);
    if (q <= 0) continue;
    const fitU = p.width <= sheetWidth + 1e-9 && p.height <= sheetLength + 1e-9;
    const fitR =
      p.canRotate &&
      p.height <= sheetWidth + 1e-9 &&
      p.width <= sheetLength + 1e-9;
    if (!fitU && !fitR) continue;
    const h = fitU ? p.height : p.width;

    for (let c = 0; c < q; c += 1) {
      if (sheets === 0) {
        sheets = 1;
        usedY = h;
      } else if (usedY + gap + h <= sheetLength + 1e-9) {
        usedY += gap + h;
      } else {
        sheets += 1;
        usedY = h;
      }
    }
  }
  return sheets;
}

function auditBoltInvariants(
  pieces: LayoutPiece[],
  options: { fabricWidth: number; selvage?: number; gap?: number; squareUp?: number },
  res: BoltLayout,
  context: string,
): void {
  const selvage = options.selvage ?? 1;
  const gap = options.gap ?? 0.25;
  const squareUp = options.squareUp ?? 1;
  const usableWidth = Math.max(0, options.fabricWidth - 2 * selvage);

  checkClose(res.usableWidth, usableWidth, `${context}: usableWidth`);
  assertCopiesConserved(pieces, res.placed, res.unplaced, context);
  checks += 1;

  if (res.placed.length === 0) {
    checkEqual(res.lengthInches, 0, `${context}: empty lengthInches`);
    checkEqual(res.buyYards, 0, `${context}: empty buyYards`);
    checkEqual(res.usedArea, 0, `${context}: empty usedArea`);
    checkEqual(res.efficiency, 0, `${context}: empty efficiency`);
  } else {
    const contentLength = res.lengthInches - squareUp;
    assertValidPlacements(
      res.placed,
      pieces,
      usableWidth,
      contentLength,
      gap,
      context,
    );
    checks += 1;

    let expectedArea = 0;
    let maxBottom = 0;
    for (const p of res.placed) {
      expectedArea += p.width * p.height;
      maxBottom = Math.max(maxBottom, p.y + p.height);
    }
    checkClose(res.lengthInches, maxBottom + squareUp, `${context}: lengthInches`);
    checkClose(res.usedArea, expectedArea, `${context}: usedArea`);
    check(
      res.efficiency > 0 && res.efficiency <= 1 + EPS,
      `${context}: efficiency in (0, 1]`,
    );

    const naiveOrig = naiveBoltLength(pieces, usableWidth, gap, squareUp, false);
    const naiveShort = naiveBoltLength(pieces, usableWidth, gap, squareUp, true);
    check(
      res.lengthInches <= naiveOrig + EPS,
      `${context}: length ${res.lengthInches} > naiveOrig ${naiveOrig}`,
    );
    check(
      res.lengthInches <= naiveShort + EPS,
      `${context}: length ${res.lengthInches} > naiveShort ${naiveShort}`,
    );
  }
}

function auditSheetInvariants(
  pieces: LayoutPiece[],
  options: { width: number; length: number; gap?: number; maxSheets?: number },
  res: SheetLayout,
  context: string,
): void {
  const gap = options.gap ?? 0;
  const maxSheets = options.maxSheets ?? 60;
  const allPlaced = res.sheets.flat();

  checkClose(res.sheetWidth, options.width, `${context}: sheetWidth`);
  checkClose(res.sheetLength, options.length, `${context}: sheetLength`);
  check(
    res.sheets.length <= maxSheets,
    `${context}: exceeded maxSheets (${res.sheets.length} > ${maxSheets})`,
  );
  assertCopiesConserved(pieces, allPlaced, res.unplaced, context);
  checks += 1;

  for (let si = 0; si < res.sheets.length; si += 1) {
    assert.ok(res.sheets[si].length > 0, `${context}: empty sheet at ${si}`);
    assertValidPlacements(
      res.sheets[si],
      pieces,
      options.width,
      options.length,
      gap,
      `${context}[sheet ${si}]`,
    );
  }
  checks += 1;
}

// ============================================================================
// 1. Hand-written Bolt Cases
// ============================================================================

{
  // Two 18.5x14.5 panels on 44in bolt = one shelf, 14.5 + 1 = 15.5in -> 0.5 yd
  const pieces: LayoutPiece[] = [
    { id: "body", name: "Body Panel", quantity: 2, width: 18.5, height: 14.5, canRotate: false },
  ];
  const res = layoutOnBolt(pieces, { fabricWidth: 44 });
  auditBoltInvariants(pieces, { fabricWidth: 44 }, res, "two-body-panels");
  checkEqual(res.placed.length, 2, "two body panels placed");
  checkEqual(res.unplaced.length, 0, "no unplaced body panels");
  checkClose(res.placed[0].y, 0, "panel 1 on first shelf");
  checkClose(res.placed[1].y, 0, "panel 2 on same shelf");
  checkClose(res.lengthInches, 15.5, "14.5 + 1 = 15.5in");
  checkEqual(res.buyYards, 0.5, "15.5in rounds to 0.5 yd");
}

{
  // 48in-wide piece on 44in bolt -> too-wide
  const pieces: LayoutPiece[] = [
    { id: "huge", name: "Huge Panel", quantity: 2, width: 48, height: 45, canRotate: true },
  ];
  const res = layoutOnBolt(pieces, { fabricWidth: 44 });
  auditBoltInvariants(pieces, { fabricWidth: 44 }, res, "too-wide-bolt");
  checkEqual(res.placed.length, 0, "48in piece not placed");
  checkEqual(res.unplaced.length, 1, "one unplaced entry");
  checkEqual(res.unplaced[0].reason, "too-wide", "reason is too-wide");
  checkEqual(res.unplaced[0].quantity, 2, "quantity preserved");
  checkEqual(res.lengthInches, 0, "no squareUp when nothing placed");
  checkEqual(res.buyYards, 0, "0 yd when nothing placed");
}

{
  // Non-rotatable piece that only fits sideways -> fits-if-rotated
  const pieces: LayoutPiece[] = [
    { id: "wide-strip", name: "Wide Strip", quantity: 1, width: 45, height: 10, canRotate: false },
  ];
  const res = layoutOnBolt(pieces, { fabricWidth: 44 });
  auditBoltInvariants(pieces, { fabricWidth: 44 }, res, "fits-if-rotated-bolt");
  checkEqual(res.placed.length, 0, "not placed when canRotate=false");
  checkEqual(res.unplaced[0].reason, "fits-if-rotated", "reason fits-if-rotated");

  // Same piece with canRotate=true fits rotated
  const rotPieces = [{ ...pieces[0], canRotate: true }];
  const resRot = layoutOnBolt(rotPieces, { fabricWidth: 44 });
  auditBoltInvariants(rotPieces, { fabricWidth: 44 }, resRot, "rotated-fit-bolt");
  checkEqual(resRot.placed.length, 1, "placed when canRotate=true");
  checkEqual(resRot.placed[0].rotated, true, "marked rotated");
  checkClose(resRot.placed[0].width, 10, "rotated width = 10");
  checkClose(resRot.placed[0].height, 45, "rotated height = 45");
}

{
  // Exact 18.0in -> 0.5 yd (not 5/8 yd), including float drift guard
  const exactPieces: LayoutPiece[] = [
    { id: "exact", name: "Exact", quantity: 1, width: 20, height: 17, canRotate: false },
  ];
  const exactRes = layoutOnBolt(exactPieces, { fabricWidth: 44, squareUp: 1 });
  checkClose(exactRes.lengthInches, 18.0, "exact 18.0in");
  checkEqual(exactRes.buyYards, 0.5, "18.0in is 1/2 yd not 5/8");

  const driftPieces: LayoutPiece[] = [
    { id: "drift", name: "Drift", quantity: 3, width: 30, height: 17 / 3, canRotate: false },
  ];
  const driftRes = layoutOnBolt(driftPieces, {
    fabricWidth: 44,
    gap: 0,
    squareUp: 1,
  });
  checkClose(driftRes.lengthInches, 18.0, "3*(17/3)+1 = 18.0in");
  checkEqual(driftRes.buyYards, 0.5, "float-drift 18.0in still 1/2 yd");

  const overPieces: LayoutPiece[] = [
    { id: "over", name: "Over", quantity: 1, width: 20, height: 17.01, canRotate: false },
  ];
  const overRes = layoutOnBolt(overPieces, { fabricWidth: 44, squareUp: 1 });
  checkEqual(overRes.buyYards, 0.625, "18.01in rounds up to 5/8 yd");
}

{
  // Long narrow straps (6 x 36) rotated across bolt width
  const straps: LayoutPiece[] = [
    { id: "strap", name: "Strap", quantity: 2, width: 6, height: 36, canRotate: true },
  ];
  const res = layoutOnBolt(straps, { fabricWidth: 44 });
  auditBoltInvariants(straps, { fabricWidth: 44 }, res, "long-straps");
  checkClose(res.lengthInches, 13.25, "two rotated 36x6 straps = 6+0.25+6+1 = 13.25in");
  checkEqual(res.buyYards, 0.375, "13.25in -> 3/8 yd");
  check(res.placed.every((p) => p.rotated), "both straps rotated");
}

{
  // Column stacking & sub-row stacking within a single shelf
  const pieces: LayoutPiece[] = [
    { id: "tall", name: "Tall Panel", quantity: 1, width: 18, height: 16, canRotate: false },
    { id: "med", name: "Medium Pocket", quantity: 1, width: 18, height: 9, canRotate: false },
    { id: "sq", name: "Small Tab", quantity: 3, width: 5, height: 5, canRotate: false },
  ];
  const res = layoutOnBolt(pieces, { fabricWidth: 44, gap: 0.25, squareUp: 1 });
  auditBoltInvariants(pieces, { fabricWidth: 44, gap: 0.25, squareUp: 1 }, res, "column-subrow-stacking");
  checkClose(res.lengthInches, 17, "all pieces share one 16in shelf + 1in squareUp");
}

{
  // Gap never required at fabric edges (exact 42in fit and 20.875 + 0.25 + 20.875 = 42)
  const fullWidth: LayoutPiece[] = [
    { id: "full", name: "Full Width", quantity: 1, width: 42, height: 10, canRotate: false },
  ];
  const fullRes = layoutOnBolt(fullWidth, { fabricWidth: 44, selvage: 1, gap: 0.25 });
  auditBoltInvariants(fullWidth, { fabricWidth: 44, selvage: 1, gap: 0.25 }, fullRes, "edge-gap-full");
  checkEqual(fullRes.placed.length, 1, "42in fits in 42in usable width");

  const exactPair: LayoutPiece[] = [
    { id: "half", name: "Half", quantity: 2, width: 20.875, height: 10, canRotate: false },
  ];
  const pairRes = layoutOnBolt(exactPair, { fabricWidth: 44, selvage: 1, gap: 0.25 });
  auditBoltInvariants(exactPair, { fabricWidth: 44, selvage: 1, gap: 0.25 }, pairRes, "edge-gap-pair");
  checkClose(pairRes.lengthInches, 11, "exact pair fits on single shelf");
}

{
  // Invalid inputs ignored
  const messy: LayoutPiece[] = [
    { id: "z1", name: "Zero Qty", quantity: 0, width: 10, height: 10, canRotate: true },
    { id: "z2", name: "Neg Qty", quantity: -2, width: 10, height: 10, canRotate: true },
    { id: "z3", name: "NaN Width", quantity: 2, width: Number.NaN, height: 10, canRotate: true },
    { id: "z4", name: "Zero Height", quantity: 2, width: 10, height: 0, canRotate: true },
    { id: "z5", name: "Inf Height", quantity: 2, width: 10, height: Number.POSITIVE_INFINITY, canRotate: true },
    { id: "ok", name: "Valid", quantity: 1, width: 10, height: 8, canRotate: false },
  ];
  const res = layoutOnBolt(messy, { fabricWidth: 44 });
  auditBoltInvariants(messy, { fabricWidth: 44 }, res, "invalid-ignored");
  checkEqual(res.placed.length, 1, "only valid piece placed");
  checkEqual(res.unplaced.length, 0, "invalid pieces ignored, not unplaced");
}

// ============================================================================
// 2. Hand-written Fat Quarter (21 x 18) & Sheet Cases
// ============================================================================

{
  // Four 10x8.5 pieces on one 21x18 fat quarter
  const fqPieces: LayoutPiece[] = [
    { id: "p", name: "Panel", quantity: 4, width: 10, height: 8.5, canRotate: false },
  ];
  const res = layoutOnSheets(fqPieces, { width: 21, length: 18, gap: 0 });
  auditSheetInvariants(fqPieces, { width: 21, length: 18, gap: 0 }, res, "fq-4-panels");
  checkEqual(res.sheets.length, 1, "4 panels fit on 1 fat quarter");
  checkEqual(res.unplaced.length, 0, "no unplaced on FQ");
}

{
  // FQ rotation & unplaced reasons
  const fqReasons: LayoutPiece[] = [
    { id: "rot-only", name: "Rot Only", quantity: 1, width: 18, height: 20, canRotate: false },
    { id: "too-w", name: "Too Wide", quantity: 1, width: 22, height: 10, canRotate: false },
    { id: "too-l", name: "Too Long", quantity: 1, width: 10, height: 22, canRotate: false },
    { id: "too-b", name: "Too Big", quantity: 1, width: 22, height: 20, canRotate: false },
    { id: "sq-long", name: "Sq Long", quantity: 1, width: 20, height: 20, canRotate: true },
    { id: "ok", name: "OK", quantity: 1, width: 18, height: 20, canRotate: true },
  ];
  const res = layoutOnSheets(fqReasons, { width: 21, length: 18 });
  auditSheetInvariants(fqReasons, { width: 21, length: 18 }, res, "fq-reasons");
  checkEqual(res.sheets.length, 1, "rotatable 18x20 placed on 1 FQ");
  checkEqual(res.sheets[0][0].rotated, true, "18x20 rotated to 20x18");
  const byId = new Map(res.unplaced.map((u) => [u.id, u.reason]));
  checkEqual(byId.get("rot-only"), "fits-if-rotated", "FQ fits-if-rotated");
  checkEqual(byId.get("too-w"), "too-wide", "FQ too-wide");
  checkEqual(byId.get("too-l"), "too-long", "FQ too-long");
  checkEqual(byId.get("too-b"), "too-big", "FQ too-big");
  checkEqual(byId.get("sq-long"), "too-long", "FQ 20x20 too-long");
}

{
  // FQ vertical-strip (transposed) packing wins: fits all 4 pieces on 1 FQ
  const verticalFq: LayoutPiece[] = [
    { id: "a", name: "A", quantity: 1, width: 15, height: 10, canRotate: false },
    { id: "b", name: "B", quantity: 1, width: 15, height: 8, canRotate: false },
    { id: "c", name: "C", quantity: 1, width: 6, height: 12, canRotate: false },
    { id: "d", name: "D", quantity: 1, width: 6, height: 6, canRotate: false },
  ];
  const res = layoutOnSheets(verticalFq, { width: 21, length: 18, gap: 0 });
  auditSheetInvariants(verticalFq, { width: 21, length: 18, gap: 0 }, res, "fq-transposed");
  checkEqual(res.sheets.length, 1, "vertical guillotine fits all 4 pieces on 1 FQ");
}

{
  // maxSheets cap conserves copies
  const many: LayoutPiece[] = [
    { id: "big", name: "Big", quantity: 10, width: 15, height: 15, canRotate: true },
  ];
  const res = layoutOnSheets(many, { width: 21, length: 18, maxSheets: 3 });
  auditSheetInvariants(many, { width: 21, length: 18, maxSheets: 3 }, res, "fq-max-sheets");
  checkEqual(res.sheets.length, 3, "capped at 3 sheets");
  checkEqual(res.unplaced.length, 1, "overflow reported as unplaced");
  checkEqual(res.unplaced[0].quantity, 7, "7 overflow copies conserved");
}

{
  // FFD counterexample: [6, 3, 3, 5, 4, 3] on 10x12 should still fit in 2 sheets
  const ffdCase: LayoutPiece[] = [
    { id: "a", name: "A", quantity: 1, width: 10, height: 6, canRotate: false },
    { id: "b", name: "B", quantity: 2, width: 10, height: 3, canRotate: false },
    { id: "c", name: "C", quantity: 1, width: 10, height: 5, canRotate: false },
    { id: "d", name: "D", quantity: 1, width: 10, height: 4, canRotate: false },
    { id: "e", name: "E", quantity: 1, width: 10, height: 3, canRotate: false },
  ];
  const res = layoutOnSheets(ffdCase, { width: 10, length: 12, gap: 0 });
  auditSheetInvariants(ffdCase, { width: 10, length: 12, gap: 0 }, res, "sheet-ffd-counterexample");
  checkEqual(res.sheets.length, 2, "fits in 2 sheets (never worse than input-order naive)");
}

{
  // Determinism check
  const sample: LayoutPiece[] = [
    { id: "b", name: "Body", quantity: 2, width: 17.5, height: 14, canRotate: false },
    { id: "s", name: "Strap", quantity: 4, width: 4.5, height: 32, canRotate: true },
    { id: "p", name: "Pocket", quantity: 3, width: 9.25, height: 7.5, canRotate: true },
    { id: "t", name: "Tab", quantity: 6, width: 3, height: 4.5, canRotate: true },
  ];
  const bolt1 = layoutOnBolt(sample, { fabricWidth: 44 });
  const bolt2 = layoutOnBolt(sample, { fabricWidth: 44 });
  checkEqual(bolt1, bolt2, "layoutOnBolt is deterministic");

  const fq1 = layoutOnSheets(sample, { width: 21, length: 18, gap: 0.25 });
  const fq2 = layoutOnSheets(sample, { width: 21, length: 18, gap: 0.25 });
  checkEqual(fq1, fq2, "layoutOnSheets is deterministic");
}

// ============================================================================
// 3. 400 Seeded-Random Cases (200 Bolt + 200 Sheet)
// ============================================================================

const rand = mulberry32(20261130);

function randomQuarter(min: number, max: number): number {
  const val = min + rand() * (max - min);
  return Math.round(val * 4) / 4;
}

// 200 seeded-random bolt cases
const boltWidths = [36, 42, 44, 45, 54, 58, 60];
for (let tc = 0; tc < 200; tc += 1) {
  const fabricWidth = boltWidths[Math.floor(rand() * boltWidths.length)];
  const selvage = [0, 0.5, 1, 1.5][Math.floor(rand() * 4)];
  const gap = [0, 0.125, 0.25, 0.5][Math.floor(rand() * 4)];
  const squareUp = [0, 0.5, 1, 2][Math.floor(rand() * 4)];
  const pieceCount = 1 + Math.floor(rand() * 10);

  const pieces: LayoutPiece[] = [];
  for (let i = 0; i < pieceCount; i += 1) {
    const isStrap = rand() < 0.2;
    const width = isStrap ? randomQuarter(1.5, 6) : randomQuarter(2, fabricWidth * 0.75);
    const height = isStrap ? randomQuarter(18, 44) : randomQuarter(2, 28);
    pieces.push({
      id: `p${i}`,
      name: `Piece ${i}`,
      quantity: 1 + Math.floor(rand() * 8),
      width,
      height,
      canRotate: rand() < 0.65,
    });
  }

  const options = { fabricWidth, selvage, gap, squareUp };
  const res = layoutOnBolt(pieces, options);
  auditBoltInvariants(pieces, options, res, `rand-bolt-${tc}`);
}

// 200 seeded-random sheet cases
const sheetDims: ReadonlyArray<[number, number]> = [
  [21, 18],
  [18, 21],
  [22, 18],
  [20, 20],
  [36, 24],
];
for (let tc = 0; tc < 200; tc += 1) {
  const [width, length] = sheetDims[Math.floor(rand() * sheetDims.length)];
  const gap = [0, 0.125, 0.25][Math.floor(rand() * 3)];
  const pieceCount = 1 + Math.floor(rand() * 8);

  const pieces: LayoutPiece[] = [];
  for (let i = 0; i < pieceCount; i += 1) {
    pieces.push({
      id: `s${i}`,
      name: `SheetPiece ${i}`,
      quantity: 1 + Math.floor(rand() * 6),
      width: randomQuarter(1.5, width * 1.1),
      height: randomQuarter(1.5, length * 1.1),
      canRotate: rand() < 0.65,
    });
  }

  const options = { width, length, gap, maxSheets: 60 };
  const res = layoutOnSheets(pieces, options);
  auditSheetInvariants(pieces, options, res, `rand-sheet-${tc}`);

  const hasOverflow = res.unplaced.some((u) => {
    const spec = pieces.find((p) => p.id === u.id)!;
    const fitU = spec.width <= width + 1e-9 && spec.height <= length + 1e-9;
    const fitR =
      spec.canRotate && spec.height <= width + 1e-9 && spec.width <= length + 1e-9;
    return fitU || fitR;
  });
  if (!hasOverflow) {
    const naive = naiveSheetCount(pieces, width, length, gap);
    check(
      res.sheets.length <= naive,
      `rand-sheet-${tc}: sheets ${res.sheets.length} > naive ${naive}`,
    );
  }
}

// ============================================================================
// 4. Performance Benchmark (12 piece types / 120 total copies, < 15ms)
// ============================================================================

{
  const stressPieces: LayoutPiece[] = [
    { id: "body", name: "Exterior Body", quantity: 8, width: 18.5, height: 14.5, canRotate: false },
    { id: "lining", name: "Lining Body", quantity: 8, width: 18.5, height: 14.5, canRotate: false },
    { id: "gusset", name: "Side Gusset", quantity: 8, width: 6.5, height: 26, canRotate: true },
    { id: "strap", name: "Webbing Strap", quantity: 10, width: 4.5, height: 36, canRotate: true },
    { id: "pocket", name: "Slip Pocket", quantity: 10, width: 11.25, height: 8.75, canRotate: true },
    { id: "zip-panel", name: "Zipper Panel", quantity: 10, width: 16, height: 3.5, canRotate: true },
    { id: "facing", name: "Top Facing", quantity: 10, width: 18, height: 4, canRotate: false },
    { id: "base", name: "Base Panel", quantity: 8, width: 14, height: 6.5, canRotate: true },
    { id: "tab", name: "D-Ring Tab", quantity: 16, width: 2.5, height: 4, canRotate: true },
    { id: "zip-tab", name: "Zipper End Tab", quantity: 12, width: 2, height: 2.5, canRotate: true },
    { id: "card", name: "Card Slot", quantity: 10, width: 5.5, height: 4.25, canRotate: false },
    { id: "key", name: "Key Leash", quantity: 10, width: 2.25, height: 12, canRotate: true },
  ];
  const totalCopies = stressPieces.reduce((sum, p) => sum + p.quantity, 0);
  checkEqual(stressPieces.length, 12, "12 piece types in benchmark");
  checkEqual(totalCopies, 120, "120 total copies in benchmark");

  // Warmup
  layoutOnBolt(stressPieces, { fabricWidth: 44 });
  layoutOnSheets(stressPieces, { width: 21, length: 18, gap: 0.25, maxSheets: 60 });

  const runs = 10;
  const boltStart = performance.now();
  let lastBolt!: BoltLayout;
  for (let i = 0; i < runs; i += 1) {
    lastBolt = layoutOnBolt(stressPieces, { fabricWidth: 44 });
  }
  const boltAvgMs = (performance.now() - boltStart) / runs;
  auditBoltInvariants(stressPieces, { fabricWidth: 44 }, lastBolt, "perf-bolt");
  check(
    boltAvgMs < 15,
    `layoutOnBolt 12x120 took ${boltAvgMs.toFixed(2)}ms (limit 15ms)`,
  );

  // Sheet stress test with 12 types / 120 copies that fit on FQ
  const sheetStressPieces = stressPieces.map((p) => ({
    ...p,
    width: Math.min(p.width, 16),
    height: Math.min(p.height, 14),
  }));
  const sheetStart = performance.now();
  let lastSheet!: SheetLayout;
  for (let i = 0; i < runs; i += 1) {
    lastSheet = layoutOnSheets(sheetStressPieces, {
      width: 21,
      length: 18,
      gap: 0.25,
      maxSheets: 60,
    });
  }
  const sheetAvgMs = (performance.now() - sheetStart) / runs;
  auditSheetInvariants(
    sheetStressPieces,
    { width: 21, length: 18, gap: 0.25, maxSheets: 60 },
    lastSheet,
    "perf-sheets",
  );
  check(
    sheetAvgMs < 15,
    `layoutOnSheets 12x120 took ${sheetAvgMs.toFixed(2)}ms (limit 15ms)`,
  );
}

console.log(`${checks} cut-layout checks passed`);
