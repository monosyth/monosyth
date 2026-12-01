import { calculateInterfacingPlan, calculatePocketPlan, type BagPatternPlan } from "@/lib/sewing/bag-pattern";
import { boxyEndNotch, calculateBoxyBagKit } from "@/lib/sewing/boxy-bag";
import type { OuterPanelComposition, OuterPanelDesign } from "@/lib/sewing/panel-composition";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import { patchPieces, wholePatches } from "@/lib/sewing/patch-colors";
import { calculateRecessedZipperKit, recessedPanelFinishedLength } from "@/lib/sewing/recessed-zipper";
import { zipperGussetStripLength } from "@/lib/sewing/zipper-gusset";
import { standingTopRimWidth, type ToteHandlePlan } from "@/lib/sewing/tote-handle";
import { bagHasHandles, type BagBodySnapshot, type BagBoxyHandleStyle } from "@/lib/sewing/bag-studio-storage";
import { inches } from "./format";
import type { CutPiece } from "./types";

export function outerDesignForBody(snapshot: BagBodySnapshot): OuterPanelDesign {
  return snapshot.bodyRecipe === "four-corner-boxy"
    ? { ...snapshot.outerDesign, contrastEnabled: false }
    : snapshot.outerDesign;
}

/** The French-seam method always wraps its zipper ends, so separate pull tabs only exist with cut corners. */
export function boxyHandles(snapshot: Pick<BagBodySnapshot, "boxyBoxingMethod" | "boxyHandleStyle" | "pullTabs">): BagBoxyHandleStyle {
  const style = snapshot.boxyHandleStyle ?? (snapshot.pullTabs === false ? "none" : "grab-tabs");
  if (snapshot.boxyBoxingMethod === "four-corner-cut") return style;
  return style === "both" || style === "side-handle" ? "side-handle" : "none";
}

/** The sloped length of a finished side seam, from rim to boxed corner. */
export function finishedSideSeamLength(plan: BagPatternPlan) {
  return Math.hypot(plan.finishedHeight, (standingTopRimWidth(plan) - plan.finishedBaseWidth) / 2);
}

export function getCutPieces(
  snapshot: BagBodySnapshot,
  plan: BagPatternPlan,
  composition: OuterPanelComposition,
  handlePlan: ToteHandlePlan,
): CutPiece[] {
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const french = boxy && snapshot.boxyBoxingMethod === "pinch-french-seam";
  const structure = snapshot.structureFeel ?? "woven-interfaced";
  const interfacing = calculateInterfacingPlan(plan, structure);
  const pocket = calculatePocketPlan(plan, snapshot.pocketStyle ?? "none");
  const options = snapshot.closureOptions;
  const pieced = composition.design.mode !== "solid";
  const pieces: CutPiece[] = [];
  const add = (piece: Omit<CutPiece, "id" | "canRotate"> & { canRotate?: boolean }) =>
    pieces.push({ canRotate: false, ...piece, id: `${piece.group}:${piece.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` });

  const corners = inches(plan.cornerCut);
  const shaped = !boxy && (Math.abs(plan.leftTopInset) > 0.001 || Math.abs(plan.rightTopInset) > 0.001);
  const cornerNote = shaped
    ? `Cut the full rectangle. The sides and ${corners} corners get shaped later, in the sewing steps.`
    : !boxy
    ? `Cut a ${corners} square from both bottom corners.`
    : french
      ? "Leave the corners whole. They get pinched later."
      : plan.boxyZipper === "halfway"
        ? `Cut a notch ${inches(boxyEndNotch(plan).depth)} deep and ${inches(boxyEndNotch(plan).height)} tall from the middle of both short edges.`
        : `Cut a ${corners} square from all four corners.`;

  const colors = (snapshot.fabrics ?? defaultFabrics).patches.length;
  const patches = patchPieces(composition, colors), whole = wholePatches(composition, colors);
  const squares = Math.abs(composition.blockCutSize - composition.blockCutHeight) < 0.001;
  const block = squares ? inches(composition.blockCutSize) : `${inches(composition.blockCutSize)} × ${inches(composition.blockCutHeight)}`;
  for (const [index, piece] of patches.entries()) {
    const mixed = patches.some((other) => other.patch === piece.patch && other !== piece);
    const first = patches.findIndex((other) => other.patch === piece.patch) === index;
    const total = mixed && first ? ` Everything in this color comes from ${whole[piece.patch]} ${squares ? "square" : "patch"}${whole[piece.patch] === 1 ? "" : squares ? "s" : "es"} of ${block}.` : "";
    add({
      group: "patchwork", patch: piece.patch, name: `Color ${piece.patch + 1} ${piece.kind}${patches.findIndex((other) => other.patch === piece.patch && other.kind === piece.kind) < index ? " B" : ""}`,
      quantity: piece.quantity, width: piece.width, height: piece.height, canRotate: piece.kind.endsWith("strip") ? false : squares,
      note: piece.kind === "square" || piece.kind === "patch"
        ? `Sews down to ${inches(composition.blockFinishedSize)} × ${inches(composition.blockFinishedHeight)} inside the grid.${piece.kind === "patch" ? " Width first, then height." : ""}${total}`
        : piece.kind.endsWith("patch") ? `${piece.kind === "corner patch" ? "For the corners" : piece.kind === "narrow patch" ? "For the sides" : "For the top or bottom row"}. Width first, then height.${total}`
        : piece.kind === "edge strip" ? "Outside strip. Seam and trim margin included." : "Seams included on both long edges.",
    });
  }

  for (const piece of composition.cutPieces) {
    const solid = piece.name === "Solid upper outer panel" || !pieced;
    if (!solid && piece.material !== "contrast") continue;
    add({
      group: piece.material === "contrast" ? "contrast" : "outer",
      name: piece.name === "Main body panel" ? "Outer panel" : piece.name,
      quantity: piece.quantity,
      width: piece.width,
      height: piece.height,
      note: piece.name === "Main body panel" ? cornerNote : piece.note,
    });
  }

  add({ group: "lining", name: "Lining panel", quantity: 2, width: plan.boundingCutWidth, height: plan.cutHeight, note: cornerNote });

  if (pocket.style !== "none" && pocket.valid) {
    add({
      group: "lining", name: pocket.style === "divided-slip" ? "Divided pocket" : "Slip pocket", quantity: 1,
      width: pocket.cutWidth, height: pocket.cutHeight,
      note: `Finishes ${inches(pocket.finishedWidth)} × ${inches(pocket.finishedHeight)}. Includes a 1″ top hem and ½″ turned under on the other three sides.`,
    });
  }

  if (boxy) {
    const kit = calculateBoxyBagKit(plan);
    const style = boxyHandles(snapshot);
    const strap = style === "side-handle" || style === "both";
    if (french) {
      add({ group: "outer", name: "Zipper end tab", quantity: 2, width: 3, height: 3, canRotate: true, note: "Fold over each end of the zipper." });
      if (strap) add({ group: "outer", name: "Carry loop", quantity: 1, width: 4, height: 9, canRotate: true, note: "Fold in fourths to 1″ wide." });
    } else {
      if (style === "grab-tabs" || style === "both") {
        add({ group: "outer", name: "Pull tab", quantity: style === "both" ? 1 : kit.pullTabQuantity, width: kit.pullTabCutWidth, height: kit.pullTabCutLength, canRotate: true, note: "Fold in fourths lengthwise to ½″ wide." });
      }
      if (strap) {
        add({ group: "outer", name: "Carry loop", quantity: kit.sideHandleQuantity, width: kit.sideHandleCutWidth, height: kit.sideHandleCutLength, canRotate: true, note: "Fold in fourths to ¾″ wide." });
      }
    }
  }

  if (bagHasHandles(snapshot)) {
    const webbing = options.handleMaterial === "webbing";
    add({
      group: webbing ? "strap" : "outer", name: webbing ? "Webbing strap" : "Fabric strap", quantity: 2,
      width: handlePlan.cutWidth, height: handlePlan.cutLength, canRotate: true,
      note: webbing
        ? "Includes ½″ turned under at each end."
        : `Fold in fourths to ${inches(options.handleWidth)} wide. Includes the end turns.`,
    });
  }

  if (!boxy && snapshot.closure === "top-zipper") {
    add({ group: "outer", name: "Zipper tab", quantity: 2, width: 2.5, height: 2.5, canRotate: true, note: "Fold around the zipper ends, then trim to the tape width." });
  }

  if (!boxy && snapshot.closure === "zipper-gusset") {
    const width = zipperGussetStripLength(plan);
    const height = Math.max(0, plan.finishedDepth - options.zipperGap) / 2 + plan.seamAllowance * 2;
    const note = "Cut a little long, then trim after the zipper is in.";
    add({ group: "outer", name: "Zip lid strip", quantity: 2, width, height, note });
    add({ group: "lining", name: "Zip lid lining", quantity: 2, width, height, note: "Pairs with the outer strips around the zipper tape." });
  }

  if (!boxy && snapshot.closure === "recessed-zipper") {
    const kit = calculateRecessedZipperKit(plan, options);
    const note = kit.endStyle === "boxed"
      ? `Cut a ${inches(kit.notch)} square from both corners of the zipper edge.`
      : `Finishes ${inches(recessedPanelFinishedLength(plan, options.recessEndGap))} long, short of the side seams.`;
    add({ group: "outer", name: "Recessed zip panel", quantity: 2, width: kit.cutLength, height: kit.cutWidth, note });
    add({ group: "lining", name: "Recessed zip lining", quantity: 2, width: kit.cutLength, height: kit.cutWidth, note: "Match the outer zip panels." });
  }

  if (interfacing.quantity > 0) {
    add({
      group: "interfacing", name: interfacing.materialName.split(" (")[0], quantity: interfacing.quantity,
      width: interfacing.cutWidth, height: interfacing.cutHeight, canRotate: true,
      note: interfacing.bulkRelief ? "Cut ½″ smaller on every side so the seams stay flat." : "Fuse to the outer panels before cutting the corners.",
    });
  }

  return pieces;
}
