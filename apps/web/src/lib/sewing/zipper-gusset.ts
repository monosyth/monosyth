import type { BagPatternPlan } from "./bag-pattern";
import { standingTopRimWidth } from "./tote-handle";

/** Rim span plus both seam allowances, plus one inch to trim after the zipper is in. */
export function zipperGussetStripLength(plan: BagPatternPlan) {
  return standingTopRimWidth(plan) + plan.seamAllowance * 2 + 1;
}
