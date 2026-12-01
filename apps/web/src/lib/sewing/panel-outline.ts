import { calculatePanelStitchGeometry, type BagBodyRecipe, type BagPatternPlan, type PatternPoint } from "./bag-pattern";
import type { BagBoxyBoxingMethod } from "./bag-studio-storage";

/** One definition of the body panel, in inches, shared by the editor, the SVG export and the printed pages. */
export type PanelOutline = {
  cut: PatternPoint[];
  stitch: PatternPoint[][];
  /** Corner squares that get removed, for showing cut-away ghosts. */
  corners: { x: number; y: number; size: number }[];
  minX: number;
  maxX: number;
  height: number;
};

export function panelOutline(plan: BagPatternPlan, recipe: BagBodyRecipe, boxing: BagBoxyBoxingMethod): PanelOutline {
  const { cutWidth: w, cutHeight: h, cornerCut: c, seamAllowance: s } = plan;

  if (recipe === "four-corner-boxy") {
    const corners = [
      { x: 0, y: 0, size: c }, { x: w - c, y: 0, size: c },
      { x: w - c, y: h - c, size: c }, { x: 0, y: h - c, size: c },
    ];
    if (boxing === "pinch-french-seam") {
      return {
        cut: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
        stitch: [[{ x: s, y: s }, { x: w - s, y: s }, { x: w - s, y: h - s }, { x: s, y: h - s }, { x: s, y: s }]],
        corners: [], minX: 0, maxX: w, height: h,
      };
    }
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
      corners, minX: 0, maxX: w, height: h,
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
    corners: [{ x: 0, y: h - c, size: c }, { x: w - c, y: h - c, size: c }],
    minX: Math.min(0, left), maxX: Math.max(w, right), height: h,
  };
}

export function pathFrom(points: PatternPoint[], x: (value: number) => number, y: (value: number) => number, close = true) {
  const d = points.map((point, index) => `${index ? "L" : "M"} ${x(point.x).toFixed(3)} ${y(point.y).toFixed(3)}`).join(" ");
  return close ? `${d} Z` : d;
}
