"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clamp, snapMeasurement } from "@/lib/sewing/bag-pattern";
import type { BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import { boxyEndNotch } from "@/lib/sewing/boxy-bag";
import { patchIndex } from "@/lib/sewing/patch-colors";
import { panelOutline, pathFrom } from "@/lib/sewing/panel-outline";
import { activeDraft, type DerivedBag } from "./derive";
import { inches } from "./format";
import { cutLimits, setCut, setTaper } from "./sizing";
import styles from "./studio.module.css";

type Grip = "left" | "right" | "top" | "bottom" | "corner" | "taper-left" | "taper-right";
type Edit = (change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key?: string) => void;

/** Drawn in screen pixels, so labels stay readable and grips stay touchable at every size. */
function useSize() {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 900, height: 620 });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 40 && height > 40) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function moveGrip(start: BagStudioSnapshot, grip: Grip, dx: number, dy: number, snap: (value: number) => number): BagStudioSnapshot {
  const draft = activeDraft(start);
  const boxy = start.bodyRecipe === "four-corner-boxy";
  // Dragging works on the fabric, so the cut sizes lead from here on.
  const base: BagStudioSnapshot = { ...start, basis: "cut" };
  if (grip === "left") return setCut(base, "cutWidth", snap(draft.cutWidth - dx * 2));
  if (grip === "right") return setCut(base, "cutWidth", snap(draft.cutWidth + dx * 2));
  if (grip === "top") return setCut(base, "cutHeight", snap(draft.cutHeight - dy * 2));
  if (grip === "bottom") return setCut(base, "cutHeight", snap(draft.cutHeight + dy * 2));
  if (grip === "corner") return setCut(base, "cornerCut", snap(draft.cornerCut + (-dx - dy) / 2));
  if (boxy) return start;
  return setTaper(base, grip === "taper-left" ? "left" : "right", snap(grip === "taper-left" ? draft.leftTopInset + dx : draft.rightTopInset - dx));
}

export function PatternEditor({ snapshot, derived, onEdit }: { snapshot: BagStudioSnapshot; derived: DerivedBag; onEdit: Edit }) {
  const uid = useId().replace(/[^a-z0-9]/gi, "");
  const [svg, VIEW] = useSize();
  const drag = useRef<{ grip: Grip; pointer: number; x: number; y: number; start: BagStudioSnapshot; scale: number; ratio: number; id: string } | null>(null);
  const { plan, composition, handlePlan, hasHandles } = derived;
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const french = boxy && snapshot.boxyBoxingMethod === "pinch-french-seam";
  const fabrics = snapshot.fabrics ?? defaultFabrics;
  const shape = panelOutline(plan, snapshot.bodyRecipe, snapshot.boxyBoxingMethod ?? "pinch-french-seam");
  const width = Math.max(0.1, shape.maxX - shape.minX);
  const scale = Math.min(40, (VIEW.width - (VIEW.width < 560 ? 130 : 240)) / width, (VIEW.height - (VIEW.height < 420 ? 110 : 190)) / Math.max(0.1, plan.cutHeight));
  const x = (value: number) => VIEW.width / 2 - (VIEW.width < 560 ? 16 : 10) + (value - plan.cutWidth / 2) * scale;
  const y = (value: number) => VIEW.height / 2 - 4 + (value - plan.cutHeight / 2) * scale;
  const snap = (value: number) => (snapshot.snapStep ? snapMeasurement(value, snapshot.snapStep) : value);
  const limits = cutLimits(snapshot);
  const halfway = plan.boxyZipper === "halfway";
  const notch = boxyEndNotch(plan);
  // Beside an end notch there is no edge to hold in the middle.
  const sideGripY = halfway && !french ? y((notch.middle + notch.height / 2 + plan.cutHeight) / 2) : y(plan.cutHeight / 2);
  const gripAt = !halfway ? { x: plan.cutWidth - plan.cornerCut, y: plan.cutHeight - plan.cornerCut }
    : french ? { x: plan.cutWidth - plan.seamAllowance - plan.cornerCut, y: plan.cutHeight / 2 - plan.cornerCut }
    : { x: plan.cutWidth - plan.cornerCut, y: notch.middle - notch.height / 2 };

  function begin(grip: Grip, event: PointerEvent<SVGGElement>) {
    event.preventDefault();
    event.currentTarget.focus();
    const bounds = svg.current?.getBoundingClientRect();
    if (!bounds) return;
    svg.current?.setPointerCapture(event.pointerId);
    const ratio = Math.max(VIEW.width / bounds.width, VIEW.height / bounds.height);
    drag.current = { grip, pointer: event.pointerId, x: event.clientX, y: event.clientY, start: snapshot, scale, ratio, id: `drag-${grip}-${event.timeStamp}` };
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const dx = ((event.clientX - active.x) * active.ratio) / active.scale;
    const dy = ((event.clientY - active.y) * active.ratio) / active.scale;
    onEdit((now) => ({ ...moveGrip(active.start, active.grip, dx, dy, snap), previewYaw: now.previewYaw }), active.id);
  }
  function end(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  }
  function nudge(grip: Grip, event: KeyboardEvent) {
    const step = snapshot.snapStep || 0.125;
    const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const corner = grip === "corner";
    onEdit((now) => moveGrip(now, grip, (corner ? dx * 2 : grip.startsWith("taper") ? dx : dx / 2), corner ? dy * 2 : dy / 2, (value) => value), `nudge-${grip}`);
  }

  const gripProps = (grip: Grip, label: string, value: number, min: number, max: number) => ({
    tabIndex: 0, role: "slider", "aria-label": label, "aria-valuemin": min, "aria-valuemax": max, "aria-valuenow": value, "aria-valuetext": inches(value),
    onPointerDown: (event: PointerEvent<SVGGElement>) => begin(grip, event),
    onKeyDown: (event: KeyboardEvent<SVGGElement>) => nudge(grip, event),
    className: styles.grip, "data-grip": grip,
  });

  const pieced = composition.design.mode !== "solid" && composition.design.scope !== "back";
  const columns = [0, ...composition.columnSeams, composition.targetWidth];
  const rows = [0, ...composition.rowSeams, composition.contrastJoinY ?? plan.cutHeight];
  const top = y(0), bottom = y(plan.cutHeight), left = x(0), right = x(plan.cutWidth);
  const cut = plan.cornerCut;

  return (
    <svg
      ref={svg} className={styles.pattern} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="group"
      aria-label={`Flat panel, ${inches(plan.cutWidth)} by ${inches(plan.cutHeight)}. Drag an edge or a corner to change it.`}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    >
      <defs>
        <pattern id={`${uid}grid`} width={scale} height={scale} patternUnits="userSpaceOnUse" x={left} y={top}><path d={`M ${scale} 0 H 0 V ${scale}`} className={styles.patternGrid} /></pattern>
        <clipPath id={`${uid}clip`}><path d={pathFrom(shape.cut, x, y)} /></clipPath>
      </defs>
      <rect x={-VIEW.width} y={-VIEW.height} width={VIEW.width * 3} height={VIEW.height * 3} fill={`url(#${uid}grid)`} />

      {shape.corners.map((corner, index) => (
        <rect key={index} x={x(corner.x)} y={y(corner.y)} width={corner.w * scale} height={corner.h * scale} className={styles.patternGhost} />
      ))}
      <g clipPath={`url(#${uid}clip)`}>
        <path d={pathFrom(shape.cut, x, y)} fill={fabrics.outer.color} fillOpacity={pieced ? 1 : 0.16} />
        {pieced ? rows.slice(0, -1).flatMap((rowTop, row) => columns.slice(0, -1).map((colLeft, col) => (
          <rect key={`${row}-${col}`} x={x(shape.minX + colLeft)} y={y(rowTop)} width={(columns[col + 1] - colLeft) * scale} height={Math.max(0, rows[row + 1] - rowTop) * scale}
            fill={fabrics.patches[patchIndex(composition.design.mode, row + composition.hiddenRows, col + composition.hiddenColumns, fabrics.patches.length)]} stroke="#fbf8f2" strokeWidth="1.5" />
        ))) : null}
        {composition.contrastJoinY !== null ? (
          <rect x={x(shape.minX)} y={y(composition.contrastJoinY)} width={width * scale} height={(plan.cutHeight - composition.contrastJoinY) * scale} fill={fabrics.contrast.color} fillOpacity={pieced ? 1 : 0.45} />
        ) : null}
      </g>
      <path d={pathFrom(shape.cut, x, y)} className={styles.patternCut} />
      {shape.stitch.map((points, index) => <path key={index} d={pathFrom(points, x, y, false)} className={styles.patternStitch} />)}

      {shape.pinches.map((pinch, index) => (
        <g key={index} className={styles.patternPinch}>
          <rect x={x(pinch.x)} y={y(pinch.y)} width={pinch.w * scale} height={pinch.h * scale} />
          <path d={`M ${x(pinch.x)} ${y(plan.cutHeight / 2)} h ${pinch.w * scale}`} />
        </g>
      ))}

      {hasHandles ? (
        <g className={styles.patternStrap} clipPath={`url(#${uid}clip)`}>
          {[handlePlan.rawLeftCenter, handlePlan.rawRightCenter].map((center, index) => {
            const w = handlePlan.handleWidth, h = handlePlan.handleAttachmentDepth;
            const x1 = x(center - w / 2), x2 = x(center + w / 2), y1 = y(handlePlan.rawRimY), y2 = y(handlePlan.rawRimY + h);
            const box = Math.min((x2 - x1), y2 - y1);
            return <path key={index} d={`M ${x1} ${y1} V ${y2} H ${x2} V ${y1} M ${x1} ${y2} L ${x2} ${y2 - box} M ${x2} ${y2} L ${x1} ${y2 - box} M ${x1} ${y2 - box} H ${x2}`} />;
          })}
        </g>
      ) : null}

      <g className={styles.patternDim}>
        <path d={`M ${left} ${top - 22} H ${right} M ${left} ${top - 27} v 10 M ${right} ${top - 27} v 10`} />
        <path d={`M ${right + 24} ${top} V ${bottom} M ${right + 19} ${top} h 10 M ${right + 19} ${bottom} h 10`} />
        <text x={(left + right) / 2} y={top - 31}>{inches(plan.cutWidth)}</text>
        <text x={right + 35} y={(top + bottom) / 2} textAnchor="start" dominantBaseline="middle" style={{ textAnchor: "start" }}>{inches(plan.cutHeight)}</text>
        {halfway
          ? <text x={x(cut + (french ? plan.seamAllowance : 0)) + 10} y={(top + bottom) / 2} dominantBaseline="middle" style={{ textAnchor: "start" }}>{french ? `${inches(cut * 2)} pinch` : `${inches(notch.depth)} × ${inches(notch.height)} notch`}</text>
          : <text x={x(cut / 2)} y={bottom + 20}>{inches(cut)} square</text>}
        {VIEW.width < 560 ? null : <text x={(left + right) / 2} y={bottom + (VIEW.height < 420 || halfway ? 24 : 46)} className={styles.patternNote}>
          {boxy ? "Cut 2 outer and 2 lining" : composition.design.mode === "solid" && !composition.design.contrastEnabled ? "Cut 2 outer and 2 lining" : "Piece and trim 2 outer, cut 2 lining"}
        </text>}
        {hasHandles ? [handlePlan.rawLeftCenter, handlePlan.rawRightCenter].map((center, index) => (
          <text key={index} x={x(center)} y={y(handlePlan.rawAttachmentEndY) + 20} className={styles.patternNote}>{inches(center)}{VIEW.width < 560 ? "" : index ? "" : " from left"}</text>
        )) : null}
        {boxy ? <text x={(left + right) / 2} y={top + Math.max(26, plan.seamAllowance * scale + 18)} className={styles.patternNote}>zipper edge</text> : null}
      </g>

      <g {...gripProps("left", "Cut width, left edge", plan.cutWidth, ...limits.cutWidth)} transform={`translate(${x(boxy ? 0 : plan.leftTopInset / 2)} ${sideGripY})`}><rect x="-22" y="-26" width="44" height="52" /><rect x="-5" y="-17" width="10" height="34" rx="5" /></g>
      <g {...gripProps("right", "Cut width, right edge", plan.cutWidth, ...limits.cutWidth)} transform={`translate(${x(boxy ? plan.cutWidth : plan.cutWidth - plan.rightTopInset / 2)} ${sideGripY})`}><rect x="-22" y="-26" width="44" height="52" /><rect x="-5" y="-17" width="10" height="34" rx="5" /></g>
      <g {...gripProps("top", "Cut height, top edge", plan.cutHeight, ...limits.cutHeight)} transform={`translate(${(left + right) / 2} ${top})`}><rect x="-26" y="-22" width="52" height="44" /><rect x="-17" y="-5" width="34" height="10" rx="5" /></g>
      <g {...gripProps("bottom", "Cut height, bottom edge", plan.cutHeight, ...limits.cutHeight)} transform={`translate(${(left + right) / 2} ${bottom})`}><rect x="-26" y="-22" width="52" height="44" /><rect x="-17" y="-5" width="34" height="10" rx="5" /></g>
      <g {...gripProps("corner", french ? "Corner pinch depth" : halfway ? "Corner notch" : "Corner square", cut, ...limits.cornerCut)} transform={`translate(${x(gripAt.x)} ${y(gripAt.y)})`}><rect x="-22" y="-22" width="44" height="44" /><circle r="9" /></g>
      {boxy ? null : (
        <>
          <g {...gripProps("taper-left", "Taper, top left", plan.leftTopInset, -3, clamp(plan.cutWidth / 3, 0, 20))} transform={`translate(${x(plan.leftTopInset)} ${top})`}><rect x="-22" y="-22" width="44" height="44" /><path d="M0 -11 L11 0 L0 11 L-11 0 Z" /></g>
          <g {...gripProps("taper-right", "Taper, top right", plan.rightTopInset, -3, clamp(plan.cutWidth / 3, 0, 20))} transform={`translate(${x(plan.cutWidth - plan.rightTopInset)} ${top})`}><rect x="-22" y="-22" width="44" height="44" /><path d="M0 -11 L11 0 L0 11 L-11 0 Z" /></g>
        </>
      )}
    </svg>
  );
}
