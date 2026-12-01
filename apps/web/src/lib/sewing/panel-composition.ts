import {
  formatInches,
  type BagPatternPlan,
} from "@/lib/sewing/bag-pattern";

export type OuterPiecingMode =
  | "solid"
  | "vertical-strips"
  | "horizontal-strips"
  | "block-grid";

export type OuterPanelScope = "both" | "front" | "back";
export type BlockSizeBasis = "cut" | "finished";

/** Where the patchwork starts, as you look at the right side of the panel. */
export const patchStarts = ["top-left", "top-middle", "top-right", "center", "bottom-left", "bottom-middle", "bottom-right"] as const;
export type PatchStart = (typeof patchStarts)[number];

/** Which edge the patches line up with across and down, or null where they are centered. */
export function startEdges(start: PatchStart = "center") {
  const [down, across] = start.split("-");
  return {
    across: across === "left" || across === "right" ? across : null,
    down: down === "top" || down === "bottom" ? down : null,
  } as const;
}

export type OuterPanelDesign = {
  mode: OuterPiecingMode;
  scope: OuterPanelScope;
  rows: number;
  columns: number;
  /** Patch width. Also its height, unless `blockHeight` says otherwise. */
  blockSize: number;
  blockHeight?: number;
  blockSizeBasis: BlockSizeBasis;
  /** Where whole patches begin. Centered unless chosen, and only for patchwork. */
  patchStart?: PatchStart;
  /** Patches take whatever size makes this many rows and columns fit the panel, all cut the same. */
  patchFit?: boolean;
  piecingAllowance: number;
  trimMargin: number;
  contrastEnabled: boolean;
  contrastRise: number;
};

export type CompositionCutPiece = {
  material: "outer" | "contrast";
  name: string;
  quantity: number;
  width: number;
  height: number;
  note: string;
};

export type OuterPanelComposition = {
  design: OuterPanelDesign;
  modeLabel: string;
  scopeLabel: string;
  targetWidth: number;
  targetHeight: number;
  upperCutHeight: number;
  contrastCutHeight: number;
  contrastJoinY: number | null;
  requiredPiecedWidth: number;
  requiredPiecedHeight: number;
  sewnWidth: number;
  sewnHeight: number;
  /** Trimmed off the left and upper edges of the sewn patchwork. The rest comes off opposite them. */
  cropLeft: number;
  cropTop: number;
  /** How wide to cut the patches in each column that shows, and how tall in each row. */
  columnCuts: number[];
  rowCuts: number[];
  trimWidth: number;
  trimHeight: number;
  blockCutSize: number;
  blockFinishedSize: number;
  blockCutHeight: number;
  blockFinishedHeight: number;
  columnSeams: number[];
  rowSeams: number[];
  /** Whole columns and rows trimmed away before the first one that shows. */
  hiddenColumns: number;
  hiddenRows: number;
  piecedPanelCount: number;
  solidPanelCount: number;
  cutPieces: CompositionCutPiece[];
  instructions: string[];
  warnings: string[];
  valid: boolean;
};

export const defaultOuterPanelDesign: OuterPanelDesign = {
  mode: "solid",
  scope: "both",
  rows: 4,
  columns: 5,
  blockSize: 5,
  blockSizeBasis: "cut",
  piecingAllowance: 0.25,
  trimMargin: 0.25,
  contrastEnabled: false,
  contrastRise: 3,
};

const modeLabels: Record<OuterPiecingMode, string> = {
  solid: "Solid panels",
  "vertical-strips": "Vertical strips",
  "horizontal-strips": "Horizontal strips",
  "block-grid": "Square-block grid",
};

const scopeLabels: Record<OuterPanelScope, string> = {
  both: "front + back",
  front: "front only",
  back: "back only",
};

const MAX_PIECE_COUNT = 24;

/**
 * The cut size that makes `count` patches span the panel with nothing left to trim, to the next eighth.
 * Sixteenths once the eighths would add up to more than half an inch of waste.
 */
export function evenCut(target: number, count: number, seam: number) {
  const exact = (target + seam * 2 * (count - 1)) / count;
  const up = (per: number) => Math.ceil(exact * per - 0.0001) / per;
  return (up(8) - exact) * count > 0.5 + 0.0001 ? up(16) : up(8);
}

/**
 * One direction of a patch grid: which patches reach the panel, and how big to cut each one. Patches that
 * would be trimmed away are left out, and an outside patch is cut to what shows plus its seam and margin.
 */
function patchAxis({ count, cut, seam, target, margin, whole, startCrop, even }: {
  count: number; cut: number; seam: number; target: number; margin: number; whole: "start" | "end" | null; startCrop: number; even: boolean;
}) {
  const finished = Math.max(0, cut - seam * 2), eps = 0.001;
  const spare = count * finished + seam * 2 - target;
  const gridCrop = whole === "start" ? startCrop : whole === "end" ? spare - startCrop : spare / 2;
  const joins = Array.from({ length: Math.max(0, count - 1) }, (_, index) => seam + (index + 1) * finished - gridCrop);
  // A patch already reaches a seam past its last join, so nothing more is needed within a seam of the edge.
  const seams = joins.filter((join) => join > seam + eps && join < target - seam - eps);
  const hidden = finished > 0 ? Math.min(Math.max(0, count - 1 - seams.length), joins.filter((join) => join <= seam + eps).length) : 0;
  const last = seams.length;
  const from = hidden * finished - gridCrop, to = (hidden + last) * finished - gridCrop + cut;
  const size = (shows: number, available: number) => {
    const least = shows + seam, half = available / 2;
    // Exactly half a patch is worth more than a full margin: two come out of one.
    if (least <= half + eps && half < least + margin && Math.abs(half * 16 - Math.round(half * 16)) < eps) return half;
    const wanted = Math.ceil((least + margin) * 8 - 0.0001) / 8;
    return available - wanted < 0.25 + eps ? available : wanted;
  };
  let left = from, right = to;
  if (even) {
    // Every patch is cut the same, so the outside ones stay whole.
  } else if (last === 0) {
    if (whole !== "start" && target + margin * 2 < cut - 0.25) left = Math.max(from, -margin);
    if (whole !== "end" && target + margin * 2 < cut - 0.25) right = Math.min(to, target + margin);
  } else {
    if (whole !== "start") left = seams[0] + seam - size(seams[0], Math.min(cut, seams[0] + seam - from));
    if (whole !== "end") right = seams[last - 1] - seam + size(target - seams[last - 1], Math.min(cut, to - seams[last - 1] + seam));
  }
  const cuts = Array.from({ length: last + 1 }, (_, index) =>
    (index === last ? right : seams[index] + seam) - (index === 0 ? left : seams[index - 1] - seam));
  return { seams, cuts, hidden, crop: -left, sewn: right - left };
}

/** The different patch sizes in one side of the bag, and how many of each. */
export function patchSizes({ columnCuts, rowCuts, blockCutSize, blockCutHeight }: Pick<OuterPanelComposition, "columnCuts" | "rowCuts" | "blockCutSize" | "blockCutHeight">) {
  const sizes = new Map<string, { kind: "whole" | "narrow" | "short" | "corner"; width: number; height: number; quantity: number }>();
  for (const height of rowCuts) for (const width of columnCuts) {
    const narrow = width < blockCutSize - 0.001, short = height < blockCutHeight - 0.001;
    const key = `${width.toFixed(3)}:${height.toFixed(3)}`;
    const size = sizes.get(key) ?? { kind: narrow && short ? "corner" : narrow ? "narrow" : short ? "short" : "whole", width, height, quantity: 0 } as const;
    sizes.set(key, { ...size, quantity: size.quantity + 1 });
  }
  const order = ["whole", "narrow", "short", "corner"];
  return [...sizes.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

function positiveCount(value: number) {
  return Math.min(
    MAX_PIECE_COUNT,
    Math.max(1, Math.round(Number.isFinite(value) ? value : 1)),
  );
}

function addCutPiece(
  pieces: CompositionCutPiece[],
  piece: CompositionCutPiece,
) {
  if (piece.quantity > 0 && piece.width > 0 && piece.height > 0) {
    pieces.push(piece);
  }
}

export function calculateOuterPanelComposition(
  plan: BagPatternPlan,
  design: OuterPanelDesign,
): OuterPanelComposition {
  const rows = positiveCount(design.rows);
  const columns = positiveCount(design.columns);
  const piecingAllowance = Math.max(0, design.piecingAllowance);
  const trimMargin = design.mode === "solid"
    ? 0
    : Math.max(0, design.trimMargin);
  const targetWidth = plan.boundingCutWidth;
  const targetHeight = plan.cutHeight;
  const piecedPanelCount = design.mode === "solid"
    ? 0
    : design.scope === "both"
      ? 2
      : 1;
  const solidPanelCount = 2 - piecedPanelCount;
  const warnings: string[] = [];
  const cutPieces: CompositionCutPiece[] = [];
  const instructions: string[] = [];

  let contrastJoinY: number | null = null;
  let contrastCutHeight = 0;
  let upperCutHeight = targetHeight;

  if (design.contrastEnabled) {
    contrastJoinY =
      targetHeight -
      (design.contrastRise + plan.cornerCut + plan.seamAllowance);
    contrastCutHeight =
      design.contrastRise +
      plan.cornerCut +
      plan.seamAllowance +
      piecingAllowance;
    upperCutHeight = contrastJoinY + piecingAllowance;

    if (design.contrastRise < Math.max(0.5, piecingAllowance * 2)) {
      warnings.push(
        `Raise the contrast section to at least ${formatInches(Math.max(0.5, piecingAllowance * 2))} so the finished band is practical to sew.`,
      );
    }
    if (design.contrastRise >= plan.finishedHeight) {
      warnings.push(
        "The contrast rise must be shorter than the finished standing height.",
      );
    }
    if (upperCutHeight <= piecingAllowance * 2) {
      warnings.push("The contrast section leaves too little upper panel to sew.");
    }
  }

  // A starting edge keeps its patches whole: they lose the same seam there as everywhere else, and no trim.
  const edges = startEdges(design.mode === "block-grid" ? design.patchStart : "center");
  const even = design.mode === "block-grid" && design.patchFit === true;
  const edgeCrop = (seam: number) => even ? 0 : Math.max(0, piecingAllowance - Math.max(0, seam));
  const startCropX = edgeCrop(plan.seamAllowance);
  const startCropY = edgeCrop(edges.down === "top"
    ? plan.boxyZipper ? plan.seamAllowance : plan.topTakeUp
    : design.contrastEnabled ? piecingAllowance : plan.seamAllowance);
  const requiredPiecedWidth = targetWidth + (even ? 0 : edges.across ? startCropX : trimMargin * 2);
  const requiredPiecedHeight = upperCutHeight + (even ? 0 : edges.down ? startCropY : trimMargin * 2);
  let sewnWidth = requiredPiecedWidth;
  let sewnHeight = requiredPiecedHeight;
  let blockCutSize = Math.max(0, design.blockSize);
  let blockFinishedSize = Math.max(0, blockCutSize - piecingAllowance * 2);
  let blockCutHeight = Math.max(0, design.blockHeight ?? design.blockSize);
  let blockFinishedHeight = Math.max(0, blockCutHeight - piecingAllowance * 2);
  let columnSeams: number[] = [];
  let rowSeams: number[] = [];
  let columnCuts: number[] = [];
  let rowCuts: number[] = [];
  let gridWidth = requiredPiecedWidth;
  let gridHeight = requiredPiecedHeight;
  let cropLeft = trimMargin;
  let cropTop = trimMargin;
  let hiddenColumns = 0;
  let hiddenRows = 0;

  if (design.mode !== "solid" && piecingAllowance <= 0) {
    warnings.push("Choose a piecing allowance greater than zero.");
  }

  if (design.mode === "vertical-strips") {
    if (columns < 2) {
      warnings.push("Use at least two columns for a vertical-strip panel.");
    }

    const visibleStripWidth = targetWidth / columns;
    const edgeWidth = visibleStripWidth + piecingAllowance + trimMargin;
    const centerWidth = visibleStripWidth + piecingAllowance * 2;
    columnSeams = Array.from(
      { length: Math.max(0, columns - 1) },
      (_, index) => (targetWidth * (index + 1)) / columns,
    );

    addCutPiece(cutPieces, {
      material: "outer",
      name: "Outer edge strip",
      quantity: piecedPanelCount * Math.min(columns, 2),
      width: edgeWidth,
      height: requiredPiecedHeight,
      note: `Two edge strips per pieced face; the outer edge includes ${formatInches(trimMargin)} trim margin.`,
    });
    addCutPiece(cutPieces, {
      material: "outer",
      name: "Outer center strip",
      quantity: piecedPanelCount * Math.max(0, columns - 2),
      width: centerWidth,
      height: requiredPiecedHeight,
      note: `${formatInches(piecingAllowance)} piecing allowance is included on both long edges.`,
    });
    instructions.push(
      `Join ${columns} vertical strips for each selected face with ${formatInches(piecingAllowance)} seams.`,
    );
  }

  if (design.mode === "horizontal-strips") {
    if (rows < 2) {
      warnings.push("Use at least two rows for a horizontal-strip panel.");
    }

    const visibleStripHeight = upperCutHeight / rows;
    const edgeHeight = visibleStripHeight + piecingAllowance + trimMargin;
    const centerHeight = visibleStripHeight + piecingAllowance * 2;
    rowSeams = Array.from(
      { length: Math.max(0, rows - 1) },
      (_, index) => (upperCutHeight * (index + 1)) / rows,
    ).filter((seam) => seam < (contrastJoinY ?? targetHeight) - 0.001);

    addCutPiece(cutPieces, {
      material: "outer",
      name: "Outer top / bottom strip",
      quantity: piecedPanelCount * Math.min(rows, 2),
      width: requiredPiecedWidth,
      height: edgeHeight,
      note: `Two edge strips per pieced face; the outside edge includes ${formatInches(trimMargin)} trim margin.`,
    });
    addCutPiece(cutPieces, {
      material: "outer",
      name: "Outer center strip",
      quantity: piecedPanelCount * Math.max(0, rows - 2),
      width: requiredPiecedWidth,
      height: centerHeight,
      note: `${formatInches(piecingAllowance)} piecing allowance is included on both long edges.`,
    });
    instructions.push(
      `Join ${rows} horizontal strips for each selected face with ${formatInches(piecingAllowance)} seams.`,
    );
  }

  if (design.mode === "block-grid") {
    blockCutSize = design.blockSizeBasis === "finished"
      ? Math.max(0, design.blockSize) + piecingAllowance * 2
      : Math.max(0, design.blockSize);
    blockFinishedSize = Math.max(0, blockCutSize - piecingAllowance * 2);
    const height = design.blockHeight ?? design.blockSize;
    blockCutHeight = design.blockSizeBasis === "finished" ? Math.max(0, height) + piecingAllowance * 2 : Math.max(0, height);
    blockFinishedHeight = Math.max(0, blockCutHeight - piecingAllowance * 2);
    if (even) {
      blockCutSize = evenCut(targetWidth, columns, piecingAllowance);
      blockCutHeight = evenCut(upperCutHeight, rows, piecingAllowance);
      blockFinishedSize = Math.max(0, blockCutSize - piecingAllowance * 2);
      blockFinishedHeight = Math.max(0, blockCutHeight - piecingAllowance * 2);
    }
    const square = Math.abs(blockCutSize - blockCutHeight) < 0.001;
    const cutSize = `${formatInches(blockCutSize)} × ${formatInches(blockCutHeight)}`;
    const noun = square ? "squares" : "patches";
    gridWidth = columns * blockCutSize - piecingAllowance * 2 * (columns - 1);
    gridHeight = rows * blockCutHeight - piecingAllowance * 2 * (rows - 1);
    const across = patchAxis({ count: columns, cut: blockCutSize, seam: piecingAllowance, target: targetWidth, margin: trimMargin, whole: edges.across === "left" ? "start" : edges.across ? "end" : null, startCrop: startCropX, even });
    const down = patchAxis({ count: rows, cut: blockCutHeight, seam: piecingAllowance, target: upperCutHeight, margin: trimMargin, whole: edges.down === "top" ? "start" : edges.down ? "end" : null, startCrop: startCropY, even });
    columnSeams = across.seams;
    rowSeams = down.seams;
    columnCuts = across.cuts;
    rowCuts = down.cuts;
    hiddenColumns = across.hidden;
    hiddenRows = down.hidden;
    cropLeft = across.crop;
    cropTop = down.crop;
    sewnWidth = across.sewn;
    sewnHeight = down.sewn;

    if (even && (columnCuts.length < columns || rowCuts.length < rows || Math.min(blockFinishedSize, blockFinishedHeight) < 0.5)) {
      const wide = columnCuts.length < columns || blockFinishedSize < 0.5;
      warnings.push(`That many ${wide ? "columns" : "rows"} would make the patches too small to sew. Use fewer ${wide ? "columns" : "rows"}.`);
    }
    if (blockFinishedSize <= 0 || blockFinishedHeight <= 0) {
      warnings.push(
        design.blockSizeBasis === "cut"
          ? `Each patch has to be cut larger than twice the piecing seam, so more than ${formatInches(piecingAllowance * 2)} both ways.`
          : "The finished block size must be greater than zero.",
      );
    }
    if (gridWidth + 0.001 < requiredPiecedWidth) {
      warnings.push(
        `The block grid is ${formatInches(requiredPiecedWidth - gridWidth)} too narrow. Add columns or use wider patches.`,
      );
    }
    if (gridHeight + 0.001 < requiredPiecedHeight) {
      warnings.push(
        `The block grid is ${formatInches(requiredPiecedHeight - gridHeight)} too short. Add rows or use taller patches.`,
      );
    }

    for (const piece of patchSizes({ columnCuts, rowCuts, blockCutSize, blockCutHeight })) {
      addCutPiece(cutPieces, {
        material: "outer",
        name: piece.kind === "whole" ? "Patchwork square" : `Patchwork ${piece.kind} patch`,
        quantity: piecedPanelCount * piece.quantity,
        width: piece.width,
        height: piece.height,
        note: piece.kind === "whole"
          ? `${rowCuts.length} rows × ${columnCuts.length} columns per selected face; fully enclosed ${noun} finish ${formatInches(blockFinishedSize)} × ${formatInches(blockFinishedHeight)} in the grid.`
          : "Goes on the outside of the grid. Seam and trim margin included.",
      });
    }
    instructions.push(
      `Start with ${cutSize} ${noun}. With ${formatInches(piecingAllowance)} seams, each fully enclosed block becomes ${formatInches(blockFinishedSize)} × ${formatInches(blockFinishedHeight)} in the sewn grid.`,
      `Arrange ${rowCuts.length} labeled rows × ${columnCuts.length} columns for each selected face. Join ${noun} into rows, then join the rows with ${formatInches(piecingAllowance)} seams.`,
    );
  }

  if (design.mode === "solid") {
    addCutPiece(cutPieces, {
      material: "outer",
      name: design.contrastEnabled ? "Upper outer panel" : "Main body panel",
      quantity: 2,
      width: targetWidth,
      height: upperCutHeight,
      note: design.contrastEnabled
        ? "Join the contrast band before transferring shaping and corner marks."
        : "Transfer the body outline and boxed-corner marks to both panels.",
    });
  } else if (solidPanelCount > 0) {
    addCutPiece(cutPieces, {
      material: "outer",
      name: "Solid upper outer panel",
      quantity: solidPanelCount,
      width: targetWidth,
      height: upperCutHeight,
      note: `${scopeLabels[design.scope]} is pieced; this is the remaining solid face.`,
    });
  }

  if (design.mode !== "solid") {
    instructions.push(
      "Press the assembly seams.",
      ...trimInstructions(plan, { design, cropLeft, cropTop, sewnWidth, sewnHeight, targetWidth, upperCutHeight }),
    );
  }

  if (design.contrastEnabled) {
    addCutPiece(cutPieces, {
      material: "contrast",
      name: "Contrast bottom band",
      quantity: 2,
      width: targetWidth,
      height: contrastCutHeight,
      note: `Creates ${formatInches(design.contrastRise)} visible contrast above the finished base and wraps under the boxed bottom.`,
    });
    instructions.push(
      `Join one contrast band to each upper panel with a ${formatInches(piecingAllowance)} seam; press toward the contrast fabric.`,
      `Verify each joined outer panel measures ${formatInches(targetWidth)} × ${formatInches(targetHeight)} before shaping.`,
    );
  }

  instructions.push(
    "Apply interfacing or quilt the assembled outer panels, then square them again before using the body template.",
    "Transfer the side shaping and cut the boxed corner squares last, after all piecing and final trimming.",
  );

  return {
    design: {
      ...design,
      rows,
      columns,
      piecingAllowance,
      trimMargin,
    },
    modeLabel: modeLabels[design.mode],
    scopeLabel: scopeLabels[design.scope],
    targetWidth,
    targetHeight,
    upperCutHeight,
    contrastCutHeight,
    contrastJoinY,
    requiredPiecedWidth,
    requiredPiecedHeight,
    sewnWidth,
    sewnHeight,
    cropLeft,
    cropTop,
    columnCuts,
    rowCuts,
    trimWidth: sewnWidth - targetWidth,
    trimHeight: sewnHeight - upperCutHeight,
    blockCutSize,
    blockFinishedSize,
    blockCutHeight,
    blockFinishedHeight,
    columnSeams,
    rowSeams,
    hiddenColumns,
    hiddenRows,
    piecedPanelCount,
    solidPanelCount,
    cutPieces,
    instructions,
    warnings,
    valid: warnings.length === 0,
  };
}

/** How to trim the sewn patchwork to the panel, from wherever it starts. */
export function trimInstructions(plan: BagPatternPlan, composition: Pick<OuterPanelComposition, "design" | "cropLeft" | "cropTop" | "sewnWidth" | "sewnHeight" | "targetWidth" | "upperCutHeight">) {
  const { design, cropLeft, cropTop, sewnWidth, sewnHeight, targetWidth, upperCutHeight } = composition;
  const size = `${formatInches(targetWidth)} by ${formatInches(upperCutHeight)}`;
  const { across, down } = startEdges(design.mode === "block-grid" ? design.patchStart : "center");
  if (Math.abs(sewnWidth - targetWidth) < 0.001 && Math.abs(sewnHeight - upperCutHeight) < 0.001) {
    return [`Each pieced panel should already measure ${size}. Trim only what it takes to square it.`];
  }
  if (!down) return [`Center-trim each pieced panel to ${size}.`];
  const upper = plan.boxyZipper ? "upper (zipper) edge" : "upper edge";
  const lower = plan.boxyZipper ? "lower (bottom seam) edge" : "lower edge";
  const [first, last] = down === "top" ? [upper, lower] : [lower, upper];
  const offFirst = down === "top" ? cropTop : sewnHeight - upperCutHeight - cropTop;
  const offSide = across === "right" ? sewnWidth - targetWidth - cropLeft : cropLeft;
  const shave = [
    offFirst > 0.001 ? `${formatInches(offFirst)} off the ${first}` : "",
    across && offSide > 0.001 ? `${formatInches(offSide)} off the ${across} edge` : "",
  ].filter(Boolean).join(" and ");
  return [
    shave
      ? `Lay each panel right side up, turned the way it is drawn, and trim ${shave}.`
      : `Lay each panel right side up, turned the way it is drawn. Leave the ${first}${across ? ` and the ${across} edge` : ""} as sewn.`,
    across
      ? `Measuring from there, trim the ${across === "left" ? "right" : "left"} edge and the ${last} to make it ${size}.`
      : `Measuring from there, trim the ${last}, and the same amount off the left and right, to make it ${size}.`,
  ];
}

/** Which outside patches are cut smaller, in words, or nothing when every patch is whole. */
export function smallPatchPlaces({ columnCuts, rowCuts, blockCutSize, blockCutHeight }: Pick<OuterPanelComposition, "columnCuts" | "rowCuts" | "blockCutSize" | "blockCutHeight">) {
  const places = (cuts: number[], whole: number, names: [string, string]) => {
    const first = cuts[0] < whole - 0.001, last = cuts.length > 1 && cuts[cuts.length - 1] < whole - 0.001;
    return first && last ? `${names[0]} and ${names[1]}` : first ? names[0] : last ? names[1] : "";
  };
  const sides = places(columnCuts, blockCutSize, ["left", "right"]), ends = places(rowCuts, blockCutHeight, ["top", "bottom"]);
  return [
    sides ? `Narrow patches go on the ${sides}.` : "",
    ends ? `Short patches make the ${ends} row${ends.includes(" and ") ? "s" : ""}.` : "",
    sides && ends ? "Corner patches go where the two meet." : "",
  ].filter(Boolean).join(" ");
}

/** Held square, as opposed to happening to be as tall as it is wide. */
export const squarePatches = (design: OuterPanelDesign) => design.blockHeight === undefined;

function gridNeeds(plan: BagPatternPlan, design: OuterPanelDesign) {
  const { requiredPiecedWidth, requiredPiecedHeight } = calculateOuterPanelComposition(plan, { ...design, blockSize: Math.max(design.blockSize, 0.125) });
  return { width: requiredPiecedWidth, height: requiredPiecedHeight, seams: Math.max(0, design.piecingAllowance) * 2 };
}

/** The smallest patch that lets this many rows and columns cover the panel, to the next eighth. */
export function fitPatchToGrid(plan: BagPatternPlan, design: OuterPanelDesign): Pick<OuterPanelDesign, "blockSize" | "blockHeight"> {
  const { width, height, seams } = gridNeeds(plan, design);
  const size = (needed: number, count: number) => Math.ceil(((needed + seams * (count - 1)) / count) * 8 - 0.0001) / 8;
  const shown = (cut: number) => (design.blockSizeBasis === "finished" ? Math.max(0, cut - seams) : cut);
  const across = size(width, positiveCount(design.columns)), down = size(height, positiveCount(design.rows));
  return squarePatches(design)
    ? { blockSize: shown(Math.max(across, down)), blockHeight: undefined }
    : { blockSize: shown(across), blockHeight: shown(down) };
}

/** The rows and columns needed to cover the panel with patches of this size. */
export function fitGridToPatch(plan: BagPatternPlan, design: OuterPanelDesign): Pick<OuterPanelDesign, "rows" | "columns"> {
  if (design.patchFit) return { rows: design.rows, columns: design.columns };
  const { width, height, seams } = gridNeeds(plan, design);
  const count = (needed: number, shown: number, now: number) => {
    const finished = design.blockSizeBasis === "finished" ? shown : shown - seams;
    return finished > 0 ? Math.max(2, positiveCount(Math.ceil((needed - seams) / finished - 0.0001))) : now;
  };
  // A patch can only sit in the middle of an odd number of them.
  const { across, down } = startEdges(design.patchStart);
  const middle = (columns: number) => (down && !across && columns % 2 === 0 && columns < MAX_PIECE_COUNT ? columns + 1 : columns);
  return {
    columns: middle(count(width, design.blockSize, design.columns)),
    rows: count(height, design.blockHeight ?? design.blockSize, design.rows),
  };
}

export function minimumSquareForGrid(plan: BagPatternPlan, design: OuterPanelDesign) {
  return fitPatchToGrid(plan, { ...design, blockHeight: undefined }).blockSize;
}
