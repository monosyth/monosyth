import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import type { BagPatternPlan } from "@/lib/sewing/bag-pattern";
import type { FabricLook } from "@/lib/sewing/fabric-look";
import { patchIndex } from "@/lib/sewing/patch-colors";
import type { OuterPanelComposition } from "@/lib/sewing/panel-composition";
import type { BagFabrics } from "@/lib/sewing/fabric-look";

export type FabricPhotos = Record<string, HTMLImageElement>;

function canvas2D(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Fabric texture canvas unavailable");
  return { canvas, context };
}

function shade(hex: string, amount: number) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const base = (value >> shift) & 255;
    return Math.round(amount < 0 ? base * (1 + amount) : base + (255 - base) * amount);
  };
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}

// A small fixed layout keeps the floral identical on every redraw.
const blossoms = [
  [0.2, 0.22, 0.16, 0], [0.72, 0.16, 0.1, 0.5], [0.5, 0.56, 0.18, 0.9], [0.12, 0.72, 0.1, 0.3], [0.86, 0.64, 0.14, 0.7], [0.36, 0.9, 0.09, 0.2], [0.94, 0.94, 0.07, 0.6],
] as const;

/** One repeat of a print, drawn on its own tile so it stays seamless at any size. */
function printTile(look: FabricLook, pixels: number, photos: FabricPhotos) {
  const photo = look.print === "photo" && look.photoId ? photos[look.photoId] : undefined;
  const size = Math.max(4, Math.round(pixels));
  const { canvas, context: ctx } = canvas2D(size, photo ? size * (photo.naturalHeight / Math.max(1, photo.naturalWidth)) : size);
  ctx.fillStyle = look.color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = look.accent;
  if (photo) ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  if (look.print === "stripe") ctx.fillRect(0, 0, size * 0.34, size);
  if (look.print === "gingham") {
    ctx.globalAlpha = 0.48;
    ctx.fillRect(0, 0, size / 2, size);
    ctx.fillRect(0, 0, size, size / 2);
    ctx.globalAlpha = 1;
  }
  if (look.print === "dots") {
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.75]]) {
      ctx.beginPath(); ctx.arc(x * size, y * size, size * 0.13, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (look.print === "floral") {
    for (const [bx, by, radius, turn] of blossoms) for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1]) {
      const x = (bx + ox) * size, y = (by + oy) * size, r = radius * size;
      if (x < -r * 2 || y < -r * 2 || x > size + r * 2 || y > size + r * 2) continue;
      ctx.fillStyle = shade(look.color, 0.22);
      for (const leaf of [0.6, 3.4]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(leaf + turn * 3); ctx.beginPath();
        ctx.ellipse(r * 1.05, 0, r * 0.6, r * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = look.accent;
      for (let petal = 0; petal < 5; petal++) {
        const a = (petal / 5 + turn) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.48, r * 0.42, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = shade(look.accent, -0.32);
      ctx.beginPath(); ctx.arc(x, y, r * 0.24, 0, Math.PI * 2); ctx.fill();
    }
  }
  return canvas;
}

function fillPrint(ctx: CanvasRenderingContext2D, look: FabricLook, perInch: number, photos: FabricPhotos, x: number, y: number, w: number, h: number) {
  if (look.print === "solid" || look.print === "linen") {
    ctx.fillStyle = look.color;
    ctx.fillRect(x, y, w, h);
    if (look.print === "linen") {
      // Slubs: short, uneven threads in both directions.
      ctx.fillStyle = look.accent;
      const threads = Math.min(5200, Math.round((w * h) / 320));
      for (let i = 0; i < threads; i++) {
        const a = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, b = Math.abs(Math.sin(i * 78.233) * 24634.6345) % 1;
        const length = 8 + (i % 7) * 5;
        ctx.globalAlpha = 0.07 + (i % 5) * 0.025;
        if (i % 2) ctx.fillRect(x + a * w, y + b * h, length, 1.4);
        else ctx.fillRect(x + a * w, y + b * h, 1.4, length);
      }
      ctx.globalAlpha = 1;
    }
    return;
  }
  const tile = printTile(look, look.scale * perInch, photos);
  const pattern = ctx.createPattern(tile, "repeat");
  ctx.fillStyle = pattern ?? look.color;
  ctx.fillRect(x, y, w, h);
}

function finish(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Original procedural weave, used as the bump map that catches light. */
export function createWeaveTexture(width: number, height: number, coarse = false) {
  const { canvas, context } = canvas2D(128, 128);
  const data = context.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const over = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
    const strand = Math.sin((((over ? x : y) % 8) + 0.5) / 8 * Math.PI);
    const value = Math.round(100 + strand * 75 + Math.sin(x * 13 + y * 7) * 4 + Math.cos(x * 3 - y * 19) * 3);
    const index = (y * 128 + x) * 4;
    data.data[index] = data.data[index + 1] = data.data[index + 2] = value;
    data.data[index + 3] = 255;
  }
  context.putImageData(data, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(Math.max(0.5, width) * (coarse ? 0.7 : 1.5), Math.max(0.5, height) * (coarse ? 0.7 : 1.5));
  texture.anisotropy = 8;
  return texture;
}

/** A plain piece of one fabric, at true scale. */
export function createFabricTexture(look: FabricLook, width: number, height: number, photos: FabricPhotos) {
  const perInch = Math.min(64, 1024 / Math.max(1, width, height));
  const { canvas, context } = canvas2D(Math.max(32, width * perInch), Math.max(32, height * perInch));
  fillPrint(context, look, perInch, photos, 0, 0, canvas.width, canvas.height);
  return finish(canvas);
}

export function createPanelTexture(plan: BagPatternPlan, composition: OuterPanelComposition, face: "front" | "back", fabrics: BagFabrics, photos: FabricPhotos) {
  const perInch = Math.min(110, 1400 / Math.max(1, plan.boundingCutWidth, plan.cutHeight));
  const { canvas, context: ctx } = canvas2D(Math.max(64, plan.boundingCutWidth * perInch), Math.max(64, plan.cutHeight * perInch));
  const { width: w, height: h } = canvas;
  fillPrint(ctx, fabrics.outer, perInch, photos, 0, 0, w, h);
  const pieced = composition.design.mode !== "solid" && (composition.design.scope === "both" || composition.design.scope === face);
  if (pieced) {
    const cols = [0, ...composition.columnSeams, composition.targetWidth];
    const rows = [0, ...composition.rowSeams, composition.upperCutHeight];
    for (let row = 0; row < rows.length - 1; row++) for (let col = 0; col < cols.length - 1; col++) {
      const color = fabrics.patches[patchIndex(composition.design.mode, row + composition.hiddenRows, col + composition.hiddenColumns, fabrics.patches.length)];
      fillPrint(ctx, { print: "linen", color, accent: shade(color, -0.28), scale: 1 }, perInch, photos,
        cols[col] * perInch, rows[row] * perInch, (cols[col + 1] - cols[col]) * perInch + 1, (rows[row + 1] - rows[row]) * perInch + 1);
    }
    // Seams read as a soft shadow with a lit edge, not a drawn line.
    for (const [style, shift] of [["rgba(20,16,10,.3)", 0], ["rgba(255,250,240,.2)", 2]] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const col of composition.columnSeams) { ctx.moveTo(col * perInch + shift, 0); ctx.lineTo(col * perInch + shift, h); }
      for (const row of composition.rowSeams) { ctx.moveTo(0, row * perInch + shift); ctx.lineTo(w, row * perInch + shift); }
      ctx.stroke();
    }
  }
  if (composition.contrastJoinY !== null) {
    const top = composition.contrastJoinY * perInch;
    fillPrint(ctx, fabrics.contrast, perInch, photos, 0, top, w, h - top);
    ctx.fillStyle = "rgba(20,16,10,.28)";
    ctx.fillRect(0, top - 1, w, 2.5);
  }
  return finish(canvas);
}

/** The same drawing for flat swatches in the controls. */
export function swatchDataUrl(look: FabricLook, photos: FabricPhotos, size = 96, inchesShown = 3) {
  const { canvas, context } = canvas2D(size, size);
  fillPrint(context, look, size / inchesShown, photos, 0, 0, size, size);
  return canvas.toDataURL("image/png");
}
