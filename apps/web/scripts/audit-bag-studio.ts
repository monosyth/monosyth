import assert from "node:assert/strict";
import { formatInches } from "../src/lib/sewing/bag-pattern";
import { bagHasHandles, boxyZipperOf, decodeBagStudioShare, encodeBagStudioShare, normalizeBagStudioSnapshot, parseBagStudioState, type BagStudioSnapshot } from "../src/lib/sewing/bag-studio-storage";
import { MAX_PATCH_COLORS, MIN_PATCH_COLORS, patchAt, patchIndex, resizePatches, wholePatches } from "../src/lib/sewing/patch-colors";
import { calculateOuterPanelComposition, fitGridToPatch, fitPatchToGrid, patchStarts, startEdges } from "../src/lib/sewing/panel-composition";
import { defaultStudioSnapshot, starters } from "../src/components/app/bag-studio/constants";
import { deriveBag, fabricNeeds, planFor, planText, shoppingList, yards } from "../src/components/app/bag-studio/derive";
import { fieldInches, parseInches, pretty } from "../src/components/app/bag-studio/format";
import { patternPageCount, patternPages, patternSvg } from "../src/components/app/bag-studio/print-pattern";
import { coverWithPatches, cutLimits, roundCuts, setBoxyMethod, setCut, setFinished, setSeamAllowance, setTaper, sizeLimits } from "../src/components/app/bag-studio/sizing";

let checks = 0;
const yes = (value: unknown, message: string) => { assert.ok(value, message); checks += 1; };
const near = (left: number, right: number, message: string) => yes(Math.abs(left - right) < 0.0001, `${message}: ${left} vs ${right}`);

// Every starting point is sewable as it comes, lays out completely, and reads cleanly.
for (const { id, name, snapshot } of starters) {
  const bag = deriveBag(snapshot);
  yes(bag.ready, `${id} has no problems: ${bag.problems.join(" ")}`);
  yes(bag.easyCuts, `${id} cuts on the ruler: ${bag.plan.cutWidth} × ${bag.plan.cutHeight}`);
  yes(new Set(bag.pieces.map((piece) => piece.id)).size === bag.pieces.length, `${id} has unique piece ids`);
  for (const source of ["bolt", "fat-quarters"] as const) {
    const turned = { ...snapshot, fabricSettings: { ...snapshot.fabricSettings, source, allowFatQuarterRotation: true } };
    const needs = fabricNeeds(turned, bag);
    if (source === "bolt") yes(needs.every((need) => !need.problem), `${id} fits its fabric: ${needs.map((need) => need.problem).join(" ")}`);
    for (const need of needs) {
      const asked = need.pieces.reduce((sum, piece) => sum + piece.quantity, 0);
      const placed = need.bolt ? need.bolt.placed.length : (need.sheets?.sheets ?? []).flat().length;
      const missed = (need.bolt ?? need.sheets)!.unplaced.reduce((sum, piece) => sum + piece.quantity, 0);
      yes(placed + missed === asked, `${id} ${need.group} accounts for every piece`);
    }
    const text = planText(name, turned, bag, needs);
    yes(!/NaN|undefined|Infinity|—/.test(text), `${id} plan text is clean`);
    yes(shoppingList(turned, bag, needs).length >= 2, `${id} has a shopping list`);
  }
  const svg = patternSvg(snapshot, bag, `A & B <${name}>`);
  yes(svg.includes("A &amp; B &lt;") && !svg.includes("NaN"), `${id} SVG escapes names and has real numbers`);
  for (const paper of ["letter", "a4"] as const) {
    const pages = patternPageCount(bag, paper);
    const html = patternPages(snapshot, bag, name, paper);
    yes(html.split("<section>").length - 1 === pages.total, `${id} prints ${pages.total} ${paper} sheets`);
    yes(pages.columns * pages.stepX + 0.5 >= bag.plan.boundingCutWidth + 0.1 - 0.001, `${id} ${paper} sheets reach the far edge`);
    yes(pages.rows * pages.stepY + 0.5 >= bag.plan.cutHeight + 1.35 - 0.001, `${id} ${paper} sheets reach the bottom and test square`);
  }
  const shared = decodeBagStudioShare(encodeBagStudioShare(snapshot, name), defaultStudioSnapshot);
  assert.deepEqual(shared?.snapshot, { ...normalizeBagStudioSnapshot(snapshot, defaultStudioSnapshot) }, `${id} survives a share link`);
  checks += 1;
}

// Finished-size editing holds the other dimensions still, for both bodies and every seam.
const dopp = starters.find((item) => item.id === "dopp")!.snapshot;
for (const start of [defaultStudioSnapshot, dopp, { ...setBoxyMethod(dopp, "four-corner-cut", "halfway") }, { ...setBoxyMethod(dopp, "four-corner-cut", "top") }]) {
  for (const seam of [0.25, 0.375, 0.5]) for (const [key, value] of [["width", 11], ["height", 9.5], ["depth", 3.5]] as const) {
    const base = setSeamAllowance(start, seam);
    const before = planFor(base), after = planFor(setFinished(base, { [key]: value }));
    near(after.finishedBaseWidth, key === "width" ? value : before.finishedBaseWidth, `${key} edit, width`);
    near(after.finishedHeight, key === "height" ? value : before.finishedHeight, `${key} edit, height`);
    near(after.finishedDepth, key === "depth" ? value : before.finishedDepth, `${key} edit, depth`);
    near(planFor(base).finishedBaseWidth, planFor(start).finishedBaseWidth, "seam change keeps the finished width");
  }
  // Nothing reachable from the size controls can make an impossible panel.
  const [w, h, d] = (["width", "height", "depth"] as const).map((key) => sizeLimits[start.bodyRecipe][key]);
  for (const width of w) for (const height of h) for (const depth of d) {
    const bag = setFinished(start, { width, height, depth });
    yes(planFor(bag).valid, `${start.bodyRecipe} ${width} × ${height} × ${depth}: ${planFor(bag).warnings.join(" ")}`);
    for (const key of ["cutWidth", "cutHeight", "cornerCut"] as const) for (const limit of cutLimits(bag)[key]) {
      const cut = setCut({ ...bag, basis: "cut" }, key, limit);
      yes(planFor(cut).finishedBaseWidth > 0 && planFor(cut).finishedHeight > 0, `${start.bodyRecipe} ${key} limit ${limit} still makes a bag`);
    }
  }
  const odd = setFinished(start, { width: 11.3, height: 9.2, depth: 3.3 });
  yes(deriveBag(roundCuts(odd)).easyCuts, "rounding lands on the ruler");
}
// Changing how a boxy bag is made keeps its finished size, or its cut size when that leads.
{
  const bag = setFinished(dopp, { width: 10, height: 3, depth: 6 });
  const size = (snapshot: BagStudioSnapshot) => { const plan = planFor(snapshot); return [plan.finishedBaseWidth, plan.finishedHeight, plan.finishedDepth]; };
  for (const [method, zipper] of [["four-corner-cut", "top"], ["four-corner-cut", "halfway"], ["pinch-french-seam", "halfway"]] as const) {
    const made = setBoxyMethod(bag, method, zipper);
    assert.deepEqual(size(made), [10, 3, 6], `${method} ${zipper} keeps the finished size`); checks += 1;
    const derived = deriveBag(made);
    yes(derived.ready && !/NaN|undefined/.test(JSON.stringify(derived.steps)), `${method} ${zipper} is sewable`);
    yes(derived.steps.some((step) => step.title === "Cut the end notches") === (method === "four-corner-cut" && zipper === "halfway"), `${method} ${zipper} cuts the right corners`);
    yes(patternSvg(made, derived, "x").includes("NaN") === false, `${method} ${zipper} draws`);
    const cut = setBoxyMethod({ ...bag, basis: "cut" }, method, zipper);
    assert.deepEqual([cut.boxyDraft.cutWidth, cut.boxyDraft.cutHeight, cut.boxyDraft.cornerCut], [bag.boxyDraft.cutWidth, bag.boxyDraft.cutHeight, bag.boxyDraft.cornerCut], "cut sizes stay put"); checks += 1;
  }
  yes(boxyZipperOf({ boxyBoxingMethod: "pinch-french-seam", boxyZipper: "top" }) === "halfway", "pinching always carries the zipper down");
  yes(boxyZipperOf({ boxyBoxingMethod: "four-corner-cut" }) === "top", "older cut-corner bags keep a top zipper");
  const stored = normalizeBagStudioSnapshot({ ...dopp, boxyZipper: "halfway", boxyBoxingMethod: "four-corner-cut" }, defaultStudioSnapshot);
  yes(stored.boxyZipper === "halfway", "the choice is saved");
  yes(!("boxyZipper" in normalizeBagStudioSnapshot({ ...dopp, boxyZipper: "sideways" }, defaultStudioSnapshot)), "a broken choice is dropped");
}

// Patch colors: any number from 2 to 12, all of them used, none touching its twin, and every piece counted.
{
  const patchwork = starters.find((item) => item.id === "patchwork")!.snapshot;
  for (let count = MIN_PATCH_COLORS; count <= MAX_PATCH_COLORS; count += 1) {
    const patches = resizePatches(patchwork.fabrics!.patches, count);
    yes(patches.length === count && new Set(patches).size === count, `${count} different colors`);
    yes(normalizeBagStudioSnapshot({ ...patchwork, fabrics: { ...patchwork.fabrics!, patches } }, defaultStudioSnapshot).fabrics!.patches.length === count, `${count} colors are saved`);
    for (const mode of ["block-grid", "vertical-strips", "horizontal-strips"] as const) for (const scope of ["both", "front"] as const) {
      const rows = 12, columns = 12;
      const at = (row: number, column: number) => patchIndex(mode, row, column, count);
      const used = new Set<number>();
      for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
        used.add(at(row, column));
        if (mode !== "horizontal-strips" && column) yes(at(row, column) !== at(row, column - 1), `${mode} ${count}: neighbors across differ`);
        if (mode !== "vertical-strips" && row) yes(at(row, column) !== at(row - 1, column), `${mode} ${count}: neighbors down differ`);
      }
      yes(used.size === count, `${mode} uses all ${count} colors`);
      const bag = { ...patchwork, fabrics: { ...patchwork.fabrics!, patches }, outerDesign: { ...patchwork.outerDesign, mode, scope, rows, columns } };
      const derived = deriveBag(bag), cut = derived.pieces.filter((piece) => piece.group === "patchwork");
      const total = cut.reduce((sum, piece) => sum + piece.quantity, 0);
      const expected = derived.composition.cutPieces.filter((piece) => /patch|strip/i.test(piece.name)).reduce((sum, piece) => sum + piece.quantity, 0);
      yes(total === expected, `${mode} ${scope} ${count}: ${total} of ${expected} pieces listed`);
      yes(new Set(cut.map((piece) => piece.id)).size === cut.length, `${mode} ${count}: unique ids`);
      const needs = fabricNeeds(bag, derived).filter((need) => need.group === "patchwork");
      yes(needs.length === count && new Set(needs.map((need) => need.id)).size === count, `${mode} ${count}: one fabric to buy for each color`);
      yes(needs.reduce((sum, need) => sum + (need.bolt?.placed.length ?? 0), 0) === total, `${mode} ${count}: every piece is laid out`);
    }
  }
  const four = { ...patchwork, fabrics: { ...patchwork.fabrics!, patches: resizePatches(patchwork.fabrics!.patches, 4) } };
  yes([0, 1, 2, 3].every((patch) => deriveBag(four).pieces.filter((piece) => piece.patch === patch).reduce((sum, piece) => sum + piece.quantity, 0) === 10), "four colors split a 4 × 5 patchwork tote into 10 patches each");
  assert.deepEqual(resizePatches(["#111111", "#222222", "#333333"], 2), ["#111111", "#222222"]); checks += 1;
  yes(resizePatches(["#111111", "#222222"], 4).slice(0, 2).join() === "#111111,#222222", "adding keeps the colors there are");
}

// Pouch tabs: zipper, less a quarter inch under each tab, plus an inch of tab at each end, spans the panel.
for (const seam of [0.25, 0.375, 0.5]) for (const inset of [0, 1]) {
  const pouch = setTaper(setSeamAllowance(starters.find((item) => item.id === "project")!.snapshot, seam), "left", inset);
  const { plan, steps } = deriveBag(pouch), tabs = steps.find((step) => step.kind === "zipper-tabs")!;
  const trimmed = plan.topCutWidth - 1.5;
  yes(tabs.body.join(" ").includes(`Trim the zipper to ${formatInches(trimmed)} long`) && tabs.checkpoint!.includes(formatInches(plan.topCutWidth)), "tab step and check agree");
  near(trimmed - 0.5 + 2, plan.topCutWidth, "tabbed zipper is as wide as the panels");
}

// Patches of any width and height: the grid covers the panel, and the pieces, steps and notes agree.
{
  const patchwork = starters.find((item) => item.id === "patchwork")!.snapshot;
  for (const start of [patchwork, { ...dopp, outerDesign: patchwork.outerDesign }]) for (const basis of ["cut", "finished"] as const) for (const [w, h] of [[2.5, 4.5], [5, 2], [3, 3], [2, 8], [10, 2.5], [1.5, 1.75]]) {
    const plan = planFor(start);
    const design = { ...start.outerDesign, mode: "block-grid" as const, blockSizeBasis: basis, blockSize: w, blockHeight: h };
    const grid = fitGridToPatch(plan, design);
    const bag = { ...start, outerDesign: { ...design, ...grid } }, derived = deriveBag(bag), { composition } = derived;
    const label = `${basis} ${w} × ${h}`;
    const fitted = grid.rows < 24 && grid.columns < 24;
    if (fitted) yes(composition.valid, `${label} covers the panel: ${composition.warnings.join(" ")}`);
    if (fitted && grid.columns > 2) yes(!calculateOuterPanelComposition(plan, { ...design, ...grid, columns: grid.columns - 1 }).valid, `${label} uses no more columns than it needs`);
    if (fitted && grid.rows > 2) yes(!calculateOuterPanelComposition(plan, { ...design, ...grid, rows: grid.rows - 1 }).valid, `${label} uses no more rows than it needs`);
    near(composition.blockCutSize - composition.blockFinishedSize, 0.5, `${label} width loses two seams`);
    near(composition.blockCutHeight - composition.blockFinishedHeight, 0.5, `${label} height loses two seams`);
    near(basis === "cut" ? composition.blockCutSize : composition.blockFinishedSize, w, `${label} width means what it says`);
    near(basis === "cut" ? composition.blockCutHeight : composition.blockFinishedHeight, h, `${label} height means what it says`);
    const cut = derived.pieces.filter((piece) => piece.group === "patchwork");
    yes(cut.every((piece) => piece.width <= composition.blockCutSize + 1e-6 && piece.height <= composition.blockCutHeight + 1e-6 && piece.width > 0.5 && piece.height > 0.5), `${label} cuts that size or smaller`);
    yes(cut.filter((piece) => / (square|patch)$/.test(piece.name) && !/narrow|short|corner/.test(piece.name)).every((piece) => piece.width === composition.blockCutSize && piece.height === composition.blockCutHeight && piece.name.endsWith(w === h ? "square" : "patch")), `${label} cuts whole ones whole`);
    yes(cut.every((piece) => piece.canRotate === (w === h)), `${label} keeps its direction on the fabric`);
    const text = derived.steps.flatMap((step) => step.body).join(" ");
    yes(/(squares|patches)( and the smaller outside patches)? into/.test(text) && text.includes(w === h ? "squares" : "patches") && !text.includes("NaN"), `${label} reads correctly in the steps`);
    const fit = { ...bag.outerDesign, ...fitPatchToGrid(plan, bag.outerDesign) };
    yes(calculateOuterPanelComposition(plan, fit).valid, `${label} can be sized to fit its grid`);
    yes(fit.blockHeight !== undefined, `${label} keeps its own height`);
    const held = fitPatchToGrid(plan, { ...bag.outerDesign, blockHeight: undefined });
    yes("blockHeight" in held && held.blockHeight === undefined, `${label} held square stays square`);
    const saved = normalizeBagStudioSnapshot(JSON.parse(JSON.stringify(bag)), defaultStudioSnapshot);
    yes(saved.outerDesign.blockHeight === h, `${label} is saved`);
  }
  yes(!("blockHeight" in normalizeBagStudioSnapshot({ ...patchwork, outerDesign: { ...patchwork.outerDesign, blockHeight: "tall" } }, defaultStudioSnapshot).outerDesign), "a broken height is dropped");
  for (const change of [{ width: 22 }, { height: 20 }, { depth: 9 }, { width: 6, height: 6 }]) {
    const bigger = setFinished({ ...patchwork, outerDesign: { ...patchwork.outerDesign, blockSize: 3, blockHeight: 4.5 } }, change);
    yes(deriveBag(bigger).composition.valid && bigger.outerDesign.blockSize === 3 && bigger.outerDesign.blockHeight === 4.5, "resizing the bag keeps the patch size and still covers it");
  }
  yes(deriveBag(setSeamAllowance(patchwork, 0.5)).composition.valid, "a wider seam is still covered");
  const old = calculateOuterPanelComposition(planFor(patchwork), patchwork.outerDesign);
  yes(old.blockCutSize === old.blockCutHeight && old.valid, "older patchwork stays square");

  // Wherever the patchwork starts, the cut pieces sew up into the panel that is drawn, color by color.
  for (const body of [patchwork, setFinished(patchwork, { width: 16, height: 14, depth: 4 }), setFinished(patchwork, { width: 5, height: 6, depth: 2 }), setSeamAllowance(patchwork, 0.5), setSeamAllowance(patchwork, 0.125), { ...patchwork, outerDesign: { ...patchwork.outerDesign, contrastEnabled: true } }, { ...dopp, outerDesign: patchwork.outerDesign }, { ...dopp, boxyBoxingMethod: "four-corner-cut" as const, boxyZipper: "top" as const, outerDesign: patchwork.outerDesign }])
    for (const [w, h] of [[5, 5], [3, 4.5], [8, 8], [2.5, 2.5], [6.25, 3], [10, 10]]) for (const trimMargin of [0, 0.25, 0.5]) for (const patchFit of [undefined, true]) for (const patchStart of patchStarts) {
      const sized = coverWithPatches({ ...body, outerDesign: { ...body.outerDesign, blockSize: w, blockHeight: w === h ? undefined : h, trimMargin, patchStart, patchFit: undefined } });
      for (const extra of patchFit ? [0] : [0, 3]) {
        const bag = { ...sized, outerDesign: { ...sized.outerDesign, patchFit, rows: Math.min(24, sized.outerDesign.rows + extra), columns: Math.min(24, sized.outerDesign.columns + extra) } };
        const { composition: c, plan, pieces, steps } = deriveBag(bag), p = c.design.piecingAllowance, n = bag.fabrics!.patches.length;
        const label = `${bag.bodyRecipe} ${w} × ${h} ${patchStart} margin ${trimMargin} extra ${extra}${patchFit ? " fit" : ""}`;
        if (sized.outerDesign.rows >= 24 || sized.outerDesign.columns >= 24) continue;
        yes(c.valid, `${label} is valid: ${c.warnings.join(" ")}`);
        const whole = startEdges(patchStart);
        for (const [cuts, seams, block, target, crop, sewn] of [[c.columnCuts, c.columnSeams, c.blockCutSize, c.targetWidth, c.cropLeft, c.sewnWidth], [c.rowCuts, c.rowSeams, c.blockCutHeight, c.upperCutHeight, c.cropTop, c.sewnHeight]] as const) {
          yes(cuts.length === seams.length + 1, `${label}: a cut for every patch that shows`);
          let at = -crop;
          cuts.forEach((cut, index) => {
            yes(cut <= block + 1e-6 && cut > p, `${label}: a patch comes out of a whole one`);
            at += cut;
            if (index < seams.length) { near(at - p, seams[index], `${label}: seam ${index} falls where it is drawn`); at -= p * 2; }
          });
          near(at + crop, sewn, `${label}: sewn size`);
          yes(crop > -1e-6 && sewn - crop - target > -1e-6, `${label}: sewn patchwork reaches every edge of the panel`);
          yes(cuts.slice(1, -1).every((cut) => Math.abs(cut - block) < 1e-6), `${label}: only outside patches are cut down`);
          if (patchFit) yes(cuts.every((cut) => Math.abs(cut - block) < 1e-6) && sewn - target <= Math.max(0.5, cuts.length / 16) + 1e-6 && seams.length + 1 === (block === c.blockCutSize && target === c.targetWidth ? c.design.columns : c.design.rows), `${label}: fitted patches are all one size with no real waste`);
        }
        if (!patchFit && whole.across && c.columnSeams.length) near(whole.across === "left" ? c.columnCuts[0] : c.columnCuts.at(-1)!, c.blockCutSize, `${label}: whole patch where it starts across`);
        if (!patchFit && whole.down && c.rowSeams.length) near(whole.down === "top" ? c.rowCuts[0] : c.rowCuts.at(-1)!, c.blockCutHeight, `${label}: whole patch where it starts down`);
        if (!patchFit && whole.across && plan.seamAllowance <= p + 1e-6 && c.columnSeams.length) near(whole.across === "left" ? c.columnSeams[0] - plan.seamAllowance : c.targetWidth - plan.seamAllowance - c.columnSeams.at(-1)!, c.blockFinishedSize, `${label}: the first patch shows whole on the bag`);
        if (whole.down && whole.across && !extra) yes(patchAt(c, whole.down === "top" ? 0 : c.rowCuts.length - 1, whole.across === "left" ? 0 : c.columnCuts.length - 1, n) === 0, `${label}: color 1 goes where it starts`);
        c.rowCuts.forEach((_, row) => c.columnCuts.forEach((__, col) => {
          if (col) yes(patchAt(c, row, col, n) !== patchAt(c, row, col - 1, n), `${label}: neighbors across differ`);
          if (row) yes(patchAt(c, row, col, n) !== patchAt(c, row - 1, col, n), `${label}: neighbors down differ`);
        }));
        const cut = pieces.filter((piece) => piece.group === "patchwork");
        yes(cut.reduce((sum, piece) => sum + piece.quantity, 0) === c.columnCuts.length * c.rowCuts.length * c.piecedPanelCount, `${label}: one piece for every patch`);
        yes(new Set(cut.map((piece) => piece.id)).size === cut.length, `${label}: every line of the cut list is its own`);
        const squares = wholePatches(c, n);
        for (let patch = 0; patch < n; patch += 1) {
          const mine = cut.filter((piece) => piece.patch === patch), area = mine.reduce((sum, piece) => sum + piece.quantity * piece.width * piece.height, 0), count = mine.reduce((sum, piece) => sum + piece.quantity, 0);
          yes(squares[patch] >= area / (c.blockCutSize * c.blockCutHeight) - 1e-6 && squares[patch] <= count, `${label}: ${squares[patch]} squares for color ${patch + 1}`);
        }
        const text = steps.flatMap((step) => step.body).join(" ");
        yes(text.includes(`into ${c.rowCuts.length} rows of ${c.columnCuts.length}`) && !/NaN|undefined/.test(text), `${label}: the steps agree`);
        const saved = normalizeBagStudioSnapshot(JSON.parse(JSON.stringify(bag)), defaultStudioSnapshot).outerDesign;
        yes(saved.patchStart === patchStart && saved.patchFit === patchFit, `${label}: saved`);
      }
    }
  yes(!("patchStart" in normalizeBagStudioSnapshot({ ...patchwork, outerDesign: { ...patchwork.outerDesign, patchStart: "sideways" } }, defaultStudioSnapshot).outerDesign), "a broken start is dropped");
  const sizedStep = (patchStart: (typeof patchStarts)[number]) => coverWithPatches({ ...patchwork, outerDesign: { ...patchwork.outerDesign, patchStart, blockSize: 5 } });
  const fitted = { ...patchwork, outerDesign: { ...patchwork.outerDesign, patchFit: true, rows: 4, columns: 5 } }, wider = setFinished(fitted, { width: 18 });
  yes(wider.outerDesign.columns === 5 && wider.outerDesign.rows === 4 && deriveBag(wider).composition.blockCutSize > deriveBag(fitted).composition.blockCutSize, "fitted patches grow with the bag and keep their rows and columns");
  for (const [change, rows, columns] of [[{ width: 3, height: 6, depth: 1 }, 4, 24], [{ width: 6, height: 3, depth: 1 }, 24, 4]] as const) {
    const tiny = setFinished({ ...fitted, outerDesign: { ...fitted.outerDesign, rows, columns, patchStart: "top-left" } }, change);
    yes(!deriveBag(tiny).ready && tiny.outerDesign.columns === columns, "patches too small to sew are refused, not dropped");
  }
  yes(deriveBag(sizedStep("bottom-left")).steps.every((step) => !step.body.join(" ").includes("first row")), "trimming never depends on which row is first");
  yes(deriveBag(sizedStep("top-left")).steps.some((step) => step.body.join(" ").includes("squares and the smaller outside patches into")), "the joining step names the smaller patches");
  const middle = coverWithPatches({ ...patchwork, outerDesign: { ...patchwork.outerDesign, patchStart: "top-middle" } });
  yes(middle.outerDesign.columns % 2 === 1, "a middle start has a patch in the middle");
  const chosen = { ...patchwork, basis: "cut" as const, outerDesign: { ...patchwork.outerDesign, rows: 9, columns: 9 } };
  const nudged = setCut(chosen, "cornerCut", planFor(chosen).cornerCut + 0.25);
  yes(nudged.outerDesign.rows === 9 && nudged.outerDesign.columns === 9, "a corner change leaves chosen rows and columns alone");
  yes(setCut(chosen, "cutWidth", planFor(chosen).cutWidth + 4).outerDesign.columns !== 9, "a wider panel recounts them");
}

near(setTaper(defaultStudioSnapshot, "left", 1).draft.rightTopInset, 1, "mirrored taper moves both sides");
near(setTaper({ ...defaultStudioSnapshot, mirror: false }, "left", 1).draft.rightTopInset, 0, "unmirrored taper moves one side");

// Straps: older designs keep exactly what they had.
const bare = (change: Partial<BagStudioSnapshot>) => ({ ...defaultStudioSnapshot, handlesEnabled: undefined, ...change });
yes(bagHasHandles(bare({ closure: "open-tote" })), "older open totes have straps");
yes(!bagHasHandles(bare({ closure: "recessed-zipper" })), "older zipper totes have none");
yes(bagHasHandles(bare({ closure: "recessed-zipper", handlesEnabled: true })), "zipper totes can have straps");
yes(!bagHasHandles(bare({ closure: "top-zipper", handlesEnabled: true })), "a zip ridge has no rim for straps");
yes(!bagHasHandles(bare({ bodyRecipe: "four-corner-boxy", handlesEnabled: true })), "boxy bags use end handles");
yes(deriveBag(bare({ closure: "zipper-gusset", handlesEnabled: true })).pieces.some((piece) => piece.name === "Webbing strap"), "a zip lid with straps cuts straps");

// Yardage counts every piece of a fabric, not just the body panels.
const fabricStraps = { ...defaultStudioSnapshot, closureOptions: { ...defaultStudioSnapshot.closureOptions, handleMaterial: "fabric" as const } };
const plain = fabricNeeds(defaultStudioSnapshot, deriveBag(defaultStudioSnapshot))[0], strapped = fabricNeeds(fabricStraps, deriveBag(fabricStraps))[0];
yes(strapped.bolt!.lengthInches > plain.bolt!.lengthInches, "fabric straps add to the outer yardage");

// A zip lid is never cut shorter than the rim it has to reach, at any seam allowance.
for (const seam of [0.25, 0.5, 0.75, 1]) {
  const lid = setSeamAllowance({ ...defaultStudioSnapshot, closure: "zipper-gusset" }, seam);
  const strip = deriveBag(lid).pieces.find((piece) => piece.name === "Zip lid strip")!;
  yes(strip.width >= planFor(lid).finishedBaseWidth + seam * 2 + 1 - 0.0001, `zip lid strip reaches the rim with ${formatInches(seam)} seams`);
}

// Progress and autosave survive storage; junk does not.
const stored = parseBagStudioState(JSON.stringify({
  workingCopy: { name: "Tote", activeSavedBagId: "a", snapshot: defaultStudioSnapshot, autosave: true, progress: { cut: ["outer:panel", "outer:panel", 4], sewn: "no" } },
  savedBags: [{ id: "a", name: "Tote", snapshot: defaultStudioSnapshot, progress: { cut: ["x"], sewn: ["y"] } }],
}), defaultStudioSnapshot);
assert.deepEqual(stored.workingCopy.progress, { cut: ["outer:panel"], sewn: [] }); checks += 1;
assert.deepEqual(stored.savedBags[0].progress, { cut: ["x"], sewn: ["y"] }); checks += 1;
yes(stored.workingCopy.autosave, "autosave flag round-trips");
const junk = normalizeBagStudioSnapshot({ ...defaultStudioSnapshot, fabrics: { outer: { print: "photo", color: "red", scale: 9e9 }, patches: ["#zzz"] } }, defaultStudioSnapshot);
yes(junk.fabrics?.outer.print === "linen" && junk.fabrics.outer.scale === 24 && junk.fabrics.patches.length >= 2, "broken fabric settings fall back");

// Measurements read the way people write them.
for (const [text, value] of [["12", 12], ["12.5", 12.5], ["12 1/2", 12.5], ["12½", 12.5], ["½", 0.5], ["1/2", 0.5], ["12-1/2\"", 12.5], ["3 3/8 in", 3.375], [".25", 0.25], ["-1 1/4", -1.25], ["", null], ["abc", null], ["1/0", null], ["12 1/0", null]] as const) {
  yes(parseInches(text) === value, `"${text}" reads as ${value}`);
}
for (let sixteenths = 1; sixteenths < 480; sixteenths += 1) near(parseInches(fieldInches(sixteenths / 16)) ?? -1, sixteenths / 16, "field text round-trips");
yes(pretty("Cut 18 1/2″ by 1/4″, then 2 3/16″") === "Cut 18½″ by ¼″, then 2 3/16″", "fractions are typeset");
yes(yards(0.5) === "½ yd" && yards(1.125) === "1⅛ yd" && yards(2) === "2 yd" && yards(0.51) === "⅝ yd", "yards read naturally and round up");

process.stdout.write(`${checks} bag-studio checks passed\n`);
