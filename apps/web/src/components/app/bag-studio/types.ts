import type { BagClosure, BagPatternPlan } from "@/lib/sewing/bag-pattern";
import type { OuterPanelComposition } from "@/lib/sewing/panel-composition";
import type { BagStudioClosureOptions } from "@/lib/sewing/bag-studio-storage";
import type { ToteHandleOptions } from "@/lib/sewing/tote-handle";

export type ClosureOptions = BagStudioClosureOptions & ToteHandleOptions;

export type CutGroup = "outer" | "patchwork" | "contrast" | "lining" | "interfacing" | "strap";

export type CutPiece = {
  id: string;
  group: CutGroup;
  name: string;
  /** Which patch color it is cut from, counting from 0. */
  patch?: number;
  quantity: number;
  width: number;
  height: number;
  note: string;
  /** Straps and tabs can turn on the fabric without changing how the bag looks. */
  canRotate: boolean;
};

export type BagGeometry = {
  plan: BagPatternPlan;
  composition: OuterPanelComposition;
  closure: BagClosure;
};
