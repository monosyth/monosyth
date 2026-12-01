"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BagViewerHandle } from "@/components/app/bag-preview/bag-viewer";
import { calculatePocketPlan } from "@/lib/sewing/bag-pattern";
import type { BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import type { DerivedBag } from "./derive";
import { boxyHandles } from "./cut-pieces";
import { inches } from "./format";
import { Icon } from "./glyphs";
import { saveThumbnail, useFabricPhotos } from "./local-images";
import { PatternEditor } from "./pattern-editor";
import styles from "./studio.module.css";

const BagViewer = dynamic(() => import("@/components/app/bag-preview/bag-viewer"), {
  ssr: false,
  loading: () => <div className={styles.stageMessage} role="status">Setting up your bag…</div>,
});

class ViewerBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <div className={styles.stageMessage}>3D is not available on this device. The flat pattern still works.</div>
      : this.props.children;
  }
}

export type StageView = "bag" | "inside" | "flat";

export function Stage({ snapshot, derived, view, onView, onEdit, onYaw, owner, bagId }: {
  snapshot: BagStudioSnapshot;
  derived: DerivedBag;
  view: StageView;
  onView: (view: StageView) => void;
  onEdit: (change: (snapshot: BagStudioSnapshot) => BagStudioSnapshot, key?: string) => void;
  onYaw: (yaw: number) => void;
  owner: string;
  bagId: string | null;
}) {
  const handle = useRef<BagViewerHandle | null>(null);
  const [measurements, setMeasurements] = useState(true);
  const [scaleObject, setScaleObject] = useState(false);
  const fabrics = snapshot.fabrics ?? defaultFabrics;
  const photos = useFabricPhotos(fabrics);
  const { plan } = derived;
  const pocketStyle = snapshot.pocketStyle ?? "none";
  const pocket = useMemo(() => {
    const size = calculatePocketPlan(plan, pocketStyle);
    return pocketStyle !== "none" && size.valid ? { width: size.finishedWidth, height: size.finishedHeight, divided: pocketStyle === "divided-slip" } : null;
  }, [plan, pocketStyle]);
  const flat = view === "flat";

  // A picture for My bags, taken once the design has been still for a moment.
  useEffect(() => {
    if (!bagId || view !== "bag" || !plan.valid) return;
    // The 3D code loads on demand, so keep trying until it is there to photograph.
    let tries = 0;
    const timer = window.setInterval(() => {
      const picture = handle.current?.capture();
      if (picture) saveThumbnail(owner, bagId, picture);
      if (picture || ++tries > 8) window.clearInterval(timer);
    }, 1500);
    return () => window.clearInterval(timer);
    // Turning the model is not a change to the bag, so previewYaw is left out.
  }, [bagId, owner, view, plan, snapshot.fabrics, snapshot.closure, snapshot.closureOptions, snapshot.outerDesign, snapshot.boxyHandleStyle, snapshot.boxyBoxingMethod, snapshot.boxyZipper, snapshot.structureFeel, snapshot.handlesEnabled, photos]);

  return (
    <section className={styles.stage} data-view={view} aria-label="Your bag">
      {flat ? (
        <PatternEditor snapshot={snapshot} derived={derived} onEdit={onEdit} />
      ) : plan.valid ? (
        <div className={styles.stageCanvas}><ViewerBoundary>
          <BagViewer
            handleRef={handle} bodyRecipe={snapshot.bodyRecipe} plan={plan} closure={snapshot.closure} options={snapshot.closureOptions}
            composition={derived.composition} boxyHandleStyle={boxyHandles(snapshot)} structure={snapshot.structureFeel ?? "woven-interfaced"}
            hasHandles={derived.hasHandles} fabrics={fabrics} photos={photos} pocket={pocket} cutaway={view === "inside"}
            measurements={measurements && view === "bag"} scaleObject={scaleObject} yaw={snapshot.previewYaw} onYawChange={onYaw}
          />
        </ViewerBoundary></div>
      ) : <div className={styles.stageMessage}>These sizes do not make a bag yet. Check the note in the panel.</div>}

      <div className={styles.stageTop}>
        <div className={styles.viewSwitch} role="group" aria-label="View">
          {([["bag", "Bag"], ["inside", "Inside"], ["flat", "Flat pattern"]] as const).map(([id, label]) => (
            <button type="button" key={id} aria-pressed={view === id} onClick={() => onView(id)}>{label}</button>
          ))}
        </div>
        {flat ? <p className={styles.stageHint}>{snapshot.bodyRecipe === "four-corner-boxy" ? "Drag an edge or a corner" : "Drag an edge, a corner or a diamond"}</p> : (
          <div className={styles.stageToggles}>
            <button type="button" aria-pressed={measurements && view === "bag"} disabled={view === "inside"} aria-label="Show sizes" onClick={() => setMeasurements(!measurements)}><Icon name="ruler" /><span>Sizes</span></button>
            <button type="button" aria-pressed={scaleObject} aria-label="Show a phone for scale" onClick={() => setScaleObject(!scaleObject)}><Icon name="phone" /><span>Phone for scale</span></button>
          </div>
        )}
      </div>
      {flat ? (
        <div className={styles.legend}>
          <span data-line="cut">Cut</span><span data-line="stitch">Stitch</span>
          {derived.hasHandles ? <span data-line="strap">Strap</span> : null}
          {snapshot.bodyRecipe === "four-corner-boxy" && snapshot.boxyBoxingMethod === "pinch-french-seam" ? <span data-line="pinch">Pinched later</span> : null}
          <b>{inches(plan.seamAllowance)} seam</b>
        </div>
      ) : (
        <div className={styles.cameraBar} role="group" aria-label="Camera">
          {([["front", "Front"], ["side", "Side"], ["back", "Back"], ["top", "Top"], ["home", "Reset"]] as const).map(([id, label]) => (
            <button type="button" key={id} onClick={() => handle.current?.view(id)}>{label}</button>
          ))}
          <button type="button" aria-label="Zoom out" onClick={() => handle.current?.zoom(1.15)}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => handle.current?.zoom(0.87)}>+</button>
        </div>
      )}
    </section>
  );
}
