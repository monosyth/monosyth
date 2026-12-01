import { MAX_PATCH_COLORS } from "./patch-colors";

/** How a fabric looks in the preview. Never feeds the cutting math. */
export type FabricPrint = "solid" | "linen" | "stripe" | "gingham" | "dots" | "floral" | "photo";

export type FabricLook = {
  print: FabricPrint;
  color: string;
  accent: string;
  /** Inches per print repeat. */
  scale: number;
  photoId?: string;
};

export type BagFabrics = {
  outer: FabricLook;
  lining: FabricLook;
  contrast: FabricLook;
  straps: string;
  patches: string[];
};

export type FabricRole = "outer" | "lining" | "contrast";

const look = (print: FabricPrint, color: string, accent = "#f4ecdc", scale = 1): FabricLook => ({ print, color, accent, scale });

export const fabricPalettes: ReadonlyArray<{ id: string; name: string; fabrics: BagFabrics }> = [
  { id: "harbor", name: "Harbor", fabrics: { outer: look("linen", "#3f6685", "#2c4c66"), lining: look("stripe", "#f1e6d2", "#b8563e", 0.75), contrast: look("linen", "#c98f57", "#a8723d"), straps: "#e6d8bd", patches: ["#3f6685", "#c98f57", "#e9dcc3", "#7fa3ad", "#a8483a"] } },
  { id: "marigold", name: "Marigold", fabrics: { outer: look("linen", "#d99a2b", "#b97c16"), lining: look("gingham", "#f6efdf", "#d99a2b", 0.75), contrast: look("linen", "#6b4a2e", "#513620"), straps: "#6b4a2e", patches: ["#d99a2b", "#f0d9a0", "#b8562f", "#6b4a2e", "#88935a"] } },
  { id: "fern", name: "Fern", fabrics: { outer: look("linen", "#557a5a", "#3f6045"), lining: look("floral", "#f3ead8", "#557a5a", 2), contrast: look("linen", "#2f3f35", "#223028"), straps: "#e4d7bb", patches: ["#557a5a", "#a8b98a", "#efe3c8", "#2f5e57", "#c9a24f"] } },
  { id: "meadow", name: "Meadow", fabrics: { outer: look("floral", "#24566b", "#f2c4a2", 2.25), lining: look("solid", "#f0b99a"), contrast: look("linen", "#193b4a", "#102a36"), straps: "#b9814f", patches: ["#24566b", "#f2c4a2", "#d0704f", "#8fb3a6", "#f4e6cd"] } },
  { id: "picnic", name: "Picnic", fabrics: { outer: look("gingham", "#f7efe2", "#b5423b", 1), lining: look("solid", "#e9d3b0"), contrast: look("linen", "#9c352f", "#7c2722"), straps: "#9c352f", patches: ["#b5423b", "#f3e2c8", "#e0a25f", "#6f8f97", "#7c2722"] } },
  { id: "rosehip", name: "Rosehip", fabrics: { outer: look("linen", "#b8616b", "#994752"), lining: look("dots", "#f4e7dc", "#b8616b", 0.8), contrast: look("linen", "#5c2f3d", "#46222e"), straps: "#ecdcc4", patches: ["#b8616b", "#e6b2a4", "#f3e2d2", "#5c2f3d", "#c98a4f"] } },
  { id: "plum", name: "Plum", fabrics: { outer: look("linen", "#69557f", "#50405f"), lining: look("dots", "#e7dcea", "#69557f", 1), contrast: look("linen", "#33293f", "#241c2d"), straps: "#cdb994", patches: ["#69557f", "#a792b8", "#e6d7c3", "#7c8f6a", "#c98a5f"] } },
  { id: "ink", name: "Ink", fabrics: { outer: look("linen", "#34383d", "#24272b"), lining: look("stripe", "#ece4d6", "#34383d", 0.5), contrast: look("linen", "#8b5a36", "#6d4325"), straps: "#8b5a36", patches: ["#34383d", "#8b9096", "#e8dfd0", "#8b5a36", "#5f7680"] } },
];

export const defaultFabrics: BagFabrics = fabricPalettes[0].fabrics;

export const printChoices: ReadonlyArray<{ id: FabricPrint; label: string; repeat: number }> = [
  { id: "linen", label: "Woven", repeat: 1 },
  { id: "solid", label: "Solid", repeat: 1 },
  { id: "stripe", label: "Stripe", repeat: 0.75 },
  { id: "gingham", label: "Gingham", repeat: 1 },
  { id: "dots", label: "Dots", repeat: 1 },
  { id: "floral", label: "Floral", repeat: 2 },
];

const prints: FabricPrint[] = ["solid", "linen", "stripe", "gingham", "dots", "floral", "photo"];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const hex = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;

function normalizeLook(value: unknown, fallback: FabricLook): FabricLook {
  const input = isRecord(value) ? value : {};
  const photoId = typeof input.photoId === "string" ? input.photoId.replace(/[^a-z0-9-]/gi, "").slice(0, 60) : "";
  const print = prints.includes(input.print as FabricPrint) ? (input.print as FabricPrint) : fallback.print;
  const scale = typeof input.scale === "number" && Number.isFinite(input.scale) ? input.scale : fallback.scale;
  return {
    print: print === "photo" && !photoId ? "linen" : print,
    color: hex(input.color, fallback.color),
    accent: hex(input.accent, fallback.accent),
    scale: Math.min(24, Math.max(0.125, scale)),
    ...(photoId ? { photoId } : {}),
  };
}

export function normalizeFabrics(value: unknown, fallback: BagFabrics = defaultFabrics): BagFabrics {
  const input = isRecord(value) ? value : {};
  const patches = Array.isArray(input.patches)
    ? input.patches.map((color) => hex(color, "")).filter(Boolean).slice(0, MAX_PATCH_COLORS)
    : [];
  return {
    outer: normalizeLook(input.outer, fallback.outer),
    lining: normalizeLook(input.lining, fallback.lining),
    contrast: normalizeLook(input.contrast, fallback.contrast),
    straps: hex(input.straps, fallback.straps),
    patches: patches.length >= 2 ? patches : fallback.patches,
  };
}
