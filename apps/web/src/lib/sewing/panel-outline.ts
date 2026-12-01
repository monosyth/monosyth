import { calculatePanelStitchGeometry, type BagBodyRecipe, type BagPatternPlan, type PatternPoint } from "./bag-pattern";
import { boxyEndNotch } from "./boxy-bag";
import type { BagBoxyBoxingMethod } from "./bag-studio-storage";

/** One definition of the body panel, in inches, shared by the editor, the SVG export and the printed pages. */
export type PanelOutline = {
  cut: PatternPoint[];
  stitch: PatternPoint[][];
  /** Corner squares that get removed, for showing cut-away ghosts. */
  corners: { x: number; y: number; w: number; h: number }[];
  /** Where a whole panel will be pinched later, with the fold running through the middle. */
  pinches: { x: number; y: number; w: number; h: number }[];
  minX: number;
  maxX: number;
  height: number;
};

export function panelOutline(plan: BagPatternPlan, recipe: BagBodyRecipe, boxing: BagBoxyBoxingMethod): PanelOutline {
  const { cutWidth: w, cutHeight: h, cornerCut: c, seamAllowance: s } = plan;

  if (recipe === "four-corner-boxy") {
    const halfway = plan.boxyZipper === "halfway";
    const notch = boxyEndNotch(plan);
    const top = notch.middle - notch.height / 2, bottom = notch.middle + notch.height / 2;
    if (boxing === "pinch-french-seam") {
      return {
        cut: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
        stitch: [[{ x: s, y: s }, { x: w - s, y: s }, { x: w - s, y: h - s }, { x: s, y: h - s }, { x: s, y: s }]],
        corners: [],
        pinches: [{ x: s, y: h / 2 - c, w: c, h: c * 2 }, { x: w - s - c, y: h / 2 - c, w: c, h: c * 2 }],
        minX: 0, maxX: w, height: h,
      };
    }
    if (halfway) {
      return {
        cut: [
          { x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: top }, { x: w - c, y: top }, { x: w - c, y: bottom }, { x: w, y: bottom },
          { x: w, y: h }, { x: 0, y: h }, { x: 0, y: bottom }, { x: c, y: bottom }, { x: c, y: top }, { x: 0, y: top },
        ],
        stitch: [
          [{ x: 0, y: s }, { x: w, y: s }],
          [{ x: 0, y: h - s }, { x: w, y: h - s }],
          [{ x: s, y: 0 }, { x: s, y: top }], [{ x: s, y: bottom }, { x: s, y: h }],
          [{ x: w - s, y: 0 }, { x: w - s, y: top }], [{ x: w - s, y: bottom }, { x: w - s, y: h }],
        ],
        corners: [{ x: 0, y: top, w: c, h: notch.height }, { x: w - c, y: top, w: c, h: notch.height }],
        pinches: [], minX: 0, maxX: w, height: h,
      };
    }
    const corners = [{ x: 0, y: 0 }, { x: w - c, y: 0 }, { x: w - c, y: h - c }, { x: 0, y: h - c }].map((at) => ({ ...at, w: c, h: c }));
    return {
      cut: [
        { x: c, y: 0 }, { x: w - c, y: 0 }, { x: w - c, y: c }, { x: w, y: c },
        { x: w, y: h - c }, { x: w - c, y: h - c }, { x: w - c, y: h }, { x: c, y: h },
        { x: c, y: h - c }, { x: 0, y: h - c }, { x: 0, y: c }, { x: c, y: c },
      ],
      stitch: [
        [{ x: c, y: s }, { x: w - c, y: s }],
        [{ x: c, y: h - s }, { x: w - c, y: h - s }],
        [{ x: s, y: c }, { x: s, y: h - c }],
        [{ x: w - s, y: c }, { x: w - s, y: h - c }],
      ],
      corners, pinches: [], minX: 0, maxX: w, height: h,
    };
  }

  const left = plan.leftTopInset;
  const right = w - plan.rightTopInset;
  const g = calculatePanelStitchGeometry(plan);
  return {
    cut: [
      { x: left, y: 0 }, { x: right, y: 0 }, { x: w, y: h - c }, { x: w - c, y: h - c },
      { x: w - c, y: h }, { x: c, y: h }, { x: c, y: h - c }, { x: 0, y: h - c },
    ],
    stitch: [[
      g.topLeft, g.topRight, g.rightSideBottom, { x: g.rightBoxLineX, y: g.boxLineY }, g.bottomRight,
      g.bottomLeft, { x: g.leftBoxLineX, y: g.boxLineY }, g.leftSideBottom, g.topLeft,
    ]],
    corners: [{ x: 0, y: h - c, w: c, h: c }, { x: w - c, y: h - c, w: c, h: c }],
    pinches: [],
    minX: Math.min(0, left), maxX: Math.max(w, right), height: h,
  };
}

export function pathFrom(points: PatternPoint[], x: (value: number) => number, y: (value: number) => number, close = true) {
  const d = points.map((point, index) => `${index ? "L" : "M"} ${x(point.x).toFixed(3)} ${y(point.y).toFixed(3)}`).join(" ");
  return close ? `${d} Z` : d;
}
