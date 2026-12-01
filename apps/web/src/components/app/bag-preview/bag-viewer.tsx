"use client";

import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Html, Lightformer, Line, OrbitControls, RoundedBox } from "@react-three/drei";
import { MathUtils, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { finishedSize, inches } from "@/components/app/bag-studio/format";
import { BagModel3D, type BagModelProps } from "./bag-model-3d";
import { getBagModel, type BagModel } from "./model-geometry";
import styles from "./bag-viewer.module.css";

export type CameraView = "front" | "side" | "back" | "top" | "home";
export type BagViewerHandle = { view: (view: CameraView) => void; zoom: (factor: number) => void; capture: () => string | null };

export type BagViewerProps = BagModelProps & {
  yaw: number;
  onYawChange?: (yaw: number) => void;
  /** Dimension lines around the bag. */
  measurements: boolean;
  /** A phone standing beside the bag, to judge its real size. */
  scaleObject: boolean;
  handleRef?: RefObject<BagViewerHandle | null>;
  background?: string;
};

const HOME_POLAR = 1.2;
const HOME_DISTANCE = 10.4;
const viewMemoryKey = "monosyth:bag-studio:3d-camera-v3";
const views: Record<CameraView, { yaw?: number; polar: number; distance?: number }> = {
  front: { yaw: 0, polar: Math.PI / 2 - 0.02 },
  side: { yaw: 90, polar: Math.PI / 2 - 0.02 },
  back: { yaw: 180, polar: Math.PI / 2 - 0.02 },
  top: { yaw: 0, polar: 0.34 },
  home: { yaw: 30, polar: HOME_POLAR, distance: HOME_DISTANCE },
};

function Rig({ targetY, yaw, onYawChange, handleRef }: { targetY: number; yaw: number; onYawChange?: (yaw: number) => void; handleRef?: RefObject<BagViewerHandle | null> }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, gl, scene, invalidate, size } = useThree();
  // A tall, narrow stage would cut off the sides, so it zooms out to keep the whole bag in view.
  useEffect(() => {
    const zoom = Math.min(1, size.width / Math.max(1, size.height) / 0.98);
    Object.assign(camera, { zoom });
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, size.height, size.width]);
  const reported = useRef(yaw);
  const callback = useRef(onYawChange);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { callback.current = onYawChange; }, [onYawChange]);

  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    let polar = HOME_POLAR, distance = HOME_DISTANCE;
    try {
      const saved = JSON.parse(localStorage.getItem(viewMemoryKey) ?? "null");
      if (saved && Number.isFinite(saved.polar) && Number.isFinite(saved.distance)) {
        polar = MathUtils.clamp(saved.polar, 0.2, Math.PI / 2);
        distance = MathUtils.clamp(saved.distance, 5, 16);
      }
    } catch { /* A remembered angle is optional. */ }
    camera.position.setFromSphericalCoords(distance, polar, MathUtils.degToRad(reported.current)).add(new Vector3(0, targetY, 0));
    orbit.target.set(0, targetY, 0);
    orbit.update();
    invalidate();
  }, [camera, targetY, invalidate]);

  useEffect(() => {
    const orbit = controls.current;
    if (!orbit || Math.abs(yaw - reported.current) < 0.05) return;
    reported.current = yaw;
    orbit.setAzimuthalAngle(MathUtils.degToRad(yaw));
    orbit.update();
    invalidate();
  }, [yaw, invalidate]);

  useEffect(() => {
    if (!handleRef) return;
    handleRef.current = {
      view: (name) => {
        const orbit = controls.current;
        if (!orbit) return;
        const { yaw: turn, polar, distance } = views[name];
        const length = distance ?? orbit.getDistance();
        const angle = turn === undefined ? orbit.getAzimuthalAngle() : MathUtils.degToRad(turn);
        camera.position.setFromSphericalCoords(length, polar, angle).add(orbit.target);
        orbit.update();
        invalidate();
      },
      zoom: (factor) => {
        const orbit = controls.current;
        if (!orbit) return;
        camera.position.sub(orbit.target).multiplyScalar(factor).clampLength(5, 16).add(orbit.target);
        orbit.update();
        invalidate();
      },
      capture: () => {
        try {
          const keep = camera.position.clone();
          camera.position.setFromSphericalCoords(9.2, HOME_POLAR, MathUtils.degToRad(30)).add(new Vector3(0, targetY, 0));
          camera.lookAt(0, targetY, 0);
          camera.updateMatrixWorld();
          const hidden = ["annotations", "scale-phone"].flatMap((name) => scene.getObjectByName(name) ?? []);
          for (const object of hidden) object.visible = false;
          gl.render(scene, camera);
          const source = gl.domElement;
          const side = Math.min(source.width, source.height);
          const out = document.createElement("canvas");
          out.width = out.height = 320;
          out.getContext("2d")?.drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, 320, 320);
          for (const object of hidden) object.visible = true;
          camera.position.copy(keep);
          camera.lookAt(0, targetY, 0);
          camera.updateMatrixWorld();
          invalidate();
          return out.toDataURL("image/jpeg", 0.82);
        } catch { return null; }
      },
    };
    const owner = handleRef;
    return () => { owner.current = null; };
  }, [camera, gl, handleRef, invalidate, scene, targetY]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const remember = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const orbit = controls.current;
      if (!orbit) return;
      const next = ((MathUtils.radToDeg(orbit.getAzimuthalAngle()) % 360) + 360) % 360;
      if (Math.abs(next - reported.current) > 0.05) { reported.current = next; callback.current?.(next); }
      try { localStorage.setItem(viewMemoryKey, JSON.stringify({ polar: orbit.getPolarAngle(), distance: orbit.getDistance() })); } catch { /* Storage may be unavailable. */ }
    }, 250);
  };
  return <OrbitControls ref={controls} makeDefault target={[0, targetY, 0]} enablePan={false} enableDamping dampingFactor={0.1} minDistance={5} maxDistance={16} minPolarAngle={0.2} maxPolarAngle={Math.PI / 2 + 0.25} rotateSpeed={0.7} zoomSpeed={0.7} onChange={remember} />;
}

function Dimension({ from, to, label }: { from: [number, number, number]; to: [number, number, number]; label: string }) {
  const middle: [number, number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  return <group>
    <Line points={[from, to]} color="#1e1b16" lineWidth={1.1} transparent opacity={0.5} />
    {[from, to].map((end, index) => <mesh key={index} position={end}><sphereGeometry args={[0.032, 12, 12]} /><meshBasicMaterial color="#1e1b16" /></mesh>)}
    <Html position={middle} center zIndexRange={[4, 0]} className={styles.dimension}>{label}</Html>
  </group>;
}

function Annotations({ model, props }: { model: BagModel; props: BagViewerProps }) {
  const s = model.scale;
  const w = model.width * s, h = model.height * s, d = model.depth * s;
  const gap = 0.32;
  const { plan } = props;
  return <group name="annotations">
    {props.measurements && <>
      <Dimension from={[-w / 2, 0.02, d / 2 + gap]} to={[w / 2, 0.02, d / 2 + gap]} label={inches(plan.finishedBaseWidth)} />
      <Dimension from={[w / 2 + gap, 0.02, d / 2]} to={[w / 2 + gap, 0.02, -d / 2]} label={inches(plan.finishedDepth)} />
      <Dimension from={[-w / 2 - gap, 0, d / 2]} to={[-w / 2 - gap, h, d / 2]} label={inches(plan.finishedHeight)} />
    </>}
  </group>;
}

function Phone({ model }: { model: BagModel }) {
  const s = model.scale;
  const x = Math.max(model.width, model.topWidth) * s / 2 + 2.4 * s + 0.35;
  return <group name="scale-phone" position={[x, 3.05 * s, model.depth * s * 0.15]} rotation={[-0.06, -0.25, 0]} scale={s}>
    <RoundedBox args={[2.95, 6.1, 0.32]} radius={0.15} smoothness={4} castShadow><meshStandardMaterial color="#2b2a28" roughness={0.4} /></RoundedBox>
    <mesh position={[0, 0, 0.17]}><planeGeometry args={[2.68, 5.8]} /><meshStandardMaterial color="#8fb0ac" roughness={0.25} /></mesh>
  </group>;
}

export default function BagViewer(props: BagViewerProps) {
  const { plan, bodyRecipe, closure, options, hasHandles, structure, measurements, scaleObject, handleRef, yaw, onYawChange, background = "#e9e2d6" } = props;
  const [lost, setLost] = useState(false);
  const [key, setKey] = useState(0);
  const model = useMemo(() => getBagModel(plan, bodyRecipe, closure, options, { handles: hasHandles, structure }), [plan, bodyRecipe, closure, options, hasHandles, structure]);
  const size = finishedSize(plan, bodyRecipe);

  function keyboard(event: KeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "ArrowLeft") onYawChange?.((yaw + 350) % 360);
    else if (event.key === "ArrowRight") onYawChange?.((yaw + 10) % 360);
    else if (event.key === "+" || event.key === "=") handleRef?.current?.zoom(0.87);
    else if (event.key === "-") handleRef?.current?.zoom(1.15);
    else if (event.key === "Home") handleRef?.current?.view("home");
    else return;
    event.preventDefault();
  }

  if (lost) {
    return <div className={styles.message} role="status"><p>The 3D view paused to free up memory.</p><button type="button" onClick={() => { setLost(false); setKey((value) => value + 1); }}>Show it again</button></div>;
  }
  return <div className={styles.viewer} tabIndex={0} onKeyDown={keyboard} role="img" aria-label={`3D bag, ${size}. Drag to turn it, scroll or pinch to zoom. Arrow keys turn it, plus and minus zoom, Home resets.`}>
    <Canvas key={key} shadows frameloop="demand" dpr={[1, 2]} camera={{ fov: 34, near: 0.05, far: 100, position: [5, 4, 8] }} gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true }}
      fallback={<div className={styles.message}>This device cannot show 3D. The flat pattern and cutting plan still work.</div>}
      onCreated={({ gl }) => { gl.domElement.addEventListener("webglcontextlost", (event) => { event.preventDefault(); setLost(true); }, { once: true }); }}>
      <color attach="background" args={[background]} />
      <Suspense fallback={null}>
        <ambientLight intensity={1} />
        <directionalLight position={[-4.5, 8, 6]} intensity={1.75} color="#fff3e0" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={8} shadow-camera-bottom={-4} shadow-normalBias={0.035} shadow-radius={5} />
        <directionalLight position={[6, 3, -2]} intensity={0.9} color="#e8f0f2" />
        <Environment resolution={128} frames={1}>
          <Lightformer intensity={2.2} position={[-5, 5, 4]} scale={[6, 7, 1]} rotation={[0, Math.PI / 4, 0]} />
          <Lightformer intensity={1.4} position={[5, 3, 3]} scale={[4, 6, 1]} rotation={[0, -Math.PI / 4, 0]} />
          <Lightformer intensity={1.5} position={[0, 7, 0]} scale={[6, 6, 1]} rotation={[Math.PI / 2, 0, 0]} />
        </Environment>
        {/* Redrawn with each demanded frame. Remounting it instead would leak its render targets. */}
        <ContactShadows position={[0, -0.03, 0]} opacity={0.5} scale={15} blur={2.4} far={5} resolution={384} color="#4a3a22" />
        <BagModel3D {...props} />
        <Annotations model={model} props={props} />
        {scaleObject && <Phone model={model} />}
        <Rig targetY={model.totalHeight * model.scale * 0.46} yaw={yaw} onYawChange={onYawChange} handleRef={handleRef} />
      </Suspense>
    </Canvas>
    {measurements ? <span className={styles.srOnly}>{size}</span> : null}
  </div>;
}
