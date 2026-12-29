import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CarModel } from "@toli/shared";
import { roundel } from "./surfaces";
import { loadCar, type Kit } from "./sculpted";

/**
 * The race cars, built in code to our own designs. A body is a smooth skin over rounded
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
  /** Bodies that reach over their wheels: cut the arches open below this height above the axle. */
  arches?: number;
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
    arches: 0.42,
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

/** Flares over the wheels, the wells inside them, and the seams every closed body shares. */
const flares = (F: number, R: number, x: number, size = 1, fat = 0.045) => [F, R].flatMap((z) => both((s) => put(new THREE.TorusGeometry(0.4 * size, fat, 6, 16, Math.PI), s * x, WHEEL_R * size, z, 0, Math.PI / 2)));
const wells = (F: number, R: number, x: number, size = 1) => [F, R].flatMap((z) => both((s) => put(new THREE.CylinderGeometry(0.33 * size, 0.33 * size, 0.3, 16), s * x, WHEEL_R * size + 0.055, z, 0, 0, Math.PI / 2)));
const mirrors = (x: number, y: number, z: number) => both((s) => put(skin([[-0.09, 0.09, -0.05, 0.05], [0, 0.11, -0.07, 0.07], [0.09, 0.06, -0.04, 0.04]], 3, 10, 2), s * x, y, z));
/** Door lines and handles: thin dark strokes that give a flat side its size. */
const doors = (x: number, y0: number, y1: number, front: number, back: number) => both((s) => join([put(box(0.012, y1 - y0, 0.02), s * x, (y0 + y1) / 2, front), put(box(0.012, y1 - y0, 0.02), s * x, (y0 + y1) / 2, back), put(box(0.03, 0.035, 0.16), s * x, y1 - 0.1, back + 0.2)]));

/** Pepper: a short, tall hatchback with a wing over the back window. */
function pepper(): Shape {
  const F = 1.06, R = -1.02;
  return {
    paint: join([
      put(skin([[-1.64, 0.76, 0.42, 0.86], [-1.5, 0.88, 0.3, 0.94], [-1.0, 0.92, 0.2, 0.95], [-0.2, 0.89, 0.18, 0.92], [0.5, 0.9, 0.18, 0.92], [1.05, 0.92, 0.2, 0.88], [1.45, 0.87, 0.22, 0.8], [1.66, 0.76, 0.26, 0.68], [1.74, 0.62, 0.3, 0.58]], 5.5)),
      put(skin([[-1.4, 0.58, 1.38, 1.45], [-0.9, 0.65, 1.41, 1.51], [-0.2, 0.66, 1.41, 1.52], [0.18, 0.6, 1.36, 1.44]], 5, 18, 2)),
      ...both((s) => bar([s * 0.68, 0.9, 0.72], [s * 0.6, 1.4, 0.2], 0.036)),
      ...both((s) => put(box(0.05, 0.52, 0.13), s * 0.69, 1.15, -0.42)),
      ...both((s) => put(box(0.1, 0.5, 0.26), s * 0.64, 1.16, -1.3, 0.16)),
      put(box(1.3, 0.05, 0.34), 0, 1.5, -1.5, 0.1),
      ...flares(F, R, 0.9),
      ...mirrors(0.92, 0.99, 0.56),
    ]),
    glass: put(skin([[-1.52, 0.56, 0.9, 1.0], [-1.34, 0.61, 0.9, 1.34], [-0.7, 0.68, 0.88, 1.46], [0, 0.68, 0.88, 1.46], [0.26, 0.64, 0.88, 1.34], [0.8, 0.68, 0.84, 0.92]], 5, 20, 3)),
    dark: join([
      ...wells(F, R, 0.74),
      put(skin([[0, 0.5, 0.26, 0.44], [0.1, 0.46, 0.28, 0.42]], 4, 16, 1), 0, 0, 1.68),
      put(skin([[0, 0.34, 0.54, 0.62], [0.08, 0.32, 0.55, 0.61]], 5, 14, 1), 0, 0, 1.69),
      put(box(1.42, 0.16, 0.2), 0, 0.28, -1.58),
      ...both((s) => put(box(0.06, 0.1, 1.5), s * 0.88, 0.2, 0)),
      ...doors(0.905, 0.3, 0.88, 0.62, -0.5),
      ...both((s) => put(box(0.04, 0.1, 0.12), s * 0.45, 1.46, -1.42)),
    ]),
    metal: join([put(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 12, 1, true), 0.4, 0.28, -1.68, Math.PI / 2), ...both((s) => put(new THREE.TorusGeometry(0.135, 0.018, 6, 18), s * 0.6, 0.68, 1.62, -0.2, s * 0.25))]),
    lamps: join(both((s) => put(new THREE.CylinderGeometry(0.125, 0.11, 0.08, 18), s * 0.6, 0.68, 1.62, Math.PI / 2 - 0.2, 0, -s * 0.25))),
    tail: join(both((s) => put(box(0.17, 0.32, 0.06), s * 0.68, 0.78, -1.6))),
    numbers: [[0, 1.527, -0.5, "up", 0.6], [0.915, 0.58, 0.05, Math.PI / 2, 0.46], [-0.915, 0.58, 0.05, -Math.PI / 2, 0.46]],
    wheels: [[0.85, F, 0.98], [-0.85, F, 0.98], [0.85, R, 0.98], [-0.85, R, 0.98]],
    stripeFrom: 0.62,
    arches: 0.42,
    exhaust: [[0.4, 0.28, -1.78]],
  };
}

/** Hammer: a long bonnet with a scoop, high shoulders and a roof that falls to the tail. */
function hammer(): Shape {
  const F = 1.32, R = -1.18;
  return {
    paint: join([
      put(skin([[-2.02, 0.84, 0.42, 0.9], [-1.86, 0.94, 0.32, 0.98], [-1.3, 0.99, 0.22, 0.99], [-0.6, 0.94, 0.19, 0.93], [0.2, 0.92, 0.19, 0.9], [0.9, 0.94, 0.19, 0.9], [1.4, 0.97, 0.2, 0.87], [1.85, 0.93, 0.24, 0.82], [2.04, 0.86, 0.3, 0.76]], 6)),
      put(skin([[-1.5, 0.52, 1.0, 1.08], [-1.0, 0.57, 1.16, 1.24], [-0.4, 0.59, 1.26, 1.36], [0.0, 0.54, 1.2, 1.3]], 4.5, 18, 2)),
      ...both((s) => bar([s * 0.62, 0.88, 0.52], [s * 0.55, 1.25, 0.05], 0.036)),
      ...both((s) => put(box(0.07, 0.36, 0.5), s * 0.6, 1.02, -0.92, -0.42)),
      // The scoop on the bonnet and a lip on the tail.
      put(skin([[0.5, 0.3, 0.84, 0.93], [0.8, 0.28, 0.84, 1.02], [1.22, 0.24, 0.84, 1.0], [1.3, 0.22, 0.86, 0.98]], 4, 14, 2)),
      put(box(1.62, 0.09, 0.22), 0, 1.0, -1.9, -0.3),
      ...flares(F, R, 0.965, 1.04, 0.05),
      ...mirrors(0.98, 0.95, 0.32),
    ]),
    glass: put(skin([[-1.72, 0.48, 0.92, 0.98], [-1.2, 0.58, 0.9, 1.16], [-0.6, 0.63, 0.88, 1.3], [-0.15, 0.62, 0.86, 1.3], [0.1, 0.59, 0.86, 1.2], [0.62, 0.62, 0.82, 0.9]], 4.4, 20, 3)),
    dark: join([
      ...wells(F, R, 0.8, 1.04),
      // A wide grille with the lamps inside it.
      put(skin([[0, 0.8, 0.44, 0.7], [0.08, 0.76, 0.46, 0.68]], 7, 18, 1), 0, 0, 2.0),
      put(box(1.5, 0.1, 0.2), 0, 0.26, 1.96),
      put(box(0.4, 0.09, 0.03), 0, 0.94, 1.31),
      put(box(1.66, 0.24, 0.06), 0, 0.74, -2.02),
      put(box(1.5, 0.14, 0.24), 0, 0.3, -1.94),
      ...both((s) => put(box(0.05, 0.09, 1.7), s * 0.92, 0.2, 0.05)),
      ...doors(0.945, 0.3, 0.86, 0.5, -0.62),
      ...both((s) => put(box(0.015, 0.16, 0.34), s * 0.985, 0.72, -1.04, 0.5)),
    ]),
    metal: join([...both((s) => put(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 12, 1, true), s * 0.56, 0.26, -2.04, Math.PI / 2)), put(box(1.66, 0.05, 0.06), 0, 0.4, 2.06), put(box(1.64, 0.05, 0.05), 0, 0.52, -2.05)]),
    lamps: join(both((s) => join([put(new THREE.CylinderGeometry(0.095, 0.09, 0.07, 16), s * 0.62, 0.57, 2.06, Math.PI / 2), put(new THREE.CylinderGeometry(0.075, 0.07, 0.07, 16), s * 0.4, 0.57, 2.06, Math.PI / 2)]))),
    tail: join(both((s) => join([0.32, 0.52, 0.72].map((x) => put(box(0.14, 0.13, 0.05), s * x, 0.74, -2.05))))),
    numbers: [[0, 1.367, -0.4, "up", 0.58], [0.95, 0.56, 0, Math.PI / 2, 0.46], [-0.95, 0.56, 0, -Math.PI / 2, 0.46]],
    wheels: [[0.83, F, 1.04], [-0.83, F, 1.04], [0.85, R, 1.1], [-0.85, R, 1.1]],
    stripeFrom: 0.8,
    arches: 0.42,
    exhaust: [[0.56, 0.26, -2.16], [-0.56, 0.26, -2.16]],
  };
}

/** Gravel: a rally car. Higher off the ground, a row of lamps, a big wing, a scoop on the roof and flaps behind the wheels. */
function gravel(): Shape {
  const F = 1.18, R = -1.12, up = 0.1;
  return {
    paint: join([
      put(skin([[-1.86, 0.78, 0.46, 0.88], [-1.74, 0.9, 0.36, 0.97], [-1.2, 0.95, 0.27, 0.98], [-0.4, 0.91, 0.26, 0.94], [0.4, 0.91, 0.26, 0.93], [1.1, 0.94, 0.27, 0.89], [1.55, 0.9, 0.3, 0.8], [1.82, 0.78, 0.33, 0.69], [1.9, 0.64, 0.36, 0.6]], 5.2)),
      put(skin([[-1.12, 0.54, 1.28, 1.37], [-0.7, 0.61, 1.34, 1.45], [-0.15, 0.62, 1.35, 1.46], [0.2, 0.56, 1.29, 1.38]], 4.6, 18, 2)),
      ...both((s) => bar([s * 0.63, 0.92, 0.72], [s * 0.56, 1.34, 0.2], 0.035)),
      ...both((s) => put(box(0.06, 0.44, 0.1), s * 0.645, 1.14, -0.36)),
      ...both((s) => put(box(0.07, 0.4, 0.36), s * 0.6, 1.12, -1.02, -0.3)),
      put(skin([[-0.35, 0.15, 1.42, 1.5], [-0.05, 0.17, 1.42, 1.56], [0.06, 0.16, 1.43, 1.55]], 4, 12, 2)),
      // The wing, on two tall plates.
      put(box(1.66, 0.05, 0.4), 0, 1.44, -1.74, 0.14),
      put(box(1.5, 0.04, 0.22), 0, 1.24, -1.72, 0.2),
      ...both((s) => put(box(0.035, 0.56, 0.42), s * 0.82, 1.24, -1.72)),
      ...flares(F, R, 0.93, 1.1, 0.05).map((g) => g.translate(0, up * 0.4, 0)),
      ...mirrors(0.95, 1.0, 0.56),
    ]),
    glass: put(skin([[-1.36, 0.5, 0.94, 1.02], [-0.98, 0.6, 0.9, 1.3], [-0.6, 0.65, 0.9, 1.4], [-0.1, 0.65, 0.9, 1.41], [0.24, 0.61, 0.88, 1.29], [0.82, 0.64, 0.84, 0.92]], 4.6, 20, 3)),
    dark: join([
      ...wells(F, R, 0.78, 1.1),
      put(skin([[0, 0.52, 0.36, 0.54], [0.1, 0.48, 0.38, 0.52]], 4, 16, 1), 0, 0, 1.84),
      put(box(1.42, 0.17, 0.26), 0, 0.38, -1.76),
      put(box(0.9, 0.03, 0.62), 0, 0.29, 1.52, 0.22),
      // The pod the lamps sit on, and mud flaps.
      put(box(1.02, 0.07, 0.12), 0, 0.72, 1.86),
      ...[F, R].flatMap((z) => both((s) => put(box(0.3, 0.34, 0.025), s * 0.8, 0.28, z - 0.44))),
      ...doors(0.918, 0.36, 0.9, 0.66, -0.42),
      ...both((s) => put(box(0.06, 0.1, 1.5), s * 0.9, 0.28, 0.02)),
      put(box(0.26, 0.09, 0.03), 0, 1.5, 0.07),
      put(box(0.4, 0.03, 0.42), 0, 0.9, 1.0, 0.09),
    ]),
    metal: join([put(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 12, 1, true), 0.44, 0.36, -1.9, Math.PI / 2), ...[-0.39, -0.13, 0.13, 0.39].map((x) => put(new THREE.TorusGeometry(0.115, 0.016, 4, 12), x, 0.83, 1.97))]),
    lamps: join([...[-0.39, -0.13, 0.13, 0.39].map((x) => put(new THREE.CylinderGeometry(0.11, 0.09, 0.1, 10), x, 0.83, 1.93, Math.PI / 2)), ...both((s) => put(skin([[-0.06, 0.13, -0.05, 0.05], [0.04, 0.15, -0.055, 0.055], [0.08, 0.1, -0.03, 0.03]], 3, 12, 2), s * 0.67, 0.68, 1.72, -0.3, s * 0.45))]),
    tail: join(both((s) => put(box(0.3, 0.13, 0.05), s * 0.6, 0.82, -1.84))),
    numbers: [[0, 1.467, -0.55, "up", 0.56], [0.93, 0.62, 0.05, Math.PI / 2, 0.5], [-0.93, 0.62, 0.05, -Math.PI / 2, 0.5]],
    wheels: [[0.82, F, 1.1], [-0.82, F, 1.1], [0.82, R, 1.1], [-0.82, R, 1.1]],
    stripeFrom: 0.6,
    arches: 0.42,
    exhaust: [[0.44, 0.36, -2.02]],
  };
}

/** Blade: a low wedge. The cabin sits far forward, with the engine under slats behind it. */
function blade(): Shape {
  const F = 1.24, R = -1.2;
  return {
    paint: join([
      put(skin([[-1.98, 0.84, 0.44, 0.84], [-1.84, 0.96, 0.32, 0.9], [-1.3, 1.0, 0.2, 0.92], [-0.7, 0.95, 0.16, 0.86], [0.1, 0.89, 0.15, 0.74], [0.8, 0.93, 0.15, 0.7], [1.3, 0.94, 0.16, 0.6], [1.75, 0.86, 0.17, 0.46], [2.08, 0.66, 0.19, 0.33]], 5.4)),
      put(skin([[-0.86, 0.46, 1.0, 1.06], [-0.5, 0.52, 1.03, 1.11], [0.0, 0.52, 1.03, 1.12], [0.22, 0.47, 0.99, 1.06]], 4.4, 18, 2)),
      ...both((s) => bar([s * 0.63, 0.7, 1.0], [s * 0.48, 1.04, 0.22], 0.028)),
      // Shoulders that run back from the doors, round the intakes.
      ...both((s) => put(skin([[-1.5, 0.12, 0.82, 0.96], [-0.9, 0.12, 0.8, 1.02], [-0.45, 0.08, 0.78, 0.98], [-0.2, 0.03, 0.76, 0.86]], 3.6, 12, 2), s * 0.6)),
      ...both((s) => put(box(0.1, 0.4, 0.5), s * 0.93, 0.52, -0.46, 0, s * 0.16)),
      put(box(1.78, 0.04, 0.3), 0, 0.98, -1.86, 0.18),
      ...flares(F, R, 0.955, 1.02, 0.04),
      ...mirrors(0.98, 0.84, 0.72),
    ]),
    glass: put(skin([[-0.98, 0.42, 0.84, 0.96], [-0.6, 0.56, 0.78, 1.06], [-0.05, 0.58, 0.72, 1.08], [0.24, 0.55, 0.68, 1.0], [1.12, 0.62, 0.58, 0.66]], 4.2, 20, 3)),
    dark: join([
      ...wells(F, R, 0.81, 1.02),
      // Slats over the engine.
      ...[0, 1, 2, 3, 4].map((k) => put(box(0.86 - k * 0.03, 0.025, 0.13), 0, 0.985 - k * 0.028, -1.0 - k * 0.17, -0.3)),
      ...both((s) => put(box(0.09, 0.34, 0.05), s * 0.965, 0.52, -0.2, 0, s * 0.3)),
      ...both((s) => put(skin([[0, 0.24, 0.2, 0.33], [0.12, 0.2, 0.21, 0.31]], 4, 12, 1), s * 0.5, 0, 1.86, 0, s * 0.3)),
      put(box(1.5, 0.04, 0.34), 0, 0.17, 1.92),
      put(box(1.72, 0.2, 0.08), 0, 0.62, -1.96),
      put(box(1.5, 0.2, 0.34), 0, 0.28, -1.86, 0.3),
      ...[-0.5, -0.25, 0, 0.25, 0.5].map((x) => put(box(0.025, 0.24, 0.42), x, 0.26, -1.92)),
      ...both((s) => put(box(0.05, 0.08, 1.7), s * 0.93, 0.15, 0.05)),
      ...both((s) => put(box(0.04, 0.09, 0.14), s * 0.62, 0.95, -1.84)),
      ...doors(0.915, 0.24, 0.72, 0.72, -0.24),
    ]),
    metal: join(both((s) => put(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 6, 1, true), s * 0.14, 0.44, -2.0, Math.PI / 2))),
    lamps: join(both((s) => put(skin([[-0.03, 0.22, -0.02, 0.02], [0.02, 0.26, -0.026, 0.026], [0.06, 0.2, -0.014, 0.014]], 5, 12, 2), s * 0.62, 0.515, 1.66, -0.5, s * 0.5))),
    tail: join([put(box(1.62, 0.045, 0.05), 0, 0.71, -1.99), ...both((s) => put(box(0.05, 0.14, 0.05), s * 0.78, 0.65, -1.99))]),
    numbers: [[0, 1.128, -0.24, "up", 0.5], [0.925, 0.46, 0.25, Math.PI / 2, 0.38], [-0.925, 0.46, 0.25, -Math.PI / 2, 0.38]],
    wheels: [[0.85, F, 1.0], [-0.85, F, 1.0], [0.87, R, 1.08], [-0.87, R, 1.08]],
    stripeFrom: 0.42,
    arches: 0.42,
    exhaust: [[0.14, 0.44, -2.12], [-0.14, 0.44, -2.12]],
  };
}

/** Boulder: a pickup on big tyres, with a bar over the bed, a spare in it and lamps on the roof. */
function boulder(): Shape {
  const F = 1.22, R = -1.2, up = 0.24, big = 1.34;
  const y = (g: THREE.BufferGeometry) => g.translate(0, up, 0);
  return {
    paint: join([
      // Bonnet and cab in one, then the bed as three sides.
      y(put(skin([[-0.5, 0.88, 0.32, 0.96], [0.2, 0.89, 0.3, 0.97], [0.8, 0.9, 0.32, 0.98], [1.4, 0.89, 0.34, 0.95], [1.78, 0.84, 0.38, 0.88], [1.88, 0.76, 0.42, 0.8]], 7))),
      ...both((s) => y(put(box(0.09, 0.44, 1.5), s * 0.86, 0.74, -1.18))),
      y(put(box(1.72, 0.44, 0.09), 0, 0.74, -1.92)),
      y(put(box(1.74, 0.26, 1.5), 0, 0.42, -1.18)),
      y(put(skin([[-0.56, 0.68, 1.42, 1.5], [-0.2, 0.7, 1.45, 1.55], [0.2, 0.68, 1.42, 1.5]], 6, 18, 2))),
      ...both((s) => y(bar([s * 0.7, 0.95, 0.62], [s * 0.65, 1.45, 0.18], 0.045))),
      ...both((s) => y(put(box(0.09, 0.54, 0.12), s * 0.69, 1.2, -0.5))),
      ...flares(F, R, 0.95, big, 0.06),
      ...mirrors(0.98, 1.3, 0.5),
    ]),
    glass: y(put(skin([[-0.54, 0.65, 0.92, 1.42], [-0.2, 0.71, 0.92, 1.49], [0.22, 0.7, 0.92, 1.42], [0.68, 0.72, 0.88, 0.97]], 6, 20, 2))),
    dark: join([
      ...wells(F, R, 0.8, big),
      y(put(box(1.62, 0.03, 1.42), 0, 0.57, -1.18)),
      // Bull bar, plate under the nose, steps and the bar over the bed.
      ...[0.52, 0.86].map((h) => y(bar([-0.62, h, 2.0], [0.62, h, 2.0], 0.05))),
      ...both((s) => y(bar([s * 0.45, 0.4, 1.96], [s * 0.45, 1.0, 1.9], 0.05))),
      y(put(box(1.3, 0.05, 0.4), 0, 0.34, 1.8, 0.4)),
      ...both((s) => y(bar([s * 0.98, 0.26, 0.62], [s * 0.98, 0.26, -0.5], 0.055))),
      ...both((s) => y(bar([s * 0.74, 0.94, -0.66], [s * 0.66, 1.56, -0.74], 0.05))),
      ...both((s) => y(bar([s * 0.66, 1.56, -0.74], [s * 0.76, 0.96, -1.62], 0.045))),
      y(bar([-0.66, 1.56, -0.74], [0.66, 1.56, -0.74], 0.05)),
      y(put(box(1.16, 0.1, 0.1), 0, 1.6, 0.12)),
      y(put(new THREE.TorusGeometry(0.31, 0.13, 8, 18), 0, 0.72, -1.3, Math.PI / 2)),
      y(put(box(1.2, 0.26, 0.05), 0, 0.68, 1.87)),
      y(put(box(1.5, 0.12, 0.12), 0, 0.36, -1.98)),
      ...doors(0.9, 0.44, 0.94, 0.62, -0.44).map(y),
    ]),
    metal: join([y(put(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14), 0, 0.72, -1.3)), ...[-0.4, -0.2, 0, 0.2, 0.4].map((x) => y(put(box(0.05, 0.2, 0.03), x, 0.68, 1.9))), put(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 10, 1, true), 0.62, 0.5, -1.98, Math.PI / 2)]),
    lamps: join([...[-0.42, -0.14, 0.14, 0.42].map((x) => y(put(new THREE.CylinderGeometry(0.1, 0.08, 0.1, 14), x, 1.7, 0.16, Math.PI / 2))), ...both((s) => y(put(box(0.22, 0.2, 0.06), s * 0.7, 0.7, 1.84)))]),
    tail: join(both((s) => y(put(box(0.12, 0.3, 0.05), s * 0.82, 0.76, -1.98)))),
    numbers: [[0, 1.56 + up, -0.22, "up", 0.6], [0.905, 0.64 + up, 0.1, Math.PI / 2, 0.44], [-0.905, 0.64 + up, 0.1, -Math.PI / 2, 0.44]],
    wheels: [[0.88, F, big], [-0.88, F, big], [0.88, R, big], [-0.88, R, big]],
    stripeFrom: 0.98,
    arches: 0.7,
    exhaust: [[0.62, 0.5, -2.12]],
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

const makers: Record<CarModel, () => Shape> = { sprinter, buggy, rocket, pepper, hammer, gravel, blade, boulder };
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
/** Which rim each car wears: slim pairs of spokes, ten blades, or stamped steel. */
const RIM: Record<CarModel, number> = { sprinter: 0, pepper: 0, hammer: 0, gravel: 1, blade: 1, rocket: 1, buggy: 2, boulder: 2 };
export class Wheels {
  private tyres: THREE.InstancedMesh;
  private rims: THREE.InstancedMesh[];
  private style: number[] = [];
  private m = new THREE.Matrix4();
  private spinM = new THREE.Matrix4();
  private size = new THREE.Vector3();
  constructor(private scene: THREE.Object3D, private count: number, shadows: boolean, private mirror: THREE.Texture | null = null, private ghost?: THREE.Material) {
    this.tyres = new THREE.InstancedMesh(tyreGeo, ghost ?? finish({ color: "#17171a", roughness: 0.92 }, mirror), count);
    this.rims = [new THREE.InstancedMesh(rimGeo, ghost ?? finish({ color: mirror ? "#7f868d" : "#b9bec4", metalness: 1, roughness: 0.28, side: THREE.DoubleSide }, mirror), count)];
    this.tyres.castShadow = shadows;
    for (const x of [this.tyres, ...this.rims]) {
      x.frustumCulled = false;
      scene.add(x);
    }
  }
  /** Change to the sculpted ones; `cars` says what is standing on them, four wheels each. */
  fit(kit: Kit, cars: CarModel[]) {
    this.tyres.geometry = kit.tyre;
    const old = this.rims;
    if (!this.ghost) {
      (this.tyres.material as THREE.Material).dispose();
      this.tyres.material = finish({ map: kit.tread, roughness: 0.94 }, this.mirror);
    }
    const metal = this.ghost ?? finish({ vertexColors: true, metalness: 0.85, roughness: 0.34, side: THREE.DoubleSide }, this.mirror), used = [...new Set(cars.map((c) => RIM[c]))];
    this.rims = used.map((k) => {
      const x = new THREE.InstancedMesh(kit.rims[k], metal, this.count);
      x.frustumCulled = false;
      this.scene.add(x);
      return x;
    });
    this.style = cars.flatMap((c) => Array<number>(4).fill(used.indexOf(RIM[c])));
    for (const x of old) {
      if (!this.ghost) (x.material as THREE.Material).dispose();
      this.scene.remove(x);
      x.dispose();
    }
    for (let i = 0; i < this.count; i++) this.hide(i);
    this.done();
  }
  /** Wheel `i`: which car, where on it, turned and rolled how far. */
  set(i: number, car: THREE.Matrix4, [x, z, size]: [number, number, number], steer: number, roll: number) {
    // The good side of a rim looks outwards, so those on the right are turned round.
    this.m.makeRotationY(steer + (x < 0 ? Math.PI : 0)).multiply(this.spinM.makeRotationX(x < 0 ? -roll : roll));
    this.m.scale(this.size.set(size, size, size)).setPosition(x, WHEEL_R * size + 0.008, z).premultiply(car);
    this.put(i);
  }
  private put(i: number) {
    this.tyres.setMatrixAt(i, this.m);
    this.rims[this.style[i] ?? 0].setMatrixAt(i, this.m);
  }
  hide(i: number) {
    this.m.makeScale(0, 0, 0);
    this.tyres.setMatrixAt(i, this.m);
    for (const r of this.rims) r.setMatrixAt(i, this.m);
  }
  done() {
    this.tyres.instanceMatrix.needsUpdate = true;
    for (const r of this.rims) r.instanceMatrix.needsUpdate = true;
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

/** A plain car, there at once. `sculpt` turns it into the real one. */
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
${s.arches ? `if (ax > .6 && vL.y < ${(s.arches + 0.42).toFixed(2)}) for (int k = 0; k < 2; k++) { vec3 a = k == 0 ? ${[s.wheels[0], s.wheels[2]].map(([, z, r]) => `vec3(${(WHEEL_R * r).toFixed(3)}, ${z.toFixed(3)}, ${(0.385 * r).toFixed(3)})`).join(" : ")}; if (length(vec2(vL.y - a.x, vL.z - a.y)) < a.z) discard; }` : ""}
        ${o.model === "sprinter" ? `float seam = ((1. - smoothstep(0., fz + .006, abs(vL.z - .55))) + (1. - smoothstep(0., fz + .006, abs(vL.z + .52)))) * step(.86, ax) * step(.25, vL.y) + (1. - smoothstep(0., fz + .006, abs(vL.z - .92))) * step(.6, vL.y) * step(ax, .7);
        diffuseColor.rgb *= 1. - .7 * clamp(seam, 0., 1.);` : ""}`,
      );
    };
  paint.customProgramCacheKey = () => `paint-${o.model}-${o.lacquer}-${!!mirror}`;
  const add = (g: THREE.BufferGeometry | undefined, m: THREE.Material, cast: boolean) => {
    if (!g) return;
    const x = new THREE.Mesh(g, m);
    x.castShadow = cast && o.shadows;
    x.userData.plain = true;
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

/** Two of them wear stripes, above this height. */
const STRIPES: Partial<Record<CarModel, number>> = { hammer: 0.6, pepper: 0.62 };

/** Put the sculpted body, glass, lamps and driver on a car made by `makeCar`. `fine` for your own car and strong machines. */
export async function sculpt(car: Car, o: CarOptions & { fine: boolean; ghost?: THREE.Material }, kit: Kit, still: () => boolean) {
  const mirror = o.mirror ?? null, s = await loadCar(o.model, o.fine, o.fine && !mirror && !o.ghost);
  if (!still()) return;
  const color = PAINT[o.color] ?? PAINT[1], old = [...car.body.children].filter((x) => x.userData.plain) as THREE.Mesh[];
  for (const x of old) {
    car.body.remove(x);
    const m = x.material as THREE.MeshStandardMaterial;
    if (m !== car.tail && m !== o.ghost) {
      m.map?.dispose();
      m.dispose();
    }
  }
  const add = (g: THREE.BufferGeometry | null, m: THREE.Material, cast = false) => {
    if (!g) return null;
    const x = new THREE.Mesh(g, m);
    x.castShadow = cast && o.shadows;
    car.body.add(x);
    return x;
  };
  car.wheels.splice(0, 9, ...s.head.wheels.flatMap(([x, z, k]) => [[x, z, k], [-x, z, k]] as Array<[number, number, number]>));
  car.exhaust.splice(0, 9, ...s.head.exhaust);
  if (o.ghost) return void add(s.body, o.ghost);

  const maps = { map: s.skin, ...(s.relief ? { normalMap: s.relief } : {}) };
  const paint = o.lacquer
    ? new THREE.MeshPhysicalMaterial({ ...maps, color, metalness: 0.42, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.045 })
    : finish({ ...maps, color, metalness: 0.28, roughness: 0.24 }, mirror, 0.1);
  const stripe = STRIPES[o.model];
  paint.shadowSide = THREE.DoubleSide; // the floor pan is left out, so let the insides cast too
  paint.onBeforeCompile = (sh) => {
    if (stripe) sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${stripe ? "varying vec3 vL;" : ""}\nvec3 part;`)
      // Paint where there is paint, and plastic, carbon, cloth and shadow where there is none.
      .replace("#include <map_fragment>", `part = texture2D(map, vMapUv).rgb;
        vec3 coat = diffuseColor.rgb;
        ${stripe ? `float ax = abs(vL.x), w = fwidth(vL.x) + .002;
        float band = (1. - smoothstep(.17 - w, .17 + w, ax)) + smoothstep(.205 - w, .205 + w, ax) * (1. - smoothstep(.235 - w, .235 + w, ax));
        coat = mix(coat, vec3(.80, .79, .76), clamp(band, 0., 1.) * step(${stripe.toFixed(2)}, vL.y));` : ""}
        diffuseColor.rgb = coat * part.r + vec3(1., 1.01, 1.03) * part.g * part.g;`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(.66, roughnessFactor, part.b);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= part.b;")
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
        ${o.lacquer ? "material.clearcoat *= part.b * smoothstep(.1, .5, part.r);" : ""}`)
      // Deep corners reflect nothing.
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        ${mirror ? "" : "reflectedLight.indirectSpecular *= mix(smoothstep(.02, .22, part.g), smoothstep(.12, .7, part.r), part.b);"}`)
      // The simple material mixes its reflection in here.
      .replace("#include <envmap_fragment>", mirror ? "float shine = specularStrength; specularStrength *= part.b * part.r;\n#include <envmap_fragment>\nspecularStrength = shine;" : "#include <envmap_fragment>");
  };
  paint.customProgramCacheKey = () => `lacquer-${stripe ?? 0}-${o.lacquer}-${!!mirror}`;
  add(s.body, paint, true);
  const glass = finish({ vertexColors: true, transparent: true, roughness: 0.04, metalness: 0, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide }, mirror, 0.18);
  // Looked at from the side, glass is a mirror.
  glass.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a = mix(diffuseColor.a, .92, pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.));\n#include <opaque_fragment>"); };
  glass.customProgramCacheKey = () => `pane-${!!mirror}`;
  const pane = add(s.glass, glass);
  if (pane) pane.renderOrder = 2;
  add(s.lamps, finish({ color: "#e9eef0", roughness: 0.15, metalness: 0.3, emissive: "#fff3da", emissiveIntensity: o.night ? 6 : 0.45 }, mirror));
  car.tail.color.set("#8a0f0b");
  car.tail.roughness = 0.12;
  add(s.tail, car.tail);
  add(s.plates, finish({ map: roundel(o.number), transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }, mirror));
  if (s.head.driver) add(kit.driver, finish({ vertexColors: true, roughness: 0.62 }, mirror))!.position.set(...s.head.driver);
}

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
