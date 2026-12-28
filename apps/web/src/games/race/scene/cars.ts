import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarModel } from "@toli/shared";
import { roundel } from "./surfaces";

/**
 * The three race cars, built in code. A body is a smooth skin over rounded
 * cross-sections, the way a real one is shaped. Everything that shares a
 * material is joined into one piece, so a car costs about eight draw calls.
 */

/** Player colours as car paint: the same hues as everywhere else, a little deeper so they hold up in sunlight. */
export const PAINT: Record<number, string> = { 1: "#d8391f", 2: "#1d9a55", 3: "#2162d6", 4: "#eab010", 5: "#7a41d4", 6: "#0f9c9c", 7: "#e0418a", 8: "#8d5d33" };

/** One cross-section: where along the car, half its width, bottom, top. */
type Rib = [z: number, half: number, bottom: number, top: number];

function skin(ribs: Rib[], square = 5, seg = 22, sub = 3) {
  const all: Rib[] = [];
  for (let i = 0; i < ribs.length - 1; i++) for (let k = 0; k < sub; k++) {
    const t = k / sub, t2 = t * t, t3 = t2 * t;
    const at = (j: number) => {
      const p = ribs[Math.max(0, i - 1)][j], a = ribs[i][j], b = ribs[i + 1][j], q = ribs[Math.min(ribs.length - 1, i + 2)][j];
      return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * (b - p) * 0.35 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * (q - a) * 0.35;
    };
    all.push([ribs[i][0] + (ribs[i + 1][0] - ribs[i][0]) * t, at(1), at(2), at(3)]);
  }
  all.push(ribs[ribs.length - 1]);
  const pos: number[] = [], idx: number[] = [], e = 2 / square, R = seg + 1;
  for (const [z, w, a, b] of all) for (let k = 0; k <= seg; k++) {
    const c = Math.cos((k / seg) * Math.PI * 2), s = Math.sin((k / seg) * Math.PI * 2);
    pos.push(w * Math.sign(c) * Math.abs(c) ** e, (a + b) / 2 + ((b - a) / 2) * Math.sign(s) * Math.abs(s) ** e, z);
  }
  for (let i = 0; i < all.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * R + k;
    idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R);
  }
  for (const back of [true, false]) {
    const rib = back ? all[0] : all[all.length - 1], from = back ? 0 : (all.length - 1) * R, mid = pos.length / 3;
    pos.push(0, (rib[2] + rib[3]) / 2, rib[0]);
    for (let k = 0; k < seg; k++) idx.push(...(back ? [mid, from + k + 1, from + k] : [mid, from + k, from + k + 1]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Put a piece in place, ready for joining. */
function put(g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const p = g.index ? g.toNonIndexed() : g;
  p.deleteAttribute("uv");
  return p.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const both = (f: (s: 1 | -1) => THREE.BufferGeometry) => [f(1), f(-1)];
/** A tube from one point to another. */
function bar(a: [number, number, number], b: [number, number, number], r = 0.03) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 7).toNonIndexed();
  g.deleteAttribute("uv");
  return g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
}

interface Shape {
  paint: THREE.BufferGeometry;
  dark: THREE.BufferGeometry;
  glass?: THREE.BufferGeometry;
  metal?: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  /** Where each number goes: position, turn (y, or "up"), size. */
  numbers: Array<[number, number, number, number | "up", number]>;
  /** x, z, size of each wheel; the first two steer. */
  wheels: Array<[number, number, number]>;
  /** How far the middle stripes reach, as a height above which they are painted. */
  stripeFrom: number;
  exhaust: Array<[number, number, number]>;
}

const WHEEL_R = 0.345;

/** Sprinter: a low coupe with a rear wing. */
function sprinter(): Shape {
  const X = 0.79, F = 1.16, R = -1.16;
  const mirror = (s: number) => put(skin([[-0.09, 0.09, 0.9, 1.0], [0, 0.11, 0.88, 1.02], [0.09, 0.06, 0.91, 0.99]], 3, 10, 2), s * 0.93, -0.02, 0.5);
  return {
    paint: join([
      put(skin([[-1.92, 0.74, 0.4, 0.72], [-1.8, 0.89, 0.3, 0.83], [-1.35, 0.955, 0.2, 0.9], [-0.7, 0.92, 0.17, 0.87], [0, 0.885, 0.17, 0.83], [0.62, 0.905, 0.17, 0.81], [1.15, 0.95, 0.19, 0.765], [1.6, 0.925, 0.2, 0.68], [1.86, 0.84, 0.22, 0.58], [1.99, 0.7, 0.25, 0.49]])),
      put(skin([[-1.12, 0.5, 1.1, 1.2], [-0.8, 0.57, 1.14, 1.27], [-0.3, 0.58, 1.17, 1.3], [0.12, 0.53, 1.12, 1.22]], 4, 18, 2)), // roof
      ...both((s) => bar([s * 0.57, 0.8, 0.66], [s * 0.52, 1.19, 0.14], 0.032)),
      ...both((s) => put(box(0.06, 0.42, 0.09), s * 0.61, 1.0, -0.42)),
      put(box(1.62, 0.045, 0.36), 0, 1.27, -1.72, 0.14),
      ...both((s) => put(box(0.03, 0.2, 0.42), s * 0.81, 1.2, -1.72)),
      ...[F, R].flatMap((z) => both((s) => put(new THREE.TorusGeometry(0.405, 0.042, 6, 16, Math.PI), s * 0.935, WHEEL_R, z, 0, Math.PI / 2))),
      ...both(mirror),
    ]),
    glass: put(skin([[-1.62, 0.5, 0.78, 0.86], [-1.1, 0.59, 0.78, 1.17], [-0.7, 0.62, 0.78, 1.25], [-0.2, 0.63, 0.78, 1.26], [0.14, 0.61, 0.76, 1.17], [0.86, 0.62, 0.7, 0.79]], 4.2, 20, 3)),
    dark: join([
      ...[F, R].flatMap((z) => both((s) => put(new THREE.CylinderGeometry(0.335, 0.335, 0.3, 16), s * 0.775, WHEEL_R + 0.055, z, 0, 0, Math.PI / 2))),
      put(box(1.5, 0.16, 0.3), 0, 0.25, -1.78),
      // Grille, side intakes and the lip under the nose.
      put(skin([[0, 0.5, 0.27, 0.42], [0.1, 0.46, 0.29, 0.4]], 4, 16, 1), 0, 0, 1.92),
      ...both((s) => put(skin([[0, 0.12, 0.27, 0.4], [0.1, 0.1, 0.29, 0.38]], 4, 12, 1), s * 0.7, 0, 1.8, 0, s * 0.45)),
      put(skin([[1.5, 0.93, 0.15, 0.2], [1.95, 0.8, 0.16, 0.2], [2.06, 0.62, 0.17, 0.2]], 6, 14, 2)),
      ...both((s) => put(box(0.06, 0.08, 2), s * 0.89, 0.18, 0)),
      ...both((s) => put(box(0.05, 0.36, 0.1), s * 0.5, 1.06, -1.68, 0.2)),
      put(box(0.34, 0.03, 0.5), 0, 0.785, 0.98, 0.09),
      ...[-0.4, -0.2, 0, 0.2, 0.4].map((x) => put(box(0.02, 0.16, 0.3), x, 0.24, -1.86)),
    ]),
    metal: join(both((s) => put(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 12, 1, true), s * 0.42, 0.27, -1.95, Math.PI / 2))),
    lamps: join(both((s) => put(skin([[-0.06, 0.13, -0.045, 0.045], [0.03, 0.17, -0.055, 0.055], [0.08, 0.1, -0.03, 0.03]], 2.6, 12, 2), s * 0.64, 0.575, 1.815, -0.35, s * 0.42))),
    tail: join([...both((s) => put(box(0.44, 0.075, 0.05), s * 0.52, 0.66, -1.9)), put(box(0.16, 0.05, 0.05), 0, 0.34, -1.95)]),
    numbers: [[0, 1.309, -0.45, "up", 0.62], [0.925, 0.53, 0, Math.PI / 2, 0.44], [-0.925, 0.53, 0, -Math.PI / 2, 0.44]],
    wheels: [[X + 0.035, F, 1], [-X - 0.035, F, 1], [X + 0.035, R, 1], [-X - 0.035, R, 1]],
    stripeFrom: 0.5,
    exhaust: [[0.42, 0.27, -2.05], [-0.42, 0.27, -2.05]],
  };
}

/** Buggy: big wheels, an open cage and a spare on the back. */
function buggy(): Shape {
  const X = 0.86, F = 1.02, R = -1.02, y0 = 0.98;
  const cage: THREE.BufferGeometry[] = both((s) => join([
    bar([s * 0.56, y0 - 0.06, 0.52], [s * 0.5, 1.62, 0.1], 0.042),
    bar([s * 0.5, 1.62, 0.1], [s * 0.5, 1.64, -0.62], 0.042),
    bar([s * 0.5, 1.64, -0.62], [s * 0.6, y0 - 0.05, -1.2], 0.042),
    bar([s * 0.5, 1.64, -0.62], [s * 0.58, y0 - 0.05, -0.6], 0.036),
  ]));
  return {
    paint: join([
      put(skin([[-1.45, 0.56, 0.66, 0.94], [-1.3, 0.66, 0.56, 1.0], [-0.8, 0.68, 0.46, 1.0], [0, 0.68, 0.44, 0.96], [0.55, 0.68, 0.46, 0.98], [1.0, 0.6, 0.52, 0.94], [1.38, 0.5, 0.58, 0.84], [1.52, 0.38, 0.62, 0.76]], 5, 20, 3)),
      // A guard over each wheel.
      ...[F, R].flatMap((z) => both((s) => put(skin([[-0.42, 0.17, -0.02, 0.02], [-0.2, 0.19, 0.1, 0.15], [0.14, 0.19, 0.11, 0.16], [0.42, 0.16, -0.05, 0]], 5, 10, 2), s * 0.86, 0.93, z))),
      ...cage,
      bar([0.5, 1.62, 0.1], [-0.5, 1.62, 0.1], 0.042),
      bar([0.5, 1.64, -0.62], [-0.5, 1.64, -0.62], 0.042),
      put(box(0.94, 0.03, 0.66), 0, 1.665, -0.26),
    ]),
    dark: join([
      put(skin([[-0.95, 0.55, 0.9, 1.03], [0.45, 0.56, 0.9, 1.03]], 6, 14, 1)), // the open cabin
      ...both((s) => put(skin([[-0.09, 0.2, 0.9, 1.42], [0.09, 0.2, 0.9, 1.36]], 4, 12, 1), s * 0.27, 0, -0.52, -0.12)), // seats
      put(new THREE.TorusGeometry(0.15, 0.022, 6, 14), 0.27, 1.14, 0.2, -0.5),
      // Bull bar, side steps, arms to the wheels.
      bar([-0.46, 0.52, 1.6], [0.46, 0.52, 1.6], 0.045),
      bar([-0.4, 0.8, 1.56], [0.4, 0.8, 1.56], 0.045),
      ...both((s) => bar([s * 0.32, 0.5, 1.6], [s * 0.32, 0.82, 1.56], 0.04)),
      ...both((s) => bar([s * 0.76, 0.46, 0.5], [s * 0.76, 0.46, -0.5], 0.05)),
      ...[F, R].flatMap((z) => both((s) => bar([s * 0.3, 0.6, z], [s * 0.82, 0.47, z], 0.05))),
      put(box(0.98, 0.05, 0.07), 0, 1.72, 0.08),
      put(new THREE.TorusGeometry(0.3, 0.12, 8, 18), 0, 0.98, -1.5),
    ]),
    metal: join([put(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16), 0, 0.98, -1.54, Math.PI / 2), put(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10, 1, true), 0.42, 0.56, -1.52, Math.PI / 2)]),
    lamps: join([
      ...[-0.36, -0.12, 0.12, 0.36].map((x) => put(new THREE.CylinderGeometry(0.085, 0.07, 0.08, 14), x, 1.8, 0.12, Math.PI / 2)),
      ...both((s) => put(new THREE.CylinderGeometry(0.1, 0.09, 0.08, 14), s * 0.3, 0.72, 1.5, Math.PI / 2 - 0.12)),
    ]),
    tail: join(both((s) => put(box(0.14, 0.12, 0.05), s * 0.5, 0.82, -1.47))),
    numbers: [[0, 1.683, -0.26, "up", 0.56], [0.69, 0.7, 0, Math.PI / 2, 0.42], [-0.69, 0.7, 0, -Math.PI / 2, 0.42]],
    wheels: [[X, F, 1.32], [-X, F, 1.32], [X, R, 1.32], [-X, R, 1.32]],
    stripeFrom: 0.7,
    exhaust: [[0.42, 0.56, -1.66], [-0.42, 0.56, -1.66]],
  };
}

/** Rocket: open wheels, a long nose and a tall fin. */
function rocket(): Shape {
  const X = 0.8, F = 1.28, R = -1.2;
  const ring = new THREE.TorusGeometry(0.26, 0.034, 6, 16, Math.PI);
  return {
    paint: join([
      put(skin([[-1.75, 0.18, 0.36, 0.62], [-1.3, 0.3, 0.24, 0.84], [-0.72, 0.36, 0.18, 1.02], [-0.42, 0.37, 0.18, 0.86], [0.2, 0.37, 0.18, 0.74], [0.9, 0.28, 0.2, 0.62], [1.6, 0.18, 0.24, 0.46], [2.08, 0.11, 0.26, 0.36]], 3.6, 20, 3)),
      // Side pods.
      ...both((s) => put(skin([[-1.0, 0.1, 0.22, 0.42], [-0.6, 0.23, 0.18, 0.58], [0.05, 0.27, 0.18, 0.62], [0.36, 0.23, 0.22, 0.56]], 4, 14, 2), s * 0.5)),
      // Fin and wings.
      put(skin([[-1.72, 0.02, 0.62, 1.28], [-1.2, 0.03, 0.72, 1.24], [-0.72, 0.03, 0.9, 1.04]], 3, 8, 2)),
      put(box(1.44, 0.04, 0.34), 0, 1.26, -1.72, 0.16),
      ...both((s) => put(box(0.03, 0.44, 0.44), s * 0.72, 1.1, -1.72)),
      put(box(1.66, 0.035, 0.32), 0, 0.2, 2.02, 0.06),
      put(box(1.5, 0.03, 0.16), 0, 0.28, 1.88, 0.2),
      ...both((s) => put(box(0.03, 0.2, 0.42), s * 0.83, 0.26, 1.98)),
    ]),
    dark: join([
      put(skin([[-0.44, 0.22, 0.74, 0.9], [0.3, 0.2, 0.7, 0.78]], 4, 14, 1)), // cockpit edge
      put(ring, 0, 0.84, 0.02, -0.5),
      bar([0, 1.07, 0.14], [0, 0.72, 0.42], 0.03),
      put(new THREE.SphereGeometry(0.17, 14, 10), 0, 0.93, -0.14), // helmet
      put(box(1.3, 0.06, 2.5), 0, 0.15, -0.35),
      put(skin([[0, 0.12, -0.09, 0.09], [0.08, 0.13, -0.1, 0.1]], 3, 10, 1), 0, 0.98, -0.5),
      ...[F, R].flatMap((z) => both((s) => join([bar([s * 0.2, 0.46, z - 0.12], [s * 0.74, 0.4, z], 0.022), bar([s * 0.2, 0.3, z + 0.16], [s * 0.74, 0.3, z], 0.022), bar([s * 0.2, 0.3, z - 0.2], [s * 0.74, 0.3, z], 0.022)]))),
    ]),
    glass: put(skin([[-0.02, 0.13, -0.045, 0.045], [0.05, 0.1, -0.035, 0.035]], 3, 12, 1), 0, 0.94, 0.01), // visor
    metal: join([put(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 14, 1, true), 0, 0.52, -1.85, Math.PI / 2)]),
    lamps: join(both((s) => put(new THREE.SphereGeometry(0.06, 10, 8), s * 0.5, 0.5, 0.42))),
    tail: join([put(box(0.12, 0.22, 0.05), 0, 0.34, -1.82), ...both((s) => put(box(0.03, 0.26, 0.05), s * 0.72, 1.1, -1.95))]),
    numbers: [[0.05, 1.03, -1.22, Math.PI / 2, 0.34], [-0.05, 1.03, -1.22, -Math.PI / 2, 0.34], [0, 0.632, 0.98, "up", 0.34]],
    wheels: [[X, F, 0.94], [-X, F, 0.94], [X + 0.04, R, 1.1], [-X - 0.04, R, 1.1]],
    stripeFrom: 9,
    exhaust: [[0, 0.52, -2.05]],
  };
}

/**
 * One material. With `mirror` (a picture of the sky) it is a simple one that
 * reflects that picture directly: no soft reflections, but nothing to prepare,
 * so a race opens at once on a weak phone.
 */
function finish(p: THREE.MeshStandardMaterialParameters, mirror: THREE.Texture | null, shine = 0): THREE.MeshStandardMaterial {
  if (!mirror) return new THREE.MeshStandardMaterial(p);
  const { roughness: _r, metalness: _m, envMapIntensity: _e, ...rest } = p;
  const m = shine ? new THREE.MeshPhongMaterial({ ...rest, envMap: mirror, reflectivity: shine, combine: THREE.MixOperation, shininess: 90, specular: "#555555" }) : new THREE.MeshLambertMaterial(rest);
  return m as unknown as THREE.MeshStandardMaterial;
}

const makers: Record<CarModel, () => Shape> = { sprinter, buggy, rocket };
const shapes = new Map<CarModel, Shape>();
function shapeOf(model: CarModel) {
  let s = shapes.get(model);
  if (!s) shapes.set(model, (s = makers[model]()));
  return s;
}

/* ---- wheels: one tyre and one rim, copied for every wheel on the track ---- */
const tyreGeo = put(new THREE.LatheGeometry([[0.23, -0.12], [0.315, -0.13], [0.342, -0.1], [WHEEL_R, 0], [0.342, 0.1], [0.315, 0.13], [0.23, 0.12]].map(([a, b]) => new THREE.Vector2(a, b)), 20), 0, 0, 0, 0, 0, Math.PI / 2);
const rimGeo = join([
  put(new THREE.CylinderGeometry(0.235, 0.235, 0.2, 14, 1, true), 0, 0, 0, 0, 0, Math.PI / 2),
  put(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12), 0, 0, 0, 0, 0, Math.PI / 2), // brake disc
  ...both((s) => put(new THREE.TorusGeometry(0.232, 0.018, 3, 16), s * 0.112, 0, 0, 0, Math.PI / 2)),
  ...[0, 1, 2, 3, 4].flatMap((k) => both((s) => put(box(0.03, 0.22, 0.055), s * 0.095, Math.cos((k / 5) * Math.PI * 2) * 0.12, Math.sin((k / 5) * Math.PI * 2) * 0.12, (k / 5) * Math.PI * 2))),
  put(new THREE.CylinderGeometry(0.05, 0.05, 0.23, 6), 0, 0, 0, 0, 0, Math.PI / 2),
]);
export class Wheels {
  private tyres: THREE.InstancedMesh;
  private rims: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private spinM = new THREE.Matrix4();
  constructor(scene: THREE.Object3D, count: number, shadows: boolean, mirror: THREE.Texture | null = null, ghost?: THREE.Material) {
    this.tyres = new THREE.InstancedMesh(tyreGeo, ghost ?? finish({ color: "#17171a", roughness: 0.92 }, mirror), count);
    this.rims = new THREE.InstancedMesh(rimGeo, ghost ?? finish({ color: mirror ? "#7f868d" : "#b9bec4", metalness: 1, roughness: 0.28, side: THREE.DoubleSide }, mirror), count);
    this.tyres.castShadow = shadows;
    for (const x of [this.tyres, this.rims]) {
      x.frustumCulled = false;
      scene.add(x);
    }
  }
  /** Wheel `i`: which car, where on it, turned and rolled how far. */
  set(i: number, car: THREE.Matrix4, [x, z, size]: [number, number, number], steer: number, roll: number) {
    this.m.makeRotationY(steer).multiply(this.spinM.makeRotationX(roll));
    this.m.scale(new THREE.Vector3(size, size, size)).setPosition(x, WHEEL_R * size + 0.008, z).premultiply(car);
    this.tyres.setMatrixAt(i, this.m);
    this.rims.setMatrixAt(i, this.m);
  }
  hide(i: number) {
    this.tyres.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.rims.setMatrixAt(i, this.m);
  }
  done() {
    this.tyres.instanceMatrix.needsUpdate = this.rims.instanceMatrix.needsUpdate = true;
  }
}

export interface CarOptions {
  model: CarModel;
  color: number;
  number: number;
  /** Lamps on. */
  night: boolean;
  /** Real lacquer: a second, sharper reflection over the paint. */
  lacquer: boolean;
  shadows: boolean;
  /** Low quality: reflect this picture of the sky directly. */
  mirror?: THREE.Texture | null;
}

export function makeCar(o: CarOptions) {
  const s = shapeOf(o.model);
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const color = PAINT[o.color] ?? PAINT[1], mirror = o.mirror ?? null;
  const paint = o.lacquer
    ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 })
    : finish({ color, metalness: 0.25, roughness: 0.28 }, mirror, 0.07);
  // Racing stripes, open wheel arches, and the thin gaps around doors and bonnet.
  if (s.stripeFrom < 5)
    paint.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = position;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vL;").replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float ax = abs(vL.x), w = fwidth(vL.x) + .002, fz = fwidth(vL.z) + .003;
        float stripe = (1. - smoothstep(.2 - w, .2 + w, ax)) + smoothstep(.25 - w, .25 + w, ax) * (1. - smoothstep(.29 - w, .29 + w, ax));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .85, .82), clamp(stripe, 0., 1.) * step(${s.stripeFrom.toFixed(2)}, vL.y));
        ${o.model === "sprinter" ? `if (ax > .6 && vL.y < .8 && length(vec2(vL.y - .345, abs(vL.z) - 1.16)) < .385) discard;
        float seam = ((1. - smoothstep(0., fz + .006, abs(vL.z - .55))) + (1. - smoothstep(0., fz + .006, abs(vL.z + .52)))) * step(.86, ax) * step(.25, vL.y) + (1. - smoothstep(0., fz + .006, abs(vL.z - .92))) * step(.6, vL.y) * step(ax, .7);
        diffuseColor.rgb *= 1. - .7 * clamp(seam, 0., 1.);` : ""}`,
      );
    };
  paint.customProgramCacheKey = () => `paint-${o.model}-${o.lacquer}-${!!mirror}`;
  const add = (g: THREE.BufferGeometry | undefined, m: THREE.Material, cast: boolean) => {
    if (!g) return;
    const x = new THREE.Mesh(g, m);
    x.castShadow = cast && o.shadows;
    body.add(x);
  };
  add(s.paint, paint, true);
  add(s.dark, finish({ color: "#17181a", roughness: 0.72 }, mirror), true);
  add(s.glass, finish({ color: "#0b1014", metalness: 0.1, roughness: 0.06, envMapIntensity: 1.5 }, mirror, 0.22), false);
  add(s.metal, finish({ color: "#8c8a86", metalness: 1, roughness: 0.3, side: THREE.DoubleSide }, mirror), false);
  add(s.lamps, finish({ color: "#dfe6ea", roughness: 0.1, emissive: "#fff1d6", emissiveIntensity: o.night ? 6 : 0.35 }, mirror), false);
  const tail = finish({ color: "#5a0a08", roughness: 0.3, emissive: "#ff0a02", emissiveIntensity: 0.4 }, mirror);
  add(s.tail, tail, false);
  const plates = join(
    s.numbers.map(([x, y, z, turn, size]) => {
      const g = new THREE.PlaneGeometry(size, size).toNonIndexed(), e = turn === "up" ? new THREE.Euler(-Math.PI / 2, 0, Math.PI) : new THREE.Euler(0, turn, 0);
      return g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e).setPosition(x, y, z));
    }),
  );
  add(plates, finish({ map: roundel(o.number), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }, mirror), false);
  return { group, body, tail, wheels: s.wheels, exhaust: s.exhaust };
}
export type Car = ReturnType<typeof makeCar>;

/** Turn a car into the ghost of one: a single pale, see-through material and no numbers or shadow. */
export function haunt(car: Car, skin: THREE.Material) {
  for (const x of [...car.body.children] as THREE.Mesh[]) {
    const m = x.material as THREE.MeshStandardMaterial;
    if (m.map) {
      m.map.dispose();
      x.geometry.dispose();
      car.body.remove(x);
    }
    m.dispose();
    x.material = skin;
    x.castShadow = false;
  }
}
