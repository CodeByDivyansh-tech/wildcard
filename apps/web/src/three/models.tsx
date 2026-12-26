import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { CarModel } from "@toli/shared";
import { PLAYER_HEX } from "./colors";

export { PLAYER_HEX };

/**
 * Low-poly models built from primitives: no model files to download, a few
 * hundred triangles each, so they run on a 4-year-old Android phone.
 */

const GRAPHITE = "#242824";
const IVORY = "#f5f3ed";

/** Shared materials: one per colour, reused by every car. */
const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, rough = 0.55, metal = 0.05) {
  const key = `${color}:${rough}:${metal}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true });
    matCache.set(key, m);
  }
  return m;
}

const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14);
wheelGeo.rotateZ(Math.PI / 2);
const hubGeo = new THREE.BoxGeometry(0.36, 0.5, 0.12);

function Wheel({ x, z, r = 1, spin }: { x: number; z: number; r?: number; spin: MutableRefObject<number> }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.rotation.x = spin.current;
  });
  return (
    <group position={[x, 0.42 * r, z]} scale={r}>
      <group ref={ref}>
        <mesh geometry={wheelGeo} material={mat(GRAPHITE, 0.9)} />
        <mesh geometry={hubGeo} material={mat("#8a8f98", 0.4, 0.3)} />
      </group>
    </group>
  );
}

/**
 * A kart, facing +z. `speed` (units/s) spins the wheels when given; `steer`
 * turns the front wheels a little.
 */
export function Kart({ model, color, speed, idleSpin = 0 }: { model: CarModel; color: number; speed?: MutableRefObject<number>; idleSpin?: number }) {
  const spin = useRef(0);
  useFrame((_, dt) => {
    const v = speed ? speed.current : idleSpin;
    spin.current += (v / 0.42) * Math.min(dt, 0.05);
  });
  const body = PLAYER_HEX[color] ?? PLAYER_HEX[1];
  const paint = mat(body, 0.45, 0.1);
  const dark = mat(GRAPHITE, 0.7);
  const light = mat(IVORY, 0.6);

  if (model === "buggy")
    return (
      <group>
        <mesh material={paint} position={[0, 0.85, 0]}>
          <boxGeometry args={[1.5, 0.5, 2.3]} />
        </mesh>
        <mesh material={dark} position={[0, 1.35, -0.15]}>
          <boxGeometry args={[1.2, 0.55, 1.1]} />
        </mesh>
        <mesh material={light} position={[0, 1.66, -0.15]}>
          <boxGeometry args={[1.34, 0.1, 1.24]} />
        </mesh>
        <mesh material={dark} position={[0, 0.85, 1.25]}>
          <boxGeometry args={[1.3, 0.3, 0.2]} />
        </mesh>
        <Wheel x={-0.92} z={0.85} r={1.25} spin={spin} />
        <Wheel x={0.92} z={0.85} r={1.25} spin={spin} />
        <Wheel x={-0.92} z={-0.85} r={1.25} spin={spin} />
        <Wheel x={0.92} z={-0.85} r={1.25} spin={spin} />
      </group>
    );

  if (model === "rocket")
    return (
      <group>
        <mesh material={paint} position={[0, 0.55, 0.1]}>
          <boxGeometry args={[1.1, 0.4, 3.0]} />
        </mesh>
        <mesh material={paint} position={[0, 0.55, 1.85]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.5, 0.9, 4]} />
        </mesh>
        <mesh material={dark} position={[0, 0.88, -0.2]}>
          <boxGeometry args={[0.7, 0.32, 0.9]} />
        </mesh>
        <mesh material={light} position={[0, 1.15, -1.25]}>
          <boxGeometry args={[0.12, 0.6, 0.6]} />
        </mesh>
        <mesh material={mat("#ff786e", 0.4)} position={[0, 0.55, -1.45]}>
          <boxGeometry args={[0.6, 0.2, 0.1]} />
        </mesh>
        <Wheel x={-0.72} z={1.0} r={0.85} spin={spin} />
        <Wheel x={0.72} z={1.0} r={0.85} spin={spin} />
        <Wheel x={-0.78} z={-0.95} r={1} spin={spin} />
        <Wheel x={0.78} z={-0.95} r={1} spin={spin} />
      </group>
    );

  // sprinter: low and wide, with a rear wing
  return (
    <group>
      <mesh material={paint} position={[0, 0.6, 0]}>
        <boxGeometry args={[1.6, 0.42, 2.6]} />
      </mesh>
      <mesh material={paint} position={[0, 0.62, 1.45]}>
        <boxGeometry args={[1.2, 0.3, 0.5]} />
      </mesh>
      <mesh material={dark} position={[0, 1.0, -0.2]}>
        <boxGeometry args={[1.0, 0.38, 1.0]} />
      </mesh>
      <mesh material={light} position={[0, 1.3, -1.25]}>
        <boxGeometry args={[1.7, 0.08, 0.42]} />
      </mesh>
      <mesh material={dark} position={[-0.6, 1.05, -1.25]}>
        <boxGeometry args={[0.08, 0.42, 0.3]} />
      </mesh>
      <mesh material={dark} position={[0.6, 1.05, -1.25]}>
        <boxGeometry args={[0.08, 0.42, 0.3]} />
      </mesh>
      <Wheel x={-0.9} z={0.9} spin={spin} />
      <Wheel x={0.9} z={0.9} spin={spin} />
      <Wheel x={-0.9} z={-0.9} spin={spin} />
      <Wheel x={0.9} z={-0.9} spin={spin} />
    </group>
  );
}

/** A Ludo token: a weighted base and a round head. */
export function Token({ color }: { color: string }) {
  const m = mat(color, 0.35, 0.05);
  return (
    <group>
      <mesh material={m} position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.42, 0.5, 0.36, 18]} />
      </mesh>
      <mesh material={m} position={[0, 0.58, 0]}>
        <cylinderGeometry args={[0.16, 0.3, 0.5, 14]} />
      </mesh>
      <mesh material={m} position={[0, 0.98, 0]}>
        <sphereGeometry args={[0.3, 16, 12]} />
      </mesh>
    </group>
  );
}

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** A die with real pips on all six faces (opposite faces add to 7). */
export function Die({ size = 1 }: { size?: number }) {
  const pip = useMemo(() => new THREE.SphereGeometry(0.09, 10, 8), []);
  const faces: Array<{ n: number; pos: [number, number, number]; rot: [number, number, number] }> = [
    { n: 1, pos: [0, 0.5, 0], rot: [-Math.PI / 2, 0, 0] },
    { n: 6, pos: [0, -0.5, 0], rot: [Math.PI / 2, 0, 0] },
    { n: 2, pos: [0, 0, 0.5], rot: [0, 0, 0] },
    { n: 5, pos: [0, 0, -0.5], rot: [0, Math.PI, 0] },
    { n: 3, pos: [0.5, 0, 0], rot: [0, Math.PI / 2, 0] },
    { n: 4, pos: [-0.5, 0, 0], rot: [0, -Math.PI / 2, 0] },
  ];
  return (
    <group scale={size}>
      <mesh material={mat(IVORY, 0.4)}>
        <boxGeometry args={[1, 1, 1]} />
      </mesh>
      {faces.map((f) => (
        <group key={f.n} position={f.pos} rotation={f.rot}>
          {PIPS[f.n].map(([x, y], i) => (
            <mesh key={i} geometry={pip} material={mat(f.n === 1 ? "#ff786e" : GRAPHITE, 0.6)} position={[x * 0.25, y * 0.25, -0.03]} scale={[1, 1, 0.5]} />
          ))}
        </group>
      ))}
    </group>
  );
}
