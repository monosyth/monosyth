"use client";

import type { ReactNode } from "react";
import { calculatePocketPlan, type BagBodyRecipe, type BagClosure } from "@/lib/sewing/bag-pattern";
import { calculateFrenchCornerPlan } from "@/lib/sewing/corner-construction";
import { boxyEndNotch } from "@/lib/sewing/boxy-bag";
import { calculateRecessedZipperKit } from "@/lib/sewing/recessed-zipper";
import { boxyZipperOf, type BagStudioSnapshot, type BagStudioSnapStep } from "@/lib/sewing/bag-studio-storage";
import { whatFits } from "@/lib/sewing/what-fits";
import { bodyChoices, boxyBoxingChoices, boxyHandleChoices, boxyZipperChoices, closureChoices, pocketChoices, seamPresets, starters, structureChoices } from "./constants";
import { Choices, InchField, More, Section, Segmented, Toggle } from "./controls";
import { boxyHandles, finishedSideSeamLength } from "./cut-pieces";
import { activeDraft, planFor, zipperFor, type DerivedBag } from "./derive";
import { FabricPanel } from "./fabric-panel";
import { finishedSize, inches } from "./format";
import { BodyGlyph, BoxyHandleGlyph, BoxyZipperGlyph, ClosureGlyph, Icon } from "./glyphs";
import { cutLimits, finishedLimits, roundCuts, setBoxyMethod, setCut, setFinished, setSeamAllowance, setTaper } from "./sizing";
import type { ClosureOptions } from "./types";
import styles from "./studio.module.css";

export type DesignStep = "size" | "opening" | "handles" | "fabric" | "inside";
type Edit = (change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key?: string) => void;
type PanelProps = { snapshot: BagStudioSnapshot; derived: DerivedBag; onEdit: Edit };

const steps: ReadonlyArray<{ id: DesignStep; label: string }> = [
  { id: "size", label: "Size" },
  { id: "opening", label: "Opening" },
  { id: "handles", label: "Handles" },
  { id: "fabric", label: "Fabric" },
  { id: "inside", label: "Inside" },
];

export function DesignPanel({ step, onStep, onDone, ...props }: PanelProps & { step: DesignStep; onStep: (step: DesignStep) => void; onDone: () => void }) {
  const index = steps.findIndex((item) => item.id === step);
  const next = steps[index + 1];
  const { derived, snapshot } = props;
  const panels: Record<DesignStep, ReactNode> = {
    size: <SizePanel {...props} />,
    opening: <OpeningPanel {...props} />,
    handles: <HandlesPanel {...props} />,
    fabric: <FabricPanel {...props} />,
    inside: <InsidePanel {...props} />,
  };
  return (
    <aside className={styles.panel} aria-label="Design controls">
      <div className={styles.steps} role="tablist" aria-label="Design steps">
        {steps.map((item) => (
          <button key={item.id} type="button" role="tab" id={`step-${item.id}`} aria-selected={item.id === step} aria-controls="design-panel" tabIndex={item.id === step ? 0 : -1}
            onClick={() => onStep(item.id)}
            onKeyDown={(event) => {
              const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!move) return;
              event.preventDefault();
              const target = steps[(steps.indexOf(item) + move + steps.length) % steps.length];
              onStep(target.id);
              document.getElementById(`step-${target.id}`)?.focus();
            }}>
            {item.label}
          </button>
        ))}
      </div>
      <div className={styles.panelBody} id="design-panel" role="tabpanel" aria-labelledby={`step-${step}`} key={step}>
        {derived.problems.length ? (
          <div className={styles.problems} role="alert">
            <Icon name="alert" />
            <div>{derived.problems.map((problem) => <p key={problem}>{problem}</p>)}</div>
          </div>
        ) : null}
        {panels[step]}
        {derived.tips.length && step !== "fabric" ? (
          <div className={styles.tips}>{derived.tips.map((tip) => <p key={tip}>{tip}</p>)}</div>
        ) : null}
      </div>
      <footer className={styles.panelFooter}>
        <div>
          <span>{finishedSize(derived.plan, snapshot.bodyRecipe)}</span>
          <small>Panels cut at {inches(derived.plan.boundingCutWidth)} × {inches(derived.plan.cutHeight)}</small>
        </div>
        <button type="button" className={styles.primary} onClick={() => (next ? onStep(next.id) : onDone())}>
          {next ? next.label : "What to cut"}<Icon name="next" />
        </button>
      </footer>
    </aside>
  );
}

/** A starting size means its finished size, however this bag happens to be boxed. */
function sizeOf(snapshot: BagStudioSnapshot) {
  const plan = planFor(snapshot);
  return { width: plan.finishedBaseWidth, height: plan.finishedHeight, depth: plan.finishedDepth };
}

function SizePanel({ snapshot, derived, onEdit }: PanelProps) {
  const { plan } = derived;
  const draft = activeDraft(snapshot);
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const french = boxy && snapshot.boxyBoxingMethod === "pinch-french-seam";
  const limits = cutLimits(snapshot);
  const sizes = finishedLimits(snapshot);
  const step = snapshot.snapStep || 0.125;
  const fits = whatFits(plan, snapshot.bodyRecipe, snapshot.closure === "open-tote" && !boxy);

  const chooseBody = (bodyRecipe: BagBodyRecipe) => onEdit((old) => {
    if (old.bodyRecipe === bodyRecipe) return old;
    return { ...old, bodyRecipe, closure: bodyRecipe === "four-corner-boxy" ? "top-zipper" : "open-tote", handlesEnabled: bodyRecipe === "two-panel-tote" };
  });
  const applyStarterSize = (id: string) => onEdit((old) => {
    const starter = starters.find((item) => item.id === id);
    if (!starter) return old;
    return boxy
      ? setFinished({ ...old, basis: "finished" }, sizeOf(starter.snapshot))
      : { ...old, draft: { ...starter.snapshot.draft, fabricWidth: draft.fabricWidth }, basis: "finished" };
  });

  return (
    <>
      <Section title="Kind of bag">
        <Choices label="Kind of bag" compact value={snapshot.bodyRecipe} onChange={chooseBody}
          options={bodyChoices.map((choice) => ({ ...choice, art: <BodyGlyph boxy={choice.id === "four-corner-boxy"} /> }))} />
      </Section>

      <Section title={snapshot.basis === "finished" ? "Finished size" : "Size to cut"} aside={
        <Segmented label="Size by" value={snapshot.basis} options={[{ id: "finished", label: "Finished" }, { id: "cut", label: "Cut" }]} onChange={(basis) => onEdit((old) => ({ ...old, basis }))} />
      }>
        {snapshot.basis === "finished" ? (
          <div className={styles.fieldStack}>
            <InchField slider step={step} label={boxy ? "Length" : "Width"} hint={boxy ? "along the zipper" : undefined} value={plan.finishedBaseWidth} min={sizes.width[0]} max={sizes.width[1]} onChange={(width) => onEdit((old) => setFinished(old, { width }), "width")} />
            <InchField slider step={step} label="Height" value={plan.finishedHeight} min={sizes.height[0]} max={sizes.height[1]} onChange={(height) => onEdit((old) => setFinished(old, { height }), "height")} />
            <InchField slider step={step} label="Depth" hint="front to back" value={plan.finishedDepth} min={sizes.depth[0]} max={sizes.depth[1]} onChange={(depth) => onEdit((old) => setFinished(old, { depth }), "depth")} />
          </div>
        ) : (
          <div className={styles.fieldStack}>
            <InchField slider step={step} label="Panel width" value={draft.cutWidth} min={Math.max(3, limits.cutWidth[0])} max={boxy ? 40 : 44} onChange={(value) => onEdit((old) => setCut(old, "cutWidth", value), "cutWidth")} />
            <InchField slider step={step} label="Panel height" value={draft.cutHeight} min={Math.max(2, limits.cutHeight[0])} max={40} onChange={(value) => onEdit((old) => setCut(old, "cutHeight", value), "cutHeight")} />
            <InchField slider step={Math.min(step, 0.25)} label={french ? "Corner pinch" : plan.boxyZipper === "halfway" ? "Corner depth" : "Corner square"} hint={plan.boxyZipper === "halfway" ? `makes the bag ${inches(plan.finishedHeight)} tall` : `makes the bag ${inches(plan.finishedDepth)} deep`} value={draft.cornerCut} min={limits.cornerCut[0]} max={limits.cornerCut[1]} onChange={(value) => onEdit((old) => setCut(old, "cornerCut", value), "cornerCut")} />
          </div>
        )}
        {derived.easyCuts ? null : (
          <div className={styles.fieldLine}>
            <p>These panels cut at {inches(plan.cutWidth)} × {inches(plan.cutHeight)}, with {inches(plan.cornerCut)} corners.</p>
            <button type="button" className={styles.textButton} onClick={() => onEdit(roundCuts)}>Round to the ruler</button>
          </div>
        )}
        <div className={styles.chips} role="group" aria-label="Common sizes">
          {starters.filter((item) => item.snapshot.bodyRecipe === snapshot.bodyRecipe).map((item) => (
            <button type="button" key={item.id} onClick={() => applyStarterSize(item.id)} ><span>{item.name}</span>{item.size}</button>
          ))}
        </div>
      </Section>

      <Section title="What fits">
        <ul className={styles.fits}>
          {fits.map((item) => <li key={item.id} data-fits={item.fits} title={item.detail}><Icon name={item.fits ? "check" : "close"} />{item.label}<span className={styles.srOnly}>{item.fits ? "fits" : "does not fit"}</span></li>)}
        </ul>
      </Section>

      {boxy ? null : (
        <Section title="Taper" aside={<Toggle label="Both sides" checked={snapshot.mirror} onChange={(mirror) => onEdit((old) => ({ ...old, mirror, ...(mirror ? { draft: { ...old.draft, rightTopInset: old.draft.leftTopInset } } : {}) }))} />}>
          <InchField slider step={0.25} label={snapshot.mirror ? "Narrower at the top" : "Left side"} hint="negative flares it out" value={draft.leftTopInset} min={-3} max={Math.max(1, Math.floor(draft.cutWidth / 4))} onChange={(value) => onEdit((old) => setTaper(old, "left", value), "taper")} />
          {snapshot.mirror ? null : <InchField slider step={0.25} label="Right side" value={draft.rightTopInset} min={-3} max={Math.max(1, Math.floor(draft.cutWidth / 4))} onChange={(value) => onEdit((old) => setTaper(old, "right", value), "taper-right")} />}
        </Section>
      )}

      <Section title="Seam allowance" aside={
        <Segmented label="Seam allowance" value={draft.seamAllowance} options={[...seamPresets.map((value) => ({ id: value, label: inches(value) })), ...(seamPresets.some((value) => value === draft.seamAllowance) ? [] : [{ id: draft.seamAllowance, label: inches(draft.seamAllowance) }])]} onChange={(value) => onEdit((old) => setSeamAllowance(old, value))} />
      }>
        <More title="Precision">
          <InchField label="Other seam allowance" value={draft.seamAllowance} min={0.125} max={1} step={0.125} onChange={(value) => onEdit((old) => setSeamAllowance(old, value), "seam")} />
          <div className={styles.labeled}><span>Sizes move by</span>
            <Segmented<BagStudioSnapStep> label="Sizes move by" value={snapshot.snapStep} options={[{ id: 1, label: "1″" }, { id: 0.5, label: "½″" }, { id: 0.25, label: "¼″" }, { id: 0.125, label: "⅛″" }, { id: 0, label: "Free" }]} onChange={(snapStep) => onEdit((old) => ({ ...old, snapStep }))} />
          </div>
        </More>
      </Section>
    </>
  );
}

function OpeningPanel({ snapshot, derived, onEdit }: PanelProps) {
  const { plan } = derived;
  const boxy = snapshot.bodyRecipe === "four-corner-boxy";
  const options = snapshot.closureOptions;
  const set = (change: Partial<ClosureOptions>, key?: string) => onEdit((old) => ({ ...old, closureOptions: { ...old.closureOptions, ...change } }), key);
  const zipper = zipperFor(snapshot, plan);
  const zipperNote = zipper ? <p className={styles.callout}>Buy a <strong>{inches(zipper.length)} zipper</strong>. {zipper.detail}.</p> : null;

  if (boxy) {
    const pinch = calculateFrenchCornerPlan(plan.cornerCut * 2, plan.seamAllowance);
    const method = snapshot.boxyBoxingMethod ?? "pinch-french-seam";
    const halfway = plan.boxyZipper === "halfway";
    const notch = boxyEndNotch(plan);
    return (
      <>
        <Section title="Where the zipper goes">
          <Choices label="Zipper" columns={1} value={plan.boxyZipper ?? "top"} options={boxyZipperChoices.map((choice) => ({ ...choice, art: <BoxyZipperGlyph halfway={choice.id === "halfway"} /> }))}
            onChange={(zipper) => onEdit((old) => (boxyZipperOf(old) === zipper ? old : setBoxyMethod(old, zipper === "top" ? "four-corner-cut" : old.boxyBoxingMethod ?? "four-corner-cut", zipper)))} />
          {zipperNote}
        </Section>
        <Section title="How the corners are boxed">
          {halfway ? (
            <Choices label="Corner method" columns={1} value={method} options={boxyBoxingChoices} onChange={(next) => onEdit((old) => setBoxyMethod(old, next, "halfway"))} />
          ) : null}
          {method === "pinch-french-seam"
            ? <p className={styles.callout}>Sew each pinch at <strong>{inches(pinch.firstPassSpan)}</strong>, trim, turn, then sew again at {inches(pinch.enclosingPassAllowance)}. The second line lands on {inches(pinch.targetSpan)}, the height of the bag.</p>
            : halfway
              ? <p className={styles.callout}>Cut a notch <strong>{inches(notch.depth)} deep and {inches(notch.height)} tall</strong> from the middle of both short edges of every panel.</p>
              : <p className={styles.callout}>Cut a <strong>{inches(plan.cornerCut)} square</strong> from all four corners of every panel. Pinched corners need the zipper halfway down.</p>}
        </Section>
      </>
    );
  }

  const choose = (closure: BagClosure) => onEdit((old) => ({
    ...old, closure,
    closureOptions: closure === "side-zipper"
      ? { ...old.closureOptions, sideZipperLength: Math.min(old.closureOptions.sideZipperLength, Math.max(3, Math.floor(finishedSideSeamLength(plan) - 1.5))) }
      : old.closureOptions,
  }));
  const kit = calculateRecessedZipperKit(plan, options);

  return (
    <>
      <Section title="How it closes">
        <Choices label="Opening" columns={1} value={snapshot.closure} onChange={choose} options={closureChoices.map((choice) => ({ ...choice, art: <ClosureGlyph closure={choice.id} /> }))} />
      </Section>
      {snapshot.closure === "open-tote" ? null : (
        <Section title="Zipper">
          {snapshot.closure === "side-zipper" ? (
            <>
              <InchField slider step={0.5} label="Opening" value={options.sideZipperLength} min={3} max={Math.max(4, Math.floor(finishedSideSeamLength(plan) - 1))} onChange={(sideZipperLength) => set({ sideZipperLength }, "side")} />
              <Segmented label="Which side" value={options.sideZipperSide} options={[{ id: "left", label: "Left side" }, { id: "right", label: "Right side" }]} onChange={(sideZipperSide) => set({ sideZipperSide })} />
            </>
          ) : null}
          {snapshot.closure === "zipper-gusset" ? <InchField slider step={0.125} label="Zipper showing" hint="gap between the fabric folds" value={options.zipperGap} min={0} max={Math.max(0.5, Math.min(2, plan.finishedDepth - 0.5))} onChange={(zipperGap) => set({ zipperGap }, "gap")} /> : null}
          {snapshot.closure === "recessed-zipper" ? (
            <>
              <Segmented label="Panel ends" value={options.recessEndStyle} options={[{ id: "boxed", label: "Boxed ends" }, { id: "open", label: "Open ends" }]} onChange={(recessEndStyle) => set({ recessEndStyle })} />
              <InchField slider step={0.25} label="Panel depth" hint="each side of the zipper" value={options.recessDepth} min={0.5} max={Math.max(1, Math.min(5, plan.finishedHeight - 1))} onChange={(recessDepth) => set({ recessDepth }, "recess")} />
              {options.recessEndStyle === "boxed"
                ? <InchField slider step={0.25} label="Corner square" hint={`makes a ${inches(kit.boxedEndWidth)} end`} value={options.recessNotch} min={0.25} max={Math.max(0.5, plan.finishedDepth / 2 - 0.25)} onChange={(recessNotch) => set({ recessNotch }, "notch")} />
                : <InchField slider step={0.25} label="Gap at each end" value={options.recessEndGap} min={0.25} max={4} onChange={(recessEndGap) => set({ recessEndGap }, "endgap")} />}
            </>
          ) : null}
          {zipperNote}
        </Section>
      )}
    </>
  );
}

function HandlesPanel({ snapshot, derived, onEdit }: PanelProps) {
  const { plan, handlePlan, hasHandles } = derived;
  const options = snapshot.closureOptions;
  if (snapshot.bodyRecipe === "four-corner-boxy") {
    return (
      <Section title="On the ends">
        <Choices label="End handles" value={boxyHandles(snapshot)} onChange={(boxyHandleStyle) => onEdit((old) => ({ ...old, boxyHandleStyle }))}
          options={boxyHandleChoices.filter((choice) => snapshot.boxyBoxingMethod === "four-corner-cut" || choice.id === "side-handle" || choice.id === "none").map((choice) => ({ ...choice, art: <BoxyHandleGlyph kind={choice.id} /> }))} />
      </Section>
    );
  }
  if (snapshot.closure === "top-zipper") {
    return <Section title="Handles"><p className={styles.callout}>A zip ridge closes flat, so there is no rim to hold straps. Choose another opening to add them.</p></Section>;
  }
  const set = (change: Partial<ClosureOptions>, key?: string) => onEdit((old) => ({ ...old, closureOptions: { ...old.closureOptions, ...change } }), key);
  const drop = options.handleDrop;
  const reach = drop < 5 ? "Carry in the hand" : drop < 8.5 ? "Hand or elbow" : drop < 12.5 ? "Over the shoulder" : "Long, close to crossbody";
  return (
    <>
      <Section title="Straps">
        <Toggle label="Two straps" detail="Front and back, sewn on before assembly" checked={hasHandles} onChange={(handlesEnabled) => onEdit((old) => ({ ...old, handlesEnabled }))} />
        {hasHandles ? (
          <>
            <Segmented label="Strap material" value={options.handleMaterial} options={[{ id: "webbing", label: "Webbing" }, { id: "fabric", label: "Folded fabric" }]} onChange={(handleMaterial) => set({ handleMaterial })} />
            <InchField slider step={0.5} label="Drop" hint={reach.toLowerCase()} value={drop} min={2} max={20} onChange={(handleDrop) => set({ handleDrop }, "drop")} />
            <InchField slider step={0.25} label="Strap width" value={options.handleWidth} min={0.5} max={3} onChange={(handleWidth) => set({ handleWidth }, "strap")} />
          </>
        ) : null}
      </Section>
      {hasHandles ? (
        <Section title="Where they attach">
          <InchField slider step={0.25} label="In from the corner" hint={`${inches(Math.max(0, handlePlan.centerSpacing))} apart`} value={options.handleInset} min={0.25} max={Math.max(1, Math.floor((plan.finishedTopOpening - plan.finishedDepth) / 2))} onChange={(handleInset) => set({ handleInset }, "inset")} />
          <InchField slider step={0.25} label="Down from the rim" value={options.handleAttachmentDepth} min={1} max={Math.max(2, Math.floor(plan.finishedHeight - 0.5))} onChange={(handleAttachmentDepth) => set({ handleAttachmentDepth }, "attach")} />
          <p className={styles.callout}>Cut two at <strong>{inches(handlePlan.cutWidth)} × {inches(handlePlan.cutLength)}</strong>. On the flat panel, the centers are {inches(handlePlan.rawLeftCenter)} and {inches(handlePlan.rawRightCenter)} from the left edge.</p>
        </Section>
      ) : null}
    </>
  );
}

function InsidePanel({ snapshot, derived, onEdit }: PanelProps) {
  const style = snapshot.pocketStyle ?? "none";
  const pocket = calculatePocketPlan(derived.plan, style);
  return (
    <>
      <Section title="How it feels">
        <Choices label="Structure" value={snapshot.structureFeel ?? "woven-interfaced"} onChange={(structureFeel) => onEdit((old) => ({ ...old, structureFeel }))}
          options={structureChoices.map((choice) => ({ id: choice.id, label: choice.label, description: choice.description, note: choice.material }))} />
      </Section>
      <Section title="Pocket">
        <Choices label="Pocket" columns={1} value={style} onChange={(pocketStyle) => onEdit((old) => ({ ...old, pocketStyle }))} options={pocketChoices} />
        {style !== "none" && pocket.valid ? <p className={styles.callout}>Cut one at <strong>{inches(pocket.cutWidth)} × {inches(pocket.cutHeight)}</strong>. It finishes {inches(pocket.finishedWidth)} wide and {inches(pocket.finishedHeight)} tall.</p> : null}
      </Section>
    </>
  );
}
