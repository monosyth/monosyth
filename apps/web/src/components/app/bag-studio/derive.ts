import {
  boxedCornerTaperMismatch, calculateBagPatternPlan, calculatePocketPlan, snapMeasurement, type BagPatternPlan,
} from "@/lib/sewing/bag-pattern";
import { calculateBoxyBagKit, calculateBoxyBagPlan } from "@/lib/sewing/boxy-bag";
import { calculateFrenchCornerPlan } from "@/lib/sewing/corner-construction";
import { layoutOnBolt, layoutOnSheets, type BoltLayout, type LayoutPiece, type SheetLayout } from "@/lib/sewing/cut-layout";
import { calculateOuterPanelComposition, type OuterPanelComposition } from "@/lib/sewing/panel-composition";
import { calculateRecessedZipperKit, recessedPanelFinishedLength } from "@/lib/sewing/recessed-zipper";
import { buildSewingGuide, type SewStep } from "@/lib/sewing/sewing-guide";
import { calculateToteHandlePlan, standingTopRimWidth, type ToteHandlePlan } from "@/lib/sewing/tote-handle";
import { bagHasHandles, boxyZipperOf, type BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { boxyHandles, finishedSideSeamLength, getCutPieces, outerDesignForBody } from "./cut-pieces";
import { inches } from "./format";
import type { CutGroup, CutPiece } from "./types";

export type FabricNeed = {
  id: string;
  /** Set when this is one of the patch colors, counting from 0. */
  patch?: number;
  group: Exclude<CutGroup, "strap">;
  label: string;
  pieces: CutPiece[];
  bolt: BoltLayout | null;
  sheets: SheetLayout | null;
  width: number;
  amount: string;
  problem: string | null;
};

export type ShoppingItem = { id: string; patch?: number; label: string; amount: string; detail: string };

export type DerivedBag = {
  plan: BagPatternPlan;
  composition: OuterPanelComposition;
  handlePlan: ToteHandlePlan;
  hasHandles: boolean;
  pieces: CutPiece[];
  steps: SewStep[];
  /** Must be fixed before the bag can be cut. */
  problems: string[];
  /** Worth knowing, not blocking. */
  tips: string[];
  easyCuts: boolean;
  ready: boolean;
};

const groupLabels: Record<Exclude<CutGroup, "strap">, string> = {
  outer: "Outer fabric",
  patchwork: "Patchwork fabrics",
  contrast: "Contrast fabric",
  lining: "Lining fabric",
  interfacing: "Interfacing",
};

const interfacingWidths = { "woven-interfaced": 20, "fleece-padded": 45, "foam-standing": 58, draped: 0 } as const;

const eighthYards = ["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"];
export function yards(value: number) {
  const eighths = Math.ceil(value * 8 - 0.0001);
  const whole = Math.floor(eighths / 8);
  const rest = eighths % 8;
  if (!eighths) return "0 yd";
  return `${whole || ""}${eighthYards[rest]} yd`;
}

export function planFor(snapshot: Pick<BagStudioSnapshot, "bodyRecipe" | "draft" | "boxyDraft" | "boxyBoxingMethod" | "boxyZipper">) {
  return snapshot.bodyRecipe === "four-corner-boxy"
    ? calculateBoxyBagPlan(snapshot.boxyDraft, boxyZipperOf(snapshot))
    : calculateBagPatternPlan(snapshot.draft);
}

export function activeDraft(snapshot: BagStudioSnapshot) {
  return snapshot.bodyRecipe === "four-corner-boxy" ? snapshot.boxyDraft : snapshot.draft;
}

/** Panels land on ruler lines of a half inch or finer, corner squares on a quarter inch. */
export function rulerGrid(snapshot: Pick<BagStudioSnapshot, "snapStep">) {
  const panel = Math.min(snapshot.snapStep || 0.5, 0.5);
  return { panel, corner: Math.min(panel, 0.25) };
}

function closureProblems(snapshot: BagStudioSnapshot, plan: BagPatternPlan) {
  const { closure, closureOptions: options } = snapshot;
  const problems: string[] = [];
  if (snapshot.bodyRecipe === "four-corner-boxy" || !plan.valid) return problems;
  if (closure === "side-zipper" && options.sideZipperLength > Math.max(0, finishedSideSeamLength(plan) - 1)) {
    problems.push("The side zipper is too long. Keep its stops at least ½″ clear of the rim and the boxed corner.");
  }
  if (closure === "zipper-gusset" && options.zipperGap >= plan.finishedDepth) {
    problems.push("The zipper reveal has to be smaller than the bag’s depth.");
  }
  if (closure === "recessed-zipper") {
    if (options.recessDepth >= plan.finishedHeight) problems.push("The zipper recess has to be shallower than the bag is tall.");
    if (options.recessEndStyle === "open" && recessedPanelFinishedLength(plan, options.recessEndGap) < 1) {
      problems.push("The end gaps leave less than 1″ of zipper panel. Make them smaller.");
    }
    if (options.recessEndStyle === "boxed") {
      const kit = calculateRecessedZipperKit(plan, options);
      if (kit.notch <= plan.seamAllowance) problems.push("Make the zip panel’s corner square larger than the seam allowance.");
      if (kit.notch >= kit.cutWidth - plan.seamAllowance) problems.push("Make the zip panel’s corner square smaller than the panel is deep.");
      if (kit.notchedZipperEdge < 2) problems.push("The zip panel’s corner squares leave less than 2″ for the zipper.");
      if (kit.boxedEndWidth >= plan.finishedDepth) {
        problems.push(`The zip panel’s boxed end (${inches(kit.boxedEndWidth)}) has to be narrower than the bag’s ${inches(plan.finishedDepth)} depth.`);
      }
    }
  }
  if (closure !== "top-zipper" && standingTopRimWidth(plan) <= 0) {
    problems.push("The taper leaves no rim. Let the top back out a little.");
  }
  return problems;
}

function buildTips(snapshot: BagStudioSnapshot, plan: BagPatternPlan, composition: OuterPanelComposition, handles: ToteHandlePlan, hasHandles: boolean) {
  const tips: string[] = [];
  if (snapshot.bodyRecipe === "four-corner-boxy") {
    if (snapshot.boxyBoxingMethod === "pinch-french-seam") {
      tips.push(...calculateFrenchCornerPlan(plan.cornerCut * 2, plan.seamAllowance).warnings);
    }
    if (snapshot.boxyBoxingMethod !== "four-corner-cut" && boxyHandles(snapshot) === "side-handle" && plan.finishedDepth > 7) {
      tips.push(`The 9″ carry loop is short for a bag this deep. Cut it about ${inches(Math.ceil(plan.finishedDepth + 3))} long.`);
    }
    const narrow = Math.min(plan.finishedBaseWidth, plan.finishedDepth);
    if (plan.valid && plan.finishedHeight > narrow * 1.5) {
      tips.push(`This will be a tall, narrow box: ${inches(plan.finishedHeight)} high on a ${inches(narrow)} side.`);
    }
    return tips;
  }
  const mismatch = boxedCornerTaperMismatch(plan);
  if (mismatch > 1 / 16) {
    tips.push(`With this taper the edges at each boxed corner differ by about ${inches(mismatch)}. Ease them together.`);
  }
  if (hasHandles) {
    tips.push(...handles.advisories);
    const { design } = composition;
    const top = handles.rawRimY;
    const bottom = handles.rawAttachmentEndY;
    if (design.contrastEnabled && snapshot.closureOptions.handleAttachmentDepth >= plan.finishedHeight - design.contrastRise) {
      tips.push("The straps cross the contrast seam. Reinforce that spot from behind.");
    }
    const blankMinX = Math.min(0, plan.leftTopInset);
    if (composition.columnSeams.some((seam) => [handles.rawLeftCenter, handles.rawRightCenter].some((center) => Math.abs(blankMinX + seam - center) <= handles.handleWidth / 2 + 0.125))) {
      tips.push("A patchwork seam runs under a strap. Back it, or move the straps a little.");
    } else if (composition.rowSeams.some((seam) => seam >= top && seam <= bottom)) {
      tips.push("A patchwork seam crosses the strap stitching. Back the area before sewing the straps.");
    }
  }
  return tips;
}

export function deriveBag(snapshot: BagStudioSnapshot): DerivedBag {
  const plan = planFor(snapshot);
  const composition = calculateOuterPanelComposition(plan, outerDesignForBody(snapshot));
  const handlePlan = calculateToteHandlePlan(plan, snapshot.closureOptions);
  const hasHandles = bagHasHandles(snapshot);
  const pocketStyle = snapshot.pocketStyle ?? "none";
  const pocket = calculatePocketPlan(plan, pocketStyle);
  const problems = [
    ...plan.warnings,
    ...composition.warnings,
    ...closureProblems(snapshot, plan),
    ...(hasHandles && plan.valid ? handlePlan.warnings : []),
  ];
  const tips = plan.valid ? buildTips(snapshot, plan, composition, handlePlan, hasHandles) : [];
  if (pocketStyle !== "none" && !pocket.valid) tips.push(...pocket.notes);
  const draft = activeDraft(snapshot);
  const { panel, corner } = rulerGrid(snapshot);
  const onRuler = (value: number, grid: number) => Math.abs(value - snapMeasurement(value, grid)) < 0.001;
  const easyCuts = onRuler(draft.cutWidth, panel) && onRuler(draft.cutHeight, panel) && onRuler(draft.cornerCut, corner);

  return {
    plan, composition, handlePlan, hasHandles, problems, tips, easyCuts,
    ready: problems.length === 0,
    pieces: getCutPieces(snapshot, plan, composition, handlePlan),
    steps: buildSewingGuide({
      plan,
      bodyRecipe: snapshot.bodyRecipe,
      closure: snapshot.closure,
      options: snapshot.closureOptions,
      composition,
      handlePlan,
      structureFeel: snapshot.structureFeel ?? "woven-interfaced",
      pocketStyle,
      boxyHandleStyle: boxyHandles(snapshot),
      boxyBoxingMethod: snapshot.boxyBoxingMethod ?? "pinch-french-seam",
      handlesEnabled: hasHandles,
    }),
  };
}

/** Every piece of every fabric, laid out together. Only worked out on the cutting view. */
export function fabricNeeds(snapshot: BagStudioSnapshot, derived: DerivedBag): FabricNeed[] {
  const { fabricSettings } = snapshot;
  const fabricWidth = activeDraft(snapshot).fabricWidth;
  const groups = ["outer", "patchwork", "contrast", "lining", "interfacing"] as const;

  // Each patch color is its own fabric to buy and lay out.
  const colors = [...new Set(derived.pieces.flatMap((piece) => (piece.patch === undefined ? [] : [piece.patch])))];
  const wanted: { group: (typeof groups)[number]; patch?: number }[] = groups.flatMap((group): { group: (typeof groups)[number]; patch?: number }[] => (group === "patchwork" ? colors.map((patch) => ({ group, patch })) : [{ group }]));

  return wanted.flatMap(({ group, patch }): FabricNeed[] => {
    const pieces = derived.pieces.filter((piece) => piece.group === group && piece.patch === patch);
    if (!pieces.length) return [];
    const layoutPieces: LayoutPiece[] = pieces.map((piece) => ({
      id: piece.id, name: piece.name, quantity: piece.quantity, width: piece.width, height: piece.height,
      canRotate: piece.canRotate || fabricSettings.allowFatQuarterRotation,
    }));
    const fatQuarters = fabricSettings.source === "fat-quarters" && group !== "interfacing";
    const width = group === "interfacing" ? interfacingWidths[snapshot.structureFeel ?? "woven-interfaced"] : fabricWidth;
    const bolt = fatQuarters ? null : layoutOnBolt(layoutPieces, { fabricWidth: width, selvage: group === "interfacing" ? 0 : 1 });
    const sheets = fatQuarters ? layoutOnSheets(layoutPieces, { width: fabricSettings.fatQuarterWidth, length: fabricSettings.fatQuarterLength }) : null;
    const unplaced = (bolt ?? sheets)?.unplaced ?? [];
    const problem = unplaced.length
      ? `${unplaced.map((piece) => piece.name).join(", ")} ${unplaced.length > 1 ? "do" : "does"} not fit ${fatQuarters ? "one fat quarter" : `${inches(width)} fabric`}. ${unplaced.every((piece) => piece.reason === "fits-if-rotated") ? "Allow turning pieces sideways, if the print lets you." : fatQuarters ? "Use yardage for it, or piece it." : "Use wider fabric, or piece it."}`
      : null;
    const amount = unplaced.length
      ? "Does not fit"
      : bolt
      ? bolt.placed.length ? yards(bolt.buyYards) : "Does not fit"
      : sheets && sheets.sheets.length ? `${sheets.sheets.length} fat quarter${sheets.sheets.length === 1 ? "" : "s"}` : "Does not fit";
    return [{ id: patch === undefined ? group : `${group}-${patch + 1}`, group, ...(patch === undefined ? {} : { patch }), label: patch === undefined ? groupLabels[group] : `Patch color ${patch + 1}`, pieces, bolt, sheets, width, amount, problem }];
  });
}

export function zipperFor(snapshot: BagStudioSnapshot, plan: BagPatternPlan): { length: number; detail: string } | null {
  if (snapshot.bodyRecipe === "four-corner-boxy") {
    const kit = calculateBoxyBagKit(plan);
    return snapshot.boxyBoxingMethod === "pinch-french-seam"
      ? { length: Math.ceil(kit.panelCutLength) + 4, detail: "Nylon coil, so you can sew across it and trim" }
      : plan.boxyZipper === "halfway"
        ? { length: Math.ceil(kit.panelCutLength) + 2, detail: "Nylon coil. It runs the full length of the panels, then trims" }
      : { length: kit.recommendedZipperLength, detail: "Nylon coil, so you can sew across it and trim" };
  }
  const { closure, closureOptions: options } = snapshot;
  if (closure === "top-zipper") return { length: Math.ceil(plan.finishedTopOpening + 2), detail: "Trim after the tabs are on" };
  if (closure === "zipper-gusset") return { length: Math.ceil(standingTopRimWidth(plan) + 2), detail: "Trim with the lid strips" };
  if (closure === "side-zipper") return { length: Math.ceil(options.sideZipperLength), detail: `${inches(options.sideZipperLength)} between the stops` };
  if (closure === "recessed-zipper") return { length: calculateRecessedZipperKit(plan, options).recommendedZipperLength, detail: options.recessEndStyle === "boxed" ? "Nylon coil, trimmed after boxing" : "Trim to the panel" };
  return null;
}

export function shoppingList(snapshot: BagStudioSnapshot, derived: DerivedBag, needs: FabricNeed[]): ShoppingItem[] {
  const items: ShoppingItem[] = needs.map((need) => ({
    id: need.id,
    ...(need.patch === undefined ? {} : { patch: need.patch }),
    label: need.group === "interfacing" ? need.pieces[0].name : need.label,
    amount: need.amount,
    detail: need.bolt
      ? `${inches(need.width)} wide, ${inches(need.bolt.lengthInches)} long`
      : `${inches(snapshot.fabricSettings.fatQuarterWidth)} × ${inches(snapshot.fabricSettings.fatQuarterLength)} each`,
  }));
  const webbing = derived.pieces.find((piece) => piece.group === "strap");
  if (webbing) {
    items.push({ id: "webbing", label: `${inches(webbing.width)} webbing`, amount: yards((webbing.height * webbing.quantity) / 36), detail: `2 straps, ${inches(webbing.height)} each` });
  }
  const zipper = zipperFor(snapshot, derived.plan);
  if (zipper) items.push({ id: "zipper", label: "Zipper", amount: inches(zipper.length), detail: zipper.detail });
  if (snapshot.bodyRecipe === "four-corner-boxy" && snapshot.boxyBoxingMethod === "pinch-french-seam") {
    items.push({ id: "tape", label: "Wash-away tape", amount: "1 roll", detail: "Holds the zipper while you sew" });
  }
  return items;
}

export function planText(name: string, snapshot: BagStudioSnapshot, derived: DerivedBag, needs: FabricNeed[]) {
  const { plan, pieces, steps } = derived;
  return [
    name.trim() || "Untitled bag",
    snapshot.bodyRecipe === "four-corner-boxy" ? "Boxy zip bag" : "Tote",
    `Finished: ${inches(plan.finishedBaseWidth)} × ${inches(plan.finishedHeight)} × ${inches(plan.finishedDepth)}`,
    `Seam allowance: ${inches(plan.seamAllowance)}`,
    "",
    "WHAT TO BUY",
    ...shoppingList(snapshot, derived, needs).map((item) => `${item.label}: ${item.amount} (${item.detail})`),
    "",
    "WHAT TO CUT",
    ...pieces.map((piece) => `${piece.quantity} × ${piece.name} (${groupLabels[piece.group as keyof typeof groupLabels] ?? "Webbing"}): ${inches(piece.width)} × ${inches(piece.height)}. ${piece.note}`),
    "",
    "HOW TO SEW IT",
    ...steps.flatMap((step, index) => [
      `${index + 1}. ${step.title}`,
      ...step.body.map((line) => `   ${line}`),
      ...(step.warning ? [`   Careful: ${step.warning}`] : []),
      ...(step.checkpoint ? [`   Check: ${step.checkpoint}`] : []),
    ]),
  ].join("\n");
}
