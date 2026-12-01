import {
  calculateInterfacingPlan,
  calculatePocketPlan,
  formatInches,
  type BagBodyRecipe,
  type BagClosure,
  type BagPatternPlan,
} from "@/lib/sewing/bag-pattern";
import { boxyEndNotch, calculateBoxyBagKit } from "@/lib/sewing/boxy-bag";
import type {
  BagBoxyBoxingMethod,
  BagBoxyHandleStyle,
  BagPocketStyle,
  BagStructureFeel,
  BagStudioClosureOptions,
} from "@/lib/sewing/bag-studio-storage";
import { calculateFrenchCornerPlan } from "@/lib/sewing/corner-construction";
import { smallPatchPlaces, trimInstructions, type OuterPanelComposition } from "@/lib/sewing/panel-composition";
import { calculateRecessedZipperKit } from "@/lib/sewing/recessed-zipper";
import { zipperGussetStripLength } from "@/lib/sewing/zipper-gusset";
import {
  standingTopRimWidth,
  type ToteHandlePlan,
} from "@/lib/sewing/tote-handle";

export type SewStepKind =
  | "cut"
  | "interface"
  | "piece"
  | "corners-cut"
  | "pocket"
  | "handles"
  | "zipper-sandwich"
  | "zipper-tabs"
  | "side-zipper"
  | "gusset"
  | "recessed-panel"
  | "side-bottom-seams"
  | "lining-gap"
  | "box-corners"
  | "boxy-ends"
  | "pinch-corners"
  | "french-corners"
  | "join-rim"
  | "turn"
  | "finish";

export type SewStep = {
  id: string;
  kind: SewStepKind;
  phase: "Prepare" | "Build" | "Assemble" | "Finish";
  title: string;
  body: string[];
  checkpoint?: string;
  warning?: string;
};

export type SewGuideInput = {
  plan: BagPatternPlan;
  bodyRecipe: BagBodyRecipe;
  closure: BagClosure;
  options: BagStudioClosureOptions;
  composition: OuterPanelComposition;
  handlePlan: ToteHandlePlan;
  structureFeel: BagStructureFeel;
  pocketStyle: BagPocketStyle;
  boxyHandleStyle: BagBoxyHandleStyle;
  boxyBoxingMethod: BagBoxyBoxingMethod;
  handlesEnabled: boolean;
};

function fmt(value: number): string {
  return formatInches(Number.isFinite(value) ? Math.max(0, value) : 0);
}

function dims(width: number, height: number): string {
  return `${fmt(width)} by ${fmt(height)}`;
}

function hasPiecing(composition: OuterPanelComposition): boolean {
  return (
    composition.design.mode !== "solid" || composition.design.contrastEnabled
  );
}

function scopeText(scope: OuterPanelComposition["design"]["scope"]): string {
  if (scope === "front") return "the front panel";
  if (scope === "back") return "the back panel";
  return "both outer panels";
}

function buildPieceStep(plan: BagPatternPlan, composition: OuterPanelComposition): SewStep {
  const { design } = composition;
  const allowance = fmt(design.piecingAllowance);
  const body: string[] = [];

  if (design.mode === "vertical-strips") {
    body.push(
      `Sew ${design.columns} vertical strips together for ${scopeText(design.scope)} with ${allowance} seams and press the seams flat.`,
    );
    body.push(
      `Center-trim each pieced panel to ${dims(composition.targetWidth, composition.upperCutHeight)}.`,
    );
  } else if (design.mode === "horizontal-strips") {
    body.push(
      `Sew ${design.rows} horizontal strips together for ${scopeText(design.scope)} with ${allowance} seams and press the seams flat.`,
    );
    body.push(
      `Center-trim each pieced panel to ${dims(composition.targetWidth, composition.upperCutHeight)}.`,
    );
  } else if (design.mode === "block-grid") {
    body.push(
      `Join ${Math.abs(composition.blockCutSize - composition.blockCutHeight) < 0.001 ? `${fmt(composition.blockCutSize)} squares` : `${dims(composition.blockCutSize, composition.blockCutHeight)} patches`}${smallPatchPlaces(composition) ? " and the smaller outside patches" : ""} into ${composition.rowCuts.length} rows of ${composition.columnCuts.length} with ${allowance} seams for ${scopeText(design.scope)}, then sew the rows together.`,
      ...[smallPatchPlaces(composition)].filter(Boolean),
    );
    body.push(
      `Press the grid flat. ${trimInstructions(plan, composition).join(" ")}`,
    );
  }

  if (design.contrastEnabled) {
    body.push(
      `Sew one ${dims(composition.targetWidth, composition.contrastCutHeight)} contrast bottom band to the lower edge of each upper outer panel using a ${allowance} seam, then press toward the contrast fabric.`,
    );
  }

  return {
    id: "piece-outer-panels",
    kind: "piece",
    phase: "Prepare",
    title: "Piece outer panels",
    body,
    checkpoint: `Both assembled outer panels measure ${dims(composition.targetWidth, composition.targetHeight)} and lie square.`,
  };
}

function buildInterfaceStep(
  plan: BagPatternPlan,
  structureFeel: Exclude<BagStructureFeel, "draped">,
): SewStep {
  const interfacing = calculateInterfacingPlan(plan, structureFeel);
  const size = dims(interfacing.cutWidth, interfacing.cutHeight);

  if (structureFeel === "woven-interfaced") {
    return {
      id: "apply-interfacing",
      kind: "interface",
      phase: "Prepare",
      title: "Fuse woven interfacing",
      body: [
        `Align one ${size} piece of fusible woven interfacing adhesive-side down on the wrong side of each outer panel.`,
        "Press firmly in overlapping sections with heat and steam to fuse completely, then let both panels cool flat before moving them.",
      ],
      checkpoint: "Both outer panels are smooth with no bubbles or lifted edges.",
    };
  }

  if (structureFeel === "fleece-padded") {
    return {
      id: "apply-interfacing",
      kind: "interface",
      phase: "Prepare",
      title: "Fuse fleece to outer",
      body: [
        `Center one ${size} piece of fusible fleece on the wrong side of each outer panel so it sits 1/2″ inside all four raw edges.`,
        "Fuse with steady pressing pressure from the fabric side so the seam allowances remain flat and free of bulk.",
        "Add optional quilting lines across the fused outer panels now if desired, then square the edges.",
      ],
      checkpoint:
        "Each fleece rectangle is bonded smoothly with 1/2″ of clear fabric all around.",
    };
  }

  return {
    id: "apply-interfacing",
    kind: "interface",
    phase: "Prepare",
    title: "Baste foam to outer",
    body: [
      `Center one ${size} piece of sew-in foam stabilizer on the wrong side of each outer panel so it sits 1/2″ inside all four raw edges.`,
      "Secure the foam flat with pins or basting spray and machine-baste 1/8″ inside the foam perimeter without ironing directly on the foam.",
      "Stitch any optional quilting lines now, then check that both outer panels stay square.",
    ],
    checkpoint:
      "Both foam layers sit flat with 1/2″ of clear seam allowance along every edge.",
  };
}

function buildPocketStep(
  plan: BagPatternPlan,
  pocketStyle: BagPocketStyle,
  placement: "tote" | "boxy-cut" | "boxy-halfway",
): SewStep | null {
  if (pocketStyle === "none") return null;
  const pocket = calculatePocketPlan(plan, pocketStyle);
  if (!pocket.valid) return null;

  const placementNote =
    placement === "tote"
      ? `Center the pocket on the right side of Lining A at least ${fmt(plan.topTakeUp + 1.5)} below the raw top edge and clear of the bottom corner cutouts.`
      : placement === "boxy-cut"
        ? "Center the pocket on the right side of Lining A between the upper and lower corner cutouts, keeping it about 1 1/2″ above the lower cutout line."
        : `Center the pocket on the right side of Lining A, staying at least ${fmt(plan.finishedDepth / 2 + plan.seamAllowance + 0.25)} from the zipper and bottom edges and ${fmt(plan.cornerCut + plan.seamAllowance + 0.25)} from both ends, so it lands flat on the front wall.`;

  const body = [
    `Press the top raw edge of the ${dims(pocket.cutWidth, pocket.cutHeight)} pocket under 1/2″ twice and edgestitch along the lower fold.`,
    "Press the left, right, and bottom raw edges under 1/2″.",
    placementNote,
    "Topstitch 1/8″ inside the left, bottom, and right folded edges, reinforcing both top corners with backstitches.",
  ];

  if (pocketStyle === "divided-slip") {
    body[3] = `Topstitch 1/8″ inside the left, bottom, and right folded edges, then sew a vertical divider down the center to make two ${fmt(pocket.finishedWidth / 2)} slots.`;
  }

  return {
    id: "sew-slip-pocket",
    kind: "pocket",
    phase: "Build",
    title:
      pocketStyle === "divided-slip"
        ? "Sew divided slip pocket"
        : "Sew interior slip pocket",
    body,
    checkpoint: `Pocket finishes ${dims(pocket.finishedWidth, pocket.finishedHeight)} and sits square on Lining A.`,
  };
}

function buildToteHandlesStep(
  plan: BagPatternPlan,
  handlePlan: ToteHandlePlan,
  closure: BagClosure,
): SewStep {
  const prepSentence =
    handlePlan.handleMaterial === "fabric"
      ? `Press both ${dims(handlePlan.cutWidth, handlePlan.cutLength)} fabric handle strips in half lengthwise, fold the long raw edges to the center crease, fold in half again to ${fmt(handlePlan.handleWidth)} wide, and edgestitch both long edges.`
      : `Finish both ends of the two ${fmt(handlePlan.cutLength)} webbing handles (${fmt(handlePlan.handleWidth)} wide) and turn 1/2″ under at each raw end.`;

  const turnEndNote =
    handlePlan.handleMaterial === "fabric"
      ? "Turn 1/2″ under at each short strap end before pinning to the outer panels."
      : "";

  const clearanceNote =
    closure === "top-zipper"
      ? `Stop the upper Box-and-X bar 1/4″ below the ${fmt(plan.topTakeUp)} zipper seam line and pin the loops downward so they stay completely clear of the zipper teeth.`
      : `Stop the upper Box-and-X bar just below the ${fmt(plan.topTakeUp)} rim seam line and pin the loops downward toward the bag base during assembly.`;

  const body = [
    prepSentence,
    `On the right side of both outer panels, mark two vertical handle centerlines ${fmt(handlePlan.centerSpacing)} apart (${fmt(handlePlan.handleInset)} inward from each finished front corner) extending ${fmt(handlePlan.handleAttachmentDepth)} below the finished rim line.`,
    `${turnEndNote ? `${turnEndNote} ` : ""}Center each ${fmt(handlePlan.handleWidth)} handle leg on the marks with the loop facing up and untwisted, then stitch a reinforced Box-and-X along each leg.`,
    clearanceNote,
  ];

  return {
    id: "attach-tote-handles",
    kind: "handles",
    phase: "Build",
    title: "Attach handles to outer",
    body,
    checkpoint: `Handle centers sit ${fmt(handlePlan.centerSpacing)} apart with matching ${fmt(handlePlan.handleDrop)} loops on both outer panels.`,
  };
}

function buildToteCutStep(input: SewGuideInput): SewStep {
  const {
    plan,
    closure,
    options,
    composition,
    handlePlan,
    structureFeel,
    pocketStyle,
    handlesEnabled,
  } = input;
  const pieced = hasPiecing(composition);
  const pocket = calculatePocketPlan(plan, pocketStyle);
  const panelSize = dims(plan.boundingCutWidth, plan.cutHeight);

  const body: string[] = [];
  if (pieced) {
    body.push(
      `Cut all pieced outer panel components from your layout and cut two lining panels at ${panelSize}.`,
    );
  } else {
    body.push(
      `Cut two outer panels and two lining panels at ${panelSize}, leaving the bottom corners uncut for now.`,
    );
  }

  const extras: string[] = [];
  if (structureFeel !== "draped") {
    const interfacing = calculateInterfacingPlan(plan, structureFeel);
    const label =
      structureFeel === "woven-interfaced"
        ? "fusible woven interfacing"
        : structureFeel === "fleece-padded"
          ? "fusible fleece"
          : "sew-in foam stabilizer";
    extras.push(
      `two ${dims(interfacing.cutWidth, interfacing.cutHeight)} ${label} pieces`,
    );
  }
  if (pocketStyle !== "none" && pocket.valid) {
    extras.push(`one ${dims(pocket.cutWidth, pocket.cutHeight)} slip pocket`);
  }
  if (handlesEnabled) {
    const mat =
      handlePlan.handleMaterial === "webbing"
        ? "webbing handles"
        : "fabric handle strips";
    extras.push(
      `two ${dims(handlePlan.cutWidth, handlePlan.cutLength)} ${mat}`,
    );
  }

  if (closure === "top-zipper") {
    extras.push("two 2 1/2″ by 2 1/2″ zipper tab squares");
  } else if (closure === "zipper-gusset") {
    const stripWidth =
      Math.max(0, plan.finishedDepth - options.zipperGap) / 2 +
      plan.seamAllowance * 2;
    const stripLength = zipperGussetStripLength(plan);
    extras.push(
      `two outer and two lining gusset strips at ${dims(stripLength, stripWidth)}`,
    );
  } else if (closure === "recessed-zipper") {
    const kit = calculateRecessedZipperKit(plan, options);
    extras.push(
      `two outer and two lining recessed zipper panels at ${dims(kit.cutLength, kit.cutWidth)}`,
    );
  }

  if (extras.length > 0) {
    body.push(`Also cut ${extras.join(", ")}.`);
  }

  if (closure === "top-zipper") {
    body.push(
      `Set aside a zipper at least ${fmt(plan.finishedTopOpening + 2)} long, and label all panels with top edges and centerlines.`,
    );
  } else if (closure === "side-zipper") {
    body.push(
      `Set aside a zipper for the ${fmt(options.sideZipperLength)} ${options.sideZipperSide} side opening, and label all panels with top edges and centerlines.`,
    );
  } else if (closure === "zipper-gusset") {
    body.push(
      `Set aside a zipper at least ${fmt(standingTopRimWidth(plan) + 2)} long, and label all panels with top edges and centerlines.`,
    );
  } else if (closure === "recessed-zipper") {
    const kit = calculateRecessedZipperKit(plan, options);
    body.push(
      `Set aside a nylon zipper at least ${fmt(kit.recommendedZipperLength)} long, and label all panels with top edges and centerlines.`,
    );
  } else {
    body.push(
      "Label Outer A, Outer B, Lining A, and Lining B, and mark the top raw edge and centerline on each.",
    );
  }

  return {
    id: "cut-pieces",
    kind: "cut",
    phase: "Prepare",
    title: "Cut and label all pieces",
    body,
    checkpoint:
      "All body panels, lining panels, and extra parts are cut and clearly labeled before sewing.",
  };
}

function buildToteCornersCutStep(plan: BagPatternPlan): SewStep {
  const hasTaper =
    Math.abs(plan.leftTopInset) > 0.001 || Math.abs(plan.rightTopInset) > 0.001;
  const corner = fmt(plan.cornerCut);
  const body: string[] = [];

  if (hasTaper) {
    // The cut rectangle spans the widest point, so a flared top leaves the base inside its raw edges.
    const baseLeft = Math.max(0, -plan.leftTopInset);
    const baseRight = Math.max(0, -plan.rightTopInset);
    const topLeft = Math.max(0, plan.leftTopInset);
    const topRight = Math.max(0, plan.rightTopInset);
    if (baseLeft > 0.001 || baseRight > 0.001) {
      body.push(
        `On all four rectangles, draw an upright base line ${fmt(baseLeft)} in from the left raw edge and ${fmt(baseRight)} in from the right, leaving ${fmt(plan.cutWidth)} between them.`,
      );
    } else {
      body.push(
        "On all four rectangles, the left and right raw edges are the base lines.",
      );
    }
    body.push(
      `Mark the top edge ${fmt(topLeft)} in from the left raw edge and ${fmt(topRight)} in from the right, then mark each base line ${corner} up from the bottom.`,
      `Draw a straight line from each top mark to the base-line mark on the same side, and trim along it.`,
      `At both lower corners, measure ${corner} in from the base line and ${corner} up from the bottom edge, then cut away everything outside that square, including any fabric beyond the base line.`,
    );
  } else {
    body.push(
      `Measure ${corner} inward from both the raw side edge and raw bottom edge at the two lower corners of all four panels.`,
      `Cut out all eight ${corner} bottom corner squares cleanly so the outer and lining panels match.`,
    );
  }

  return {
    id: "cut-corner-squares",
    kind: "corners-cut",
    phase: "Prepare",
    title: hasTaper ? "Shape sides and cut corners" : "Cut bottom corner squares",
    body,
    checkpoint: hasTaper
      ? `All four panels match: ${fmt(plan.topCutWidth)} across the top and ${fmt(plan.cutWidth - plan.cornerCut * 2)} along the bottom.`
      : `All four panels share matching ${corner} bottom cutouts measured from the raw edges.`,
  };
}

function buildToteGuide(input: SewGuideInput): SewStep[] {
  const {
    plan,
    closure,
    options,
    composition,
    handlePlan,
    structureFeel,
    pocketStyle,
    handlesEnabled,
  } = input;
  const seam = fmt(plan.seamAllowance);
  const rim = fmt(plan.topTakeUp);
  const steps: SewStep[] = [];

  steps.push(buildToteCutStep(input));

  if (hasPiecing(composition)) {
    steps.push(buildPieceStep(plan, composition));
  }

  if (structureFeel !== "draped") {
    steps.push(buildInterfaceStep(plan, structureFeel));
  }

  steps.push(buildToteCornersCutStep(plan));

  const pocketStep = buildPocketStep(plan, pocketStyle, "tote");
  if (pocketStep) {
    steps.push(pocketStep);
  }

  if (handlesEnabled) {
    steps.push(buildToteHandlesStep(plan, handlePlan, closure));
  }

  if (closure === "open-tote") {
    steps.push(
      {
        id: "outer-side-bottom",
        kind: "side-bottom-seams",
        phase: "Assemble",
        title: "Sew outer sides and bottom",
        body: [
          `Place Outer A and Outer B right sides together, aligning the side edges, bottom edge, and corner cutouts.`,
          `Sew both side seams and the bottom seam at ${seam}, stopping at each corner cutout, then press the seams open.`,
        ],
        checkpoint: `Outer shell seams sit cleanly at ${seam} with both lower cutouts open.`,
      },
      {
        id: "lining-side-bottom",
        kind: "lining-gap",
        phase: "Assemble",
        title: "Sew lining with turning gap",
        body: [
          `Place Lining A and Lining B right sides together and sew both side seams at ${seam}.`,
          `Sew the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered along the bottom and backstitching well at both ends of the gap.`,
        ],
        checkpoint:
          "The centered bottom turning gap is wide enough for a hand to turn the bag comfortably.",
      },
      {
        id: "box-bottom-corners",
        kind: "box-corners",
        phase: "Assemble",
        title: "Box all four corners",
        body: [
          "Pinch each bottom cutout on the outer shell so the side seam aligns directly with the bottom seam right sides together, with the pressed seams lined up.",
          `Sew straight across both outer corners at ${seam}, then repeat for both lining bottom corners.`,
        ],
        checkpoint: `Finished base depth measures ${fmt(plan.finishedDepth)} across each boxed seam.`,
      },
      {
        id: "join-top-rim",
        kind: "join-rim",
        phase: "Assemble",
        title: "Join outer and lining rim",
        body: [
          `Turn the outer bag right-side out and slip it inside the wrong-side-out lining right sides together${handlesEnabled ? ", keeping the handle loops tucked down between the layers" : ""}.`,
          `Match both side seams and the top raw edges evenly around the opening, then stitch all the way around the top rim at ${rim}.`,
        ],
        checkpoint:
          "Both side seams align around the rim with no accidental tucks in the layers.",
      },
      {
        id: "turn-through-gap",
        kind: "turn",
        phase: "Finish",
        title: "Turn and close lining gap",
        body: [
          "Pull the outer bag right-side out through the lining bottom gap and push out the boxed corners.",
          `Press the raw edges of the lining turning gap under ${seam} and edgestitch the gap closed.`,
        ],
      },
      {
        id: "finish-bag",
        kind: "finish",
        phase: "Finish",
        title: "Press and topstitch rim",
        body: [
          "Tuck the lining smoothly down inside the outer bag and roll the top rim seam crisp with an iron.",
          `Topstitch all the way around the rim 1/8″ to 1/4″ from the folded edge${handlesEnabled ? ", keeping the handles upright and flat as you stitch past them" : ""}.`,
        ],
        checkpoint: `Finished tote stands about ${fmt(plan.finishedHeight)} tall with a crisp, even rim.`,
      },
    );
    return steps;
  }

  if (closure === "top-zipper") {
    // Each folded tab covers 1/4 inch of the zipper end and reaches 1 inch past it, out to the raw side edge.
    const tabTarget = Math.max(1, plan.topCutWidth - 1.5);
    steps.push(
      {
        id: "attach-zipper-tabs",
        kind: "zipper-tabs",
        phase: "Build",
        title: "Add tabs to zipper ends",
        body: [
          `Trim the zipper to ${fmt(tabTarget)} long, keeping the stops and pull inside the cut ends.`,
          "Fold each 2 1/2″ by 2 1/2″ tab square in half wrong sides together. Lay its raw edges even with a cut zipper end, sew across at 1/4″, fold the tab outward so it reaches 1″ past the zipper, and topstitch.",
          `Trim the tabs to the width of the zipper tape, and trim their ends so the whole piece measures ${fmt(plan.topCutWidth)}.`,
        ],
        checkpoint: `Zipper and tabs together measure ${fmt(plan.topCutWidth)}, the same as the top edge of the panels, with only fabric in the side seams.`,
        warning:
          "Keep metal stops and the zipper pull well away from your scissors and stitching line.",
      },
      {
        id: "sew-zipper-sandwich",
        kind: "zipper-sandwich",
        phase: "Assemble",
        title: "Sandwich zipper between panels",
        body: [
          `Center the tabbed zipper face-down along the top raw edge of Outer A, place Lining A face-down on top aligning the top and side edges, and sew across at ${rim} with a zipper foot.`,
          "Press Outer A and Lining A away from the zipper teeth and topstitch 1/8″ along the outer fold.",
          `Repeat the same sandwich, press, and topstitch steps with Outer B and Lining B on the opposite side of the zipper.`,
        ],
        checkpoint:
          "Both outer panels and both lining panels align evenly at the side edges.",
      },
      {
        id: "outer-side-bottom",
        kind: "side-bottom-seams",
        phase: "Assemble",
        title: "Sew outer sides and bottom",
        body: [
          "Open the zipper at least halfway, then fold Outer A and Outer B right sides together on one side and Lining A and Lining B right sides together on the other.",
          `Push both zipper tabs gently toward the lining, align the top zipper seam junctions, and sew both outer side seams and the outer bottom seam at ${seam}, stopping at the corner cutouts.`,
        ],
        warning:
          "Open the zipper at least halfway before sewing the shell closed so you can turn the bag right-side out.",
      },
      {
        id: "lining-side-bottom",
        kind: "lining-gap",
        phase: "Assemble",
        title: "Sew lining with turning gap",
        body: [
          `Continuing cleanly from the top zipper seam junctions on the lining side, sew both lining side seams at ${seam} down to the corner cutouts.`,
          `Sew the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered in the bottom and backstitching at both ends of the gap.`,
        ],
        checkpoint:
          "Both zipper tabs sit angled toward the lining with smooth, pucker-free corners at the top ends.",
      },
      {
        id: "box-bottom-corners",
        kind: "box-corners",
        phase: "Assemble",
        title: "Box all four corners",
        body: [
          `Pinch each of the two outer bottom cutouts so the side seam meets the bottom seam right sides together and stitch straight across at ${seam}.`,
          `Repeat on both lining bottom cutouts at ${seam}.`,
        ],
        checkpoint: `All four boxed corners match the ${fmt(plan.finishedDepth)} finished base depth.`,
      },
      {
        id: "turn-through-gap",
        kind: "turn",
        phase: "Finish",
        title: "Turn and close lining gap",
        body: [
          "Reach through the lining turning gap and the half-open zipper to pull the entire bag right-side out.",
          `Push out all bottom corners and both zipper ends, press the lining gap edges under ${seam}, and edgestitch the gap closed.`,
        ],
      },
      {
        id: "finish-bag",
        kind: "finish",
        phase: "Finish",
        title: "Press and check zipper",
        body: [
          "Tuck the lining neatly down into the outer shell and press the top zipper ridge flat.",
          "Slide the zipper open and shut across the full opening to confirm both ends clear the lining cleanly.",
        ],
        checkpoint:
          "Zipper glides smoothly from tab to tab with the lining sitting flat inside.",
      },
    );
    return steps;
  }

  if (closure === "side-zipper") {
    const zipSide = options.sideZipperSide === "left" ? "left" : "right";
    const otherSide = options.sideZipperSide === "left" ? "right" : "left";
    const zipLen = fmt(options.sideZipperLength);

    steps.push(
      {
        id: "install-side-zipper",
        kind: "side-zipper",
        phase: "Build",
        title: "Set zipper into side seam",
        body: [
          `Mark a ${zipLen} zipper window along the ${zipSide} side edge of both outer and both lining panels, keeping the top stop at least ${fmt(plan.topTakeUp + 0.5)} below the raw top edge and the bottom stop clear of the lower corner cutout.`,
          `With outer panels right sides together, sew the ${zipSide} side seam at ${seam} above the upper mark and below the lower mark, backstitching at both marks, then press the seam open.`,
          "Center the closed zipper face-down over the pressed-open outer window, baste the tapes to the seam allowances, and stitch cleanly around the zipper perimeter.",
          `With lining panels right sides together, sew the matching ${zipSide} side seam above and below the window at ${seam} and press the window edges back ${seam}.`,
        ],
        checkpoint: `Side zipper opening measures ${zipLen} and stays clear of both the rim seam and bottom corner cutout.`,
        warning:
          "Keep both metal zipper stops clear of the needle path and out of the bottom corner seam allowance.",
      },
      {
        id: "outer-side-bottom",
        kind: "side-bottom-seams",
        phase: "Assemble",
        title: "Sew remaining outer seams",
        body: [
          `Keep Outer A and Outer B right sides together and sew the ${otherSide} side seam at ${seam} down to the corner cutout.`,
          `Sew the outer bottom seam at ${seam} between the two lower corner cutouts and press the seams open.`,
        ],
      },
      {
        id: "lining-side-bottom",
        kind: "lining-gap",
        phase: "Assemble",
        title: "Sew lining with turning gap",
        body: [
          `Keep Lining A and Lining B right sides together and sew the ${otherSide} side seam at ${seam} down to the corner cutout.`,
          `Sew the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered in the bottom and backstitching at both ends.`,
        ],
      },
      {
        id: "box-bottom-corners",
        kind: "box-corners",
        phase: "Assemble",
        title: "Box all four corners",
        body: [
          `Pinch each outer bottom cutout to align the side seam with the bottom seam right sides together and sew across at ${seam}.`,
          `Repeat for both lining bottom cutouts at ${seam}.`,
        ],
        checkpoint: `Boxed corners form a ${fmt(plan.finishedDepth)} base on both shells.`,
      },
      {
        id: "join-top-rim",
        kind: "join-rim",
        phase: "Assemble",
        title: "Join outer and lining rim",
        body: [
          "Open the side zipper at least halfway so the zipped side seam lies flat during rim assembly.",
          `Turn the outer shell right-side out and nest it inside the wrong-side-out lining right sides together${handlesEnabled ? ", keeping the handles tucked down between the layers" : ""}.`,
          `Match both side seams and the top raw edges evenly, then sew all the way around the top rim at ${rim}.`,
        ],
        warning:
          "Open the side zipper halfway before sewing the rim and turning, and keep the metal stops away from the seam line.",
      },
      {
        id: "turn-through-gap",
        kind: "turn",
        phase: "Finish",
        title: "Turn and close lining gap",
        body: [
          "Pull the bag right-side out through the lining bottom gap and push out the boxed corners.",
          `Press the turning gap edges under ${seam} and edgestitch the gap closed.`,
        ],
      },
      {
        id: "finish-bag",
        kind: "finish",
        phase: "Finish",
        title: "Finish side zipper and rim",
        body: [
          "Tuck the lining inside the outer shell, align the pressed lining window smoothly along the back of the side zipper tape clear of the teeth, and slipstitch by hand or topstitch neatly around the zipper perimeter from the outside.",
          `Press the open top rim crisp and topstitch 1/8″ to 1/4″ from the folded rim edge${handlesEnabled ? ", keeping the handles upright" : ""}.`,
        ],
        checkpoint:
          "The side zipper glides freely without catching the lining, and the top rim sits flat.",
      },
    );
    return steps;
  }

  if (closure === "zipper-gusset") {
    const rimSpan = standingTopRimWidth(plan);
    const trimmedLength = rimSpan + plan.seamAllowance * 2;
    const assembledWidth = plan.finishedDepth + plan.seamAllowance * 2;

    steps.push(
      {
        id: "build-zipper-gusset",
        kind: "gusset",
        phase: "Build",
        title: "Build zipper gusset lid",
        body: [
          `Sandwich one side of the zipper between one outer gusset strip and one lining gusset strip right sides together, sew at ${seam}, press both strips away from the teeth, and topstitch 1/8″ along the outer fold.`,
          `Repeat on the opposite side of the zipper with the remaining outer and lining strips so the reveal between folded edges measures ${fmt(options.zipperGap)}.`,
          `Baste the outer and lining layers together 1/8″ inside both long raw edges, then center the zipper pull and trim both short ends square so the lid measures ${dims(trimmedLength, assembledWidth)}.`,
          "Mark the midpoint of each long edge and the zipper centerline at both short ends.",
        ],
        checkpoint: `Assembled gusset lid measures ${dims(trimmedLength, assembledWidth)} with a ${fmt(options.zipperGap)} zipper reveal.`,
        warning:
          "Keep metal stops and the zipper pull inside the trimmed lid length before cutting the ends.",
      },
      {
        id: "outer-side-bottom",
        kind: "side-bottom-seams",
        phase: "Assemble",
        title: "Sew outer sides and bottom",
        body: [
          `Place Outer A and Outer B right sides together and sew both side seams and the bottom seam at ${seam}, stopping at the corner cutouts.`,
          "Press the seams open and leave the outer shell wrong-side out.",
        ],
      },
      {
        id: "lining-side-bottom",
        kind: "lining-gap",
        phase: "Assemble",
        title: "Sew lining with turning gap",
        body: [
          `Place Lining A and Lining B right sides together and sew both side seams at ${seam}.`,
          `Sew the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered in the bottom.`,
        ],
      },
      {
        id: "box-bottom-corners",
        kind: "box-corners",
        phase: "Assemble",
        title: "Box all four corners",
        body: [
          `Pinch and sew both outer bottom cutouts and both lining bottom cutouts at ${seam}, aligning each side seam directly with its bottom seam.`,
        ],
        checkpoint: `Both shells share a ${fmt(plan.finishedDepth)} finished base depth.`,
      },
      {
        id: "join-top-rim",
        kind: "join-rim",
        phase: "Assemble",
        title: "Join gusset lid at rim",
        body: [
          "Open the gusset zipper at least halfway before attaching the lid.",
          `Place the gusset lid inside the wrong-side-out outer shell with the outer gusset face touching the outer bag right side${handlesEnabled ? " and handles tucked safely inside" : ""}; match the long edges to the front and back rim centers and the short ends to both side seams, easing around the four rim corners, then baste at 1/4″.`,
          `Turn the lining right-side out and slip it down inside, so its right side faces the lining side of the lid. Match the side seams and stitch all the way around the rim at ${rim}.`,
        ],
        checkpoint:
          "Both gusset zipper ends center cleanly on the bag side seams all around the rim.",
        warning:
          "Open the gusset zipper at least halfway before sewing the rim closed so you can turn the bag right-side out.",
      },
      {
        id: "turn-through-gap",
        kind: "turn",
        phase: "Finish",
        title: "Turn and close lining gap",
        body: [
          "Reach through the lining turning gap and pull the rim and outer shell through so the lining sits on the outside with all raw rim seams enclosed.",
          `Press the turning gap edges under ${seam} and edgestitch the lining gap closed.`,
          "Reach through the open gusset zipper and turn the entire bag right-side out.",
        ],
      },
      {
        id: "finish-bag",
        kind: "finish",
        phase: "Finish",
        title: "Press rim and topstitch",
        body: [
          "Push out all bottom corners and all four gusset rim corners so the lid sits flat across the top.",
          `Press the rim seam downward toward the bag body and topstitch 1/8″ to 1/4″ below the rim around the perimeter${handlesEnabled ? ", keeping the handles upright" : ""}.`,
        ],
        checkpoint: `Gusset lid spans ${fmt(rimSpan)} cleanly between the side seams and zips smoothly.`,
      },
    );
    return steps;
  }

  // closure === "recessed-zipper"
  const kit = calculateRecessedZipperKit(plan, options);
  const isBoxed = kit.endStyle === "boxed";

  if (isBoxed) {
    steps.push({
      id: "build-recessed-panel",
      kind: "recessed-panel",
      phase: "Build",
      title: "Build boxed zipper boat",
      body: [
        `Label the zipper edge on all four ${dims(kit.cutLength, kit.cutWidth)} recessed panels, then cut a ${fmt(kit.notch)} square from both zipper-edge corners of every panel (8 notches total).`,
        `Sandwich the zipper along the ${fmt(kit.notchedZipperEdge)} notched edge between one outer and one lining panel at ${seam}, press away from the teeth, and topstitch 1/8″; repeat on the opposite side with the second pair.`,
        `Close the zipper most of the way with the pull centered, sew the two short straight side seams below the notches at ${seam} (outer to outer, lining to lining), then align each side seam over the zipper center and stitch straight across both notched ends at ${seam}.`,
        "Trim excess zipper tape 1/8″ outside the end seams, turn the boxed boat right-side out, and baste the raw bottom rim edges of outer and lining together at 1/8″.",
      ],
      checkpoint: `Boxed zipper boat has ${fmt(kit.boxedEndWidth)} ends and matches the bag top rim perimeter.`,
      warning:
        "Keep metal stops and the zipper pull safely inside the stitched box before sewing or trimming the ends.",
    });
  } else {
    steps.push({
      id: "build-recessed-panel",
      kind: "recessed-panel",
      phase: "Build",
      title: "Build open recessed panel",
      body: [
        `Sandwich one side of the zipper between one outer and one lining ${dims(kit.cutLength, kit.cutWidth)} strip along a long edge at ${seam}; repeat on the other side with the second pair, keeping the ends aligned.`,
        `Fold each outer strip right sides together with its paired lining strip at both short ends, stitch the short ends closed at ${seam} (keeping the zipper tape neatly tucked), and trim the corners.`,
        "Turn both zipper panels right-side out, press crisp, and topstitch 1/8″ along both sides of the zipper and along the finished short ends.",
        "Baste the raw lower edges of each outer and lining strip together at 1/8″.",
      ],
      checkpoint: `Finished recessed panel measures ${fmt(kit.finishedLength)} long so ${fmt(options.recessEndGap)} remains open at each end.`,
      warning:
        "Keep metal zipper stops outside every stitch line while closing the short ends.",
    });
  }

  steps.push(
    {
      id: "outer-side-bottom",
      kind: "side-bottom-seams",
      phase: "Assemble",
      title: "Sew outer sides and bottom",
      body: [
        `Place Outer A and Outer B right sides together and sew both side seams and the bottom seam at ${seam}, stopping at the corner cutouts.`,
        "Press the seams open and leave the outer shell wrong-side out.",
      ],
    },
    {
      id: "lining-side-bottom",
      kind: "lining-gap",
      phase: "Assemble",
      title: "Sew lining with turning gap",
      body: [
        `Place Lining A and Lining B right sides together and sew both side seams at ${seam}.`,
        `Sew the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered in the bottom.`,
      ],
    },
    {
      id: "box-bottom-corners",
      kind: "box-corners",
      phase: "Assemble",
      title: "Box all four corners",
      body: [
        `Pinch and sew both outer bottom cutouts and both lining bottom cutouts at ${seam}, aligning each side seam with its bottom seam.`,
      ],
      checkpoint: `Both outer and lining bases measure ${fmt(plan.finishedDepth)} deep.`,
    },
    {
      id: "join-top-rim",
      kind: "join-rim",
      phase: "Assemble",
      title: "Sandwich recessed zipper rim",
      body: [
        "Open the recessed zipper at least halfway before attaching it to the bag.",
        isBoxed
          ? `Place the boxed zipper boat inside the wrong-side-out outer shell (outer fabric of the boat facing the right side of the outer bag${handlesEnabled ? ", handles tucked safely inside" : ""}), align both boat end seams with the bag side seams, and baste around the rim at 1/4″.`
          : `Place the open-end recessed panel inside the wrong-side-out outer shell (outer side of the panel facing the right side of the outer bag${handlesEnabled ? ", handles tucked safely inside" : ""}), centering each long raw edge on the front and back rims so ${fmt(options.recessEndGap)} remains free at each end, and baste at 1/4″.`,
        `Turn the lining right-side out and slip it down inside, so its right side faces the lining side of the zipper panel. Match the side seams and sew all the way around the rim at ${rim}.`,
      ],
      warning:
        "Open the recessed zipper at least halfway before sewing the rim closed so you can turn the bag right-side out.",
    },
    {
      id: "turn-through-gap",
      kind: "turn",
      phase: "Finish",
      title: "Turn and close lining gap",
      body: [
        ...(isBoxed
          ? [
              "Pull the rim and outer shell through the lining turning gap so the lining sits on the outside with all raw rim seams enclosed.",
              `Press the turning gap edges under ${seam} and edgestitch the lining gap closed.`,
              "Reach through the open recessed zipper and turn the entire bag right-side out.",
            ]
          : [
              "Pull the whole bag right-side out through the lining turning gap.",
              `Press the turning gap edges under ${seam} and edgestitch the lining gap closed.`,
              "Push the lining down into the bag, underneath the zipper panel.",
            ]),
      ],
    },
    {
      id: "finish-bag",
      kind: "finish",
      phase: "Finish",
      title: "Press rim and topstitch",
      body: [
        "Push out all corners, tuck the recessed panel gently inside the top rim, and press the rim edge crisp.",
        `Topstitch all the way around the outer rim 1/8″ to 1/4″ from the folded edge${handlesEnabled ? ", keeping the handles upright" : ""}.`,
      ],
      checkpoint:
        "The recessed zipper sits neatly inside the top rim and slides smoothly without catching.",
    },
  );

  return steps;
}

function buildBoxyCutStep(input: SewGuideInput): SewStep {
  const {
    plan,
    composition,
    structureFeel,
    pocketStyle,
    boxyHandleStyle,
    boxyBoxingMethod,
  } = input;
  const kit = calculateBoxyBagKit(plan);
  const isFrench = boxyBoxingMethod === "pinch-french-seam";
  const halfway = plan.boxyZipper === "halfway";
  const pieced = hasPiecing(composition);
  const pocket = calculatePocketPlan(plan, pocketStyle);
  const panelSize = dims(kit.panelCutLength, kit.panelCutWidth);

  const body: string[] = [];
  if (pieced) {
    body.push(
      `Cut all pieced outer panel pieces from your layout and cut two full lining rectangles at ${panelSize}${isFrench ? " without pre-cutting any corners" : ""}.`,
    );
  } else {
    body.push(
      `Cut two outer rectangles and two lining rectangles at ${panelSize}${isFrench ? "; leave all four rectangles whole with no corner cutouts" : ", leaving corners uncut until piecing and interfacing are done"}.`,
    );
  }

  const extras: string[] = [];
  if (structureFeel !== "draped") {
    const interfacing = calculateInterfacingPlan(plan, structureFeel);
    const label =
      structureFeel === "woven-interfaced"
        ? "fusible woven interfacing"
        : structureFeel === "fleece-padded"
          ? "fusible fleece"
          : "sew-in foam stabilizer";
    extras.push(
      `two ${dims(interfacing.cutWidth, interfacing.cutHeight)} ${label} pieces`,
    );
  }
  if (pocketStyle !== "none" && pocket.valid) {
    extras.push(`one ${dims(pocket.cutWidth, pocket.cutHeight)} slip pocket`);
  }

  if (isFrench) {
    extras.push("two 3″ by 3″ zipper end tabs");
    if (boxyHandleStyle === "side-handle" || boxyHandleStyle === "both") {
      extras.push("one 4″ by 9″ side carry loop strap");
    }
  } else {
    if (boxyHandleStyle === "grab-tabs") {
      extras.push(
        `two ${dims(kit.pullTabCutWidth, kit.pullTabCutLength)} zipper grab tabs`,
      );
    } else if (boxyHandleStyle === "both") {
      extras.push(
        `one ${dims(kit.pullTabCutWidth, kit.pullTabCutLength)} zipper grab tab`,
      );
    }
    if (boxyHandleStyle === "side-handle" || boxyHandleStyle === "both") {
      extras.push(
        `one ${dims(kit.sideHandleCutWidth, kit.sideHandleCutLength)} side carry loop strap`,
      );
    }
  }

  if (extras.length > 0) {
    body.push(`Also cut ${extras.join(", ")}.`);
  }

  const zipLength = isFrench
    ? fmt(Math.ceil(kit.panelCutLength) + 4)
    : fmt(halfway ? Math.ceil(kit.panelCutLength) + 2 : kit.recommendedZipperLength);
  body.push(
    `Prepare a nylon coil zipper at least ${zipLength} long, and label Outer A, Outer B, Lining A, and Lining B along their top zipper edges.`,
  );

  return {
    id: "cut-pieces",
    kind: "cut",
    phase: "Prepare",
    title: "Cut and label all pieces",
    body,
    checkpoint: isFrench
      ? `All four body panels measure ${panelSize} with uncut corners.`
      : `All four body panels measure ${panelSize} and are labeled at the zipper edge.`,
  };
}

function buildFrenchBoxyGuide(input: SewGuideInput): SewStep[] {
  const {
    plan,
    composition,
    structureFeel,
    pocketStyle,
    boxyHandleStyle,
  } = input;
  const kit = calculateBoxyBagKit(plan);
  const french = calculateFrenchCornerPlan(
    plan.cornerCut * 2,
    plan.seamAllowance,
  );
  const seam = fmt(plan.seamAllowance);
  const zipperLen = fmt(Math.ceil(kit.panelCutLength) + 4);
  const hasCarryStrap =
    boxyHandleStyle === "side-handle" || boxyHandleStyle === "both";
  const steps: SewStep[] = [];

  steps.push(buildBoxyCutStep(input));

  if (hasPiecing(composition)) {
    steps.push(buildPieceStep(plan, composition));
  }

  if (structureFeel !== "draped") {
    steps.push(buildInterfaceStep(plan, structureFeel));
  }

  const pocketStep = buildPocketStep(plan, pocketStyle, "boxy-halfway");
  if (pocketStep) {
    steps.push(pocketStep);
  }

  steps.push(
    {
      id: "sew-zipper-sandwich",
      kind: "zipper-sandwich",
      phase: "Build",
      title: "Sandwich zipper between panels",
      body: [
        `Separate or unzip the ${zipperLen} nylon zipper and align one half teeth-down along the top raw edge of Outer A.`,
        `Lay Lining A face-down on top aligning the top and side edges, stitch across at ${seam}, press both panels away from the teeth, and topstitch 1/8″ along the outer edge.`,
        `Repeat with Outer B and Lining B on the other zipper half, then re-thread the slider if separated so both sides zip smoothly together.`,
      ],
      checkpoint:
        "Both outer panels and both lining panels meet evenly at both short ends.",
    },
    {
      id: "attach-zipper-tabs",
      kind: "zipper-tabs",
      phase: "Build",
      title: "Sew zipper end tabs",
      body: [
        "Slide the zipper pull safely toward the middle of the panel.",
        "Fold each 3″ by 3″ fabric tab in half wrong sides together over one zipper end flush with the panel side edge, stitch across to secure the zipper tape, and trim the excess zipper ends flush with the fabric.",
      ],
      checkpoint:
        "Both zipper ends are firmly wrapped and trimmed even with the panel side edges.",
      warning:
        "Keep metal stops and the zipper pull well away from the stitch and trim lines.",
    },
    {
      id: "outer-side-bottom",
      kind: "side-bottom-seams",
      phase: "Assemble",
      title: "Sew outer bottom seam",
      body: [
        "Fold Outer A and Outer B right sides together along the bottom edge and clip evenly from end to end.",
        `Sew the full outer bottom seam straight across at ${seam}.`,
      ],
    },
    {
      id: "lining-side-bottom",
      kind: "lining-gap",
      phase: "Assemble",
      title: "Sew lining bottom with gap",
      body: [
        "Fold Lining A and Lining B right sides together along the bottom edge and clip evenly.",
        `Sew across the lining bottom seam at ${seam}, leaving a 4″ to 5″ turning gap centered in the seam and backstitching at both ends of the gap.`,
      ],
      checkpoint:
        "The centered turning gap is open and reinforced at both ends.",
    },
  );

  steps.push(
    {
      id: "sew-boxy-ends",
      kind: "boxy-ends",
      phase: "Assemble",
      title: "Flatten tube and close ends",
      body: [
        "Open the zipper at least halfway before aligning the tube ends.",
        `Flatten the bag tube so both the outer bottom seam and the lining bottom seam center directly over the zipper line. This puts the end seams across the middle of the ends, with the zipper running down to meet them.`,
        `Clip both short ends through all layers and sew straight across each end at ${seam}.`,
      ],
      checkpoint:
        "Both short ends are stitched straight across with the zipper centered over the bottom seams.",
      warning:
        "Open the zipper at least halfway before sewing the short ends closed, or you will not be able to turn the bag cleanly.",
    },
    {
      id: "turn-through-gap",
      kind: "turn",
      phase: "Assemble",
      title: "Turn and close lining gap",
      body: [
        "Clip the four outer corner points diagonally 1/8″ outside the stitching without cutting any threads.",
        "Pull the pouch right-side out through the lining turning gap and push out all four corners.",
        `Fold the raw edges of the lining turning gap inward ${seam} and edgestitch the gap closed.`,
      ],
      warning:
        "Clip the corner tips at least 1/8″ outside the seam so you never nick the stitching.",
    },
    {
      id: "pinch-french-pass-1",
      kind: "pinch-corners",
      phase: "Assemble",
      title: "Pinch and sew first pass",
      body: [
        "Smooth the lining flat inside the right-side-out pouch and push all four corners out completely.",
        `From the outside, pinch each corner into a flat triangle with the end seam centered down the middle, measure and mark a ${fmt(french.firstPassSpan)} line perpendicular to the seam (${fmt(french.firstPassHeight)} from the tip), and stitch across all four marked lines.`,
        `Trim each excess triangle tip ${fmt(french.trimAllowance)} outside the stitching line.`,
      ],
      checkpoint: `All four Pass 1 stitch lines measure ${fmt(french.firstPassSpan)} across with no lining wrinkles caught underneath.`,
      warning: `Trim ${fmt(french.trimAllowance)} outside the stitching without cutting any threads, or the seam will split during the enclosing pass.`,
    },
    ...(hasCarryStrap
      ? [
          {
            id: "attach-side-handle",
            kind: "handles" as const,
            phase: "Assemble" as const,
            title: "Make and baste carry loop",
            body: [
              "Press the 4″ by 9″ strap in half lengthwise, fold both long raw edges to the center crease, fold in half again to 1″ wide, and edgestitch both long edges.",
              "With the pouch still right-side out, lay the strap across one end and baste one raw end over each of that end's two trimmed corner seams.",
              "The second pass sews over those ends and hides them inside.",
            ],
            checkpoint: "The loop lies flat and untwisted, with both raw ends even with the trimmed corners.",
          },
        ]
      : []),
    {
      id: "sew-french-pass-2",
      kind: "french-corners",
      phase: "Assemble",
      title: "Sew enclosing French corners",
      body: [
        "Turn the pouch wrong-side out through the open zipper and push all four trimmed corner folds out completely.",
        `Stitch an enclosing second pass ${fmt(french.enclosingPassAllowance)} inside the folded edge on all four corners so every raw edge is sealed inside, landing on the ${fmt(french.targetSpan)} finished height of the bag.`,
      ],
      checkpoint:
        "All four corner seams completely encase the trimmed Pass 1 edges with zero frayed threads exposed.",
    },
    {
      id: "finish-bag",
      kind: "finish",
      phase: "Finish",
      title: "Turn out and shape box",
      body: [
        "Turn the pouch right-side out through the open zipper and push all four enclosed corners out crisp.",
        `Smooth the lining inside, press the walls gently into a ${dims(plan.finishedBaseWidth, plan.finishedHeight)} by ${fmt(plan.finishedDepth)} box, and test the zipper from end to end.`,
      ],
      checkpoint:
        "All four corners sit crisp with zero exposed raw edges inside the bag.",
    },
  );

  return steps;
}

function buildFourCornerCutBoxyGuide(input: SewGuideInput): SewStep[] {
  const {
    plan,
    composition,
    structureFeel,
    pocketStyle,
    boxyHandleStyle,
  } = input;
  const kit = calculateBoxyBagKit(plan);
  const seam = fmt(plan.seamAllowance);
  const corner = fmt(plan.cornerCut);
  const hasTabs =
    boxyHandleStyle === "grab-tabs" || boxyHandleStyle === "both";
  const hasCarryStrap =
    boxyHandleStyle === "side-handle" || boxyHandleStyle === "both";
  const steps: SewStep[] = [];

  steps.push(buildBoxyCutStep(input));

  if (hasPiecing(composition)) {
    steps.push(buildPieceStep(plan, composition));
  }

  if (structureFeel !== "draped") {
    steps.push(buildInterfaceStep(plan, structureFeel));
  }

  steps.push({
    id: "cut-corner-squares",
    kind: "corners-cut",
    phase: "Prepare",
    title: "Cut all four corner squares",
    body: [
      `Measure ${corner} from the raw edges at all four corners of Outer A, Outer B, Lining A, and Lining B.`,
      `Cut out all 16 ${corner} corner squares cleanly so the upper zipper-edge span measures ${fmt(kit.installedZipperSeam)}.`,
    ],
    checkpoint: `All 16 cutouts measure ${corner} square and match across outer and lining.`,
  });

  const pocketStep = buildPocketStep(plan, pocketStyle, "boxy-cut");
  if (pocketStep) {
    steps.push(pocketStep);
  }

  steps.push({
    id: "sew-zipper-sandwich",
    kind: "zipper-sandwich",
    phase: "Build",
    title: "Sandwich zipper between panels",
    body: [
      `Center the ${fmt(kit.recommendedZipperLength)} nylon zipper face-down along the ${fmt(kit.installedZipperSeam)} upper edge between the top cutouts of Outer A, lay Lining A face-down on top, and sew across at ${seam}.`,
      "Press Outer A and Lining A away from the teeth and topstitch 1/8″ along the outer fold.",
      `Repeat with Outer B and Lining B on the opposite side of the zipper.`,
    ],
    checkpoint:
      "About 1″ of zipper tape extends past each upper cutout and all four panel cutouts align evenly.",
  });

  if (hasTabs) {
    const isSingle = boxyHandleStyle === "both";
    const tabSize = dims(kit.pullTabCutWidth, kit.pullTabCutLength);
    steps.push({
      id: "attach-zipper-tabs",
      kind: "zipper-tabs",
      phase: "Build",
      title: isSingle ? "Baste zipper grab tab" : "Baste zipper grab tabs",
      body: [
        `Press ${isSingle ? "the" : "each"} ${tabSize} grab tab in half lengthwise, tuck the long raw edges inward to meet at the crease, fold in half again, and edgestitch both long edges.`,
        `Fold ${isSingle ? "the tab" : "each tab"} in half crosswise into a loop and baste it centered over the zipper tape at ${isSingle ? "one zipper end" : "both zipper ends"} with the folded loop pointing inward and raw ends flush with the upper cutout edge.`,
      ],
      checkpoint: isSingle
        ? "Grab tab loop points inward toward the pouch center over one zipper end."
        : "Both grab tab loops point inward toward the pouch center over the zipper ends.",
    });
  }

  if (hasCarryStrap) {
    const strapSize = dims(kit.sideHandleCutWidth, kit.sideHandleCutLength);
    steps.push({
      id: "attach-side-handle",
      kind: "handles",
      phase: "Build",
      title: "Prepare and baste carry strap",
      body: [
        `Press the ${strapSize} side carry strap in half lengthwise, fold both long raw edges to the center crease, fold in half again to 3/4″ wide, and edgestitch both long edges.`,
        `Fold the strap into a carry loop with both raw ends stacked together, and baste the raw ends centered on ${hasTabs ? "the opposite zipper end" : "one zipper end"} just below the zipper center with the loop pointing inward.`,
      ],
      checkpoint:
        "Carry strap loop points inward and stays clear of the side seam allowances.",
    });
  }

  const endHardwareNote =
    hasTabs && hasCarryStrap
      ? ", the nylon zipper, grab tab, and carry strap"
      : hasTabs
        ? ", the nylon zipper, and the grab tabs"
        : hasCarryStrap
          ? ", the nylon zipper, and the carry strap"
          : " and the nylon zipper";

  steps.push(
    {
      id: "outer-side-bottom",
      kind: "side-bottom-seams",
      phase: "Assemble",
      title: "Sew straight side seams",
      body: [
        "Arrange Outer A and Outer B right sides together on one side of the zipper and Lining A and Lining B right sides together on the opposite side.",
        `Sew only the four straight vertical side seams between the upper and lower cutouts at ${seam}, leaving the bottom edges open for now.`,
      ],
      checkpoint:
        "Both outer side seams and both lining side seams stop cleanly at the corner cutouts.",
    },
    {
      id: "sew-boxy-ends",
      kind: "boxy-ends",
      phase: "Assemble",
      title: "Box both upper zipper ends",
      body: [
        "Close the zipper most of the way, keeping the zipper pull centered well inside the pouch.",
        `At one upper cutout, flatten the opening so the outer side seam and lining side seam align directly over the zipper center, then sew one combined boxed-end seam straight across at ${seam} through all four fabric layers${endHardwareNote}.`,
        `Repeat at the opposite upper zipper end, then trim the excess nylon zipper tape 1/8″ beyond each seam.`,
      ],
      checkpoint:
        "Both upper boxed ends center cleanly over the zipper tape with all layers caught evenly.",
      warning:
        "Keep metal stops and the zipper pull well inside the stitched pouch before sewing or trimming across the zipper tape.",
    },
    {
      id: "lining-side-bottom",
      kind: "lining-gap",
      phase: "Assemble",
      title: "Sew bottom seams with gap",
      body: [
        "Open the zipper fully before closing the bottom edges.",
        `Sew the outer bottom seam straight across between the lower cutouts at ${seam}.`,
        `Sew the lining bottom seam between the lower cutouts at ${seam}, leaving a 4″ to 5″ turning gap centered in the lining seam and backstitching at both ends.`,
      ],
      warning:
        "Open the zipper wide before sewing the bottom seams and boxing the lower corners so you can turn the pouch easily.",
    },
    {
      id: "box-bottom-corners",
      kind: "box-corners",
      phase: "Assemble",
      title: "Box all four lower corners",
      body: [
        `Pinch each of the two outer lower cutouts to align the outer side seam with the outer bottom seam right sides together and sew straight across at ${seam}.`,
        `Repeat separately on both lining lower cutouts at ${seam}.`,
      ],
      checkpoint: `All four lower boxed seams match the ${fmt(plan.finishedDepth)} finished width.`,
    },
    {
      id: "turn-through-gap",
      kind: "turn",
      phase: "Finish",
      title: "Turn and close lining gap",
      body: [
        "Pull the pouch right-side out through the lining turning gap and push out all four corners and both zipper ends.",
        `Press the raw edges of the lining turning gap under ${seam} and edgestitch the gap closed.`,
      ],
    },
    {
      id: "finish-bag",
      kind: "finish",
      phase: "Finish",
      title: "Shape box and test zipper",
      body: [
        "Tuck the lining neatly into the outer pouch and press the side walls into a crisp rectangular box.",
        `Verify the finished box measures about ${fmt(plan.finishedBaseWidth)} long, ${fmt(plan.finishedDepth)} wide, and ${fmt(plan.finishedHeight)} tall, and test the zipper smoothly from end to end.`,
      ],
      checkpoint:
        "Zipper opens smoothly to both boxed ends and the lining lies flat inside.",
    },
  );

  return steps;
}

/** Cut corners with the zipper running halfway down both ends. */
function buildHalfwayCutBoxyGuide(input: SewGuideInput): SewStep[] {
  const { plan, composition, structureFeel, pocketStyle, boxyHandleStyle } = input;
  const kit = calculateBoxyBagKit(plan);
  const notch = boxyEndNotch(plan);
  const seam = fmt(plan.seamAllowance);
  const notchSize = `${fmt(notch.depth)} deep and ${fmt(notch.height)} tall`;
  const hasTabs = boxyHandleStyle === "grab-tabs" || boxyHandleStyle === "both";
  const hasCarryStrap = boxyHandleStyle === "side-handle" || boxyHandleStyle === "both";
  const steps: SewStep[] = [buildBoxyCutStep(input)];

  if (hasPiecing(composition)) steps.push(buildPieceStep(plan, composition));
  if (structureFeel !== "draped") steps.push(buildInterfaceStep(plan, structureFeel));

  steps.push({
    id: "cut-corner-squares",
    kind: "corners-cut",
    phase: "Prepare",
    title: "Cut the end notches",
    body: [
      `On all four panels, mark the middle of both short edges, ${fmt(notch.middle)} from the zipper edge.`,
      `Center a notch on each mark, ${notchSize}, measured in from the raw short edge.`,
      "Cut out all eight notches. Fold a panel in half, zipper edge to bottom edge, to check that each one is even on both sides of the fold.",
    ],
    checkpoint: `Every notch is ${notchSize}, and the notches match on outer and lining.`,
  });

  const pocketStep = buildPocketStep(plan, pocketStyle, "boxy-halfway");
  if (pocketStep) steps.push(pocketStep);

  steps.push({
    id: "sew-zipper-sandwich",
    kind: "zipper-sandwich",
    phase: "Build",
    title: "Sandwich zipper between panels",
    body: [
      `Center the ${fmt(Math.ceil(kit.panelCutLength) + 2)} nylon zipper face-down along the whole ${fmt(kit.panelCutLength)} zipper edge of Outer A, lay Lining A face-down on top, and sew across at ${seam}.`,
      "Press Outer A and Lining A away from the teeth and topstitch 1/8″ along the outer fold.",
      "Repeat with Outer B and Lining B on the opposite side of the zipper.",
    ],
    checkpoint: "The zipper extends past both short edges, and all four panels line up at the ends.",
  });

  if (hasTabs) {
    const single = boxyHandleStyle === "both";
    steps.push({
      id: "attach-zipper-tabs",
      kind: "zipper-tabs",
      phase: "Build",
      title: single ? "Baste zipper grab tab" : "Baste zipper grab tabs",
      body: [
        `Press ${single ? "the" : "each"} ${dims(kit.pullTabCutWidth, kit.pullTabCutLength)} grab tab in half lengthwise, tuck the long raw edges in to the crease, fold in half again, and edgestitch both long edges.`,
        `Fold ${single ? "the tab" : "each tab"} in half crosswise and baste it over the zipper at ${single ? "one short edge" : "both short edges"}, on the outer side, with the fold pointing inward and the raw ends even with the edge.`,
      ],
      checkpoint: single ? "The tab points toward the middle of the bag." : "Both tabs point toward the middle of the bag.",
    });
  }

  if (hasCarryStrap) {
    steps.push({
      id: "attach-side-handle",
      kind: "handles",
      phase: "Build",
      title: "Make and baste carry loop",
      body: [
        `Press the ${dims(kit.sideHandleCutWidth, kit.sideHandleCutLength)} strap in half lengthwise, fold both long raw edges to the crease, fold in half again to 3/4″ wide, and edgestitch both long edges.`,
        `Fold the strap into a loop and baste its stacked raw ends over the zipper at ${hasTabs ? "the other short edge" : "one short edge"}, on the outer side, with the loop pointing inward.`,
      ],
      checkpoint: "The loop points toward the middle of the bag and stays clear of both notches.",
    });
  }

  steps.push(
    {
      id: "outer-side-bottom",
      kind: "side-bottom-seams",
      phase: "Assemble",
      title: "Sew outer bottom seam",
      body: [
        "Fold Outer A and Outer B right sides together with the bottom edges and end notches matching.",
        `Sew the whole bottom seam from end to end at ${seam} and press it open.`,
      ],
    },
    {
      id: "lining-side-bottom",
      kind: "lining-gap",
      phase: "Assemble",
      title: "Sew lining bottom with gap",
      body: [
        "Fold Lining A and Lining B right sides together with the bottom edges and end notches matching.",
        `Sew the bottom seam at ${seam}, leaving a 4″ to 5″ turning gap in the middle and backstitching at both ends of the gap.`,
      ],
      checkpoint: "The turning gap is open and reinforced at both ends.",
    },
    {
      id: "sew-boxy-ends",
      kind: "boxy-ends",
      phase: "Assemble",
      title: "Flatten tube and close ends",
      body: [
        "Open the zipper at least halfway.",
        "With the bag still inside out, flatten it so the outer bottom seam and the lining bottom seam both lie along the zipper. The notches now sit at the folds, at all four corners.",
        `Sew each end straight across from notch to notch at ${seam}, through all four fabric layers and the zipper, keeping any tab or loop tucked inside.`,
        "Trim the zipper tape even with the fabric.",
      ],
      checkpoint: "The zipper is centered in both end seams, with a bottom seam directly under it.",
      warning:
        "Open the zipper at least halfway before sewing the ends, or the bag cannot be turned. Keep metal stops outside every seam.",
    },
    {
      id: "box-bottom-corners",
      kind: "box-corners",
      phase: "Assemble",
      title: "Box all eight corners",
      body: [
        "Pull one outer notch open and bring its fold to meet the end seam, right sides together, so the notch closes into one straight edge.",
        `Sew straight across it at ${seam}. Repeat at the other three outer corners, then at all four lining corners.`,
      ],
      checkpoint: `Each boxed seam finishes ${fmt(plan.finishedHeight)} long, the height of the bag, with the end seam at its middle.`,
      warning: "Box the outer and the lining separately. Keep each clear while sewing the other.",
    },
    {
      id: "turn-through-gap",
      kind: "turn",
      phase: "Finish",
      title: "Turn and close lining gap",
      body: [
        "Pull the bag right-side out through the turning gap and the open zipper, and push out all four corners.",
        `Press the edges of the turning gap under ${seam} and edgestitch the gap closed.`,
      ],
    },
    {
      id: "finish-bag",
      kind: "finish",
      phase: "Finish",
      title: "Shape box and test zipper",
      body: [
        "Tuck the lining into the corners and press the walls into a crisp box.",
        `Check that it measures about ${fmt(plan.finishedBaseWidth)} long, ${fmt(plan.finishedHeight)} tall, and ${fmt(plan.finishedDepth)} deep, with the zipper ending ${fmt(plan.cornerCut)} down each end.`,
      ],
      checkpoint: "The zipper runs smoothly over both ends, and the lining stays clear of it.",
    },
  );

  return steps;
}

export function buildSewingGuide(input: SewGuideInput): SewStep[] {
  if (input.bodyRecipe === "four-corner-boxy") {
    return input.boxyBoxingMethod === "pinch-french-seam"
      ? buildFrenchBoxyGuide(input)
      : input.plan.boxyZipper === "halfway"
        ? buildHalfwayCutBoxyGuide(input)
        : buildFourCornerCutBoxyGuide(input);
  }
  return buildToteGuide(input);
}
