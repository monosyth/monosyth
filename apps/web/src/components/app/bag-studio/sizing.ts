import { clamp, snapMeasurement, type BagBoxyZipper, type BagPatternDraft } from "@/lib/sewing/bag-pattern";
import { boxyZipperOf, type BagBoxyBoxingMethod, type BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { fitGridToPatch } from "@/lib/sewing/panel-composition";
import { outerDesignForBody } from "./cut-pieces";
import { activeDraft, planFor, rulerGrid } from "./derive";

export type SizeKey = "width" | "height" | "depth";
export type CutKey = "cutWidth" | "cutHeight" | "cornerCut";

export const sizeLimits: Record<BagStudioSnapshot["bodyRecipe"], Record<SizeKey, [number, number]>> = {
  "two-panel-tote": { width: [3, 30], height: [3, 30], depth: [1, 14] },
  "four-corner-boxy": { width: [3, 24], height: [1, 18], depth: [1, 14] },
};

export function withDraft(snapshot: BagStudioSnapshot, draft: BagPatternDraft): BagStudioSnapshot {
  const next = snapshot.bodyRecipe === "four-corner-boxy"
    ? { ...snapshot, boxyDraft: { ...draft, topTakeUp: 0, leftTopInset: 0, rightTopInset: 0 } }
    : { ...snapshot, draft };
  // Rows and columns someone chose stay put unless there is more or less panel to cover.
  const before = planFor(snapshot), after = planFor(next);
  const sameCover = Math.abs(before.boundingCutWidth - after.boundingCutWidth) < 0.001 && Math.abs(before.cutHeight - after.cutHeight) < 0.001;
  return sameCover && !next.outerDesign.contrastEnabled ? next : coverWithPatches(next);
}

/** A bag that changes size keeps its patch size, and takes as many patches as it now needs. */
export function coverWithPatches(snapshot: BagStudioSnapshot): BagStudioSnapshot {
  if (snapshot.outerDesign.mode !== "block-grid") return snapshot;
  return { ...snapshot, outerDesign: { ...snapshot.outerDesign, ...fitGridToPatch(planFor(snapshot), outerDesignForBody(snapshot)) } };
}

/** Ranges the size controls can reach from here without making an unsewable panel. */
export function finishedLimits(snapshot: BagStudioSnapshot): Record<SizeKey, [number, number]> {
  const base = sizeLimits[snapshot.bodyRecipe];
  const plan = planFor(snapshot);
  if (snapshot.bodyRecipe === "four-corner-boxy") {
    // Whichever side the corner makes has to be wider than its own seams.
    const least = Math.ceil((plan.seamAllowance * 2 + 0.25) * 4) / 4;
    const side = boxyZipperOf(snapshot) === "halfway" ? "height" : "depth";
    return { ...base, [side]: [Math.max(base[side][0], least), base[side][1]] };
  }
  return {
    width: base.width,
    height: [Math.max(base.height[0], Math.ceil(plan.finishedDepth) / 2), base.height[1]],
    depth: [base.depth[0], Math.max(base.depth[0], Math.min(base.depth[1], plan.finishedHeight * 2))],
  };
}

/** Finished size first: the other two dimensions hold still and the cut sizes follow. */
export function setFinished(snapshot: BagStudioSnapshot, change: Partial<Record<SizeKey, number>>): BagStudioSnapshot {
  const draft = activeDraft(snapshot);
  const plan = planFor(snapshot);
  const limits = finishedLimits(snapshot);
  const size = (key: SizeKey, current: number, [min, max] = limits[key]) => change[key] === undefined ? current : clamp(change[key], min, max);
  const width = size("width", plan.finishedBaseWidth);
  // A tote needs room above its corner squares, so depth never outruns twice the height.
  const both = change.height !== undefined && change.depth !== undefined;
  const height = size("height", plan.finishedHeight, both ? sizeLimits[snapshot.bodyRecipe].height : limits.height);
  const depth = snapshot.bodyRecipe === "two-panel-tote"
    ? Math.min(size("depth", plan.finishedDepth, [limits.depth[0], sizeLimits[snapshot.bodyRecipe].depth[1]]), Math.max(limits.depth[0], height * 2))
    : size("depth", plan.finishedDepth);
  const s = draft.seamAllowance;
  const corner = snapshot.bodyRecipe === "four-corner-boxy" && boxyZipperOf(snapshot) === "halfway" ? height : depth;
  return withDraft(snapshot, {
    ...draft,
    cornerCut: corner / 2,
    cutWidth: width + corner + s * 2,
    cutHeight: snapshot.bodyRecipe === "four-corner-boxy" ? height + depth + s * 2 : height + depth / 2 + s + draft.topTakeUp,
  });
}

/** Limits that keep a cut panel sewable, shared by fields, sliders and dragging. */
export function cutLimits(snapshot: BagStudioSnapshot): Record<CutKey, [number, number]> {
  const { cutWidth, cutHeight, cornerCut, seamAllowance: s, topTakeUp } = activeDraft(snapshot);
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  return {
    cutWidth: [cornerCut * 2 + s * 2 + (boxy ? 2 : 2), 60],
    cutHeight: [boxy ? cornerCut * 2 + s * 2 + 1 : Math.max(cornerCut * 2 + 0.25, cornerCut + s + topTakeUp + 2), 50],
    cornerCut: [0.5, Math.max(0.5, boxy
      ? Math.min(cutWidth / 2 - s - 1, cutHeight / 2 - s - 0.5, 7)
      : Math.min(cutWidth / 2 - s - 1, cutHeight / 2 - 0.25, 7))],
  };
}

export function setCut(snapshot: BagStudioSnapshot, key: CutKey, value: number): BagStudioSnapshot {
  return withDraft(snapshot, { ...activeDraft(snapshot), [key]: clamp(value, ...cutLimits(snapshot)[key]) });
}

export function setSeamAllowance(snapshot: BagStudioSnapshot, value: number): BagStudioSnapshot {
  const s = clamp(value, 0.125, 1);
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const plan = planFor(snapshot);
  const next = withDraft(snapshot, { ...activeDraft(snapshot), seamAllowance: s, topTakeUp: boxy ? 0 : s });
  return snapshot.basis === "cut"
    ? next
    : setFinished(next, { width: plan.finishedBaseWidth, height: plan.finishedHeight, depth: plan.finishedDepth });
}

export function setTaper(snapshot: BagStudioSnapshot, side: "left" | "right", value: number): BagStudioSnapshot {
  const draft = activeDraft(snapshot);
  const inset = clamp(value, -3, draft.cutWidth / 3);
  return withDraft(snapshot, {
    ...draft,
    leftTopInset: side === "left" || snapshot.mirror ? inset : draft.leftTopInset,
    rightTopInset: side === "right" || snapshot.mirror ? inset : draft.rightTopInset,
  });
}

/** Changing how a boxy bag is made keeps its finished size, unless the cut sizes are in charge. */
export function setBoxyMethod(snapshot: BagStudioSnapshot, boxyBoxingMethod: BagBoxyBoxingMethod, boxyZipper: BagBoxyZipper): BagStudioSnapshot {
  const { finishedBaseWidth: width, finishedHeight: height, finishedDepth: depth } = planFor(snapshot);
  const next = { ...snapshot, boxyBoxingMethod, boxyZipper };
  return snapshot.basis === "cut" ? coverWithPatches(next) : setFinished(next, { width, height, depth });
}

/** Rounds the three cut sizes to the ruler; the finished size shifts a hair. */
export function roundCuts(snapshot: BagStudioSnapshot): BagStudioSnapshot {
  const { panel, corner } = rulerGrid(snapshot);
  const draft = activeDraft(snapshot);
  return withDraft(snapshot, {
    ...draft,
    cutWidth: snapMeasurement(draft.cutWidth, panel),
    cutHeight: snapMeasurement(draft.cutHeight, panel),
    cornerCut: Math.max(0.5, snapMeasurement(draft.cornerCut, corner)),
  });
}
