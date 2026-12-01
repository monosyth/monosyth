import { draftFromFinishedSize, type BagBodyRecipe, type BagBoxyZipper, type BagClosure } from "@/lib/sewing/bag-pattern";
import { draftFromFinishedBoxyBag } from "@/lib/sewing/boxy-bag";
import { boxyZipperOf } from "@/lib/sewing/bag-studio-storage";
import type {
  BagBoxyBoxingMethod, BagBoxyHandleStyle, BagPocketStyle, BagStructureFeel, BagStudioFabricSettings, BagStudioSnapshot,
} from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics, fabricPalettes } from "@/lib/sewing/fabric-look";
import { calculateBagPatternPlan } from "@/lib/sewing/bag-pattern";
import { defaultOuterPanelDesign, minimumSquareForGrid } from "@/lib/sewing/panel-composition";
import type { ClosureOptions } from "./types";

export const bodyChoices: ReadonlyArray<{ id: BagBodyRecipe; label: string; description: string }> = [
  { id: "two-panel-tote", label: "Tote", description: "Front and back panels with a boxed bottom" },
  { id: "four-corner-boxy", label: "Boxy zip bag", description: "A squared pouch that zips across the top" },
];

export const closureChoices: ReadonlyArray<{ id: BagClosure; label: string; description: string }> = [
  { id: "open-tote", label: "Open top", description: "Lined rim, nothing in the way" },
  { id: "recessed-zipper", label: "Recessed zip", description: "Zipper panel set below the rim" },
  { id: "zipper-gusset", label: "Zip lid", description: "A flat zippered panel closes the top" },
  { id: "top-zipper", label: "Zip ridge", description: "Pouch style, the zipper is the top seam" },
  { id: "side-zipper", label: "Side zip", description: "Open top plus a zipper in one side seam" },
];

export const structureChoices: ReadonlyArray<{ id: BagStructureFeel; label: string; material: string; description: string }> = [
  { id: "draped", label: "Soft", material: "No interfacing", description: "Slouchy and packable" },
  { id: "woven-interfaced", label: "Light", material: "Fusible woven, SF101 type", description: "Smooth, holds its line" },
  { id: "fleece-padded", label: "Padded", material: "Fusible fleece, 987F type", description: "Cushioned and quiltable" },
  { id: "foam-standing", label: "Stands up", material: "Sew-in foam", description: "Keeps its shape empty" },
];

export const pocketChoices: ReadonlyArray<{ id: BagPocketStyle; label: string; description: string }> = [
  { id: "none", label: "No pocket", description: "One clean space" },
  { id: "single-slip", label: "Slip pocket", description: "One wide patch pocket" },
  { id: "divided-slip", label: "Divided pocket", description: "Two slots, one seam" },
];

export const boxyHandleChoices: ReadonlyArray<{ id: BagBoxyHandleStyle; label: string; description: string }> = [
  { id: "side-handle", label: "Carry loop", description: "A strap across one end" },
  { id: "grab-tabs", label: "Pull tabs", description: "A small tab at each zipper end" },
  { id: "both", label: "Loop and tab", description: "One of each" },
  { id: "none", label: "Plain ends", description: "Nothing on the outside" },
];

export const boxyZipperChoices: ReadonlyArray<{ id: BagBoxyZipper; label: string; description: string }> = [
  { id: "top", label: "Along the top", description: "Stops at the top edges" },
  { id: "halfway", label: "Halfway down the ends", description: "Wraps over both ends, so it opens wide" },
];

export const boxyBoxingChoices: ReadonlyArray<{ id: BagBoxyBoxingMethod; label: string; description: string }> = [
  { id: "pinch-french-seam", label: "Pinch and French seam", description: "Shannon’s method. No corner cutouts, no raw edges inside" },
  { id: "four-corner-cut", label: "Cut the corners first", description: "Cut them away before sewing, then box flat" },
];

export const seamPresets = [0.25, 0.375, 0.5] as const;

export const defaultDraft = draftFromFinishedSize({ baseWidth: 14, height: 12, depth: 4, seamAllowance: 0.25, fabricWidth: 44 });
export const defaultBoxyDraft = draftFromFinishedBoxyBag({ length: 8, width: 5, height: 3.5, seamAllowance: 0.25, fabricWidth: 44, boxyZipper: "halfway" });

export const defaultClosureOptions: ClosureOptions = {
  handleMaterial: "webbing",
  handleDrop: 11,
  handleWidth: 1.5,
  handleInset: 3.5,
  handleAttachmentDepth: 4,
  sideZipperLength: 8,
  sideZipperSide: "right",
  zipperGap: 0.25,
  recessDepth: 1.5,
  recessEndGap: 0.5,
  recessEndStyle: "boxed",
  recessNotch: 0.75,
};

export const defaultFabricSettings: BagStudioFabricSettings = {
  source: "bolt",
  fatQuarterWidth: 21,
  fatQuarterLength: 18,
  allowFatQuarterRotation: false,
};

export const defaultStudioSnapshot: BagStudioSnapshot = {
  bodyRecipe: "two-panel-tote",
  closure: "open-tote",
  basis: "finished",
  draft: defaultDraft,
  boxyDraft: defaultBoxyDraft,
  closureOptions: defaultClosureOptions,
  outerDesign: defaultOuterPanelDesign,
  structureFeel: "woven-interfaced",
  pocketStyle: "none",
  pullTabs: true,
  boxyHandleStyle: "side-handle",
  boxyBoxingMethod: "pinch-french-seam",
  mirror: true,
  toolMode: "select",
  snapStep: 0.5,
  fabricSettings: defaultFabricSettings,
  previewYaw: 30,
  handlesEnabled: true,
  fabrics: defaultFabrics,
};

export type Starter = { id: string; name: string; size: string; detail: string; snapshot: BagStudioSnapshot };

const palette = (id: string) => (fabricPalettes.find((item) => item.id === id) ?? fabricPalettes[0]).fabrics;

function tote(id: string, name: string, detail: string, [baseWidth, height, depth]: [number, number, number], colors: string, change: Partial<BagStudioSnapshot> = {}): Starter {
  const draft = draftFromFinishedSize({ baseWidth, height, depth, seamAllowance: 0.25, fabricWidth: 44 });
  return {
    id, name, detail, size: `${baseWidth} × ${height} × ${depth}″`,
    snapshot: { ...defaultStudioSnapshot, draft, fabrics: palette(colors), ...change },
  };
}

function boxy(id: string, name: string, detail: string, [length, width, height]: [number, number, number], colors: string, change: Partial<BagStudioSnapshot> = {}): Starter {
  const boxyZipper = boxyZipperOf({ boxyBoxingMethod: "pinch-french-seam", ...change });
  const boxyDraft = draftFromFinishedBoxyBag({ length, width, height, seamAllowance: 0.25, fabricWidth: 44, boxyZipper });
  return {
    id, name, detail, size: `${length} × ${height} × ${width}″`.replace(/\.5/g, "½"),
    snapshot: { ...defaultStudioSnapshot, bodyRecipe: "four-corner-boxy", closure: "top-zipper", structureFeel: "fleece-padded", boxyDraft, fabrics: palette(colors), ...change },
  };
}

const patchworkTote = tote("patchwork", "Patchwork tote", "Charm squares, front and back", [13, 13, 4], "meadow", { structureFeel: "fleece-padded" });
{
  const design = { ...defaultOuterPanelDesign, mode: "block-grid" as const, rows: 4, columns: 5 };
  const blockSize = Math.ceil(minimumSquareForGrid(calculateBagPatternPlan(patchworkTote.snapshot.draft), design) * 2) / 2;
  patchworkTote.snapshot = { ...patchworkTote.snapshot, outerDesign: { ...design, blockSize } };
}

export const starters: ReadonlyArray<Starter> = [
  tote("market", "Market tote", "Roomy, open and simple", [14, 12, 4], "harbor"),
  tote("book", "Book tote", "Upright, with an inside pocket", [11, 13, 3], "marigold", { pocketStyle: "single-slip" }),
  patchworkTote,
  tote("everyday", "Everyday zip tote", "Recessed zipper and contrast base", [13, 11, 5], "rosehip", {
    closure: "recessed-zipper", pocketStyle: "divided-slip", structureFeel: "fleece-padded",
    closureOptions: { ...defaultClosureOptions, handleInset: 3, handleDrop: 10 },
    outerDesign: { ...defaultOuterPanelDesign, contrastEnabled: true, contrastRise: 3 },
  }),
  tote("weekender", "Weekender", "Big, padded, zips shut", [18, 14, 7], "ink", {
    closure: "zipper-gusset", structureFeel: "foam-standing", pocketStyle: "divided-slip",
    closureOptions: { ...defaultClosureOptions, handleInset: 4.5, handleDrop: 10, handleAttachmentDepth: 8 },
  }),
  tote("project", "Project pouch", "Flat zip top for WIPs", [9, 8, 3], "fern", { closure: "top-zipper", handlesEnabled: false }),
  boxy("makeup", "Boxy makeup bag", "Starts with 12 × 9″ rectangles", [8, 5, 3.5], "plum", { snapStep: 0.5 }),
  boxy("dopp", "Dopp kit", "Square kit, zips down both ends", [9, 4.5, 4.5], "picnic"),
  boxy("pencil", "Pencil case", "Slim, for pens and tools", [8, 2.5, 2.5], "marigold", { boxyHandleStyle: "grab-tabs", boxyBoxingMethod: "four-corner-cut" }),
  boxy("caddy", "Travel caddy", "Deep organizer with a loop", [11, 6, 5], "harbor", { structureFeel: "foam-standing", boxyBoxingMethod: "four-corner-cut" }),
];
