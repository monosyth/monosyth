"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { swatchDataUrl, type FabricPhotos } from "@/components/app/bag-preview/fabric-materials";
import type { BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics, fabricPalettes, printChoices, type BagFabrics, type FabricLook, type FabricRole } from "@/lib/sewing/fabric-look";
import { calculateOuterPanelComposition, fitPatchToGrid, patchStarts, squarePatches, startEdges, type OuterPanelComposition, type OuterPanelDesign, type PatchStart } from "@/lib/sewing/panel-composition";
import { MAX_PATCH_COLORS, MIN_PATCH_COLORS, patchAt, patchIndex, resizePatches, wholePatches } from "@/lib/sewing/patch-colors";
import { CountField, InchField, More, Section, Segmented, Toggle } from "./controls";
import { outerDesignForBody } from "./cut-pieces";
import { planFor, type DerivedBag } from "./derive";
import { inches } from "./format";
import { coverWithPatches } from "./sizing";
import { savePhoto, useFabricPhotos } from "./local-images";
import styles from "./studio.module.css";

type Edit = (change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key?: string) => void;

/** Swatches are drawn in the browser, so they appear right after mount. */
function Swatch({ look, photos, size = 96, span = 3 }: { look: FabricLook; photos: FabricPhotos; size?: number; span?: number }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (box.current) box.current.style.backgroundImage = `url(${swatchDataUrl(look, photos, size, span)})`;
  }, [look, photos, size, span]);
  return <span ref={box} className={styles.swatch} style={{ backgroundColor: look.color }} aria-hidden="true" />;
}

/** A color story recolors the bag but leaves the number of patch colors alone. */
const storyFor = (story: BagFabrics, now: BagFabrics): BagFabrics => ({ ...story, patches: resizePatches(story.patches, now.patches.length) });

const noPhotos: FabricPhotos = {};
const roleNames: Record<FabricRole, string> = { outer: "Outer", lining: "Lining", contrast: "Contrast" };

export function FabricPanel({ snapshot, derived, onEdit }: { snapshot: BagStudioSnapshot; derived: DerivedBag; onEdit: Edit }) {
  const fabrics = snapshot.fabrics ?? defaultFabrics;
  const photos = useFabricPhotos(fabrics);
  const [role, setRole] = useState<FabricRole>("outer");
  const [photoError, setPhotoError] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const tote = snapshot.bodyRecipe === "two-panel-tote";
  const design = outerDesignForBody(snapshot);
  const { composition, plan } = derived;
  const pieced = design.mode !== "solid";
  const roles: FabricRole[] = design.contrastEnabled ? ["outer", "lining", "contrast"] : ["outer", "lining"];
  const shown = roles.includes(role) ? role : "outer";
  const look = fabrics[shown];

  const setFabrics = (next: Partial<BagFabrics>, key?: string) => onEdit((old) => ({ ...old, fabrics: { ...(old.fabrics ?? defaultFabrics), ...next } }), key);
  const setLook = (change: Partial<FabricLook>, key?: string) => onEdit((old) => {
    const now = old.fabrics ?? defaultFabrics;
    return { ...old, fabrics: { ...now, [shown]: { ...now[shown], ...change } } };
  }, key);
  const setDesign = (change: Partial<OuterPanelDesign>, key?: string) => onEdit((old) => ({ ...old, outerDesign: { ...old.outerDesign, ...change } }), key);

  const square = squarePatches(design);
  const waste = Math.max(composition.trimWidth, composition.trimHeight);
  const sameSides = Math.abs(composition.blockCutSize - composition.blockCutHeight) < 0.001;
  /** Fitting keeps the rows and columns that show, and changes the patch size to suit. */
  const sizePatches = (fit: boolean) => onEdit((old) => {
    if (!fit) return coverWithPatches({ ...old, outerDesign: { ...old.outerDesign, patchFit: undefined } });
    const now = calculateOuterPanelComposition(planFor(old), outerDesignForBody(old));
    return { ...old, outerDesign: { ...old.outerDesign, patchFit: true, ...(now.rowCuts.length ? { rows: now.rowCuts.length, columns: now.columnCuts.length } : {}) } };
  });
  const size = (width: number, height: number) => (Math.abs(width - height) < 0.001 ? inches(width) : `${inches(width)} × ${inches(height)}`);
  /** Choosing a patch size works out how many it takes to cover the panel. */
  const resizePatch = (change: Partial<OuterPanelDesign>, key?: string) => onEdit((old) => {
    return coverWithPatches({ ...old, outerDesign: { ...old.outerDesign, ...change } });
  }, key);

  const startAt = (bag: BagStudioSnapshot, patchStart: PatchStart): BagStudioSnapshot => {
    const next = { ...bag, outerDesign: { ...bag.outerDesign, patchStart } };
    return coverWithPatches(next);
  };

  /** Turning on patchwork should give a grid that already covers the panel. */
  const chooseMode = (mode: OuterPanelDesign["mode"]) => onEdit((old) => {
    const next = { ...old.outerDesign, mode };
    const check = calculateOuterPanelComposition(planFor(old), outerDesignForBody({ ...old, outerDesign: next }));
    return check.valid ? { ...old, outerDesign: next } : coverWithPatches({ ...old, outerDesign: next });
  });

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError("");
    try {
      const photoId = await savePhoto(file);
      setLook({ print: "photo", photoId, scale: look.print === "photo" ? look.scale : 6 });
    } catch {
      setPhotoError("That photo could not be added. Try a JPEG or PNG, or remove an older fabric photo.");
    }
  }

  return (
    <>
      <Section title="Color story">
        <div className={styles.palettes}>
          {fabricPalettes.map((item) => (
            <button type="button" key={item.id} aria-pressed={JSON.stringify(storyFor(item.fabrics, fabrics)) === JSON.stringify(fabrics)} onClick={() => onEdit((old) => ({ ...old, fabrics: storyFor(item.fabrics, old.fabrics ?? defaultFabrics) }))}>
              <span><Swatch look={item.fabrics.outer} photos={noPhotos} size={72} span={2.6} /><Swatch look={item.fabrics.lining} photos={noPhotos} size={48} span={1.8} /></span>
              {item.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Each fabric">
        <Segmented label="Fabric to change" value={shown} options={roles.map((id) => ({ id, label: roleNames[id] }))} onChange={setRole} />
        <div className={styles.prints} role="group" aria-label={`${roleNames[shown]} print`}>
          {printChoices.map((print) => (
            <button type="button" key={print.id} aria-pressed={look.print === print.id} onClick={() => setLook({ print: print.id, scale: print.repeat })}>
              <Swatch look={{ ...look, print: print.id, scale: print.repeat }} photos={noPhotos} />
              {print.label}
            </button>
          ))}
          <button type="button" aria-pressed={look.print === "photo"} onClick={() => (look.photoId && photos[look.photoId] && look.print !== "photo" ? setLook({ print: "photo" }) : upload.current?.click())}>
            {look.photoId && photos[look.photoId] ? <Swatch look={{ ...look, print: "photo", scale: 3 }} photos={photos} /> : <span className={styles.swatchAdd} aria-hidden="true">+</span>}
            Your photo
          </button>
        </div>
        <input ref={upload} type="file" accept="image/*" hidden onChange={(event) => { void addPhoto(event.target.files?.[0]); event.target.value = ""; }} />
        {photoError ? <p className={styles.fieldError} role="alert">{photoError}</p> : null}
        {look.print === "photo" ? (
          <>
            <InchField label="Photo width" hint="how much fabric the photo shows" value={look.scale} min={1} max={24} step={0.5} slider onChange={(scale) => setLook({ scale }, "scale")} />
            <button type="button" className={styles.textButton} onClick={() => upload.current?.click()}>Choose a different photo</button>
          </>
        ) : (
          <div className={styles.colorRow}>
            <label>Color<input type="color" value={look.color} onChange={(event) => setLook({ color: event.target.value }, `color-${shown}`)} /></label>
            {look.print === "solid" ? null : <label>{look.print === "linen" ? "Thread" : "Print"}<input type="color" value={look.accent} onChange={(event) => setLook({ accent: event.target.value }, `accent-${shown}`)} /></label>}
            {derived.hasHandles && snapshot.closureOptions.handleMaterial === "webbing" ? <label>Straps<input type="color" value={fabrics.straps} onChange={(event) => setFabrics({ straps: event.target.value }, "straps")} /></label> : null}
          </div>
        )}
        {look.print !== "photo" && look.print !== "solid" && look.print !== "linen" ? (
          <InchField label="Print size" hint="one repeat" value={look.scale} min={0.25} max={8} step={0.25} slider onChange={(scale) => setLook({ scale }, "scale")} />
        ) : null}
      </Section>

      <Section title="Outside panels">
        <div className={styles.modes} role="group" aria-label="Outside panel style">
          {([["solid", "One piece"], ["block-grid", "Patchwork"], ["vertical-strips", "Columns"], ["horizontal-strips", "Rows"]] as const).map(([mode, label]) => (
            <button type="button" key={mode} aria-pressed={design.mode === mode} onClick={() => chooseMode(mode)}>
              <ModeArt mode={mode} colors={fabrics.patches} base={fabrics.outer.color} />
              {label}
            </button>
          ))}
        </div>
        {pieced ? (
          <>
            {design.mode === "block-grid" ? (
              <>
                <Segmented label="How patches are sized" value={design.patchFit ? "fit" : "pick"} options={[{ id: "fit", label: "Fit my bag" }, { id: "pick", label: "Size I pick" }]} onChange={(way) => sizePatches(way === "fit")} />
                {design.patchFit ? null : (
                  <>
                    <InchField slider label="Patch width" hint={design.blockSizeBasis === "cut" ? "as cut" : "after sewing"} value={design.blockSize} min={1} max={Math.max(12, Math.ceil(design.blockSize))} step={0.25}
                      onChange={(value) => resizePatch(square ? { blockSize: value, blockHeight: undefined } : { blockSize: value }, "patch-width")} />
                    <InchField slider label="Patch height" hint={square ? "same as the width" : undefined} value={design.blockHeight ?? design.blockSize} min={1} max={Math.max(12, Math.ceil(design.blockHeight ?? design.blockSize))} step={0.25}
                      onChange={(value) => resizePatch(square ? { blockSize: value, blockHeight: undefined } : { blockHeight: value }, "patch-height")} />
                    <Toggle label="Keep patches square" checked={square} onChange={(next) => (next ? resizePatch({ blockHeight: undefined }) : setDesign({ blockHeight: design.blockSize }))} />
                  </>
                )}
                <div className={styles.fieldLine}>
                  <p>{composition.piecedPanelCount * composition.rowCuts.length * composition.columnCuts.length} {sameSides ? "squares" : "patches"}. {size(composition.blockCutSize, composition.blockCutHeight)} cut becomes {size(composition.blockFinishedSize, composition.blockFinishedHeight)} sewn.{design.patchFit ? ` Every one is cut the same size, and the size follows your bag.${waste > 0.001 ? ` Sewn together they are up to ${inches(waste)} bigger than the panel, which gets trimmed off.` : " They fit exactly, with nothing to trim."}` : ""}</p>
                </div>
              </>
            ) : null}
            <div className={styles.fieldPair}>
              {design.mode !== "vertical-strips" ? <CountField label="Rows" value={design.rows} onChange={(rows) => setDesign({ rows }, "rows")} /> : null}
              {design.mode !== "horizontal-strips" ? <CountField label="Columns" value={design.columns} onChange={(columns) => setDesign({ columns }, "columns")} /> : null}
              {design.mode === "block-grid" && !design.patchFit ? (
                <div className={styles.fieldLine}>
                  <p>{composition.rowCuts.length < design.rows || composition.columnCuts.length < design.columns ? `Only ${composition.rowCuts.length} rows and ${composition.columnCuts.length} columns reach the panel, so only those are cut.` : "Rows and columns follow the patch size."}</p>
                  {composition.valid ? null : <button type="button" className={styles.textButton} onClick={() => setDesign(fitPatchToGrid(plan, design))}>Size patches to cover it</button>}
                </div>
              ) : null}
            </div>
            {design.mode === "block-grid" ? <StartPicker snapshot={snapshot} startAt={startAt} onEdit={onEdit} /> : null}
            <CountField label="Patch colors" value={fabrics.patches.length} min={MIN_PATCH_COLORS} max={MAX_PATCH_COLORS} onChange={(count) => setFabrics({ patches: resizePatches(fabrics.patches, count) }, "patch-count")} />
            <div className={styles.patchColors}>
              {fabrics.patches.map((color, index) => (
                <label key={index}><input type="color" aria-label={`Patch color ${index + 1}`} value={color} onChange={(event) => setFabrics({ patches: fabrics.patches.map((old, i) => (i === index ? event.target.value : old)) }, `patch-${index}`)} /><small aria-hidden="true">{index + 1}</small></label>
              ))}
            </div>
            <More title="Piecing details">
              <Segmented label="Which panels are pieced" value={design.scope} options={[{ id: "both", label: "Both sides" }, { id: "front", label: "Front" }, { id: "back", label: "Back" }]} onChange={(scope) => setDesign({ scope })} />
              {design.mode === "block-grid" && !design.patchFit ? (
                <Segmented label="What the patch size means" value={design.blockSizeBasis} options={[{ id: "cut", label: "Size I cut" }, { id: "finished", label: "Size after sewing" }]}
                  onChange={(basis) => setDesign({ blockSizeBasis: basis, blockSize: basis === "cut" ? composition.blockCutSize : composition.blockFinishedSize, ...(design.blockHeight === undefined ? {} : { blockHeight: basis === "cut" ? composition.blockCutHeight : composition.blockFinishedHeight }) })} />
              ) : null}
              <InchField label="Piecing seam" value={design.piecingAllowance} min={0.125} max={0.75} step={0.125} onChange={(piecingAllowance) => resizePatch({ piecingAllowance }, "piecing")} />
              {design.mode === "block-grid" && design.patchFit ? null : <InchField label="Trim margin" hint={design.mode === "block-grid" && startEdges(design.patchStart).down ? "extra on the edges you trim" : "extra on every outside edge"} value={design.trimMargin} min={0} max={2} step={0.125} onChange={(trimMargin) => resizePatch({ trimMargin }, "trim")} />}
            </More>
          </>
        ) : null}
        {tote ? (
          <>
            <Toggle label="Contrast bottom" detail="A second fabric wraps the base" checked={design.contrastEnabled} onChange={(contrastEnabled) => { resizePatch({ contrastEnabled, contrastRise: Math.min(design.contrastRise, Math.max(1, Math.floor(plan.finishedHeight / 2))) }); if (contrastEnabled) setRole("contrast"); }} />
            {design.contrastEnabled ? <InchField label="Height up the side" value={design.contrastRise} min={0.5} max={Math.max(1, plan.finishedHeight - 0.5)} step={0.5} slider onChange={(contrastRise) => resizePatch({ contrastRise }, "rise")} /> : null}
          </>
        ) : null}
      </Section>
    </>
  );
}

function ModeArt({ mode, colors, base }: { mode: OuterPanelDesign["mode"]; colors: string[]; base: string }) {
  const cols = mode === "vertical-strips" || mode === "block-grid" ? 4 : 1;
  const rows = mode === "horizontal-strips" || mode === "block-grid" ? 3 : 1;
  return (
    <svg viewBox="0 0 56 42" aria-hidden="true">
      {Array.from({ length: rows * cols }, (_, index) => {
        const row = Math.floor(index / cols), col = index % cols;
        return <rect key={index} x={(col * 56) / cols} y={(row * 42) / rows} width={56 / cols} height={42 / rows} fill={mode === "solid" ? base : colors[patchIndex(mode, row, col, colors.length)]} />;
      })}
    </svg>
  );
}

const startNames: Record<PatchStart, string> = {
  "top-left": "Upper left corner", "top-middle": "Upper middle", "top-right": "Upper right corner", center: "Centered",
  "bottom-left": "Lower left corner", "bottom-middle": "Lower middle", "bottom-right": "Lower right corner",
};

/** Where whole patches begin. Each spot shows how many whole patches the bag would take from there. */
function StartPicker({ snapshot, startAt, onEdit }: { snapshot: BagStudioSnapshot; startAt: (bag: BagStudioSnapshot, start: PatchStart) => BagStudioSnapshot; onEdit: Edit }) {
  const fabrics = snapshot.fabrics ?? defaultFabrics, colors = fabrics.patches.length;
  const now = snapshot.outerDesign.patchStart ?? "center";
  const options = useMemo(() => patchStarts.map((start) => {
    const bag = start === (snapshot.outerDesign.patchStart ?? "center") ? snapshot : startAt(snapshot, start);
    const composition = calculateOuterPanelComposition(planFor(bag), outerDesignForBody(bag));
    return { start, composition, total: wholePatches(composition, colors).reduce((sum, count) => sum + count, 0) };
  // startAt only depends on what it is given.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [snapshot.outerDesign, snapshot.draft, snapshot.boxyDraft, snapshot.bodyRecipe, snapshot.boxyZipper, snapshot.boxyBoxingMethod, colors]);
  const chosen = options.find((option) => option.start === now)!;
  const fewest = Math.min(...options.filter((option) => option.composition.valid).map((option) => option.total));
  const unit = Math.abs(chosen.composition.blockCutSize - chosen.composition.blockCutHeight) < 0.001 ? "squares" : "patches";
  const alike = options.every((option) => option.total === fewest);
  const { across, down } = startEdges(now);
  return (
    <div className={styles.startPicker}>
      <span className={styles.fieldLabel} id="patch-start">Start the patchwork</span>
      <div role="group" aria-labelledby="patch-start">
        {options.map(({ start, composition, total }) => (
          <button type="button" key={start} data-start={start} aria-pressed={start === now} data-best={(!alike && total === fewest) || undefined}
            aria-label={`${startNames[start]}, ${total} ${unit}${!alike && total === fewest ? ", the fewest" : ""}`} onClick={() => onEdit((old) => startAt(old, start))}>
            <PanelArt composition={composition} colors={fabrics.patches} />
            <b>{total}</b>
          </button>
        ))}
      </div>
      <p><strong>{startNames[now]}.</strong> {down
        ? `Whole patches and color 1 start ${across ? `at the ${down === "top" ? "upper" : "lower"} ${across} corner` : `at the middle of the ${down === "top" ? "upper" : "lower"} edge`} of the flat panel.`
        : "The patchwork is centered on the flat panel."} Takes {chosen.total} {unit}{alike ? ", the same from every spot." : chosen.total === fewest ? ", the fewest of any spot." : `. The fewest is ${fewest}.`}{chosen.composition.cutPieces.length > 1 && !snapshot.outerDesign.patchFit ? ` Smaller edge pieces are cut from the same ${unit} where they fit.` : ""}</p>
    </div>
  );
}

function PanelArt({ composition, colors }: { composition: OuterPanelComposition; colors: string[] }) {
  const { targetWidth: w, upperCutHeight: h, columnSeams, rowSeams } = composition;
  const cols = [0, ...columnSeams, w], rows = [0, ...rowSeams, h];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {rows.slice(0, -1).flatMap((y, row) => cols.slice(0, -1).map((x, col) => (
        <rect key={`${row}-${col}`} x={x} y={y} width={cols[col + 1] - x} height={rows[row + 1] - y} fill={colors[patchAt(composition, row, col, colors.length)]} />
      )))}
    </svg>
  );
}
