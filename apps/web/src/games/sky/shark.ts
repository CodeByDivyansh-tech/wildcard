import * as THREE from "three";
const { sin, cos, PI, max, pow } = Math;
/** A river shark, 7.4 m long, nose toward +z. Built from curves; no outside model. */
export function buildShark(q = 1) {
  const P: number[] = [], C: number[] = [], I: number[] = [];
  const grid = (nu: number, nv: number, f: (u: number, v: number) => [number, number, number, number, number]) => { const o = P.length / 3; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [x, y, z, a, b] = f(i / nu, j / nv); P.push(x, y, z); C.push(a, b); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = o + i * (nv + 1) + j, b = a + nv + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } };
  const R = (n: number) => max(3, Math.round(n * q)), rad = (t: number) => pow(sin(PI * pow(t, 0.56)), 0.74) * 0.86 * (1 - 0.25 * t) + 0.02, mid = (t: number) => 0.10 * sin(t * 2.6) - 0.05;
  // body: a blunt head, the deepest part behind the gills, thin before the tail
  grid(R(44), R(26), (u, v) => { const a = v * 2 * PI, r = u < 0.004 ? 0.01 : rad(u), y = cos(a), x = sin(a); const belly = y < 0 ? 0.9 : 1.04, snout = u < 0.12 ? 1 - 0.22 * (1 - u / 0.12) : 1; return [x * r * 0.92 * (u < 0.16 ? 1.08 : 1), mid(u) + y * r * belly * snout, 3.7 - u * 7.0, y, 1]; });
  // fins: thin wings with a leading edge that sweeps back
  const fin = (root: [number, number, number], tip: [number, number, number], chord: number, tipChord: number, thick: number, col: number, side: [number, number, number]) => grid(R(10), R(10), (u, v) => { const a = v * 2 * PI, c = (chord + (tipChord - chord) * pow(u, 0.8)) * (1 - 0.05 * u), s = cos(a), t = sin(a) * thick * (1 - 0.75 * u) * pow(max(0, 1 - s * s), 0.28) * (0.65 + 0.35 * s), k = u * u; return [root[0] + (tip[0] - root[0]) * u + side[0] * t, root[1] + (tip[1] - root[1]) * u + side[1] * t, root[2] + (tip[2] - root[2]) * (u * 0.7 + k * 0.3) + (s - 1) * c * 0.5, col, 0]; });
  fin([0, 0.62, 1.15], [0, 1.78, 0.05], 1.25, 0.22, 0.10, 0.9, [1, 0, 0]); fin([0, 0.30, -1.75], [0, 0.66, -2.2], 0.42, 0.1, 0.05, 0.8, [1, 0, 0]); fin([0, -0.34, -1.7], [0, -0.66, -2.15], 0.4, 0.1, 0.05, -0.6, [1, 0, 0]);
  for (const s of [-1, 1]) { fin([s * 0.55, -0.30, 1.45], [s * 2.05, -0.72, 0.35], 1.0, 0.2, 0.09, 0.35, [0, 1, 0]); fin([s * 0.28, -0.42, -0.75], [s * 0.72, -0.66, -1.2], 0.5, 0.14, 0.05, 0, [0, 1, 0]); }
  fin([0, 0.05, -2.95], [0, 1.72, -4.25], 0.85, 0.14, 0.08, 0.8, [1, 0, 0]); fin([0, -0.02, -2.95], [0, -0.92, -3.65], 0.7, 0.12, 0.07, 0.3, [1, 0, 0]);
  // mouth, eyes
  grid(R(14), 3, (u, v) => { const a = (u - 0.5) * 2.5, r = 0.56; return [sin(a) * r * 1.02, -0.36 - 0.10 * v + 0.05 * cos(a), 2.42 + cos(a) * 0.62 - v * 0.05, 0, 3]; });
  grid(R(18), 2, (u, v) => { const a = (u - 0.5) * 2.4, r = 0.565, k = Math.abs(((u * 18) % 1) - 0.5) * 2; return [sin(a) * r * 1.03, -0.345 - (v ? 0.075 * k : 0), 2.44 + cos(a) * 0.63, 0, 4]; });
  for (const s of [-1, 1]) grid(5, 6, (u, v) => [s * (0.50 + 0.05 * cos(u * PI * 0.5)), 0.13 + 0.062 * sin(u * PI * 0.5) * cos(v * 2 * PI), 2.75 + 0.062 * sin(u * PI * 0.5) * sin(v * 2 * PI), 0, 2]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("aC", new THREE.Float32BufferAttribute(C, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
