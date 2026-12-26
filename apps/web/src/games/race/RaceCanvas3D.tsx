import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { Race, type CarModel } from "@toli/shared";
import { Kart, mat } from "../../three/models";
import { usePageVisible } from "../../three/support";
import type { RaceStore } from "./raceStore";

export interface RacerLook {
  id: string;
  model: CarModel;
  color: number;
  name: string;
}

/**
 * The 3D race: a low-poly circuit with kerbs, checkpoint gates, a chequered
 * line and trees, a chase camera on your car, and every other car drawn from
 * the server's snapshots. Everything is built from primitives in code.
 */
export default function RaceCanvas3D({ store, racers, follow, nextCheckpoint }: { store: RaceStore; racers: RacerLook[]; follow: string | null; nextCheckpoint: MutableRefObject<number> }) {
  const visible = usePageVisible();
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={visible ? "always" : "never"}
      camera={{ position: [0, 30, 40], fov: 60, near: 0.5, far: 600 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl, scene }) => {
        gl.setClearColor("#9fc7d8");
        scene.fog = new THREE.Fog("#9fc7d8", 90, 260);
      }}
    >
      <ambientLight intensity={1.0} />
      <hemisphereLight args={["#fff8e7", "#3b5d3f", 1.2]} />
      <directionalLight position={[40, 80, 30]} intensity={2.0} />
      <Track nextCheckpoint={nextCheckpoint} />
      {racers.map((r) => (
        <Car key={r.id} store={store} look={r} />
      ))}
      <ChaseCam store={store} follow={follow} />
    </Canvas>
  );
}

function ribbon(offsetA: number, offsetB: number, y: number, colors?: (i: number) => THREE.Color) {
  const { pts, tan } = Race.TRACK;
  const n = pts.length;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const col = colors ? new Float32Array((n + 1) * 2 * 3) : null;
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const p = pts[i], t = tan[i];
    const nx = -t.z, nz = t.x;
    pos.set([p.x + nx * offsetA, y, p.z + nz * offsetA, p.x + nx * offsetB, y, p.z + nz * offsetB], k * 6);
    if (col && colors) {
      const c = colors(Math.floor(k / 2));
      col.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 6);
    }
  }
  const idx: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function Track({ nextCheckpoint }: { nextCheckpoint: MutableRefObject<number> }) {
  const hw = Race.TRACK.halfWidth;
  const road = useMemo(() => ribbon(hw, -hw, 0.02), [hw]);
  const coral = new THREE.Color("#ff786e"), ivory = new THREE.Color("#f5f3ed");
  const kerbL = useMemo(() => ribbon(hw + 1.2, hw, 0.04, (i) => (i % 2 ? coral : ivory)), [hw]);
  const kerbR = useMemo(() => ribbon(-hw, -hw - 1.2, 0.04, (i) => (i % 2 ? coral : ivory)), [hw]);
  const centre = useMemo(() => ribbon(0.18, -0.18, 0.03, (i) => (i % 4 < 2 ? ivory : new THREE.Color("#3a3f48"))), []);
  const kerbMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true, side: THREE.DoubleSide }), []);
  const roadMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3a3f48", roughness: 0.95, side: THREE.DoubleSide }), []);

  // Trees: one instanced mesh for all of them, placed off the road from a fixed seed.
  const trees = useMemo(() => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const spots: Array<[number, number, number]> = [];
    for (let tries = 0; spots.length < 140 && tries < 4000; tries++) {
      const x = (rnd() - 0.5) * 320, z = (rnd() - 0.5) * 260;
      let near = Infinity;
      for (const p of Race.TRACK.pts) near = Math.min(near, (p.x - x) ** 2 + (p.z - z) ** 2);
      if (near > (hw + 9) ** 2) spots.push([x, z, 0.7 + rnd() * 0.8]);
    }
    return spots;
  }, [hw]);
  const crown = useRef<THREE.InstancedMesh>(null);
  const trunk = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = new THREE.Matrix4();
    trees.forEach(([x, z, s], i) => {
      m.compose(new THREE.Vector3(x, 3.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      crown.current?.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(x, 0.9 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      trunk.current?.setMatrixAt(i, m);
    });
    if (crown.current) crown.current.instanceMatrix.needsUpdate = true;
    if (trunk.current) trunk.current.instanceMatrix.needsUpdate = true;
  }, [trees]);

  const start = Race.TRACK.pts[Race.TRACK.start], startTan = Race.TRACK.tan[Race.TRACK.start];
  const startRot = Math.atan2(startTan.x, startTan.z);
  const checker = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 16;
    const g = c.getContext("2d")!;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? "#242824" : "#f5f3ed";
      g.fillRect(x * 4, y * 4, 4, 4);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    return tex;
  }, []);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={mat("#4f7a4a", 1)}>
        <planeGeometry args={[700, 600]} />
      </mesh>
      <mesh geometry={road} material={roadMat} />
      <mesh geometry={centre} material={kerbMat} />
      <mesh geometry={kerbL} material={kerbMat} />
      <mesh geometry={kerbR} material={kerbMat} />
      {/* Start / finish line and gantry */}
      <group position={[start.x, 0, start.z]} rotation={[0, startRot, 0]}>
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[hw * 2, 2.2]} />
          <meshStandardMaterial map={checker} roughness={0.8} />
        </mesh>
        <Gate width={hw * 2 + 3} color="#242824" bar="#39b8ad" label />
      </group>
      {Race.TRACK.checkpoints.map((ci, k) => (
        <CheckpointGate key={ci} index={ci} n={k + 1} nextCheckpoint={nextCheckpoint} />
      ))}
      <instancedMesh ref={crown} args={[undefined, undefined, trees.length]} material={mat("#2f6b45", 0.9)}>
        <coneGeometry args={[2, 4.6, 7]} />
      </instancedMesh>
      <instancedMesh ref={trunk} args={[undefined, undefined, trees.length]} material={mat("#6b4f36", 0.9)}>
        <cylinderGeometry args={[0.35, 0.45, 1.8, 6]} />
      </instancedMesh>
    </group>
  );
}

function Gate({ width, color, bar }: { width: number; color: string; bar: string; label?: boolean }) {
  return (
    <group>
      <mesh position={[-width / 2, 3, 0]} material={mat(color, 0.6)}>
        <boxGeometry args={[0.6, 6, 0.6]} />
      </mesh>
      <mesh position={[width / 2, 3, 0]} material={mat(color, 0.6)}>
        <boxGeometry args={[0.6, 6, 0.6]} />
      </mesh>
      <mesh position={[0, 6.2, 0]} material={mat(bar, 0.5)}>
        <boxGeometry args={[width + 0.6, 1.0, 0.5]} />
      </mesh>
    </group>
  );
}

function CheckpointGate({ index, n, nextCheckpoint }: { index: number; n: number; nextCheckpoint: MutableRefObject<number> }) {
  const p = Race.TRACK.pts[index], t = Race.TRACK.tan[index];
  const hw = Race.TRACK.halfWidth;
  const barRef = useRef<THREE.Mesh>(null);
  const on = useMemo(() => mat("#39b8ad", 0.5), []);
  const off = useMemo(() => mat("#8a8f98", 0.7), []);
  useFrame(() => {
    if (barRef.current) barRef.current.material = nextCheckpoint.current === n ? on : off;
  });
  const w = hw * 2 + 3;
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, Math.atan2(t.x, t.z), 0]}>
      <mesh position={[-w / 2, 2.4, 0]} material={mat("#f5f3ed", 0.6)}>
        <boxGeometry args={[0.4, 4.8, 0.4]} />
      </mesh>
      <mesh position={[w / 2, 2.4, 0]} material={mat("#f5f3ed", 0.6)}>
        <boxGeometry args={[0.4, 4.8, 0.4]} />
      </mesh>
      <mesh ref={barRef} position={[0, 4.9, 0]} material={off}>
        <boxGeometry args={[w + 0.4, 0.5, 0.3]} />
      </mesh>
    </group>
  );
}

function Car({ store, look }: { store: RaceStore; look: RacerLook }) {
  const g = useRef<THREE.Group>(null);
  const speed = useRef(0);
  useFrame(() => {
    const p = store.pose(look.id);
    if (!g.current) return;
    g.current.visible = !!p;
    if (!p) return;
    g.current.position.set(p.x, 0, p.z);
    g.current.rotation.y = p.h;
    speed.current = p.v;
  });
  return (
    <group ref={g} visible={false}>
      <Kart model={look.model} color={look.color} speed={speed} />
      {/* A soft dark blob under the car instead of real shadows (cheap on phones). */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.6, 18]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.22} depthWrite={false} />
      </mesh>
    </group>
  );
}

function ChaseCam({ store, follow }: { store: RaceStore; follow: string | null }) {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3());
  const ready = useRef(false);
  useFrame((_, dt) => {
    store.settle(dt);
    const id = follow ?? store.latest()?.order[0] ?? null;
    const p = id ? store.pose(id) : null;
    if (!p) return;
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const speedPull = Math.min(1, Math.abs(p.v) / Race.PHYS.maxSpeed);
    const back = 9.5 + speedPull * 2.5;
    const want = new THREE.Vector3(p.x - fx * back, 4.6 + speedPull * 0.6, p.z - fz * back);
    const target = new THREE.Vector3(p.x + fx * 5, 1.2, p.z + fz * 5);
    const k = ready.current ? 1 - Math.exp(-dt * 6) : 1;
    camera.position.lerp(want, k);
    look.current.lerp(target, ready.current ? 1 - Math.exp(-dt * 10) : 1);
    camera.lookAt(look.current);
    ready.current = true;
  });
  return null;
}
