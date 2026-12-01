import type { BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { boxyEndNotch } from "@/lib/sewing/boxy-bag";
import { panelOutline, pathFrom } from "@/lib/sewing/panel-outline";
import type { DerivedBag } from "./derive";
import { inches } from "./format";

export type Paper = "letter" | "a4";
const papers: Record<Paper, { width: number; height: number; css: string; label: string }> = {
  letter: { width: 8.5, height: 11, css: "8.5in 11in", label: "Letter" },
  a4: { width: 8.27, height: 11.69, css: "210mm 297mm", label: "A4" },
};
const MARGIN = 0.5;
const OVERLAP = 0.5;

const escape = (text: string) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] ?? char);

/** The body panel at true size, in inches. Used by both the SVG file and the taped pages. */
function panelMarkup(snapshot: BagStudioSnapshot, derived: DerivedBag, name: string) {
  const { plan, composition, handlePlan, hasHandles } = derived;
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const french = boxy && snapshot.boxyBoxingMethod === "pinch-french-seam";
  const shape = panelOutline(plan, snapshot.bodyRecipe, snapshot.boxyBoxingMethod ?? "pinch-french-seam");
  const same = (value: number) => value;
  const cx = (shape.minX + shape.maxX) / 2;
  const c = plan.cornerCut;
  const notch = boxyEndNotch(plan);
  const seams = [
    ...composition.columnSeams.map((x) => `M ${shape.minX + x} 0 V ${composition.contrastJoinY ?? plan.cutHeight}`),
    ...composition.rowSeams.map((y) => `M ${shape.minX} ${y} H ${shape.maxX}`),
    ...(composition.contrastJoinY === null ? [] : [`M ${shape.minX} ${composition.contrastJoinY} H ${shape.maxX}`]),
  ].join(" ");
  const pinch = shape.pinches.map(({ x, y, w, h }) => `<path d="M ${x} ${y} h ${w} v ${h} h ${-w} Z M ${x} ${y + h / 2} h ${w}" fill="none" stroke="#c27a24" stroke-width=".015" stroke-dasharray=".05 .07"/>`).join("");
  const straps = hasHandles
    ? [handlePlan.rawLeftCenter, handlePlan.rawRightCenter].map((center) => `<rect x="${center - handlePlan.handleWidth / 2}" y="${handlePlan.rawRimY}" width="${handlePlan.handleWidth}" height="${handlePlan.handleAttachmentDepth}" fill="none" stroke="#c27a24" stroke-width=".018" stroke-dasharray=".1 .07"/>`).join("")
    : "";
  const lines = [
    escape(name.trim() || "Bag panel"),
    `Cut ${inches(plan.boundingCutWidth)} × ${inches(plan.cutHeight)}, ${inches(plan.seamAllowance)} seams included`,
    boxy ? (french ? "Outer and lining, 2 each. Leave the panel whole" : plan.boxyZipper === "halfway" ? `Outer and lining, 2 each. ${inches(notch.depth)} × ${inches(notch.height)} end notches removed` : `Outer and lining, 2 each. ${inches(c)} corners removed`) : `Outer and lining, 2 each. ${inches(c)} corners removed`,
  ];
  const size = Math.max(0.12, Math.min(0.24, (shape.maxX - shape.minX) / 42));
  return {
    shape,
    markup: `<defs><clipPath id="panel"><path d="${pathFrom(shape.cut, same, same)}"/></clipPath></defs>
<path d="${pathFrom(shape.cut, same, same)}" fill="none" stroke="#111" stroke-width=".03" stroke-linejoin="round"/>
${shape.stitch.map((points) => `<path d="${pathFrom(points, same, same, false)}" fill="none" stroke="#1f6e6c" stroke-width=".018" stroke-dasharray=".1 .08"/>`).join("")}
${seams ? `<path clip-path="url(#panel)" d="${seams}" fill="none" stroke="#888" stroke-width=".012" stroke-dasharray=".06 .05"/>` : ""}
<g clip-path="url(#panel)">${straps}</g>${pinch}
<path d="M ${cx} ${plan.cutHeight * 0.2} V ${plan.cutHeight * 0.8} M ${cx - 0.08} ${plan.cutHeight * 0.2 + 0.16} L ${cx} ${plan.cutHeight * 0.2} L ${cx + 0.08} ${plan.cutHeight * 0.2 + 0.16}" fill="none" stroke="#777" stroke-width=".015"/>
<g font-family="Helvetica, Arial, sans-serif" text-anchor="middle" fill="#111">${lines.map((line, index) => `<text x="${cx}" y="${plan.cutHeight * 0.5 + index * size * 1.5}" font-size="${index ? size * 0.8 : size}" ${index ? "" : 'font-weight="700"'} paint-order="stroke" stroke="#fff" stroke-width=".06">${line}</text>`).join("")}${boxy ? `<text x="${cx}" y="${plan.seamAllowance + size * 1.2}" font-size="${size * 0.75}">zipper edge</text>` : ""}</g>`,
  };
}

function testSquare(x: number, y: number) {
  return `<g><rect x="${x}" y="${y}" width="1" height="1" fill="#fff" stroke="#111" stroke-width=".02"/><text x="${x + 0.5}" y="${y + 0.48}" font-family="Helvetica, Arial, sans-serif" font-size=".13" text-anchor="middle">1 inch</text><text x="${x + 0.5}" y="${y + 0.66}" font-family="Helvetica, Arial, sans-serif" font-size=".1" text-anchor="middle">check this</text></g>`;
}

export function patternSvg(snapshot: BagStudioSnapshot, derived: DerivedBag, name: string) {
  const { shape, markup } = panelMarkup(snapshot, derived, name);
  const width = shape.maxX - shape.minX + 1, height = shape.height + 2;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}in" height="${height}in" viewBox="${shape.minX - 0.5} -0.5 ${width} ${height}"><rect x="${shape.minX - 0.5}" y="-0.5" width="${width}" height="${height}" fill="#fff"/>${markup}${testSquare(shape.minX, shape.height + 0.25)}</svg>`;
}

export function patternPageCount(derived: DerivedBag, paper: Paper) {
  const { width, height } = papers[paper];
  const stepX = width - MARGIN * 2 - OVERLAP, stepY = height - MARGIN * 2 - OVERLAP;
  const columns = Math.max(1, Math.ceil((derived.plan.boundingCutWidth + 0.1 - OVERLAP) / stepX));
  const rows = Math.max(1, Math.ceil((derived.plan.cutHeight + 1.35 - OVERLAP) / stepY));
  return { columns, rows, stepX, stepY, total: columns * rows };
}

/** A standalone document: one true-size tile per sheet, with overlaps to tape. */
export function patternPages(snapshot: BagStudioSnapshot, derived: DerivedBag, name: string, paper: Paper) {
  const { width, height, css, label } = papers[paper];
  const { columns, rows, stepX, stepY, total } = patternPageCount(derived, paper);
  const tileW = width - MARGIN * 2, tileH = height - MARGIN * 2;
  const { shape, markup } = panelMarkup(snapshot, derived, name);
  const pages = Array.from({ length: total }, (_, index) => {
    const col = index % columns, row = Math.floor(index / columns);
    const x = shape.minX - 0.05 + col * stepX, y = -0.05 + row * stepY;
    const guide = [
      col < columns - 1 ? `M ${x + stepX} ${y} V ${y + tileH}` : "",
      row < rows - 1 ? `M ${x} ${y + stepY} H ${x + tileW}` : "",
      col > 0 ? `M ${x + OVERLAP} ${y} V ${y + tileH}` : "",
      row > 0 ? `M ${x} ${y + OVERLAP} H ${x + tileW}` : "",
    ].join(" ");
    return `<section><svg width="${tileW}in" height="${tileH}in" viewBox="${x} ${y} ${tileW} ${tileH}">${markup}${testSquare(shape.minX + 0.1, shape.height + 0.25)}<path d="${guide}" fill="none" stroke="#999" stroke-width=".01" stroke-dasharray=".04 .06"/></svg><footer>${escape(name.trim() || "Bag panel")} · Row ${row + 1} of ${rows}, sheet ${col + 1} of ${columns} · ${label} · Print at 100% · Overlap to the dotted lines and tape</footer></section>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(name.trim() || "Bag pattern")}</title><style>@page{size:${css};margin:0}*{box-sizing:border-box}body{margin:0;background:#fff}section{position:relative;width:${width}in;height:${height}in;padding:${MARGIN}in;overflow:hidden;break-after:page}section:last-child{break-after:auto}svg{display:block}footer{position:absolute;left:${MARGIN}in;bottom:.22in;font:8.5pt Helvetica,Arial,sans-serif;color:#555}@media screen{body{background:#ddd}section{background:#fff;margin:.3in auto}}</style></head><body>${pages}</body></html>`;
}
