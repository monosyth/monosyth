import type { BagClosure } from "@/lib/sewing/bag-pattern";
import type { BagBoxyHandleStyle, BagStudioSnapshot } from "@/lib/sewing/bag-studio-storage";
import { defaultFabrics } from "@/lib/sewing/fabric-look";
import { deriveBag } from "./derive";
import { panelOutline, pathFrom } from "@/lib/sewing/panel-outline";

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const zip = { ...line, strokeDasharray: "2.4 2.2", strokeWidth: 2.4, stroke: "#c27a24" } as const;

export function BodyGlyph({ boxy }: { boxy: boolean }) {
  return boxy ? (
    <svg viewBox="0 0 56 40"><path {...line} d="M8 16 L18 8 H48 V26 L38 34 H8 Z M8 16 H38 V34 M38 16 L48 8" /><path {...zip} d="M13 12 H43" /></svg>
  ) : (
    <svg viewBox="0 0 56 40"><path {...line} d="M14 15 H42 V36 H14 Z" /><path {...line} d="M21 22 V12 C21 2 35 2 35 12 V22" /></svg>
  );
}

export function ClosureGlyph({ closure }: { closure: BagClosure }) {
  return (
    <svg viewBox="0 0 56 40">
      {closure === "top-zipper"
        ? <path {...line} d="M10 10 H46 L41 34 H15 Z" />
        : <path {...line} d="M10 14 L17 8 H46 L39 14 Z M10 14 V34 H39 V14 M39 34 L46 28 V8" />}
      {closure === "top-zipper" ? <path {...zip} d="M11 10 H45" /> : null}
      {closure === "zipper-gusset" ? <path {...zip} d="M14 11 H42" /> : null}
      {closure === "recessed-zipper" ? <><path {...line} strokeOpacity=".45" d="M15 14 L19 11 H40" /><path {...zip} d="M18 12.6 H38" /></> : null}
      {closure === "side-zipper" ? <path {...zip} d="M42.6 12 V26" /> : null}
    </svg>
  );
}

export function BoxyHandleGlyph({ kind }: { kind: BagBoxyHandleStyle }) {
  return (
    <svg viewBox="0 0 56 40">
      <path {...line} d="M14 12 H42 V32 H14 Z" /><path {...zip} d="M15 12 H41" />
      {kind === "side-handle" || kind === "both" ? <path {...line} d="M14 16 C5 16 5 28 14 28" /> : null}
      {kind === "grab-tabs" ? <path {...line} d="M14 10 H9 V15 H14" /> : null}
      {kind === "grab-tabs" || kind === "both" ? <path {...line} d="M42 10 H47 V15 H42" /> : null}
    </svg>
  );
}

export function BoxyZipperGlyph({ halfway }: { halfway: boolean }) {
  return (
    <svg viewBox="0 0 56 40">
      <path {...line} d="M8 15 L16 7 H48 V24 L40 34 H8 Z M8 15 H40 V34 M40 15 L48 7" />
      <path {...zip} d={halfway ? "M12.5 11 H44 V20" : "M13 11 H43"} />
      {halfway ? <path {...line} strokeOpacity=".5" d="M40 24.5 L48 15.5" /> : null}
    </svg>
  );
}

/** Flat stand-in for a saved bag that has no captured picture yet. */
export function PanelGlyph({ snapshot }: { snapshot: BagStudioSnapshot }) {
  const { plan } = deriveBag(snapshot);
  const shape = panelOutline(plan, snapshot.bodyRecipe, snapshot.boxyBoxingMethod ?? "pinch-french-seam");
  const width = Math.max(1, shape.maxX - shape.minX), height = Math.max(1, shape.height);
  const scale = Math.min(150 / width, 120 / height);
  const x = (value: number) => 100 + (value - shape.minX - width / 2) * scale;
  const y = (value: number) => 80 + (value - height / 2) * scale;
  return (
    <svg viewBox="0 0 200 160" aria-hidden="true">
      <path d={pathFrom(shape.cut, x, y)} fill={(snapshot.fabrics ?? defaultFabrics).outer.color} />
      {shape.stitch.map((points, index) => <path key={index} d={pathFrom(points, x, y, false)} fill="none" stroke="#fff" strokeOpacity=".7" strokeDasharray="4 3" />)}
    </svg>
  );
}

const iconPaths = {
  undo: "M9 7 L4 12 L9 17 M4 12 H14 C18 12 20 15 20 18",
  redo: "M15 7 L20 12 L15 17 M20 12 H10 C6 12 4 15 4 18",
  check: "M5 12.5 L10 17.5 L19 7",
  more: "M5 12 H5.01 M12 12 H12.01 M19 12 H19.01",
  back: "M14 6 L8 12 L14 18",
  next: "M10 6 L16 12 L10 18",
  ruler: "M3 15 L15 3 L21 9 L9 21 Z M8 10 L10.5 12.5 M11 7 L14 10 M14 4.5 L16 6.5",
  phone: "M8 3 H16 V21 H8 Z M11 18 H13",
  alert: "M12 4 L21 20 H3 Z M12 10 V14.5 M12 17.4 V17.5",
  plus: "M12 5 V19 M5 12 H19",
  print: "M7 9 V4 H17 V9 M7 17 H4 V9 H20 V17 H17 M7 14 H17 V20 H7 Z",
  link: "M10 14 C8 12 8 9.5 10 7.5 L12.5 5 C14.5 3 17.5 3 19.2 4.8 C21 6.5 21 9.5 19 11.5 L17.5 13 M14 10 C16 12 16 14.5 14 16.5 L11.5 19 C9.5 21 6.5 21 4.8 19.2 C3 17.5 3 14.5 5 12.5 L6.5 11",
  download: "M12 4 V15 M7 10.5 L12 15.5 L17 10.5 M5 20 H19",
  copy: "M8 8 H19 V20 H8 Z M5 16 V4 H15",
  close: "M6 6 L18 18 M18 6 L6 18",
} as const;

export function Icon({ name }: { name: keyof typeof iconPaths }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d={iconPaths[name]} {...line} strokeWidth={name === "more" ? 2.8 : 1.8} /></svg>;
}
