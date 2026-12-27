import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { Race, type CarModel } from "@toli/shared";
import { Kart } from "../../three/models";
import { usePageVisible } from "../../three/support";
import { LOOKS, type Look } from "./looks";
import type { RaceStore } from "./raceStore";

/** Flat matt colours for everything around the cars: the ground fills most of the screen, so it has to be cheap to draw. */
const matt = new Map<string, THREE.MeshLambertMaterial>();
function mat(color: string) {
  let m = matt.get(color);
  if (!m) matt.set(color, (m = new THREE.MeshLambertMaterial({ color, flatShading: true })));
  return m;
}

export interface RacerLook {
  id: string;
  model: CarModel;
  color: number;
  name: string;
}

/**
 * The 3D race: a low-poly circuit with kerbs, checkpoint gates, boost pads, a
 * chequered line and scenery for each circuit, a chase camera on your car, and every other car drawn from
 * the server's snapshots. Everything is built from primitives in code.
 */
export default memo(function RaceCanvas3D({ store, racers, follow, nextCheckpoint, trackId }: { store: RaceStore; racers: RacerLook[]; follow: string | null; nextCheckpoint: MutableRefObject<number>; trackId: Race.TrackId }) {
  const visible = usePageVisible();
  const look = LOOKS[trackId];
  const ids = useMemo(() => racers.map((x) => x.id), [racers]);
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={visible ? "always" : "never"}
      camera={{ position: [0, 30, 40], fov: 60, near: 0.5, far: 600 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl, scene }) => {
        gl.setClearColor(look.sky);
        scene.fog = new THREE.Fog(look.sky, 90, 270);
      }}
    >
      <Sharpness />
      <ambientLight intensity={1.0} />
      <hemisphereLight args={[look.light, look.ground, 1.2]} />
      <directionalLight position={[40, 80, 30]} intensity={2.0} />
      <Track track={store.track} look={look} nextCheckpoint={nextCheckpoint} />
      {racers.map((r) => (
        <Car key={r.id} store={store} look={r} />
      ))}
      <Smoke store={store} ids={ids} />
      <ChaseCam store={store} follow={follow} />
    </Canvas>
  );
});

/** On a phone that can't keep up, draw fewer pixels: a slightly softer picture that moves smoothly beats a sharp one that stutters. */
function Sharpness() {
  const { setDpr } = useThree();
  const now = useRef({ time: 0, frames: 0, warm: false, dpr: Math.min(1.5, Math.max(1, window.devicePixelRatio || 1)) });
  useFrame((_, dt) => {
    const s = now.current;
    if (dt > 0.3) return; // loading, or the tab was hidden
    s.time += dt;
    s.frames += 1;
    if (s.time < 1) return;
    const fps = s.frames / s.time;
    s.time = s.frames = 0;
    if (!s.warm) return void (s.warm = true); // the first second is spent getting ready
    if (fps < 45 && s.dpr > 0.7) setDpr((s.dpr = Math.max(0.7, s.dpr * 0.82)));
  });
  return null;
}

function ribbon(track: Race.Track, offsetA: number, offsetB: number, y: number, colors?: (i: number) => THREE.Color) {
  const { pts, tan } = track;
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

function Track({ track, look, nextCheckpoint }: { track: Race.Track; look: Look; nextCheckpoint: MutableRefObject<number> }) {
  const hw = track.halfWidth;
  const road = useMemo(() => ribbon(track, hw, -hw, 0.02), [track, hw]);
  const [ka, kb] = look.kerb.map((c) => new THREE.Color(c));
  const ivory = new THREE.Color("#f5f3ed"), road2 = new THREE.Color(look.road);
  const kerbL = useMemo(() => ribbon(track, hw + 1.2, hw, 0.04, (i) => (i % 2 ? ka : kb)), [track, look, hw]);
  const kerbR = useMemo(() => ribbon(track, -hw, -hw - 1.2, 0.04, (i) => (i % 2 ? ka : kb)), [track, look, hw]);
  const centre = useMemo(() => ribbon(track, 0.18, -0.18, 0.03, (i) => (i % 4 < 2 ? ivory : road2)), [track, look]);
  const kerbMat = useMemo(() => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), []);
  const roadMat = useMemo(() => new THREE.MeshLambertMaterial({ color: look.road, side: THREE.DoubleSide }), [look]);

  const start = track.pts[track.start], startTan = track.tan[track.start];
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} material={mat(look.ground)}>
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
          <meshLambertMaterial map={checker} />
        </mesh>
        <Gate width={hw * 2 + 3} color="#242824" bar="#39b8ad" label />
      </group>
      {track.checkpoints.map((ci, k) => (
        <CheckpointGate key={ci} track={track} index={ci} n={k + 1} nextCheckpoint={nextCheckpoint} />
      ))}
      {track.pads.map((pad) => (
        <Pad key={pad.idx} track={track} pad={pad} />
      ))}
      <Scenery track={track} look={look} />
    </group>
  );
}

/** Three arrows on the road. Drive over them for a push. */
function Pad({ track, pad }: { track: Race.Track; pad: Race.Track["pads"][number] }) {
  const p = track.pts[pad.idx], t = track.tan[pad.idx];
  const arrow = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-2.4, -0.9);
    s.lineTo(0, 0.7);
    s.lineTo(2.4, -0.9);
    s.lineTo(2.4, 0.3);
    s.lineTo(0, 1.9);
    s.lineTo(-2.4, 0.3);
    return new THREE.ShapeGeometry(s);
  }, []);
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (glow.current) glow.current.opacity = 0.7 + 0.3 * Math.sin(clock.elapsedTime * 6);
  });
  return (
    <group position={[p.x - t.z * pad.side, 0.06, p.z + t.x * pad.side]} rotation={[0, Math.atan2(t.x, t.z), 0]}>
      {[-2.4, 0, 2.4].map((z, i) => (
        <mesh key={z} geometry={arrow} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]}>
          {i === 0 ? <meshBasicMaterial ref={glow} color="#ffb52b" transparent side={THREE.DoubleSide} /> : <meshBasicMaterial color="#ffb52b" side={THREE.DoubleSide} />}
        </mesh>
      ))}
    </group>
  );
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(2, 4.6, 7),
  trunk: new THREE.CylinderGeometry(0.35, 0.45, 1.8, 6),
  rock: new THREE.DodecahedronGeometry(1, 0),
};

/** One instanced mesh for many copies: cheap on a phone. */
function Copies({ geo, items }: { geo: THREE.BufferGeometry; items: Array<{ p: [number, number, number]; s: [number, number, number]; ry: number; c: string }> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => new THREE.MeshLambertMaterial({ flatShading: true }), []);
  useEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    items.forEach((it, i) => {
      m.compose(new THREE.Vector3(...it.p), q.setFromAxisAngle(up, it.ry), new THREE.Vector3(...it.s));
      ref.current?.setMatrixAt(i, m);
      ref.current?.setColorAt(i, new THREE.Color(it.c));
    });
    if (!ref.current) return;
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[geo, material, items.length]} />;
}

/** Things beside the road, from a fixed seed so everyone sees the same place. */
function Scenery({ track, look }: { track: Race.Track; look: Look }) {
  const spots = useMemo(() => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const out: Array<{ x: number; z: number; a: number; b: number; c: number }> = [];
    const clear = look.scenery === "containers" ? 17 : 9;
    for (let tries = 0; out.length < (look.scenery === "containers" ? 46 : 130) && tries < 5000; tries++) {
      const x = (rnd() - 0.5) * 340, z = (rnd() - 0.5) * 270;
      let near = Infinity;
      for (const p of track.pts) near = Math.min(near, (p.x - x) ** 2 + (p.z - z) ** 2);
      if (near > (track.halfWidth + clear) ** 2) out.push({ x, z, a: rnd(), b: rnd(), c: rnd() });
    }
    return out;
  }, [track, look]);

  const parts = useMemo(() => {
    type Item = { p: [number, number, number]; s: [number, number, number]; ry: number; c: string };
    if (look.scenery === "trees")
      return [
        { geo: GEO.cone, items: spots.map(({ x, z, a }): Item => ({ p: [x, 3.2 * (0.7 + a * 0.8), z], s: [0.7 + a * 0.8, 0.7 + a * 0.8, 0.7 + a * 0.8], ry: a * 6, c: look.props[0] })) },
        { geo: GEO.trunk, items: spots.map(({ x, z, a }): Item => ({ p: [x, 0.9 * (0.7 + a * 0.8), z], s: [0.7 + a * 0.8, 0.7 + a * 0.8, 0.7 + a * 0.8], ry: 0, c: look.props[1] })) },
      ];
    if (look.scenery === "containers")
      return [
        {
          geo: GEO.box,
          // Stacks of one to three containers, in rows along the quay.
          items: spots.flatMap(({ x, z, a, b, c }): Item[] => Array.from({ length: 1 + Math.floor(a * 3) }, (_, k) => ({ p: [x + (k ? (b - 0.5) * 2 : 0), 1.6 + k * 3.2, z], s: [4, 3.2, 11], ry: b < 0.5 ? 0 : Math.PI / 2, c: look.props[Math.floor(c * 97 + k * 3) % look.props.length] }))),
        },
      ];
    return [
      { geo: GEO.rock, items: spots.slice(0, 90).map(({ x, z, a, b, c }): Item => ({ p: [x, (0.6 + a * 2.2) * 0.45, z], s: [1.2 + b * 3, 0.6 + a * 2.2, 1.2 + c * 3], ry: b * 6, c: look.props[a > 0.5 ? 0 : 1] })) },
      { geo: GEO.box, items: spots.slice(90).flatMap(({ x, z, a }): Item[] => [{ p: [x, 1.9 + a, z], s: [0.7, 3.8 + a * 2, 0.7], ry: a, c: look.props[2] }, { p: [x + 0.8, 2.4 + a, z], s: [1.4, 0.5, 0.5], ry: a, c: look.props[2] }]) },
    ];
  }, [spots, look]);
  return (
    <>
      {parts.map((x, i) => (
        <Copies key={i} geo={x.geo} items={x.items} />
      ))}
      {look.water && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -206]} material={mat(look.water)}>
          <planeGeometry args={[700, 210]} />
        </mesh>
      )}
    </>
  );
}

const PUFFS = 48;
/** Tyre smoke behind anyone drifting: one small pool shared by all the cars. */
function Smoke({ store, ids }: { store: RaceStore; ids: string[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const pool = useRef(Array.from({ length: PUFFS }, () => ({ x: 0, y: -9, z: 0, age: 9 })));
  const next = useRef(0);
  const due = useRef(0);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, dt) => {
    due.current += dt;
    if (due.current > 0.045) {
      due.current = 0;
      for (const id of ids) {
        const p = store.pose(id);
        if (!p || Math.abs(p.charge) < 0.08) continue;
        for (const w of [-0.9, 0.9]) {
          const q = pool.current[next.current++ % PUFFS];
          const cx = Math.cos(p.h), sx = Math.sin(p.h);
          Object.assign(q, { x: p.x + cx * w - sx * 1.2, y: 0.4, z: p.z - sx * w - cx * 1.2, age: 0 });
        }
      }
    }
    pool.current.forEach((q, i) => {
      q.age += dt;
      const k = Math.min(1, q.age / 0.5);
      const s = q.age > 0.5 ? 0 : 0.22 + k * 0.55;
      m.makeScale(s, s, s).setPosition(q.x, q.y + k * 0.9, q.z);
      ref.current?.setMatrixAt(i, m);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[GEO.rock, undefined, PUFFS]} frustumCulled={false}>
      <meshBasicMaterial color="#ffffff" transparent opacity={0.26} depthWrite={false} />
    </instancedMesh>
  );
}

function Gate({ width, color, bar }: { width: number; color: string; bar: string; label?: boolean }) {
  return (
    <group>
      <mesh position={[-width / 2, 3, 0]} material={mat(color)}>
        <boxGeometry args={[0.6, 6, 0.6]} />
      </mesh>
      <mesh position={[width / 2, 3, 0]} material={mat(color)}>
        <boxGeometry args={[0.6, 6, 0.6]} />
      </mesh>
      <mesh position={[0, 6.2, 0]} material={mat(bar)}>
        <boxGeometry args={[width + 0.6, 1.0, 0.5]} />
      </mesh>
    </group>
  );
}

function CheckpointGate({ track, index, n, nextCheckpoint }: { track: Race.Track; index: number; n: number; nextCheckpoint: MutableRefObject<number> }) {
  const p = track.pts[index], t = track.tan[index];
  const hw = track.halfWidth;
  const barRef = useRef<THREE.Mesh>(null);
  const on = useMemo(() => mat("#39b8ad"), []);
  const off = useMemo(() => mat("#8a8f98"), []);
  useFrame(() => {
    if (barRef.current) barRef.current.material = nextCheckpoint.current === n ? on : off;
  });
  const w = hw * 2 + 3;
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, Math.atan2(t.x, t.z), 0]}>
      <mesh position={[-w / 2, 2.4, 0]} material={mat("#f5f3ed")}>
        <boxGeometry args={[0.4, 4.8, 0.4]} />
      </mesh>
      <mesh position={[w / 2, 2.4, 0]} material={mat("#f5f3ed")}>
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
  const lean = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Group>(null);
  const spark = useRef<THREE.Mesh>(null);
  const speed = useRef(0);
  useFrame((_, dt) => {
    const p = store.pose(look.id);
    if (!g.current) return;
    g.current.visible = !!p;
    if (!p) return;
    g.current.position.set(p.x, 0, p.z);
    g.current.rotation.y = p.h;
    speed.current = p.v;
    // The tail swings out while drifting. The road position is the server's; this is only how the car sits on it.
    if (lean.current) {
      const want = p.charge ? Math.sign(p.charge) * Math.min(0.55, 0.22 + Math.abs(p.charge) * 0.25) : 0;
      lean.current.rotation.y += (want - lean.current.rotation.y) * Math.min(1, dt * 9);
    }
    if (flame.current) {
      flame.current.visible = p.boost > 0;
      flame.current.scale.z = 0.8 + Math.random() * 0.7;
    }
    // Sparks under the back: white while charging, gold once it's worth letting go.
    if (spark.current) {
      const c = Math.abs(p.charge);
      spark.current.visible = c > 0.12;
      spark.current.position.x = Math.random() < 0.5 ? -0.8 : 0.8;
      spark.current.scale.setScalar(0.12 + Math.random() * 0.16 + c * 0.1);
      (spark.current.material as THREE.MeshBasicMaterial).color.set(c >= Race.PHYS.chargeMin ? "#ffb52b" : "#ffffff");
    }
  });
  return (
    <group ref={g} visible={false}>
      <group ref={lean}>
        <Kart model={look.model} color={look.color} speed={speed} />
        <group ref={flame} position={[0, 0.6, -1.5]} visible={false}>
          {[-0.4, 0.4].map((x) => (
            <mesh key={x} position={[x, 0, -0.7]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.24, 1.5, 6]} />
              <meshBasicMaterial color="#ffb52b" />
            </mesh>
          ))}
        </group>
        <mesh ref={spark} geometry={GEO.rock} position={[0, 0.18, -1.35]} visible={false}>
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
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
  const to = useRef(new THREE.Vector3());
  const at = useRef(new THREE.Vector3());
  const ready = useRef(false);
  useFrame((_, dt) => {
    const id = follow ?? store.latest()?.order[0] ?? null;
    const p = id ? store.pose(id) : null;
    if (!p) return;
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const speedPull = Math.min(1, Math.abs(p.v) / Race.PHYS.maxSpeed);
    const back = 9.5 + speedPull * 2.5;
    const want = to.current.set(p.x - fx * back, 4.6 + speedPull * 0.6, p.z - fz * back);
    const target = at.current.set(p.x + fx * 5, 1.2, p.z + fz * 5);
    const k = ready.current ? 1 - Math.exp(-dt * 6) : 1;
    camera.position.lerp(want, k);
    look.current.lerp(target, ready.current ? 1 - Math.exp(-dt * 10) : 1);
    camera.lookAt(look.current);
    // A boost pushes the view wider for a moment.
    const cam = camera as THREE.PerspectiveCamera;
    const fov = p.boost > 0 ? 72 : 60;
    if (Math.abs(cam.fov - fov) > 0.1) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 5);
      cam.updateProjectionMatrix();
    }
    ready.current = true;
  });
  return null;
}
