import { formatInches, type BagBodyRecipe, type BagPatternPlan } from "@/lib/sewing/bag-pattern";

const glyphs: Record<string, string> = { "1/2": "½", "1/4": "¼", "3/4": "¾", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞" };

/** Swaps typed fractions for real ones: 18 1/2″ becomes 18½″. */
export function pretty(text: string) {
  return text
    .replace(/(\d) (\d\/\d{1,2})(?=″)/g, (_, whole: string, fraction: string) => glyphs[fraction] ? `${whole}${glyphs[fraction]}` : `${whole} ${fraction}`)
    .replace(/(?<![\d/])(\d\/\d)(?=″)/g, (fraction: string) => glyphs[fraction] ?? fraction);
}

export const inches = (value: number) => pretty(formatInches(value));

export function finishedSize(plan: BagPatternPlan, recipe: BagBodyRecipe) {
  return recipe === "four-corner-boxy"
    ? `${inches(plan.finishedBaseWidth)} long × ${inches(plan.finishedHeight)} tall × ${inches(plan.finishedDepth)} deep`
    : `${inches(plan.finishedBaseWidth)} wide × ${inches(plan.finishedHeight)} tall × ${inches(plan.finishedDepth)} deep`;
}

/** Reads what people actually type: 12, 12.5, 12 1/2, 12½, 1/2, 12-1/2", 12 1/2 in. */
export function parseInches(text: string): number | null {
  let value = text.trim().toLowerCase().replace(/["″”]|inches|inch|in\.?$/g, "").trim();
  let sign = 1;
  if (/^[-−]/.test(value)) { sign = -1; value = value.slice(1).trim(); }
  for (const [fraction, glyph] of Object.entries(glyphs)) value = value.replaceAll(glyph, ` ${fraction}`);
  const match = /^(\d+(?:\.\d+)?|\.\d+)?(?:[\s-]*(\d+)\s*\/\s*(\d+))?$/.exec(value.trim());
  // A bare "1/2" must not be read as a whole number followed by nothing.
  const bare = /^(\d+)\s*\/\s*(\d+)$/.exec(value.trim());
  if (bare) return Number(bare[2]) ? sign * Number(bare[1]) / Number(bare[2]) : null;
  if (!match || (!match[1] && !match[2])) return null;
  const whole = match[1] ? Number(match[1]) : 0;
  const part = match[2] ? (Number(match[3]) ? Number(match[2]) / Number(match[3]) : NaN) : 0;
  const total = sign * (whole + part);
  return Number.isFinite(total) ? total : null;
}

/** Typed value shown in fields: whole and eighths as fractions, anything else as a decimal. */
export function fieldInches(value: number) {
  const eighths = Math.round(value * 16);
  return Math.abs(value * 16 - eighths) < 0.001 ? pretty(formatInches(value)).replace("″", "").replace("−", "-") : String(Number(value.toFixed(3)));
}
