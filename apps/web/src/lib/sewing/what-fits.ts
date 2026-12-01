import { formatInches, type BagBodyRecipe, type BagPatternPlan } from "./bag-pattern";

type Item = { id: string; label: string; size: [number, number, number]; upright?: boolean };

const items: Item[] = [
  { id: "phone", label: "Phone", size: [3, 6.25, 0.5] },
  { id: "pencils", label: "Pencils", size: [7.5, 1, 1] },
  { id: "rotary", label: "Rotary cutter", size: [2, 7, 1] },
  { id: "paperback", label: "Paperback", size: [5.5, 8.25, 1.25] },
  { id: "bottle", label: "Water bottle", size: [3, 9.5, 3], upright: true },
  { id: "yarn", label: "Skein of yarn", size: [3.5, 8, 3.5] },
  { id: "tablet", label: "Tablet", size: [7.1, 9.8, 0.4] },
  { id: "folder", label: "Letter folder", size: [9.5, 11.75, 0.5] },
  { id: "laptop13", label: "13″ laptop", size: [12, 8.5, 0.7] },
  { id: "laptop16", label: "16″ laptop", size: [14.1, 9.8, 0.75] },
  { id: "cereal", label: "Cereal box", size: [7.6, 11, 2.5], upright: true },
];

/** Rough, honest comparison against the finished inside space, with a little ease. */
export function whatFits(plan: BagPatternPlan, recipe: BagBodyRecipe, openTop: boolean) {
  const w = plan.finishedBaseWidth - 0.25;
  const d = plan.finishedDepth - 0.15;
  const h = plan.finishedHeight - (openTop ? -1 : 0.25);
  const fits = ([a, b, c]: [number, number, number]) => a <= w && b <= h && c <= d;
  return items.map((item) => {
    const [a, b, c] = item.size;
    const orientations: [number, number, number][] = item.upright
      ? [[a, b, c], [c, b, a]]
      : [[a, b, c], [b, a, c], [a, c, b], [b, c, a], [c, a, b], [c, b, a]];
    return {
      id: item.id,
      label: item.label,
      detail: `${formatInches(a)} × ${formatInches(b)} × ${formatInches(c)}`,
      fits: plan.valid && orientations.some(fits),
      recipe,
    };
  });
}
