"use client";

import { CameraControls, Edges, Grid } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { CAMERA, PLANE_Y, COL_W, type Column, type Grouping, type ParticleTarget } from "@/lib/cube";

const TEAL = new THREE.Color(0.36, 0.95, 0.84).multiplyScalar(1.25);
const NEUTRAL = new THREE.Color(0.85, 0.9, 1.0);
const DIM = new THREE.Color(0.11, 0.14, 0.2);
const RED = new THREE.Color(1.0, 0.2, 0.28).multiplyScalar(3.2);
const GREY = new THREE.Color(0.32, 0.35, 0.42);

const FUNNEL_TOP = 9;
const FUNNEL_BOTTOM = 6.4;
const STREAM_S = 3.4;

/** Label anchors: 3D points projected to DOM labels every frame (no nested React roots). */
export type Anchor = { pos: [number, number, number]; el: HTMLElement | null; on: boolean };
export type Anchors = Map<string, Anchor>;

const v3 = new THREE.Vector3();
function Projector({ anchors }: { anchors: Anchors }) {
  const { camera, size } = useThree();
  useFrame(() => {
    for (const a of anchors.values()) {
      if (!a.el) continue;
      v3.set(a.pos[0], a.pos[1], a.pos[2]).project(camera);
      const visible = a.on && v3.z < 1;
      a.el.style.opacity = visible ? "1" : "0";
      a.el.style.transform = `translate3d(${((v3.x + 1) / 2) * size.width}px, ${((1 - v3.y) / 2) * size.height}px, 0) translate(-50%, -50%)`;
    }
  });
  return null;
}

type Props = {
  anchors: Anchors;
  step: number;
  grouping: Grouping;
  columns: Column[];
  targets: ParticleTarget[];
  /** changes whenever the funnel should replay */
  streamKey: string;
};

function Particles({ targets, columns, grouping, streamKey }: Pick<Props, "targets" | "columns" | "grouping" | "streamKey">) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const n = targets.length;
  const pos = useRef<Float32Array>(new Float32Array(0));
  const col = useRef<Float32Array>(new Float32Array(0));
  const stage = useRef({ start: 0, changed: 0, key: "" });
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmp = useMemo(() => new THREE.Color(), []);
  const colByKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);

  // (re)allocate when the candidate count changes; particles start above the funnel
  if (pos.current.length !== n * 3) {
    pos.current = new Float32Array(n * 3);
    col.current = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.current.set([0, FUNNEL_TOP + 3, 0], i * 3);
      col.current.set([NEUTRAL.r, NEUTRAL.g, NEUTRAL.b], i * 3);
    }
  }

  useEffect(() => {
    stage.current.changed = performance.now();
    if (grouping === "funnel" && stage.current.key !== streamKey) {
      stage.current.key = streamKey;
      stage.current.start = performance.now();
      for (let i = 0; i < n; i++) pos.current.set([0, FUNNEL_TOP + 3, 0], i * 3);
    }
  }, [grouping, streamKey, n, targets]);

  useFrame((_, dtRaw) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(dtRaw, 0.05);
    const now = performance.now();
    const sinceStream = (now - stage.current.start) / 1000;
    const sinceChange = (now - stage.current.changed) / 1000;
    const p = pos.current;
    const c = col.current;
    for (let i = 0; i < n; i++) {
      const t = targets[i];
      let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      let scale = 1;
      let target = NEUTRAL;
      if (grouping === "funnel") {
        // analytic stream: fall → spiral down the funnel → arc to the passed / rejected pile
        const local = sinceStream - (i / n) * STREAM_S;
        const a0 = i * 2.39996323;
        if (local < 0) {
          scale = 0;
          x = Math.cos(a0) * 2.6; y = FUNNEL_TOP + 3; z = Math.sin(a0) * 2.6;
        } else if (local < 0.5) {
          const u = local / 0.5;
          x = Math.cos(a0) * 2.6; y = FUNNEL_TOP + 3 - 3 * u * u; z = Math.sin(a0) * 2.6;
        } else if (local < 1.3) {
          const u = (local - 0.5) / 0.8;
          const r = 2.6 + (0.35 - 2.6) * u;
          const a = a0 + u * Math.PI * 2.2;
          x = Math.cos(a) * r; y = FUNNEL_TOP + (FUNNEL_BOTTOM - FUNNEL_TOP) * u; z = Math.sin(a) * r;
        } else if (local < 2.2) {
          const u = (local - 1.3) / 0.9;
          const e = 1 - (1 - u) * (1 - u);
          x = t.pos[0] * e; z = t.pos[2] * e;
          y = FUNNEL_BOTTOM - 0.3 + (t.pos[1] - FUNNEL_BOTTOM + 0.3) * e + Math.sin(u * Math.PI) * 0.6;
          target = t.passed ? TEAL : DIM;
        } else {
          const k = 1 - Math.exp(-dt * 8);
          x += (t.pos[0] - x) * k; y += (t.pos[1] - y) * k; z += (t.pos[2] - z) * k;
          target = t.passed ? TEAL : DIM;
        }
      } else {
        // regroup with a stagger so the crowd flows instead of jumping
        const delay = ((i * 7919) % n) / n * 0.7;
        if (sinceChange > delay) {
          const k = 1 - Math.exp(-dt * 4.2);
          x += (t.pos[0] - x) * k; y += (t.pos[1] - y) * k; z += (t.pos[2] - z) * k;
        }
        const column = t.column ? colByKey.get(t.column) : undefined;
        target = !t.passed ? DIM : column?.insufficient ? GREY : column?.flagged ? RED : TEAL;
      }
      p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
      const kc = 1 - Math.exp(-dt * 3);
      c[i * 3] += (target.r - c[i * 3]) * kc;
      c[i * 3 + 1] += (target.g - c[i * 3 + 1]) * kc;
      c[i * 3 + 2] += (target.b - c[i * 3 + 2]) * kc;
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(scale * (t.passed ? 1 : 0.8));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, tmp.setRGB(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh key={n} ref={mesh} args={[undefined, undefined, n]} frustumCulled={false}>
      <icosahedronGeometry args={[0.085, 1]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function Funnel({ visible }: { visible: boolean }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!g.current) return;
    const s = g.current.scale.x + ((visible ? 1 : 0.001) - g.current.scale.x) * (1 - Math.exp(-dt * 5));
    g.current.scale.setScalar(s);
    g.current.visible = s > 0.01;
    g.current.rotation.y += dt * 0.25;
  });
  const h = FUNNEL_TOP - FUNNEL_BOTTOM;
  return (
    <>
      <group ref={g} position={[0, (FUNNEL_TOP + FUNNEL_BOTTOM) / 2, 0]}>
        <mesh>
          <cylinderGeometry args={[2.9, 0.42, h, 64, 1, true]} />
          <meshBasicMaterial color="#5eead4" transparent opacity={0.07} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[2.9, 0.42, h, 28, 6, true]} />
          <meshBasicMaterial color={new THREE.Color(0.36, 0.95, 0.84).multiplyScalar(1.6)} wireframe transparent opacity={0.35} toneMapped={false} />
        </mesh>
        <mesh position={[0, h / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.9, 0.035, 8, 96]} />
          <meshBasicMaterial color={new THREE.Color(0.36, 0.95, 0.84).multiplyScalar(2.4)} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

function ColumnMesh({ c, showFlag, anchors }: { c: Column; showFlag: boolean; anchors: Anchors }) {
  const g = useRef<THREE.Group>(null);
  const flagged = c.flagged && showFlag;
  useFrame((_, dt) => {
    if (!g.current) return;
    const k = 1 - Math.exp(-dt * 3.2);
    const next = g.current.scale.y + (c.height - g.current.scale.y) * k;
    g.current.scale.y = next;
    g.current.position.x += (c.x - g.current.position.x) * k;
    g.current.position.z += (c.z - g.current.position.z) * k;
    const a = anchors.get(`col:${c.key}`);
    if (a) a.pos = [g.current.position.x, next + 0.9, g.current.position.z];
  });
  const edge = flagged ? new THREE.Color(1, 0.3, 0.36).multiplyScalar(2.6) : c.insufficient ? new THREE.Color(0.45, 0.48, 0.55) : new THREE.Color(0.36, 0.95, 0.84).multiplyScalar(1.1);
  return (
    <group ref={g} position={[c.x, 0, c.z]} scale={[1, 0.05, 1]}>
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[COL_W, 1, COL_W]} />
        <meshBasicMaterial color={flagged ? "#ff4d61" : c.insufficient ? "#5b6170" : "#5eead4"} transparent opacity={flagged ? 0.16 : 0.06} depthWrite={false} />
        <Edges color={edge} toneMapped={false} />
      </mesh>
    </group>
  );
}

function FourFifthsPlane({ visible, wide }: { visible: boolean; wide: boolean }) {
  const g = useRef<THREE.Group>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    if (!g.current || !mat.current) return;
    const k = 1 - Math.exp(-dt * 4);
    mat.current.opacity += ((visible ? 0.13 : 0) - mat.current.opacity) * k;
    g.current.visible = mat.current.opacity > 0.005;
    const sx = wide ? 10.5 : 7.5;
    const sz = wide ? 6.6 : 3.4;
    g.current.scale.x += (sx - g.current.scale.x) * k;
    g.current.scale.z += (sz - g.current.scale.z) * k;
  });
  return (
    <group ref={g} position={[0, PLANE_Y, 0]} scale={[7.5, 1, 3.4]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={mat} color="#cfe9ff" transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#cfe9ff" wireframe transparent opacity={visible ? 0.0 : 0} />
        <Edges color={new THREE.Color(0.8, 0.92, 1).multiplyScalar(1.5)} toneMapped={false} />
      </mesh>
    </group>
  );
}

function CameraRig({ step }: { step: number }) {
  const ref = useRef<CameraControls>(null);
  useEffect(() => {
    const [px, py, pz, tx, ty, tz] = CAMERA[step];
    ref.current?.setLookAt(px, py, pz, tx, ty, tz, true);
  }, [step]);
  return <CameraControls ref={ref} makeDefault smoothTime={0.9} minDistance={6} maxDistance={30} maxPolarAngle={Math.PI * 0.49} />;
}

export function CubeScene({ anchors, step, grouping, columns, targets, streamKey }: Props) {
  const showFlag = step >= 3;
  return (
    <Canvas dpr={[1, 2]} camera={{ position: [0, 6.2, 17], fov: 42 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
      <color attach="background" args={["#06080d"]} />
      <fog attach="fog" args={["#06080d", 22, 42]} />
      <CameraRig step={step} />
      <Grid
        position={[0, 0, 0]}
        args={[40, 40]}
        cellSize={0.6}
        cellThickness={0.6}
        cellColor="#1a2230"
        sectionSize={3}
        sectionThickness={1}
        sectionColor="#24324a"
        fadeDistance={34}
        fadeStrength={1.4}
        infiniteGrid
      />
      <Funnel visible={grouping === "funnel"} />
      <Particles targets={targets} columns={columns} grouping={grouping} streamKey={streamKey} />
      {columns.map((c) => (
        <ColumnMesh key={c.key} c={c} showFlag={showFlag} anchors={anchors} />
      ))}
      <FourFifthsPlane visible={grouping !== "funnel"} wide={grouping === "intersection"} />
      <Projector anchors={anchors} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.7} />
        <Vignette eskil={false} offset={0.18} darkness={0.75} />
      </EffectComposer>
    </Canvas>
  );
}

