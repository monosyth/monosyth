import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { clamp, type BagPatternPlan, type BagBodyRecipe, type BagClosure } from "@/lib/sewing/bag-pattern";
import type { BagStructureFeel } from "@/lib/sewing/bag-studio-storage";
import type { ClosureOptions as BagOutcomeOptions } from "@/components/app/bag-studio/types";

// How far an empty bag slumps: foam barely moves, unlined cotton folds.
const slumps: Record<BagStructureFeel, number> = { draped: 1.7, "woven-interfaced": 1, "fleece-padded": .6, "foam-standing": .22 };

export type BagModel = ReturnType<typeof getBagModel>;

/** Inches remain the common model unit; display scale never feeds cutting math. */
export function getBagModel(plan: BagPatternPlan, recipe: BagBodyRecipe, closure: BagClosure, options: BagOutcomeOptions, extra: { handles?: boolean; structure?: BagStructureFeel } = {}) {
  const boxy = recipe === "four-corner-boxy";
  const width = Math.max(0.5, plan.finishedBaseWidth);
  const height = Math.max(0.5, plan.finishedHeight);
  const depth = Math.max(0.25, plan.finishedDepth);
  const ridge = !boxy && closure === "top-zipper";
  const topWidth = boxy ? width : Math.max(0.5, plan.finishedTopOpening - (ridge ? 0 : depth));
  const topDepth = ridge ? 0.12 : depth;
  const shift = boxy ? 0 : (plan.leftTopInset - plan.rightTopInset) / 2;
  const handles = !boxy && !ridge && (extra.handles ?? closure === "open-tote");
  const slump = slumps[extra.structure ?? "woven-interfaced"];
  const totalHeight = height + (handles ? options.handleDrop + options.handleWidth : 0);
  const scale = 4.4 / Math.max(width, topWidth + Math.abs(shift) * 2, height + (totalHeight - height) * .84, depth);
  return { width, height, depth, topWidth, topDepth, shift, boxy, ridge, handles, totalHeight, scale, slump };
}

/** Constant-distance rounded rim, starting at the left side seam. */
export function rimPoint(u: number, width: number, depth: number, radius: number): [number, number] {
  const r = Math.min(radius, width / 2.1, depth / 2.1);
  const x = width / 2, z = depth / 2;
  const arc = Math.PI * r / 2;
  const segments: Array<{ length: number; at: (t: number) => [number, number] }> = [
    { length: z-r, at: t => [-x, t*(z-r)] },
    { length: arc, at: t => [-x+r+r*Math.cos(Math.PI-t*Math.PI/2), z-r+r*Math.sin(Math.PI-t*Math.PI/2)] },
    { length: width-2*r, at: t => [-x+r+t*(width-2*r), z] },
    { length: arc, at: t => [x-r+r*Math.cos(Math.PI/2-t*Math.PI/2), z-r+r*Math.sin(Math.PI/2-t*Math.PI/2)] },
    { length: depth-2*r, at: t => [x, z-r-t*(depth-2*r)] },
    { length: arc, at: t => [x-r+r*Math.cos(-t*Math.PI/2), -z+r+r*Math.sin(-t*Math.PI/2)] },
    { length: width-2*r, at: t => [x-r-t*(width-2*r), -z] },
    { length: arc, at: t => [-x+r+r*Math.cos(-Math.PI/2-t*Math.PI/2), -z+r+r*Math.sin(-Math.PI/2-t*Math.PI/2)] },
    { length: z-r, at: t => [-x, -z+r+t*(z-r)] },
  ];
  let travel = clamp(u, 0, 1) * segments.reduce((sum, seg) => sum + seg.length, 0);
  for (const seg of segments) {
    if (travel <= seg.length) return seg.at(seg.length > 0 ? travel / seg.length : 0);
    travel -= seg.length;
  }
  return [-x, 0];
}

export function bodyPoint(model: BagModel, u: number, v: number, lining = false) {
  const { width, height, depth, topWidth, topDepth, shift, boxy, slump } = model;
  const edgeRoll = Math.pow(Math.abs(v - 0.5) * 2, 16) * Math.min(depth * .018, .065);
  // Shallow inward folds keep the measured envelope intact, rather than inflating it.
  const wave = Math.sin(u * Math.PI * 10 + v * 3) ** 2;
  const softInset = slump * Math.sin(v * Math.PI) * (boxy ? .035 + .055*wave : .055 + .16*wave);
  const inset = edgeRoll + softInset + (lining ? Math.min(.055, depth * .06) : 0);
  const w = Math.max(.1, width + (topWidth - width) * v - inset * 2);
  const d = Math.max(.08, depth + (topDepth - depth) * v - inset * 2);
  const [x, z] = rimPoint(u, w, d, Math.min(.32, depth * .095));
  const mouthDip = boxy || model.ridge ? 0 : .07 * Math.sin(u * Math.PI * 2) ** 2 * v ** 10;
  return new Vector3(x + shift * v, v * height - mouthDip + (lining ? .012 : 0), z);
}

type Face = "front" | "back";

/** Where a point of the flat panel lands in its texture. Seen from outside, a panel's left edge is raw x 0. */
const panelUv = (plan: BagPatternPlan, rawX: number, rawY: number) => [rawX / plan.boundingCutWidth, 1 - rawY / plan.cutHeight] as const;

/** Raw x of a spot on the top or bottom, `x` inches along the bag from its middle. */
const spanX = (model: BagModel, plan: BagPatternPlan, face: Face, x: number) =>
  plan.seamAllowance - (model.boxy ? 0 : Math.min(0, plan.leftTopInset)) + plan.cornerCut + model.width / 2 + (face === "front" ? x : -x);

/** A boxy panel starts at the zipper and folds down over the side, so the roof is the same cloth. */
export const roofUv = (model: BagModel, plan: BagPatternPlan, face: Face, x: number, z: number) =>
  panelUv(plan, spanX(model, plan, face, x), plan.seamAllowance + Math.abs(z));

/** Half of the underside: the rest of the same panel, down to the bottom seam. */
export function bottomGeometry(model: BagModel, plan: BagPatternPlan, face: Face) {
  const start = face === "front" ? 0 : .5, steps = 80;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const add = (x: number, z: number) => {
    positions.push(x, .015, z);
    uvs.push(...panelUv(plan, spanX(model, plan, face, x), plan.cutHeight - plan.seamAllowance - Math.abs(z)));
  };
  add(0, 0);
  for (let i = 0; i <= steps; i++) {
    const p = bodyPoint(model, start + i / steps / 2, 0);
    add(p.x, p.z);
    if (i < steps) indices.push(0, i + 2, i + 1);
  }
  return built(positions, uvs, indices);
}

function built(positions: number[], uvs: number[], indices: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * With the zipper halfway down, each end is the top folded down to meet the bottom folded up, at a seam
 * across the middle. Its patches turn with the cloth, so the ends are mapped apart from the side.
 */
function halfwaySurface(model: BagModel, plan: BagPatternPlan, face: Face, lining: boolean) {
  const rows = 32, endColumns = 16, sideColumns = 64, columns = endColumns * 2 + sideColumns;
  const { width, depth, height } = model, s = plan.seamAllowance;
  const r = Math.min(.32, depth * .095, width / 2.1, depth / 2.1), arc = Math.PI * r / 2;
  const endShare = (depth / 2 - r + arc / 2) / (2 * (width + depth - 4 * r) + 4 * arc);
  const start = face === "front" ? 0 : .5;
  const across = Array.from({ length: columns + 1 }, (_, i) =>
    i <= endColumns ? endShare * i / endColumns
    : i <= endColumns + sideColumns ? endShare + (.5 - 2 * endShare) * (i - endColumns) / sideColumns
    : .5 - endShare * (columns - i) / endColumns);
  // One smooth surface first, so cutting it into pieces leaves no creases in the light.
  const points: number[] = [], faces: number[] = [];
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
    const p = bodyPoint(model, start + across[x], y / rows, lining);
    points.push(p.x, p.y, p.z);
    if (x < columns && y < rows) { const a = y * (columns + 1) + x; faces.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1); }
  }
  const whole = built(points, points.map(() => 0).slice(0, points.length / 3 * 2), faces);
  const normal = whole.getAttribute("normal");
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const piece = (x0: number, x1: number, y0: number, y1: number, raw: (x: number, v: number) => readonly [number, number]) => {
    const first = positions.length / 3, wide = x1 - x0 + 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * (columns + 1) + x;
      positions.push(points[k * 3], points[k * 3 + 1], points[k * 3 + 2]);
      normals.push(normal.getX(k), normal.getY(k), normal.getZ(k));
      uvs.push(...panelUv(plan, ...raw(x, y / rows)));
      if (x < x1 && y < y1) { const a = first + (y - y0) * wide + x - x0; indices.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide); }
    }
  };
  for (const right of [false, true]) for (const upper of [false, true]) {
    const x0 = right ? columns - endColumns : 0, x1 = right ? columns : endColumns;
    piece(x0, x1, upper ? rows / 2 : 0, upper ? rows : rows / 2, (x, v) => {
      const out = s + Math.abs(v - .5) * height, down = s + (right ? columns - x : x) / endColumns * depth / 2;
      return [right ? plan.cutWidth - out : out, upper ? down : plan.cutHeight - down];
    });
  }
  piece(endColumns, columns - endColumns, 0, rows, (x, v) =>
    [s + plan.cornerCut + (x - endColumns) / sideColumns * width, plan.cutHeight - s - depth / 2 - v * height]);
  whole.dispose();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function surfaceGeometry(model: BagModel, plan: BagPatternPlan, face: Face, lining = false) {
  if (model.boxy && plan.boxyZipper === "halfway") return halfwaySurface(model, plan, face, lining);
  const columns = 96, rows = 32;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const start = face === "front" ? 0 : .5;
  // A boxy panel folds half the depth onto the top and half onto the bottom, however its corners are made.
  const topRaw = model.boxy ? plan.finishedDepth / 2 + plan.seamAllowance : plan.topTakeUp;
  const bottomRaw = plan.cutHeight - (model.boxy ? plan.finishedDepth / 2 : plan.cornerCut) - plan.seamAllowance;
  for (let y = 0; y <= rows; y++) {
    const v = y / rows;
    for (let x = 0; x <= columns; x++) {
      const t = x / columns;
      const p = bodyPoint(model, start + t / 2, v, lining);
      positions.push(p.x, p.y, p.z);
      // Map the assembled face back to its raw panel, including hidden seam margins.
      const left = model.boxy ? plan.seamAllowance : plan.seamAllowance + plan.leftTopInset * v - Math.min(0, plan.leftTopInset);
      const right = model.boxy ? plan.cutWidth - plan.seamAllowance : plan.cutWidth - plan.seamAllowance - plan.rightTopInset * v - Math.min(0, plan.leftTopInset);
      uvs.push((left + t * (right-left)) / plan.boundingCutWidth, 1 - (bottomRaw + (topRaw-bottomRaw)*v) / plan.cutHeight);
      if (x < columns && y < rows) {
        const a = y * (columns+1) + x;
        indices.push(a, a+1, a+columns+1, a+1, a+columns+2, a+columns+1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Zipper tape that folds over the top edge and runs down the middle of one end. */
export function zipperDropGeometry(model: BagModel, side: 1 | -1, until = .5) {
  const u = side === 1 ? .5 : 0, steps = 24, half = .14;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const p = bodyPoint(model, u, 1 - (1 - until) * i / steps);
    return new Vector3(p.x + side * .035, p.y, 0);
  });
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  path.forEach((p, i) => {
    positions.push(p.x, p.y, -half, p.x, p.y, half);
    uvs.push(0, i / steps, 1, i / steps);
    if (i < steps) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, path };
}

export function floorGeometry(model: BagModel, lining = false) {
  const positions = [0, lining ? .07 : .015, 0], uvs = [.5,.5], indices: number[] = [];
  for (let i = 0; i <= 160; i++) {
    const p = bodyPoint(model, i/160, 0, lining);
    positions.push(p.x, lining ? .07 : .015, p.z);
    uvs.push(p.x/model.width+.5, p.z/model.depth+.5);
    if (i < 160) indices.push(0, lining ? i+1 : i+2, lining ? i+2 : i+1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Padded strap along the same elliptical centerline as the handle cutting calculator. */
export function handleGeometry(model: BagModel, options: BagOutcomeOptions, side: 1 | -1) {
  const width = Math.max(.1, options.handleWidth);
  const thick = Math.min(.16, width * .12);
  const spacing = Math.max(width, model.topWidth - 2 * options.handleInset);
  const drop = Math.max(.1, options.handleDrop) + width / 2;
  const attachment = Math.min(model.height-.1, Math.max(.1, options.handleAttachmentDepth));
  const face = model.topDepth/2 + .02 + thick;
  // Straps lean away from the mouth as they rise, the way real ones fall open.
  const lean = Math.min(2.2, drop * .16);
  const centers: Vector3[] = [];
  for (let i=0;i<=12;i++) centers.push(new Vector3(-spacing/2, model.height-attachment+attachment*i/12, side*face));
  for (let i=1;i<=96;i++) {
    const a = Math.PI - i/96*Math.PI;
    centers.push(new Vector3(Math.cos(a)*spacing/2, model.height+Math.sin(a)*drop, side*(face + Math.sin(a)**2*lean)));
  }
  for (let i=1;i<=12;i++) centers.push(new Vector3(spacing/2, model.height-attachment*i/12, side*face));
  // Rounded-edge cross section: [across the strap, through its thickness].
  const profile: [number, number][] = [[-.5,0],[-.47,.8],[-.4,1],[0,1.12],[.4,1],[.47,.8],[.5,0],[.47,-.8],[.4,-1],[0,-1],[-.4,-1],[-.47,-.8],[-.5,0]];
  const ring = profile.length;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  centers.forEach((center, i) => {
    const tangent = centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(0,i-1)]).normalize();
    const across = new Vector3(tangent.y,-tangent.x,0).normalize();
    const out = new Vector3().crossVectors(tangent, across).normalize().multiplyScalar(-side);
    if (out.z * side < 0) out.negate();
    profile.forEach(([u, t]) => {
      const p = center.clone().addScaledVector(across, u*width).addScaledVector(out, t*thick);
      positions.push(p.x+model.shift,p.y,p.z);
      uvs.push(u+.5,i/(centers.length-1));
    });
    if (i<centers.length-1) for (let k=0;k<ring-1;k++) {
      const a=i*ring+k;
      indices.push(a,a+1,a+ring,a+1,a+ring+1,a+ring);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Two stitch lines near the strap's edges, on the outward face. */
export function handleStitchLines(geometry: BufferGeometry) {
  const attr = geometry.getAttribute("position"), ring = 13;
  return [2, 4].map(k => Array.from({length: attr.count/ring}, (_, i) => {
    const center = new Vector3(attr.getX(i*ring+9), attr.getY(i*ring+9), attr.getZ(i*ring+9));
    const p = new Vector3(attr.getX(i*ring+k), attr.getY(i*ring+k), attr.getZ(i*ring+k));
    return p.add(p.clone().sub(center).normalize().multiplyScalar(.006));
  }));
}

/** A patch pocket lying on the back lining, in finished inches. */
export function pocketGeometry(model: BagModel, width: number, height: number) {
  const perimeter = 2 * (model.width + model.depth);
  const half = Math.min(.24, width / perimeter / 2);
  const middle = .58 * model.height;
  const low = Math.max(.06, (middle - height/2) / model.height), high = Math.min(.94, (middle + height/2) / model.height);
  const columns = 24, rows = 12;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let y=0;y<=rows;y++) for (let x=0;x<=columns;x++) {
    const u = .75 + (x/columns*2-1)*half, v = low + (high-low)*y/rows;
    const p = bodyPoint(model, u, v, true);
    // The top edge gapes slightly, as an open pocket does.
    p.z += .07 + (y === rows ? .05 : 0) + .05 * Math.sin(Math.PI*x/columns) * (y/rows)**2;
    positions.push(p.x,p.y,p.z);
    uvs.push(x/columns,y/rows);
    if (x<columns&&y<rows) { const a=y*(columns+1)+x; indices.push(a,a+columns+1,a+1,a+1,a+columns+1,a+columns+2); }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const at = (x: number, y: number) => { const i=(y*(columns+1)+x)*3; return new Vector3(positions[i],positions[i+1],positions[i+2]+.02); };
  const edge = [...Array.from({length:rows+1},(_,i)=>at(1,rows-i)), ...Array.from({length:columns-1},(_,i)=>at(1+i,0)), ...Array.from({length:rows+1},(_,i)=>at(columns-1,i))];
  const center = Array.from({length:rows+1},(_,i)=>at(columns/2,i));
  const hem = Array.from({length:columns+1},(_,i)=>at(i,rows-1));
  return { geometry, edge, center, hem };
}
