import assert from "node:assert/strict";
import {
  calculateBagPatternPlan,
  calculatePocketPlan,
  draftFromFinishedSize,
  formatInches,
  type BagBoxyZipper,
  type BagClosure,
  type BagPatternPlan,
} from "../src/lib/sewing/bag-pattern";
import {
  calculateBoxyBagPlan,
  draftFromFinishedBoxyBag,
} from "../src/lib/sewing/boxy-bag";
import type {
  BagBoxyBoxingMethod,
  BagBoxyHandleStyle,
  BagPocketStyle,
  BagStructureFeel,
  BagStudioClosureOptions,
} from "../src/lib/sewing/bag-studio-storage";
import { calculateFrenchCornerPlan } from "../src/lib/sewing/corner-construction";
import {
  calculateOuterPanelComposition,
  defaultOuterPanelDesign,
  type OuterPanelDesign,
} from "../src/lib/sewing/panel-composition";
import {
  buildSewingGuide,
  type SewGuideInput,
  type SewStep,
} from "../src/lib/sewing/sewing-guide";
import { calculateToteHandlePlan } from "../src/lib/sewing/tote-handle";

let checks = 0;

function check(condition: unknown, message: string): void {
  assert.ok(condition, message);
  checks += 1;
}

const forbiddenPatterns = [
  /NaN/,
  /undefined/,
  /—/,
  /!/,
  /\bPellon\b/i,
  /\bSF101\b/i,
  /\b987F\b/i,
  /\bByAnnie\b/i,
  /\bSoft and Stable\b/i,
  /\bShannon\b/i,
  /\bMonosyth\b/i,
];

function baseOptions(
  overrides: Partial<BagStudioClosureOptions> = {},
): BagStudioClosureOptions {
  return {
    handleMaterial: "webbing",
    handleDrop: 9,
    handleWidth: 1,
    handleInset: 2.5,
    handleAttachmentDepth: 3,
    sideZipperLength: 6,
    sideZipperSide: "right",
    zipperGap: 0.5,
    recessDepth: 1.5,
    recessEndGap: 1,
    recessEndStyle: "boxed",
    recessNotch: 1,
    ...overrides,
  };
}

function assertCommonInvariants(
  steps: SewStep[],
  input: SewGuideInput,
  label: string,
): void {
  check(steps.length >= 5, `${label}: expected at least 5 steps`);

  const ids = new Set<string>();
  for (const step of steps) {
    check(!ids.has(step.id), `${label}: duplicate id "${step.id}"`);
    ids.add(step.id);

    check(step.title.trim().length > 0, `${label}/${step.id}: empty title`);
    check(
      !step.title.endsWith("."),
      `${label}/${step.id}: title ends with period ("${step.title}")`,
    );
    const wordCount = step.title.trim().split(/\s+/).length;
    check(
      wordCount >= 2 && wordCount <= 6,
      `${label}/${step.id}: title word count ${wordCount} out of 2..6 ("${step.title}")`,
    );
    check(
      !/^\d+[.)]\s/.test(step.title),
      `${label}/${step.id}: title is numbered ("${step.title}")`,
    );

    check(
      step.body.length >= 1 && step.body.length <= 4,
      `${label}/${step.id}: body length ${step.body.length} out of 1..4`,
    );
    for (const line of step.body) {
      check(line.trim().length > 0, `${label}/${step.id}: empty body line`);
      check(
        !/^\d+[.)]\s/.test(line.trim()),
        `${label}/${step.id}: body line is numbered ("${line}")`,
      );
    }

    if (step.checkpoint !== undefined) {
      check(
        step.checkpoint.trim().length > 0,
        `${label}/${step.id}: empty checkpoint`,
      );
    }
    if (step.warning !== undefined) {
      check(
        step.warning.trim().length > 0,
        `${label}/${step.id}: empty warning`,
      );
    }

    const allText = [
      step.title,
      ...step.body,
      step.checkpoint ?? "",
      step.warning ?? "",
    ].join(" ");
    for (const pattern of forbiddenPatterns) {
      check(
        !pattern.test(allText),
        `${label}/${step.id}: forbidden pattern ${pattern} matched in "${allText}"`,
      );
    }
  }

  // Last step must be Finish phase
  check(
    steps[steps.length - 1].phase === "Finish",
    `${label}: last step phase must be Finish, got ${steps[steps.length - 1].phase}`,
  );

  // Interfacing step present iff structureFeel !== "draped"
  const interfaceStep = steps.find((s) => s.kind === "interface");
  if (input.structureFeel === "draped") {
    check(!interfaceStep, `${label}: draped should have no interface step`);
  } else {
    check(Boolean(interfaceStep), `${label}: non-draped needs interface step`);
    const ifaceText = interfaceStep!.body.join(" ").toLowerCase();
    if (input.structureFeel === "foam-standing") {
      check(
        ifaceText.includes("baste") && ifaceText.includes("1/2″"),
        `${label}: foam step must describe sewing/basting and 1/2″ relief`,
      );
    } else if (input.structureFeel === "fleece-padded") {
      check(
        ifaceText.includes("fuse") && ifaceText.includes("1/2″"),
        `${label}: fleece step must describe fusing and 1/2″ relief`,
      );
    } else {
      check(
        ifaceText.includes("fuse"),
        `${label}: woven interfacing step must describe fusing`,
      );
    }
  }

  // Piecing step present iff mode !== "solid" || contrastEnabled
  const shouldPiece =
    input.composition.design.mode !== "solid" ||
    input.composition.design.contrastEnabled;
  const pieceStep = steps.find((s) => s.kind === "piece");
  check(
    Boolean(pieceStep) === shouldPiece,
    `${label}: piece step presence mismatch (expected ${shouldPiece})`,
  );

  // Pocket step present iff pocketStyle !== "none" && calculatePocketPlan.valid
  const pocketPlan = calculatePocketPlan(input.plan, input.pocketStyle);
  const shouldPocket = input.pocketStyle !== "none" && pocketPlan.valid;
  const pocketStep = steps.find((s) => s.kind === "pocket");
  check(
    Boolean(pocketStep) === shouldPocket,
    `${label}: pocket step presence mismatch (expected ${shouldPocket})`,
  );

  // Corner-cut rules
  const cornersCutIdx = steps.findIndex((s) => s.kind === "corners-cut");
  if (
    input.bodyRecipe === "four-corner-boxy" &&
    input.boxyBoxingMethod === "pinch-french-seam"
  ) {
    check(
      cornersCutIdx === -1,
      `${label}: pinch-french-seam must NOT have corners-cut step`,
    );
  } else {
    check(
      cornersCutIdx !== -1,
      `${label}: tote and four-corner-cut boxy must have corners-cut step`,
    );
    const pieceIdx = steps.findIndex((s) => s.kind === "piece");
    const ifaceIdx = steps.findIndex((s) => s.kind === "interface");
    if (pieceIdx !== -1) {
      check(
        cornersCutIdx > pieceIdx,
        `${label}: corners-cut must come after piece`,
      );
    }
    if (ifaceIdx !== -1) {
      check(
        cornersCutIdx > ifaceIdx,
        `${label}: corners-cut must come after interface`,
      );
    }
  }

  // Handle / strap / tab rules
  const handlesStep = steps.find((s) => s.kind === "handles");
  const tabsStep = steps.find((s) => s.kind === "zipper-tabs");
  if (input.bodyRecipe === "two-panel-tote") {
    check(
      Boolean(handlesStep) === input.handlesEnabled,
      `${label}: tote handles step mismatch (expected ${input.handlesEnabled})`,
    );
    if (handlesStep) {
      const handleIdx = steps.findIndex((s) => s.kind === "handles");
      const firstAssembleIdx = steps.findIndex((s) => s.phase === "Assemble");
      check(
        handleIdx < firstAssembleIdx,
        `${label}: tote handles must be attached before Assemble phase`,
      );
    }
    check(
      Boolean(tabsStep) === (input.closure === "top-zipper"),
      `${label}: tote zipper-tabs mismatch`,
    );
  } else if (input.boxyBoxingMethod === "pinch-french-seam") {
    check(
      Boolean(tabsStep),
      `${label}: French boxy must always have zipper-tabs step`,
    );
    check(
      tabsStep!.body.join(" ").includes("3″"),
      `${label}: French boxy zipper-tabs must reference 3″ tabs`,
    );
    const expectStrap =
      input.boxyHandleStyle === "side-handle" ||
      input.boxyHandleStyle === "both";
    check(
      Boolean(handlesStep) === expectStrap,
      `${label}: French boxy strap step mismatch (expected ${expectStrap})`,
    );
    if (handlesStep) {
      check(
        handlesStep.body.join(" ").includes("4″ by 9″"),
        `${label}: French boxy carry strap must be 4″ by 9″`,
      );
    }

    const french = calculateFrenchCornerPlan(
      input.plan.cornerCut * 2,
      input.plan.seamAllowance,
    );
    const pinchStep = steps.find((s) => s.kind === "pinch-corners");
    const frenchStep = steps.find((s) => s.kind === "french-corners");
    check(Boolean(pinchStep), `${label}: French boxy missing pinch-corners`);
    check(Boolean(frenchStep), `${label}: French boxy missing french-corners`);
    check(
      pinchStep!.body.join(" ").includes(formatInches(french.firstPassSpan)),
      `${label}: French pinch-corners must include firstPassSpan ${formatInches(french.firstPassSpan)}`,
    );
    check(
      frenchStep!.body
        .join(" ")
        .includes(formatInches(french.enclosingPassAllowance)),
      `${label}: French french-corners must include enclosingPassAllowance ${formatInches(french.enclosingPassAllowance)}`,
    );
  } else {
    const expectTabs =
      input.boxyHandleStyle === "grab-tabs" || input.boxyHandleStyle === "both";
    const expectStrap =
      input.boxyHandleStyle === "side-handle" ||
      input.boxyHandleStyle === "both";
    check(
      Boolean(tabsStep) === expectTabs,
      `${label}: four-corner-cut boxy tabs step mismatch (expected ${expectTabs})`,
    );
    if (tabsStep) {
      check(
        tabsStep.body.join(" ").includes("2″ by 2 1/2″"),
        `${label}: four-corner-cut grab tabs must be 2″ by 2 1/2″`,
      );
    }
    check(
      Boolean(handlesStep) === expectStrap,
      `${label}: four-corner-cut boxy strap step mismatch (expected ${expectStrap})`,
    );
    if (handlesStep) {
      check(
        handlesStep.body.join(" ").includes("3″ by 9″"),
        `${label}: four-corner-cut carry strap must be 3″ by 9″`,
      );
    }
  }

  // Zipper combos must have an open-the-zipper warning BEFORE the turn step
  const isZipperCombo =
    input.bodyRecipe === "four-corner-boxy" || input.closure !== "open-tote";
  const turnIdx = steps.findIndex((s) => s.kind === "turn");
  check(turnIdx !== -1, `${label}: missing turn step`);
  if (isZipperCombo) {
    const hasOpenZipperWarningBeforeTurn = steps
      .slice(0, turnIdx)
      .some(
        (s) =>
          typeof s.warning === "string" &&
          /open\b.*zipper/i.test(s.warning),
      );
    check(
      hasOpenZipperWarningBeforeTurn,
      `${label}: zipper combo must have an open-the-zipper warning before turn`,
    );
  }
}

const totePlan: BagPatternPlan = calculateBagPatternPlan(
  draftFromFinishedSize({
    baseWidth: 12,
    height: 13,
    depth: 4,
    seamAllowance: 0.5,
    topTakeUp: 0.5,
  }),
);

const taperedTotePlan: BagPatternPlan = calculateBagPatternPlan(
  draftFromFinishedSize({
    baseWidth: 11,
    height: 12,
    depth: 4,
    seamAllowance: 0.5,
    topTakeUp: 0.5,
    leftTopInset: 0.75,
    rightTopInset: 0.75,
  }),
);

const tinyTotePlan: BagPatternPlan = calculateBagPatternPlan(
  draftFromFinishedSize({
    baseWidth: 3.5,
    height: 3,
    depth: 1.5,
    seamAllowance: 0.25,
    topTakeUp: 0.25,
  }),
);

const boxyPlanFor = (boxyZipper: BagBoxyZipper): BagPatternPlan => calculateBoxyBagPlan(
  draftFromFinishedBoxyBag({ length: 9, width: 4, height: 4.5, seamAllowance: 0.375, boxyZipper }), boxyZipper,
);
const tinyBoxyPlanFor = (boxyZipper: BagBoxyZipper): BagPatternPlan => calculateBoxyBagPlan(
  draftFromFinishedBoxyBag({ length: 3.5, width: 2, height: 2.5, seamAllowance: 0.25, boxyZipper }), boxyZipper,
);

// Every way a boxy bag can be made. Pinching always carries the zipper halfway down.
const boxyMakes: { boxyBoxingMethod: BagBoxyBoxingMethod; boxyZipper: BagBoxyZipper }[] = [
  { boxyBoxingMethod: "pinch-french-seam", boxyZipper: "halfway" },
  { boxyBoxingMethod: "four-corner-cut", boxyZipper: "halfway" },
  { boxyBoxingMethod: "four-corner-cut", boxyZipper: "top" },
];

const structureFeels: BagStructureFeel[] = [
  "draped",
  "woven-interfaced",
  "fleece-padded",
  "foam-standing",
];
const pocketStyles: BagPocketStyle[] = ["none", "single-slip", "divided-slip"];
const boxyHandleStyles: BagBoxyHandleStyle[] = [
  "none",
  "grab-tabs",
  "side-handle",
  "both",
];

const compositions: { name: string; design: OuterPanelDesign }[] = [
  { name: "solid", design: { ...defaultOuterPanelDesign } },
  {
    name: "vertical-strips",
    design: { ...defaultOuterPanelDesign, mode: "vertical-strips", columns: 4 },
  },
  {
    name: "horizontal-strips",
    design: {
      ...defaultOuterPanelDesign,
      mode: "horizontal-strips",
      scope: "front",
      rows: 3,
    },
  },
  {
    name: "block-grid",
    design: {
      ...defaultOuterPanelDesign,
      mode: "block-grid",
      rows: 4,
      columns: 4,
      blockSize: 5,
    },
  },
  {
    name: "solid-contrast",
    design: {
      ...defaultOuterPanelDesign,
      contrastEnabled: true,
      contrastRise: 2.5,
    },
  },
];

// 1. Tote combinations across closures, structures, pockets, handles, materials
const toteClosures: {
  name: string;
  closure: BagClosure;
  options: BagStudioClosureOptions;
}[] = [
  { name: "open-tote", closure: "open-tote", options: baseOptions() },
  {
    name: "open-tote-fabric-handles",
    closure: "open-tote",
    options: baseOptions({ handleMaterial: "fabric" }),
  },
  { name: "top-zipper", closure: "top-zipper", options: baseOptions() },
  {
    name: "side-zipper-right",
    closure: "side-zipper",
    options: baseOptions({ sideZipperSide: "right" }),
  },
  {
    name: "side-zipper-left",
    closure: "side-zipper",
    options: baseOptions({ sideZipperSide: "left" }),
  },
  { name: "zipper-gusset", closure: "zipper-gusset", options: baseOptions() },
  {
    name: "recessed-boxed",
    closure: "recessed-zipper",
    options: baseOptions({ recessEndStyle: "boxed" }),
  },
  {
    name: "recessed-open",
    closure: "recessed-zipper",
    options: baseOptions({ recessEndStyle: "open" }),
  },
];

for (const tc of toteClosures) {
  const handlePlan = calculateToteHandlePlan(totePlan, tc.options);
  for (const structureFeel of structureFeels) {
    for (const pocketStyle of pocketStyles) {
      for (const handlesEnabled of [true, false]) {
        const composition = calculateOuterPanelComposition(
          totePlan,
          defaultOuterPanelDesign,
        );
        const input: SewGuideInput = {
          plan: totePlan,
          bodyRecipe: "two-panel-tote",
          closure: tc.closure,
          options: tc.options,
          composition,
          handlePlan,
          structureFeel,
          pocketStyle,
          boxyHandleStyle: "none",
          boxyBoxingMethod: "four-corner-cut",
          handlesEnabled,
        };
        const steps = buildSewingGuide(input);
        assertCommonInvariants(
          steps,
          input,
          `tote/${tc.name}/${structureFeel}/${pocketStyle}/h=${handlesEnabled}`,
        );
      }
    }
  }
}

// 2. Tote piecing + tapered + tiny pocket-invalid edge cases
for (const comp of compositions) {
  for (const plan of [totePlan, taperedTotePlan]) {
    const opts = baseOptions();
    const input: SewGuideInput = {
      plan,
      bodyRecipe: "two-panel-tote",
      closure: "zipper-gusset",
      options: opts,
      composition: calculateOuterPanelComposition(plan, comp.design),
      handlePlan: calculateToteHandlePlan(plan, opts),
      structureFeel: "fleece-padded",
      pocketStyle: "divided-slip",
      boxyHandleStyle: "none",
      boxyBoxingMethod: "four-corner-cut",
      handlesEnabled: true,
    };
    assertCommonInvariants(stepsFor(input), input, `tote-comp/${comp.name}`);
  }
}

{
  const opts = baseOptions();
  const input: SewGuideInput = {
    plan: tinyTotePlan,
    bodyRecipe: "two-panel-tote",
    closure: "top-zipper",
    options: opts,
    composition: calculateOuterPanelComposition(
      tinyTotePlan,
      defaultOuterPanelDesign,
    ),
    handlePlan: calculateToteHandlePlan(tinyTotePlan, opts),
    structureFeel: "draped",
    pocketStyle: "single-slip",
    boxyHandleStyle: "none",
    boxyBoxingMethod: "four-corner-cut",
    handlesEnabled: false,
  };
  const steps = buildSewingGuide(input);
  assertCommonInvariants(steps, input, "tote-tiny-invalid-pocket");
  check(
    !steps.some((s) => s.kind === "pocket"),
    "tiny tote should omit pocket when pocket plan is invalid",
  );
}

// 3. Boxy combinations: both methods × all 4 boxyHandleStyle × all 4 structureFeel × all 3 pocketStyle
for (const { boxyBoxingMethod, boxyZipper } of boxyMakes) {
  const boxyPlan = boxyPlanFor(boxyZipper);
  for (const boxyHandleStyle of boxyHandleStyles) {
    for (const structureFeel of structureFeels) {
      for (const pocketStyle of pocketStyles) {
        const opts = baseOptions();
        const input: SewGuideInput = {
          plan: boxyPlan,
          bodyRecipe: "four-corner-boxy",
          closure: "top-zipper",
          options: opts,
          composition: calculateOuterPanelComposition(
            boxyPlan,
            defaultOuterPanelDesign,
          ),
          handlePlan: calculateToteHandlePlan(boxyPlan, opts),
          structureFeel,
          pocketStyle,
          boxyHandleStyle,
          boxyBoxingMethod,
          handlesEnabled: false,
        };
        const steps = buildSewingGuide(input);
        assertCommonInvariants(
          steps,
          input,
          `boxy/${boxyBoxingMethod}/${boxyZipper}/${boxyHandleStyle}/${structureFeel}/${pocketStyle}`,
        );
      }
    }
  }
}

// 4. Boxy piecing + tiny pocket-invalid edge cases
for (const { boxyBoxingMethod, boxyZipper } of boxyMakes) {
  const boxyPlan = boxyPlanFor(boxyZipper);
  const tinyBoxyPlan = tinyBoxyPlanFor(boxyZipper);
  for (const comp of compositions) {
    const opts = baseOptions();
    const input: SewGuideInput = {
      plan: boxyPlan,
      bodyRecipe: "four-corner-boxy",
      closure: "top-zipper",
      options: opts,
      composition: calculateOuterPanelComposition(boxyPlan, comp.design),
      handlePlan: calculateToteHandlePlan(boxyPlan, opts),
      structureFeel: "foam-standing",
      pocketStyle: "single-slip",
      boxyHandleStyle: "both",
      boxyBoxingMethod,
      handlesEnabled: false,
    };
    assertCommonInvariants(
      buildSewingGuide(input),
      input,
      `boxy-comp/${boxyBoxingMethod}/${comp.name}`,
    );
  }

  const tinyOpts = baseOptions();
  const tinyInput: SewGuideInput = {
    plan: tinyBoxyPlan,
    bodyRecipe: "four-corner-boxy",
    closure: "top-zipper",
    options: tinyOpts,
    composition: calculateOuterPanelComposition(
      tinyBoxyPlan,
      defaultOuterPanelDesign,
    ),
    handlePlan: calculateToteHandlePlan(tinyBoxyPlan, tinyOpts),
    structureFeel: "draped",
    pocketStyle: "divided-slip",
    boxyHandleStyle: "grab-tabs",
    boxyBoxingMethod,
    handlesEnabled: false,
  };
  const tinySteps = buildSewingGuide(tinyInput);
  assertCommonInvariants(
    tinySteps,
    tinyInput,
    `boxy-tiny-invalid-pocket/${boxyBoxingMethod}`,
  );
  check(
    !tinySteps.some((s) => s.kind === "pocket"),
    `tiny boxy (${boxyBoxingMethod}) should omit pocket when pocket plan is invalid`,
  );
}

function stepsFor(input: SewGuideInput): SewStep[] {
  return buildSewingGuide(input);
}

console.log(`${checks} sewing-guide checks passed`);
