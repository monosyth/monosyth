"use client";

import { useId, type ReactNode } from "react";
import { calculatePocketPlan } from "@/lib/sewing/bag-pattern";
import type { BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import type { BagFabrics } from "@/lib/sewing/fabric-look";
import { boxyEndNotch } from "@/lib/sewing/boxy-bag";
import { patchIndex } from "@/lib/sewing/patch-colors";
import { panelOutline, pathFrom } from "@/lib/sewing/panel-outline";
import type { SewStepKind } from "@/lib/sewing/sewing-guide";
import { groupColor } from "./cut-view";
import type { DerivedBag } from "./derive";
import { inches } from "./format";
import styles from "./studio.module.css";

const W = 560, H = 340;

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const apart = (a: string, b: string) => rgb(a).reduce((sum, value, index) => sum + Math.abs(value - rgb(b)[index]), 0);

/** Outer and lining must be told apart at a glance, so a matching print falls back to its other color. */
function liningColor(fabrics: BagFabrics, outer: string) {
  const first = groupColor("lining", fabrics), options = [first, fabrics.lining.color, fabrics.lining.accent];
  return options.find((color) => apart(color, outer) > 130) ?? "#e9dcc0";
}

/** Simple, proportioned drawings of each operation. Solid cloth is the right side, hatching the wrong side, dashes are stitches. */
export function StepDiagram({ kind, snapshot, derived, fabrics }: { kind: SewStepKind; snapshot: BagStudioSnapshot; derived: DerivedBag; fabrics: BagFabrics }) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const { plan, composition, handlePlan } = derived;
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const boxing = snapshot.boxyBoxingMethod ?? "pinch-french-seam";
  const halfway = boxy && plan.boxyZipper === "halfway";
  const outer = groupColor("outer", fabrics), lining = liningColor(fabrics, outer);
  const shape = panelOutline(plan, snapshot.bodyRecipe, boxing);
  const rectangle = [{ x: shape.minX, y: 0 }, { x: shape.maxX, y: 0 }, { x: shape.maxX, y: plan.cutHeight }, { x: shape.minX, y: plan.cutHeight }];
  const place = (cx: number, cy: number, maxW: number, maxH: number) => {
    const width = Math.max(0.1, shape.maxX - shape.minX), height = Math.max(0.1, plan.cutHeight);
    const scale = Math.min(maxW / width, maxH / height);
    return { scale, x: (value: number) => cx + (value - shape.minX - width / 2) * scale, y: (value: number) => cy + (value - height / 2) * scale };
  };
  const cloth = (fill: string, wrong = false) => ({ fill: wrong ? `url(#${uid}${fill === lining ? "l" : "o"})` : fill, stroke: "#1e1b16", strokeWidth: 1.6, strokeLinejoin: "round" as const });
  const stitch = { fill: "none", stroke: "#c2410c", strokeWidth: 2.6, strokeDasharray: "8 6", strokeLinecap: "round" as const };
  const note = (x: number, y: number, text: string, anchor: "start" | "middle" | "end" = "middle") => <text x={x} y={y} textAnchor={anchor} className={styles.diagramNote}>{text}</text>;
  const arrow = (d: string) => <path d={d} fill="none" stroke="#1f6e6c" strokeWidth="2.4" strokeLinecap="round" markerEnd={`url(#${uid}arrow)`} />;
  const zipper = (x1: number, y1: number, x2: number, y2: number, pull = true) => (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#4a4338" strokeWidth="13" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#d9b36c" strokeWidth="5" strokeDasharray="3 2.5" />
      {pull ? <rect x={x1 + (x2 - x1) * 0.2 - 7} y={y1 + (y2 - y1) * 0.2 - 8} width="16" height="16" rx="4" fill="#d9b36c" stroke="#4a4338" /> : null}
    </g>
  );
  const strapColor = snapshot.closureOptions.handleMaterial === "webbing" ? fabrics.straps : outer;
  const cutShape = boxy && boxing === "pinch-french-seam" ? rectangle : shape.cut;

  const drawings: Record<SewStepKind, () => ReactNode> = {
    cut: () => {
      const p = place(W * 0.26, 155, 235, 230), q = place(W * 0.74, 155, 235, 230);
      return <><path d={pathFrom(rectangle, p.x, p.y)} {...cloth(outer)} /><path d={pathFrom(rectangle, q.x, q.y)} {...cloth(lining)} />{note(W * 0.26, 310, "2 outer")}{note(W * 0.74, 310, "2 lining")}</>;
    },
    interface: () => {
      const p = place(W / 2, 165, 330, 220);
      const inset = snapshot.structureFeel === "fleece-padded" || snapshot.structureFeel === "foam-standing" ? 0.5 : 0;
      return <><path d={pathFrom(rectangle, p.x, p.y)} {...cloth(outer, true)} /><rect x={p.x(shape.minX + inset)} y={p.y(inset)} width={(shape.maxX - shape.minX - inset * 2) * p.scale} height={(plan.cutHeight - inset * 2) * p.scale} fill="#f4efe4" fillOpacity=".92" stroke="#8a8172" strokeDasharray="3 4" />{note(W / 2, 170, inset ? "½″ in from every edge" : "wrong side of the outer")}</>;
    },
    piece: () => {
      const p = place(W / 2, 170, 340, 240);
      const solid = composition.design.mode === "solid";
      const cols = [0, ...composition.columnSeams, composition.targetWidth], rows = [0, ...composition.rowSeams, composition.contrastJoinY ?? plan.cutHeight];
      return <><path d={pathFrom(rectangle, p.x, p.y)} {...cloth(outer)} />
        {solid ? null : rows.slice(0, -1).flatMap((top, row) => cols.slice(0, -1).map((left, col) => <rect key={`${row}-${col}`} x={p.x(shape.minX + left)} y={p.y(top)} width={(cols[col + 1] - left) * p.scale} height={(rows[row + 1] - top) * p.scale} fill={fabrics.patches[patchIndex(composition.design.mode, row + composition.hiddenRows, col + composition.hiddenColumns, fabrics.patches.length)]} stroke="#1e1b16" strokeWidth=".8" />))}
        {composition.contrastJoinY !== null ? <><rect x={p.x(shape.minX)} y={p.y(composition.contrastJoinY)} width={composition.targetWidth * p.scale} height={(plan.cutHeight - composition.contrastJoinY) * p.scale} fill={fabrics.contrast.color} stroke="#1e1b16" /><path d={`M ${p.x(shape.minX)} ${p.y(composition.contrastJoinY) + 5} H ${p.x(shape.maxX)}`} {...stitch} /></> : null}</>;
    },
    "corners-cut": () => {
      const p = place(W / 2, 165, 360, 230);
      return <>{shape.corners.map((corner, index) => <rect key={index} x={p.x(corner.x)} y={p.y(corner.y)} width={corner.w * p.scale} height={corner.h * p.scale} fill="none" stroke="#c2410c" strokeWidth="2" strokeDasharray="5 5" />)}<path d={pathFrom(shape.cut, p.x, p.y)} {...cloth(outer)} />{halfway ? note(W / 2, 312, `${inches(boxyEndNotch(plan).depth)} deep, ${inches(boxyEndNotch(plan).height)} tall, centered`) : note(p.x(0) + (plan.cornerCut * p.scale) / 2, p.y(plan.cutHeight) + 28, `${inches(plan.cornerCut)} square`)}</>;
    },
    pocket: () => {
      const p = place(W / 2, 165, 360, 250);
      const pocket = calculatePocketPlan(plan, snapshot.pocketStyle ?? "none");
      const w = pocket.finishedWidth * p.scale, h = pocket.finishedHeight * p.scale;
      const x = (p.x(shape.minX) + p.x(shape.maxX)) / 2 - w / 2, y = p.y(plan.cutHeight * 0.43) - h / 2;
      return <><path d={pathFrom(cutShape, p.x, p.y)} {...cloth(lining)} /><rect x={x} y={y} width={w} height={h} fill={lining} stroke="#1e1b16" strokeWidth="1.6" /><path d={`M ${x + 5} ${y} V ${y + h - 5} H ${x + w - 5} V ${y}`} {...stitch} />{snapshot.pocketStyle === "divided-slip" ? <path d={`M ${x + w / 2} ${y} V ${y + h - 5}`} {...stitch} /> : null}</>;
    },
    handles: () => {
      if (boxy) {
        return <><rect x="150" y="70" width="60" height="200" {...cloth(outer, true)} /><rect x="250" y="70" width="32" height="200" {...cloth(outer)} /><path d="M258 72 V268 M274 72 V268" {...stitch} strokeWidth="1.8" /><path d="M430 110 C320 110 320 230 430 230" fill="none" stroke={outer} strokeWidth="30" /><path d="M430 95 V245" stroke="#1e1b16" strokeWidth="1.6" /><path d="M420 92 V132 M420 208 V248" {...stitch} />{arrow("M 216 170 H 240")}{note(180, 300, "fold in fourths")}{note(390, 300, "loop and baste")}</>;
      }
      const p = place(W / 2, 205, 340, 220);
      const y0 = p.y(handlePlan.rawRimY), y1 = p.y(handlePlan.rawAttachmentEndY), w = handlePlan.handleWidth * p.scale;
      const a = p.x(handlePlan.rawLeftCenter), b = p.x(handlePlan.rawRightCenter);
        return <><path d={pathFrom(cutShape, p.x, p.y)} {...cloth(outer)} /><path d={`M ${a} ${y1} V ${y0} C ${a} ${y0 - 110} ${b} ${y0 - 110} ${b} ${y0} V ${y1}`} fill="none" stroke="#1e1b16" strokeWidth={w + 3} /><path d={`M ${a} ${y1} V ${y0} C ${a} ${y0 - 110} ${b} ${y0 - 110} ${b} ${y0} V ${y1}`} fill="none" stroke={strapColor} strokeWidth={w} />
        {[a, b].map((c) => { const size = Math.min(w, y1 - y0); return <path key={c} d={`M ${c - w / 2 + 3} ${y1 - 3} V ${y1 - size} H ${c + w / 2 - 3} V ${y1 - 3} Z L ${c + w / 2 - 3} ${y1 - size} M ${c - w / 2 + 3} ${y1 - size} L ${c + w / 2 - 3} ${y1 - 3}`} {...stitch} strokeWidth="1.8" strokeDasharray="4 3" />; })}
        <path d={`M ${p.x(shape.minX) - 8} ${y0} H ${p.x(shape.maxX) + 8}`} stroke="#1f6e6c" strokeDasharray="4 4" />{note(p.x(shape.maxX) + 14, y0 + 5, "rim", "start")}</>;
    },
    "zipper-sandwich": () => <><path d="M110 250 L150 110 H410 L450 250 Z" {...cloth(outer)} /><g transform="translate(0 -6)">{zipper(138, 110, 422, 110)}</g><path d="M150 96 H410 L428 40 H132 Z" {...cloth(lining, true)} /><path d="M150 100 H410" {...stitch} />{note(280, 212, "outer, right side up")}{note(280, 72, "lining, right side down")}{note(280, 152, "zipper, face down")}</>,
    "zipper-tabs": () => <>{zipper(90, 170, 470, 170)}{[[70, 120], [440, 120]].map(([x, y]) => <g key={x}><rect x={x} y={y} width="54" height="100" rx="2" {...cloth(outer)} /></g>)}<path d="M116 126 V214 M448 126 V214" {...stitch} />{note(280, 260, "tabs fold over both ends")}</>,
    "side-zipper": () => {
      const right = snapshot.closureOptions.sideZipperSide === "right";
      const x = right ? 410 : 150;
      return <><path d="M150 60 H410 V290 H150 Z" {...cloth(outer, true)} />{zipper(x, 90, x, 235)}<path d={`M ${x} 62 V 84 M ${x} 242 V 288`} {...stitch} />{note(280, 180, "right sides together")}</>;
    },
    gusset: () => <><rect x="90" y="90" width="380" height="66" {...cloth(outer)} /><rect x="90" y="184" width="380" height="66" {...cloth(outer)} />{zipper(76, 170, 484, 170)}<path d="M92 148 H468 M92 192 H468" {...stitch} />{note(280, 290, "trim to fit the rim")}</>,
    "recessed-panel": () => {
      const boxed = snapshot.closureOptions.recessEndStyle === "boxed";
      return <><path d={boxed ? "M80 70 H480 V130 H440 V158 H120 V130 H80 Z" : "M100 78 H460 V158 H100 Z"} {...cloth(outer)} /><path d={boxed ? "M80 270 H480 V210 H440 V182 H120 V210 H80 Z" : "M100 262 H460 V182 H100 Z"} {...cloth(outer)} />{zipper(70, 170, 490, 170)}<path d={boxed ? "M122 150 H438 M122 190 H438" : "M102 150 H458 M102 190 H458"} {...stitch} />{boxed ? note(280, 305, "notches meet the zipper ends") : note(280, 305, "ends finish short of the side seams")}</>;
    },
    "side-bottom-seams": () => {
      if (halfway) return <><path d="M110 80 H450 V260 H110 Z" {...cloth(outer, true)} /><path d="M112 246 H448" {...stitch} />{zipper(110, 80, 450, 80)}{note(280, 170, "right sides together")}</>;
      const p = place(W / 2, 168, 360, 250);
      const s = plan.seamAllowance * p.scale, c = plan.cornerCut;
      return <><path d={pathFrom(shape.cut, p.x, p.y)} {...cloth(outer, true)} /><path d={`M ${p.x(c)} ${p.y(plan.cutHeight) - s} H ${p.x(plan.cutWidth - c)}`} {...stitch} /><path d={boxy ? `M ${p.x(0) + s} ${p.y(c)} V ${p.y(plan.cutHeight - c)} M ${p.x(plan.cutWidth) - s} ${p.y(c)} V ${p.y(plan.cutHeight - c)}` : `M ${p.x(plan.leftTopInset) + s} ${p.y(0)} L ${p.x(0) + s} ${p.y(plan.cutHeight - c)} M ${p.x(plan.cutWidth - plan.rightTopInset) - s} ${p.y(0)} L ${p.x(plan.cutWidth) - s} ${p.y(plan.cutHeight - c)}`} {...stitch} />{note(W / 2, 160, "right sides together")}</>;
    },
    "lining-gap": () => {
      const p = place(W / 2, 160, 360, 240);
      const s = plan.seamAllowance * p.scale, c = halfway ? 0 : plan.cornerCut;
      const y = p.y(plan.cutHeight) - s, mid = (p.x(0) + p.x(plan.cutWidth)) / 2, gap = Math.min(70, p.scale * 2.2);
      return <><path d={pathFrom(cutShape, p.x, p.y)} {...cloth(lining, true)} /><path d={`M ${p.x(c)} ${y} H ${mid - gap} M ${mid + gap} ${y} H ${p.x(plan.cutWidth - c)}`} {...stitch} />{note(mid, p.y(plan.cutHeight) + 26, "leave open to turn")}</>;
    },
    "box-corners": () => <><path d="M80 90 H210 V190 L150 250 H80" {...cloth(outer, true)} /><path d="M210 190 L150 250" stroke="#c2410c" strokeWidth="2" strokeDasharray="5 5" />{arrow("M 236 180 H 292")}<path d="M330 70 L470 110 V250 L330 290 Z" {...cloth(outer, true)} /><path d="M456 112 V248" {...stitch} /><path d="M330 180 H470" stroke="#1e1b16" strokeWidth="1.4" />{note(145, 290, "open the corner")}{note(400, 318, "match seams, sew flat")}</>,
    "boxy-ends": () => halfway
      ? <><rect x="90" y="80" width="380" height="180" {...cloth(outer, true)} />{zipper(90, 170, 470, 170)}<path d="M102 82 V258 M458 82 V258" {...stitch} />{note(280, 130, "bottom seam sits under the zipper")}{note(280, 300, "sew both ends through every layer")}</>
      : <><path d="M150 80 H410 V260 H150 Z" {...cloth(outer, true)} />{zipper(280, 60, 280, 280, false)}<path d="M152 160 H408" {...stitch} />{note(280, 312, "side seam centered on the zipper")}</>,
    "pinch-corners": () => <><path d="M120 280 L280 50 L440 280 Z" {...cloth(outer)} /><path d="M280 50 V280" stroke="#1e1b16" strokeDasharray="3 4" /><path d="M190 180 H370" {...stitch} /><path d="M190 200 H370 M190 194 v12 M370 194 v12" stroke="#1f6e6c" strokeWidth="1.6" />{note(280, 222, inches(Math.max(0, plan.cornerCut * 2 - plan.seamAllowance * 2)))}{note(336, 92, "seam down the middle", "start")}</>,
    "french-corners": () => <><path d="M120 280 L206 156 H354 L440 280 Z" {...cloth(lining)} /><path d="M196 190 H364" {...stitch} /><path d="M206 156 H354" stroke="#1e1b16" strokeWidth="3" />{note(280, 140, "fold, raw edge sealed inside")}{note(280, 216, `${inches(plan.seamAllowance)} from the fold`)}</>,
    "join-rim": () => {
      // A zipper panel goes in between, with the outer inside out and the lining tucked down inside it.
      const panel = snapshot.closure === "zipper-gusset" || snapshot.closure === "recessed-zipper";
      return panel ? (
        <><path d="M120 76 H440 V304 H120 Z" {...cloth(outer, true)} /><path d="M176 76 H384 V262 H176 Z" {...cloth(lining)} /><ellipse cx="280" cy="76" rx="160" ry="30" {...cloth(outer)} /><ellipse cx="280" cy="76" rx="132" ry="23" fill={outer} stroke="#1e1b16" strokeWidth="1.6" />{zipper(160, 76, 400, 76)}<ellipse cx="280" cy="82" rx="104" ry="13" fill={lining} stroke="#1e1b16" strokeWidth="1.6" /><path d="M122 92 C180 124 380 124 438 92" {...stitch} />{note(280, 178, "lining, right side out")}{note(280, 288, "outer, inside out")}{note(280, 28, "zipper panel in between")}</>
      ) : (
        <><path d="M130 70 H430 V300 H130 Z" {...cloth(lining, true)} /><path d="M166 70 H394 V270 H166 Z" {...cloth(outer)} /><ellipse cx="280" cy="70" rx="150" ry="24" {...cloth(lining, true)} /><ellipse cx="280" cy="70" rx="116" ry="16" fill={outer} stroke="#1e1b16" strokeWidth="1.6" /><path d="M132 88 C180 112 380 112 428 88" {...stitch} />{note(280, 180, "outer, right side out")}{note(280, 290, "lining, inside out")}</>
      );
    },
    turn: () => <><path d="M60 110 H210 V270 H60 Z" {...cloth(lining, true)} /><ellipse cx="135" cy="262" rx="34" ry="11" fill={outer} stroke="#1e1b16" />{arrow("M 230 190 C 270 150 290 150 330 180")}<path d="M360 110 H500 V270 H360 Z" {...cloth(outer)} />{note(135, 305, "pull through the gap")}{note(430, 305, "right side out")}</>,
    finish: () => boxy
      ? <><path d="M130 140 L190 90 H450 V220 L390 270 H130 Z" {...cloth(outer)} /><path d="M130 140 H390 V270 M390 140 L450 90" fill="none" stroke="#1e1b16" strokeWidth="1.6" />{zipper(160, 115, 420, 115)}{halfway ? zipper(420, 115, 420, 180, false) : null}</>
      : snapshot.closure === "top-zipper"
        ? <><path d="M120 110 H440 L398 300 H162 Z" {...cloth(outer)} />{zipper(116, 108, 444, 108)}</>
        : (
          <>
            {derived.hasHandles ? <path d="M228 120 V92 C228 28 352 28 352 92 V120" fill="none" stroke={strapColor} strokeWidth="14" /> : null}
            <path d="M150 124 L188 92 H432 L410 124 Z" {...cloth(snapshot.closure === "zipper-gusset" || snapshot.closure === "recessed-zipper" ? outer : lining)} />
            <path d="M410 124 L432 92 L418 276 L396 304 Z" {...cloth(outer)} />
            <path d="M150 124 H410 L396 304 H164 Z" {...cloth(outer)} />
            <path d="M152 136 H408" {...stitch} />
            {composition.contrastJoinY !== null ? <path d="M158 236 H402 L396 304 H164 Z" fill={fabrics.contrast.color} stroke="#1e1b16" strokeWidth="1.4" /> : null}
            {snapshot.closure === "zipper-gusset" ? zipper(172, 108, 420, 108) : null}
            {snapshot.closure === "recessed-zipper" ? zipper(196, 111, 400, 111) : null}
            {snapshot.closure === "side-zipper" ? zipper(snapshot.closureOptions.sideZipperSide === "right" ? 419 : 153, 140, snapshot.closureOptions.sideZipperSide === "right" ? 411 : 160, 244) : null}
            {derived.hasHandles ? <path d="M228 110 V176 M352 110 V176" fill="none" stroke={strapColor} strokeWidth="14" /> : null}
          </>
        ),
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={styles.diagram} aria-hidden="true">
      <defs>
        {([["o", outer], ["l", lining]] as const).map(([id, color]) => (
          <pattern key={id} id={`${uid}${id}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#faf6ee" /><rect width="9" height="9" fill={color} fillOpacity=".2" /><line x1="0" y1="0" x2="0" y2="9" stroke={color} strokeOpacity=".45" strokeWidth="2" /></pattern>
        ))}
        <marker id={`${uid}arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="#1f6e6c" /></marker>
      </defs>
      {drawings[kind]()}
    </svg>
  );
}
