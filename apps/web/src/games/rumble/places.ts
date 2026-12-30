// The other two places: an outdoor scrapyard and the deck of a ship. Built like the hall, from the same kinds of parts.
import * as THREE from "three";
import { Bag, chamfer, POOL, reseed, rnd, T, type Bags, type Kind } from "./hall";
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { PI, sin, cos, max, min } = Math;

function kit(seed: number) {
  reseed(seed);
  const B: Bags = {}, bag = (k: Kind) => (B[k] ??= new Bag());
  const at = (k: Kind, w: number, h: number, d: number, m: THREE.Matrix4, v = rnd()) => bag(k).add(min(w, h, d) < 0.13 ? new THREE.BoxGeometry(w, h, d) : chamfer(w, h, d, 0.03), m, V(w / 2, h / 2, d / 2), v);
  const box = (k: Kind, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => at(k, w, h, d, T(x, y, z, rx, ry, rz));
  const cyl = (k: Kind, r: number, len: number, x: number, y: number, z: number, ax: "x" | "y" | "z" = "y", seg = 14, r2 = r) => bag(k).add(new THREE.CylinderGeometry(r2, r, len, seg, 1), T(x, y, z, ax === "z" ? PI / 2 : 0, 0, ax === "x" ? PI / 2 : 0), null);
  const bar = (k: Kind, a: THREE.Vector3, b: THREE.Vector3, w: number) => { const d = a.distanceTo(b), m = new THREE.Matrix4().lookAt(a, b, V(0.001, 1, 0)); m.setPosition(a.clone().add(b).multiplyScalar(0.5)); bag(k).add(new THREE.BoxGeometry(w, w, d), m, V(w / 2, w / 2, d / 2)); };
  const ground = (x0: number, x1: number, z0: number, z1: number) => bag("floor").add(new THREE.PlaneGeometry(x1 - x0, z1 - z0, max(1, Math.round((x1 - x0) / 6)), max(1, Math.round((z1 - z0) / 6))).rotateX(-PI / 2), T((x0 + x1) / 2, 0.03, (z0 + z1) / 2), null, 0.5);
  /** A shipping container, 6 m long, with ribs you can see. */
  const container = (k: Kind, x: number, y: number, z: number, ry = 0) => {
    const m = T(x, y + 1.3, z, 0, ry, 0), v = rnd(), p = (w: number, h: number, d: number, a: number, b: number, c: number, kk: Kind = k) => bag(kk).add(new THREE.BoxGeometry(w, h, d), m.clone().multiply(T(a, b, c)), V(w / 2, h / 2, d / 2), v);
    p(2.38, 2.5, 5.98, 0, 0, 0);
    for (const s of [-1, 1]) { for (let i = 0; i < 13; i++) p(0.05, 2.3, 0.22, s * 1.2, 0, -2.7 + i * 0.45); for (const e of [-1, 1]) { p(0.16, 2.6, 0.16, s * 1.16, 0, e * 2.95); p(0.07, 0.16, 5.9, s * 1.2, e * 1.22, 0); } }
    for (const e of [-1, 1]) for (const s of [-1, 1]) { p(1.08, 2.3, 0.05, s * 0.56, 0, e * 3.0); for (const o of [0.25, 0.8]) p(0.04, 2.3, 0.04, s * o, 0, e * 3.05, "dark"); }
  };
  return { B, bag, at, box, cyl, bar, ground, container };
}
const COLORS: Kind[] = ["red", "blue", "green", "rust", "yellow"];
const pick = <X,>(a: X[]) => a[(rnd() * a.length) | 0];
/** Pushes the corners of a shape about, for things that have been crushed. */
const crush = (g: THREE.BufferGeometry, by: number) => { const p = g.attributes.position, a = rnd() * 9; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + sin(y * 7 + z * 4 + a) * by, y + sin(x * 3 + z * 5 + a * 2) * by * 0.8, z + sin(x * 5 + y * 6 + a * 3) * by); } g.computeVertexNormals(); return g; };

/* ---------- the scrapyard ---------- */
export function buildYard(): Bags {
  const { B, bag, box, cyl, bar, ground, container } = kit(11);
  ground(-62, 62, -78, 78);
  // concrete blocks round the arena, as in the hall
  const block = (x: number, z: number, ry: number) => { const s = new THREE.Shape(); [[-0.34, 0], [-0.34, 0.1], [-0.17, 0.34], [-0.12, 0.86], [0.12, 0.86], [0.17, 0.34], [0.34, 0.1], [0.34, 0]].forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(s, { depth: 3.88, bevelEnabled: false }); g.translate(0, 0, -1.94); bag("wall").add(g, T(x, 0, z, (rnd() - 0.5) * 0.02, ry + (rnd() - 0.5) * 0.03, 0), null); if (rnd() < 0.4) bag("yellow").add(new THREE.BoxGeometry(0.26, 0.03, 3), T(x, 0.88, z, 0, ry, 0), V(0.13, 0.015, 1.5)); };
  for (const s of [-1, 1]) for (let i = 0; i < 17; i++) block(s * 20.42, -32 + i * 4, 0);
  for (const e of [-1, 1]) for (let i = 0; i < 10; i++) block(-18 + i * 4, e * 34.42, PI / 2);
  // stacked containers behind them
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -32 + i * 8 + (rnd() - 0.5), n = 1 + ((rnd() * 2.6) | 0); if (rnd() < 0.18) continue; for (let y = 0; y < n; y++) container(pick(COLORS), s * (31 + rnd() * 0.4), y * 2.6, z + (y ? (rnd() - 0.5) * 0.6 : 0), rnd() < 0.2 ? 0.08 : 0); }
  for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const n = 1 + ((rnd() * 3) | 0); if (e > 0 && (i === 2 || i === 3)) continue; for (let y = 0; y < n; y++) container(pick(COLORS), -20 + i * 8, y * 2.6, e * (46 + rnd()), PI / 2 + (rnd() - 0.5) * 0.06); }
  // cars, crushed flat and stacked
  const wreck = (x: number, y: number, z: number, ry: number) => { bag(pick(["red", "blue", "green", "yellow", "rust", "corr", "dark"] as Kind[])).add(crush(new THREE.BoxGeometry(1.8, 0.62, 3.9, 3, 2, 6), 0.11), T(x, y, z, (rnd() - 0.5) * 0.08, ry, (rnd() - 0.5) * 0.08), V(0.9, 0.31, 1.95)); if (rnd() < 0.6) for (const s of [-1, 1]) cyl("dark", 0.27, 0.18, x + cos(ry) * s * 0.85 + sin(ry) * 1.2, y - 0.1, z - sin(ry) * s * 0.85 + cos(ry) * 1.2, "x", 10); };
  const stack = (x: number, z: number, n: number, ry: number) => { for (let i = 0; i < n; i++) wreck(x + (rnd() - 0.5) * 0.35, 0.35 + i * 0.62, z + (rnd() - 0.5) * 0.4, ry + (rnd() - 0.5) * 0.2); };
  for (const s of [-1, 1]) for (let i = 0; i < 11; i++) if (rnd() < 0.8) stack(s * (24.2 + rnd() * 1.6), -31 + i * 6.1, 2 + ((rnd() * 4) | 0), rnd() < 0.5 ? 0 : PI / 2);
  for (const e of [-1, 1]) for (let i = 0; i < 7; i++) if (rnd() < 0.75) stack(-17 + i * 5.7, e * (38 + rnd() * 1.5), 1 + ((rnd() * 4) | 0), PI / 2);
  // hills of scrap
  const hill = (x: number, z: number, r: number, h: number) => {
    const g = new THREE.SphereGeometry(1, 22, 9, 0, 2 * PI, 0, PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = V(p.getX(i), p.getY(i), p.getZ(i)), k = 1 + 0.16 * sin(q.x * 5 + x) * cos(q.z * 6) + 0.08 * sin(q.x * 13 + q.z * 11); p.setXYZ(i, q.x * r * k, q.y * h * k, q.z * r * k); } g.computeVertexNormals(); bag("rust").add(g, T(x, -0.1, z), null);
    for (let i = 0; i < r * 16; i++) { const a = rnd() * 2 * PI, d = Math.sqrt(rnd()) * 0.95, y = h * Math.sqrt(max(0, 1 - d * d)) + 0.1, m = T(x + cos(a) * d * r, y, z + sin(a) * d * r, rnd() * 3, rnd() * 6, rnd() * 3), t = rnd(), k = pick(["rust", "rust", "dark", "corr", "yellow", "blue", "red"] as Kind[]); if (t < 0.5) { const w = 0.5 + rnd() * 1.4; bag(k).add(new THREE.BoxGeometry(w, 0.06, w * 0.7), m, V(w / 2, 0.03, w * 0.35)); } else if (t < 0.8) bag(k).add(new THREE.CylinderGeometry(0.1, 0.1, 1 + rnd() * 1.6, 7), m, null); else bag("dark").add(new THREE.TorusGeometry(0.32, 0.12, 5, 11), m, null); }
  };
  hill(-40, -20, 9, 7); hill(42, 14, 10, 8); hill(-42, 30, 8, 6); hill(20, -58, 11, 8); hill(-18, 60, 11, 7);
  // fence, lights on masts, the office, a harbour behind
  for (const s of [-1, 1]) { for (let i = 0; i < 26; i++) box("corr", 0.06, 3.4, 5.9, s * 58, 1.7, -75 + i * 6, 0, 0, (rnd() - 0.5) * 0.05); for (let i = 0; i < 20; i++) box("corr", 5.9, 3.4, 0.06, -57 + i * 6, 1.7, s * 77, 0, (rnd() - 0.5) * 0.05); }
  for (const [x, z] of [[-22.6, -35.6], [22.6, -35.6], [-22.6, 35.6], [22.6, 35.6]]) { cyl("green", 0.2, 13, x, 6.5, z, "y", 10, 0.12); box("wall", 1.4, 0.9, 1.4, x, 0.3, z); box("dark", 2.6, 0.14, 0.14, x, 13, z); for (const o of [-0.95, 0, 0.95]) box("dark", 0.62, 0.5, 0.3, x + o, 13.25, z, 0, 0.5 * (z > 0 ? 1 : -1)); }
  box("wall", 6, 0.4, 5, 3, 0.2, 44); box("yellow", 5.6, 2.8, 4.6, 3, 1.8, 44); box("dark", 6, 0.16, 5, 3, 3.3, 44); for (const o of [-1.7, 0, 1.7]) box("dark", 1.2, 1.1, 0.06, 3 + o, 2.1, 41.68); for (let i = 0; i < 4; i++) box("rust", 1.2, 0.16, 0.4, -0.5, 0.2 + i * 0.2, 41 + i * 0.35);
  for (const [x, z, h] of [[-70, -95, 34], [-30, -120, 42], [48, -110, 38], [95, -30, 40], [-98, 40, 36]]) { for (const a of [-5, 5]) for (const b of [-4, 4]) bar("dark", V(x + a, 0, z + b), V(x + a * 0.7, h * 0.7, z + b * 0.6), 0.9); bar("dark", V(x - 20, h * 0.72, z), V(x + 24, h * 0.72, z), 1.1); bar("dark", V(x, h * 0.7, z), V(x, h, z), 0.9); bar("dark", V(x, h, z), V(x + 22, h * 0.73, z), 0.35); bar("dark", V(x, h, z), V(x - 18, h * 0.73, z), 0.35); box("dark", 5, 4, 5, x - 4, h * 0.66, z); }
  // loose iron along the edge
  for (let i = 0; i < 46; i++) { const s = rnd() < 0.5 ? -1 : 1, x = s * (21.4 + rnd() * 1.6), z = -33 + rnd() * 66, w = 0.3 + rnd() * 0.8; if (rnd() < 0.6) box(pick(["rust", "dark", "yellow"] as Kind[]), w, 0.05, w * 0.6, x, 0.1, z, rnd() * 6, (rnd() - 0.5) * 0.5); else bag("rubber").add(new THREE.TorusGeometry(0.34, 0.13, 6, 14), T(x, 0.16, z, PI / 2, 0, 0), null); }
  return B;
}
/** In the yard: old tyres piled on a post. */
export function yardPosts(at: Array<[number, number]>): Bags {
  const { B, bag, cyl } = kit(41);
  for (const [x, z] of at) { cyl("yellow", 0.13, 3.4, x, 1.7, z, "y", 10); for (let i = 0; i < 6; i++) bag("rubber").add(new THREE.TorusGeometry(0.62, 0.25, 8, 18), T(x + (rnd() - 0.5) * 0.12, 0.28 + i * 0.4, z + (rnd() - 0.5) * 0.12, PI / 2 + (rnd() - 0.5) * 0.08, 0, 0), null); }
  return B;
}

/* ---------- the ship ---------- */
export function buildShip(): Bags {
  const { B, bag, box, cyl, bar, ground, container } = kit(17), P = POOL, W = 24, pw = P.x1 - P.x0, pl = P.z1 - P.z0, mx = (P.x0 + P.x1) / 2, mz = (P.z0 + P.z1) / 2;
  ground(-W, P.x0, -44, 44); ground(P.x1, W, -44, 44); ground(P.x0, P.x1, -44, P.z0); ground(P.x0, P.x1, P.z1, 44);
  // the open hold, with its rim
  box("rust", 0.3, 2.6, pl, P.x0 - 0.14, -1.28, mz); box("rust", 0.3, 2.6, pl, P.x1 + 0.14, -1.28, mz); box("rust", pw, 2.6, 0.3, mx, -1.28, P.z0 - 0.14); box("rust", pw, 2.6, 0.3, mx, -1.28, P.z1 + 0.14); bag("rust").add(new THREE.PlaneGeometry(pw, pl).rotateX(-PI / 2), T(mx, -2.4, mz), null);
  for (let i = 0; i < 9; i++) box("dark", 0.12, 2.3, 0.2, P.x0 + 0.1, -1.2, P.z0 + 1.6 + i * 3.4);
  for (const x of [P.x0, P.x1]) { box("green", 0.34, 0.4, pl + 0.34, x, 0.2, mz); box("yellow", 0.44, 0.05, pl + 0.44, x, 0.42, mz); }
  for (const z of [P.z0, P.z1]) { box("green", pw, 0.4, 0.34, mx, 0.2, z); box("yellow", pw, 0.05, 0.44, mx, 0.42, z); }
  // steel edge of the arena, and the ship's side beyond it
  for (const s of [-1, 1]) {
    for (let i = 0; i < 17; i++) { box("green", 0.2, 0.8, 3.9, s * 20.44, 0.4, -32 + i * 4); box("yellow", 0.3, 0.06, 3.9, s * 20.44, 0.83, -32 + i * 4); box("green", 0.5, 0.7, 0.07, s * 20.72, 0.35, -32 + i * 4); }
    box("white", 0.12, 1.2, 88, s * W, 0.6, 0); box("rust", 0.34, 0.08, 88, s * W, 1.22, 0); for (let i = 0; i < 22; i++) box("white", 0.4, 1.1, 0.06, s * (W - 0.24), 0.55, -42 + i * 4); box("red", 0.3, 9, 88, s * (W + 0.1), -4.5, 0);
    for (let i = 0; i < 8; i++) { if (i === 3 || rnd() < 0.2) continue; const z = -30 + i * 8.4, n = 1 + ((rnd() * 2) | 0); for (let y = 0; y < n; y++) container(pick(COLORS), s * 22.35, 0.03 + y * 2.6, z); }
  }
  for (const e of [-1, 1]) for (let i = 0; i < 10; i++) { box("green", 3.9, 0.8, 0.2, -18 + i * 4, 0.4, e * 34.44); box("yellow", 3.9, 0.06, 0.3, -18 + i * 4, 0.83, e * 34.44); }
  // hatches, winches and bollards between the arena and the bridge or the bow
  for (const e of [-1, 1]) { for (const x of [-12, 0, 12]) { box("green", 8, 0.5, 5, x, 0.25, e * 39.6); for (let i = 0; i < 4; i++) box("rust", 0.12, 0.1, 5, x - 3 + i * 2, 0.54, e * 39.6); } for (const x of [-20, 20]) { cyl("dark", 0.34, 0.9, x, 0.45, e * 38, "y", 16); cyl("dark", 0.34, 0.9, x, 0.45, e * 39.4, "y", 16); box("dark", 1, 0.12, 2.6, x, 0.08, e * 38.7); cyl("yellow", 0.55, 1.5, x * 0.93, 0.8, e * 42, "x", 18); box("green", 2.2, 0.4, 1.4, x * 0.93, 0.2, e * 42); } }
  // the bridge, at the stern
  const Z = 50; box("white", 40, 3.2, 11, 0, 1.6, Z); box("white", 34, 3, 10, 0, 4.7, Z); box("white", 30, 3, 9, 0, 7.7, Z); box("white", 26, 3, 8.4, 0, 10.7, Z); box("white", 42, 0.3, 5, 0, 12.3, Z - 3); box("white", 24, 2.6, 7, 0, 13.8, Z);
  for (const [y, w, n] of [[4.9, 32, 12], [7.9, 28, 10], [10.9, 24, 9]]) for (let i = 0; i < n; i++) box("dark", 1.1, 0.95, 0.08, -w / 2 + (i + 0.5) * (w / n), y, Z - (y < 6 ? 5.03 : y < 9 ? 4.53 : 4.23));
  for (let i = 0; i < 11; i++) box("dark", 1.95, 1.25, 0.08, -10.4 + i * 2.08, 14.1, Z - 3.53);
  for (const [y, w, d] of [[3.25, 40, 5.5], [6.25, 34, 5], [9.25, 30, 4.5], [12.5, 42, 5.4]]) { for (let i = 0; i <= w / 2; i++) box("yellow", 0.05, 1, 0.05, -w / 2 + i * 2, y + 0.5, Z - d); for (const o of [0.5, 1]) box("yellow", w, 0.05, 0.05, 0, y + o, Z - d); }
  cyl("red", 2.1, 7, 0, 18, Z + 2, "y", 26, 1.8); cyl("dark", 2.0, 1.2, 0, 21.6, Z + 2, "y", 26, 1.85); bar("yellow", V(-7, 15, Z), V(-7, 24, Z), 0.3); bar("yellow", V(-9.4, 21, Z), V(-4.6, 21, Z), 0.16); box("yellow", 3, 0.3, 0.4, -7, 22.4, Z, 0.4);
  for (const s of [-1, 1]) { const g = new THREE.CapsuleGeometry(1.15, 4.4, 5, 14).rotateX(PI / 2); bag("yellow").add(g, T(s * 20.4, 6.2, Z - 2.4), null); for (const o of [-2.2, 2.2]) bar("dark", V(s * 17.4, 9.5, Z - 2.4 + o), V(s * 20.4, 7.4, Z - 2.4 + o), 0.2); }
  // the bow
  { const s = new THREE.Shape([[-24, 0], [24, 0], [20, 10], [11, 19], [0, 24], [-11, 19], [-20, 10]].map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(s, { depth: 12, bevelEnabled: false }).rotateX(-PI / 2); bag("red").add(g, T(0, -9.6, -44), null); const top = new THREE.ShapeGeometry(s).rotateX(-PI / 2); bag("green").add(top, T(0, 2.44, -44), null); box("white", 47, 2.4, 0.2, 0, 1.2, -44.05);
    for (const x of [-7, 7]) { box("green", 4.4, 0.8, 3.4, x, 2.8, -51); cyl("yellow", 0.95, 2.6, x, 3.8, -51, "x", 20); for (const o of [-1.5, 1.5]) cyl("dark", 1.25, 0.16, x + o, 3.8, -51, "x", 20); } bar("yellow", V(0, 2.4, -56), V(0, 16, -56), 0.5); bar("yellow", V(-3, 12, -56), V(3, 12, -56), 0.25); for (const [a, b] of [[-24, 0], [-20, 10], [-11, 19], [0, 24], [11, 19], [20, 10]].map((p, i, l) => [p, l[i + 1] ?? [24, 0]])) { const p = V(a[0], 3.0, -44 - a[1]), q = V(b[0], 3.0, -44 - b[1]); bar("white", p, q, 0.14); bar("white", p.clone().setY(3.6), q.clone().setY(3.6), 0.14); } }
  return B;
}
/** On the ship: ventilators with their mouths to the wind. */
export function shipPosts(at: Array<[number, number]>): Bags {
  const { B, bag, box } = kit(43);
  for (const [x, z] of at) {
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 1.5, 0), V(0, 2.3, 0), V(0, 2.75, -0.25), V(0, 2.9, -0.75)]), 14, 0.52, 14); bag("white").add(tube, T(x, 0.03, z, 0, x * 1.7, 0), null);
    const mouth = new THREE.TorusGeometry(0.62, 0.12, 6, 20); bag("red").add(mouth, T(x, 0.03, z, 0, x * 1.7, 0).multiply(T(0, 2.92, -0.8, 0.2, 0, 0)), null); const back = new THREE.CircleGeometry(0.56, 18); bag("dark").add(back, T(x, 0.03, z, 0, x * 1.7 + PI, 0).multiply(T(0, 2.92, 0.7, 0, 0, 0)), null);
    bag("yellow").add(new THREE.CylinderGeometry(0.74, 0.74, 0.7, 16), T(x, 0.38, z), null); box("dark", 1.66, 0.1, 1.66, x, 0.08, z);
  }
  return B;
}
/** Legs that carry the crane where there is no hall to hang it from. They run along the edge with it. */
export function craneLegs(): Bags {
  const { B, box, bar } = kit(45);
  for (const s of [-1, 1]) { for (const o of [-1, 1]) { bar("yellow", V(s * 21.2, 0.6, o * 2.8), V(s * 20, 13.6, o * 1.1), 0.42); box("dark", 0.7, 0.7, 1.3, s * 21.2, 0.38, o * 2.8); } bar("yellow", V(s * 21.15, 1.4, -2.7), V(s * 21.15, 1.4, 2.7), 0.3); bar("yellow", V(s * 20.6, 7.4, -1.95), V(s * 20.6, 7.4, 1.95), 0.24); }
  return B;
}
