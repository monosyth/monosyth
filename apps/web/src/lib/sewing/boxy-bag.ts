import {
  formatInches,
  type BagBoxyZipper,
  type BagPatternDraft,
  type BagPatternPlan,
} from "@/lib/sewing/bag-pattern";

export type FinishedBoxyBagSize = {
  length: number;
  width: number;
  height: number;
};

export type BoxyBagKit = {
  panelCutLength: number;
  panelCutWidth: number;
  cornerSquare: number;
  installedZipperSeam: number;
  recommendedZipperLength: number;
  cornerCutoutsPerPanel: 4;
  totalCornerCutouts: 16;
  pullTabCutLength: number;
  pullTabCutWidth: number;
  pullTabQuantity: number;
  sideHandleCutLength: number;
  sideHandleCutWidth: number;
  sideHandleQuantity: number;
};

/**
 * Standard two-panel boxy zipper pouch geometry.
 *
 * Each outer and lining rectangle wraps from the zipper centerline, across one
 * side, and to the bottom centerline. Matching raw-edge squares are removed
 * from all four corners. With one seam allowance used throughout:
 *
 * length = panel length - 2 × corner - 2 × seam
 * height = panel height - 2 × corner - 2 × seam
 * width  = 2 × corner
 *
 * With the zipper halfway down the ends, the same panels are sewn into a tube and laid flat with the
 * zipper over the bottom seam. The end seams then run across the middle of the ends, and the corners
 * are boxed at the folds, not at the panel corners. The corner stands up as the wall, so height and
 * width trade places:
 *
 * height = 2 × corner
 * width  = panel height - 2 × corner - 2 × seam
 */
export function calculateBoxyBagPlan(
  draft: BagPatternDraft,
  boxyZipper: BagBoxyZipper = "top",
): BagPatternPlan {
  const halfway = boxyZipper === "halfway";
  const fromCorner = Math.max(0, draft.cornerCut * 2);
  const finishedBaseWidth = Math.max(
    0,
    draft.cutWidth - draft.cornerCut * 2 - draft.seamAllowance * 2,
  );
  const fromPanel = Math.max(
    0,
    draft.cutHeight - draft.cornerCut * 2 - draft.seamAllowance * 2,
  );
  const finishedHeight = halfway ? fromCorner : fromPanel;
  const finishedDepth = halfway ? fromPanel : fromCorner;
  const installedZipperSeam = halfway
    ? Math.max(0, draft.cutWidth)
    : Math.max(0, draft.cutWidth - draft.cornerCut * 2);
  const warnings: string[] = [];

  if (draft.seamAllowance <= 0) {
    warnings.push("Choose a seam allowance greater than zero.");
  }
  if (draft.cornerCut <= 0) {
    warnings.push("The four corner squares must be greater than zero.");
  }
  if (
    draft.cornerCut > 0 &&
    draft.seamAllowance > 0 &&
    draft.cornerCut <= draft.seamAllowance
  ) {
    warnings.push(
      "Make each corner square larger than the seam allowance so there is room to align and sew the box seam.",
    );
  }
  if (finishedBaseWidth <= 0) {
    warnings.push("The corner squares consume the entire boxy-bag length.");
  }
  if (fromPanel <= 0) {
    warnings.push(`The corners consume the entire boxy-bag ${halfway ? "depth" : "height"}.`);
  }
  if (finishedBaseWidth > 0 && finishedBaseWidth < 2) {
    warnings.push("Leave at least 2 inches of finished boxy-bag length for a practical zipper opening.");
  }
  if (fromPanel > 0 && fromPanel < 1) {
    warnings.push(`Leave at least 1 inch of finished boxy-bag ${halfway ? "depth" : "height"} so the box seams can turn cleanly.`);
  }
  if (installedZipperSeam > 0 && installedZipperSeam < 2.5) {
    warnings.push("Leave at least 2 1/2 inches between the upper corner squares for the zipper seam.");
  }
  if (draft.cornerCut * 2 + draft.seamAllowance * 2 >= draft.cutWidth) {
    warnings.push("Use a longer cut rectangle or smaller corner squares.");
  }
  if (draft.cornerCut * 2 + draft.seamAllowance * 2 >= draft.cutHeight) {
    warnings.push("Use a taller cut rectangle or smaller corner squares.");
  }

  return {
    ...draft,
    boxyZipper,
    topTakeUp: 0,
    leftTopInset: 0,
    rightTopInset: 0,
    finishedDepth,
    finishedBaseWidth,
    finishedHeight,
    finishedFlatWidth: installedZipperSeam,
    finishedTopOpening: finishedBaseWidth,
    topCutWidth: draft.cutWidth,
    boundingCutWidth: draft.cutWidth,
    leftTopAngle: 90,
    rightTopAngle: 90,
    volumeCubicInches:
      finishedBaseWidth * finishedDepth * finishedHeight,
    valid: warnings.length === 0,
    warnings,
  };
}

export function draftFromFinishedBoxyBag({
  length,
  width,
  height,
  seamAllowance,
  fabricWidth = 44,
  boxyZipper = "top",
}: FinishedBoxyBagSize & {
  seamAllowance: number;
  fabricWidth?: number;
  boxyZipper?: BagBoxyZipper;
}): BagPatternDraft {
  const cornerCut = (boxyZipper === "halfway" ? height : width) / 2;
  return {
    cutWidth: length + cornerCut * 2 + seamAllowance * 2,
    cutHeight: height + width + seamAllowance * 2,
    cornerCut,
    seamAllowance,
    topTakeUp: 0,
    leftTopInset: 0,
    rightTopInset: 0,
    fabricWidth,
  };
}

export function calculateBoxyBagKit(plan: BagPatternPlan): BoxyBagKit {
  return {
    panelCutLength: plan.cutWidth,
    panelCutWidth: plan.cutHeight,
    cornerSquare: plan.cornerCut,
    installedZipperSeam: plan.finishedFlatWidth,
    recommendedZipperLength: Math.ceil(plan.finishedFlatWidth + 2),
    cornerCutoutsPerPanel: 4,
    totalCornerCutouts: 16,
    pullTabCutLength: 2.5,
    pullTabCutWidth: 2,
    pullTabQuantity: 2,
    sideHandleCutLength: 9,
    sideHandleCutWidth: 3,
    sideHandleQuantity: 1,
  };
}

/**
 * Cut-corner version of the halfway zipper. Each notch is centered on a short edge and cut through the
 * fold that will become the corner. It is a seam deeper than it is wide on each side of the fold,
 * because the end edge carries a seam allowance and the fold does not.
 */
export function boxyEndNotch(plan: BagPatternPlan) {
  return {
    depth: plan.cornerCut,
    height: Math.max(0, (plan.cornerCut - plan.seamAllowance) * 2),
    middle: plan.cutHeight / 2,
  };
}

export function boxyBagFormulaText(plan: BagPatternPlan) {
  return [
    `Length: ${formatInches(plan.cutWidth)} cut − 2 × ${formatInches(plan.cornerCut)} corner − 2 × ${formatInches(plan.seamAllowance)} seam = ${formatInches(plan.finishedBaseWidth)}`,
    `${plan.boxyZipper === "halfway" ? "Width" : "Height"}: ${formatInches(plan.cutHeight)} cut − 2 × ${formatInches(plan.cornerCut)} corner − 2 × ${formatInches(plan.seamAllowance)} seam = ${formatInches(plan.boxyZipper === "halfway" ? plan.finishedDepth : plan.finishedHeight)}`,
    `${plan.boxyZipper === "halfway" ? "Height" : "Width"}: 2 × ${formatInches(plan.cornerCut)} corner = ${formatInches(plan.cornerCut * 2)}`,
  ];
}
