/*
 * Sky Rush: an air race down a long river. Pure rules, no drawing: the same code
 * can run on the server and on a phone. Metres, seconds, radians.
 * x is east, z is south, y is up; heading 0 looks along +z.
 */
const { sin, cos, max, min, abs, hypot, atan2, PI, floor, sqrt, sign } = Math;
export const DT = 1 / 60, SIZE = 6144;
export const NORMAL = 66, FAST = 90, LOW = 9, GAP = 36, GATE_TOP = 32, BACK_AFTER = 1.5;
/** Water: how fast you may sink into it. Below SKIM it is a skim, above CRASH it is a crash. */
export const SKIM = 8, CRASH = 20, SKIM_TIME = 1.3, RING = 8;

/* ---------- the river ---------- */
/** x, z, half the river's width, how high the banks rise, over how many metres they do it. */
type Way = [number, number, number, number, number];
export interface RiverInfo { id: string; name: string; how: string; hard: 1 | 2 | 3; gates: number; lake: number; way: Way[]; falls: Array<{ at: [number, number]; drop: number }>; cut: { name: string; way: Way[]; roof: [number, number] }; arch: [number, number]; bridge: [number, number]; sharks: [number, number]; parts: Array<{ at: [number, number]; name: string }> }
export const RIVERS: RiverInfo[] = [
  { id: "emerald", name: "Emerald River", how: "From a mountain lake, down two waterfalls, to the sea.", hard: 1, gates: 24, lake: 150,
    way: [[-2520, -2420, 150, 90, 260], [-2180, -2230, 110, 110, 160], [-1800, -2270, 44, 150, 70], [-1450, -2090, 38, 170, 55], [-1230, -1730, 40, 175, 55], [-1420, -1370, 42, 180, 60], [-1370, -980, 46, 170, 60], [-1020, -800, 52, 130, 75], [-640, -850, 60, 95, 110], [-280, -900, 66, 70, 190], [70, -730, 62, 75, 190], [230, -390, 58, 95, 120], [150, -60, 56, 130, 85], [-120, 190, 50, 150, 70], [-170, 520, 50, 150, 70], [60, 800, 52, 140, 80], [390, 900, 58, 110, 110], [760, 1000, 60, 90, 150], [1100, 820, 58, 100, 120], [1330, 490, 54, 130, 80], [1640, 330, 56, 120, 80], [1900, 440, 70, 100, 90], [2130, 660, 105, 80, 150], [2190, 1000, 72, 40, 220], [1980, 1310, 62, 28, 240], [1620, 1430, 60, 24, 240], [1250, 1500, 64, 22, 260], [960, 1740, 84, 16, 280], [930, 2080, 150, 10, 300], [1220, 2360, 240, 8, 300], [1680, 2500, 330, 8, 300], [2300, 2480, 420, 6, 300]],
    falls: [{ at: [-700, -845], drop: 34 }, { at: [1830, 395], drop: 76 }],
    cut: { name: "The Crack", way: [[150, -60, 40, 130, 60], [262, 170, 17, 140, 26], [238, 420, 15, 150, 24], [322, 660, 17, 140, 26], [390, 900, 44, 110, 80]], roof: [0.34, 0.58] },
    arch: [-1410, -1180], bridge: [1225, 670], sharks: [930, 2080],
    parts: [{ at: [-2180, -2230], name: "The Lake" }, { at: [-1450, -2090], name: "Tall Gorge" }, { at: [-700, -845], name: "First Falls" }, { at: [-120, 190], name: "Horseshoe Bend" }, { at: [1100, 820], name: "The Old Bridge" }, { at: [1830, 395], name: "Great Falls" }, { at: [1980, 1310], name: "Jungle Reach" }, { at: [960, 1740], name: "Shark Estuary" }] },
];
const STEP = 4;
/** One stretch of water as points 4 m apart: x, level, z, heading, bend, half width, bank height, bank run. */
export const F = 8;
export interface Line { p: Float32Array; count: number; length: number; step: number }
const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
export const ss = (a: number, b: number, x: number) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function trace(way: Way[]): Line {
  const n = way.length, fine: number[][] = [], at = (i: number) => way[max(0, min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 60; k++) { const t = k / 60, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; fine.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), ...[2, 3, 4].map((q) => b[q] + (c[q] - b[q]) * ss(0, 1, t))]); }
  fine.push([...way[n - 1]]); let len = 0; const cum = [0]; for (let i = 1; i < fine.length; i++) { len += hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]); cum.push(len); }
  const count = floor(len / STEP), step = len / (count - 1), p = new Float32Array(count * F); let k = 0;
  for (let i = 0; i < count; i++) { const d = i * step; while (k < fine.length - 2 && cum[k + 1] < d) k++; const t = min(1, (d - cum[k]) / (cum[k + 1] - cum[k] || 1)), a = fine[k], b = fine[k + 1], g = (q: number) => a[q] + (b[q] - a[q]) * t; p.set([g(0), 0, g(1), 0, 0, g(2), g(3), g(4)], i * F); }
  for (let i = 0; i < count; i++) { const a = max(0, i - 3) * F, b = min(count - 1, i + 3) * F; p[i * F + 3] = atan2(p[b] - p[a], p[b + 2] - p[a + 2]); }
  for (let i = 0; i < count; i++) { const a = max(0, i - 4), b = min(count - 1, i + 4); p[i * F + 4] = turn(p[a * F + 3], p[b * F + 3]) / ((b - a) * step); }
  return { p, count, length: len, step };
}
/** Smallest turn from a to b. */
export const turn = (a: number, b: number) => { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; };
export const nearest = (l: Line, x: number, z: number, from = 0, to = l.count - 1) => { let bi = from, bd = 1e18; for (let i = max(0, from); i <= min(l.count - 1, to); i++) { const q = (l.p[i * F] - x) ** 2 + (l.p[i * F + 2] - z) ** 2; if (q < bd) { bd = q; bi = i; } } return { i: bi, d: bi * l.step, far: sqrt(bd) }; };
export interface Fall { d: number; drop: number; top: number }
export interface River { info: RiverInfo; main: Line; cut: Line; from: number; to: number; falls: Fall[] }
export function makeRiver(place: number): River {
  const info = RIVERS[place % RIVERS.length], main = trace(info.way), cut = trace(info.cut.way), falls = info.falls.map((f) => ({ d: nearest(main, ...f.at).d, drop: f.drop, top: 0 })), sum = info.falls.reduce((a, f) => a + f.drop, 0), sea = nearest(main, ...info.sharks).d - 260, slope = (info.lake - sum) / sea;
  // the lake is level, then the river loses height evenly, and at once at each fall; it meets the sea before the estuary
  const level = (d: number) => max(0, info.lake - min(d, sea) * slope - falls.reduce((a, f) => a + f.drop * ss(f.d - 5, f.d + 5, d), 0)); for (const f of falls) f.top = level(f.d - 6);
  for (let i = 0; i < main.count; i++) main.p[i * F + 1] = level(i * main.step);
  const a = info.cut.way[0], b = info.cut.way.at(-1)!, from = nearest(main, a[0], a[1]).d, to = nearest(main, b[0], b[1]).d; for (let i = 0; i < cut.count; i++) cut.p[i * F + 1] = level(from + ((to - from) * i) / (cut.count - 1));
  return { info, main, cut, from, to, falls };
}
export interface Spot { x: number; y: number; z: number; h: number; bend: number; half: number }
export function spot(l: Line, d: number): Spot { const t = max(0, min(l.count - 1.001, d / l.step)), i = floor(t), u = t - i, a = i * F, b = a + F, p = l.p, g = (q: number) => p[a + q] + (p[b + q] - p[a + q]) * u; return { x: g(0), y: g(1), z: g(2), h: p[a + 3] + turn(p[a + 3], p[b + 3]) * u, bend: g(4), half: g(5) }; }
/** A place beside the middle of the river: side is metres to the left, looking downstream. */
export const beside = (s: Spot, side: number, on = 0) => ({ x: s.x + cos(s.h) * side + sin(s.h) * on, z: s.z - sin(s.h) * side + cos(s.h) * on });

/* ---------- land and water ---------- */
export interface Land { n: number; h: Float32Array; w: Float32Array }
let land: Land = { n: 2, h: new Float32Array(4).fill(-46), w: new Float32Array(4).fill(-99) };
export function setLand(n: number, h: Float32Array, r: River) {
  const w = new Float32Array(n * n).fill(-99), near = new Float32Array(n * n).fill(1e9), c = SIZE / n;
  for (const l of [r.main, r.cut]) for (let i = 0; i < l.count; i++) { const a = i * F, x = l.p[a], z = l.p[a + 2], R = l.p[a + 5] + 16, u = floor((x + SIZE / 2) / c), v = floor((z + SIZE / 2) / c), k = Math.ceil(R / c); for (let j = max(0, v - k); j <= min(n - 1, v + k); j++) for (let q = max(0, u - k); q <= min(n - 1, u + k); q++) { const dx = (q + 0.5) * c - SIZE / 2 - x, dz = (j + 0.5) * c - SIZE / 2 - z, d = dx * dx + dz * dz; if (d < R * R && d < near[j * n + q]) { near[j * n + q] = d; w[j * n + q] = l.p[a + 1]; } } }
  land = { n, h, w };
}
const look = (q: Float32Array, x: number, z: number) => { const n = land.n, u = ((x + SIZE / 2) / SIZE) * n - 0.5, v = ((z + SIZE / 2) / SIZE) * n - 0.5; if (!(u >= 0 && v >= 0 && u < n - 1 && v < n - 1)) return -46; const i = floor(u), j = floor(v), a = u - i, b = v - j, k = j * n + i; return (q[k] * (1 - a) + q[k + 1] * a) * (1 - b) + (q[k + n] * (1 - a) + q[k + n + 1] * a) * b; };
/** Height of the ground; a river bed lies below its water. */
export const ground = (x: number, z: number) => look(land.h, x, z);
/** Height of the water here: the river's level near it, the sea's elsewhere. */
export function water(x: number, z: number) { const n = land.n, i = floor(((x + SIZE / 2) / SIZE) * n), j = floor(((z + SIZE / 2) / SIZE) * n); if (i < 1 || j < 1 || i > n - 2 || j > n - 2) return 0; const w = land.w, k = j * n + i; if (w[k] < -90) return 0; for (const q of [k - 1, k + 1, k - n, k + n]) if (w[q] < -90) return w[k]; const v = look(w, x, z); return max(0, v); }
/** What a plane can touch, and what it is made of. */
export type Stuff = "water" | "rock" | "grass" | "metal" | "wood";
export function surface(x: number, z: number): { y: number; of: Stuff } { const g = ground(x, z), w = water(x, z); if (w >= g) return { y: w, of: "water" }; const e = 5, sl = hypot(ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)) / (2 * e); return { y: g, of: sl > 0.75 || g < w + 2 ? "rock" : "grass" }; }
export const floorAt = (x: number, z: number) => max(ground(x, z), water(x, z));

/* ---------- a race: gates, rings, rocks, logs, sharks ---------- */
export interface Gate { x: number; z: number; h: number; base: number; at: number }
export interface Ring { x: number; y: number; z: number; h: number; at: number; tilt: number; id: number }
export interface Rock { x: number; z: number; r: number; base: number; top: number; of: Stuff; log?: { d: number; side: number; turn: number } }
/** Something overhead: a natural arch, a cave roof, a bridge deck. `len` is half its reach across the river, `wid` half its thickness along it. */
export interface Beam { x: number; z: number; h: number; len: number; wid: number; under: number; top: number; of: Stuff; arch: boolean; kind: "arch" | "cave" | "bridge" }
export interface Course { info: RiverInfo; river: River; place: number; seed: number; level: number; length: number; start: number; gates: Gate[]; rings: Ring[]; rocks: Rock[]; beams: Beam[]; gap: number; sharkZone: [number, number]; sharkHomes: number[][]; parts: Array<{ d: number; name: string }>; targets: Target[] }
export const rand = (s: { seed: number }) => { s.seed = (Math.imul(s.seed, 48271) >>> 0) % 2147483647 || 1; return s.seed / 2147483647; };
/** The river stays; another seed moves its gates, rings, rocks, logs and sharks. */
export function makeCourse(place: number, seed: number, level = 0): Course {
  const river = makeRiver(place), { info, main, cut } = river, s = { seed: (seed * 7919 + 13) % 2147483647 || 1 }, gap = GAP - level * 3, start = 430, finish = main.length - 330;
  const beams: Beam[] = [], rocks: Rock[] = [], gates: Gate[] = [], rings: Ring[] = [];
  { const a = nearest(main, ...info.arch), q = spot(main, a.d); beams.push({ ...beside(q, 0), h: q.h, len: q.half + 12, wid: 13, under: q.y + 37, top: q.y + 62, of: "rock", arch: true, kind: "arch" }); }
  { const b = nearest(main, ...info.bridge), q = spot(main, b.d); beams.push({ ...beside(q, 0), h: q.h, len: q.half + 34, wid: 4.2, under: q.y + 33, top: q.y + 38, of: "metal", arch: false, kind: "bridge" }); for (const k of [-1, 1]) rocks.push({ ...beside(q, k * 23), r: 3, base: q.y, top: 33, of: "metal" }); }
  { const [a, b] = info.cut.roof; for (let d = a * cut.length; d < b * cut.length; d += 8) { const q = spot(cut, d); beams.push({ x: q.x, z: q.z, h: q.h, len: q.half + 14, wid: 4.6, under: q.y + 24, top: q.y + 40, of: "rock", arch: true, kind: "cave" }); } }
  const quiet = [...river.falls.map((f) => [f.d - 45, f.d + 95]), ...beams.filter((b) => b.kind !== "cave").map((b) => { const d = nearest(main, b.x, b.z).d; return [d - 45, d + 45]; })], calm = (d: number) => { for (const [a, b] of quiet) if (d > a && d < b) return d - a < b - d ? a : b; return d; };
  for (let g = 0; g < info.gates; g++) { const at = calm(start + ((finish - start) * g) / (info.gates - 1)), q = spot(main, at), room = max(0, q.half - gap / 2 - 9), side = g === 0 || g === info.gates - 1 ? 0 : (rand(s) * 2 - 1) * min(room, 34) * (0.55 + 0.2 * level); gates.push({ ...beside(q, side), h: q.h, base: q.y, at }); }
  // boost rings where flying is hard: close to a wall, over a fall, in the crack, under the bridge
  let id = 0; const ring = (l: Line, d: number, side: number, up: number, at: number, tilt = 0) => { const q = spot(l, d); rings.push({ ...beside(q, side), y: q.y + up, h: q.h, at, tilt, id: id++ }); };
  for (const f of river.falls) ring(main, f.d + 26, (rand(s) - 0.5) * 20, f.drop * 0.62 + 6, f.d + 26, -0.5);
  for (const t of [0.24, 0.47, 0.76]) ring(cut, t * cut.length, 0, 9 + rand(s) * 3, river.from + t * (river.to - river.from)); { const b = nearest(main, ...info.bridge).d; ring(main, b, rand(s) < 0.5 ? -36 : 36, 13, b); }
  for (let d = start + 330; d < finish - 200; d += 520 + rand(s) * 260) { if (calm(d) !== d || gates.some((g) => abs(g.at - d) < 70) || (d > river.from - 60 && d < river.to + 60 && rand(s) < 0.4)) continue; const q = spot(main, d), k = rand(s) < 0.5 ? -1 : 1; ring(main, d, k * min(q.half - 13, 62), 8 + rand(s) * 7, d); }
  rings.sort((a, b) => a.at - b.at); rings.forEach((r, i) => (r.id = i));
  // rocks make low flying a risk, but never stand at a gate or a ring, and always leave a way round
  const zone: [number, number] = [nearest(main, ...info.sharks).d - 120, finish - 130], every = 175 - level * 22, clear = (x: number, z: number, r: number) => !gates.some((g) => hypot(g.x - x, g.z - z) < 60 + r) && !rings.some((g) => hypot(g.x - x, g.z - z) < 38 + r);
  for (let d = start + 210; d < zone[0]; d += every * (0.7 + rand(s) * 0.6)) { if (calm(d) !== d) continue; const q = spot(main, d), side = (rand(s) < 0.5 ? -1 : 1) * (5 + rand(s) * max(6, q.half - 32)), p = beside(q, side), r = 3.8 + rand(s) * 3.4; if (!clear(p.x, p.z, r)) continue; rocks.push({ ...p, r, base: q.y, top: 5.5 + rand(s) * 6, of: "rock" }); }
  // drifting logs in the slow water of the jungle
  const jungle = [river.falls.at(-1)!.d + 420, zone[0] + 260]; for (let d = jungle[0]; d < jungle[1]; d += 95 + rand(s) * 90) { const q = spot(main, d), side = (rand(s) * 2 - 1) * (q.half - 16), p = beside(q, side); rocks.push({ ...p, r: 3.4, base: q.y, top: 1.5, of: "wood", log: { d, side, turn: (rand(s) - 0.5) * 2.4 } }); }
  const homes: number[][] = [], spread = 225 - level * 25; for (let d = zone[0] + 270; d < zone[1] - 60; d += spread * (0.85 + rand(s) * 0.4)) homes.push([d, (rand(s) * 2 - 1) * 34, rand(s) < 0.72 + level * 0.12 ? 1 : 0, rand(s) < 0.5 ? -1 : 1]); if (homes.length && !homes.some((h) => h[2])) homes[0][2] = 1;
  const o = { seed: (seed * 6007 + 71) % 2147483647 || 1 }, targets: Target[] = []; for (let d = start + 260, k = 0; d < finish - 150; d += 215 + rand(o) * 130, k++) { if (calm(d) !== d) continue; const q = spot(main, d), kind = k % 2 ? "balloon" : "barrel", lim = max(8, min(46, q.half - 18)), p = beside(q, (rand(o) * 2 - 1) * lim); if (!clear(p.x, p.z, kind === "barrel" ? 4 : -14) || rocks.some((w) => hypot(w.x - p.x, w.z - p.z) < w.r + 9)) continue; targets.push({ id: targets.length, kind, ...p, y: q.y + (kind === "barrel" ? 0.7 : 15 + rand(o) * 9), at: d }); }
  return { info, river, place, seed, level, targets, length: main.length, start, gates, rings, rocks, beams, gap, sharkZone: zone, sharkHomes: homes, parts: info.parts.map((q) => ({ d: nearest(main, ...q.at).d, name: q.name })) };
}

/* ---------- planes ---------- */
/** x: right is +1. y: up is +1. */
/** Armed race only. fire: the guns, as long as it is held. rocket: one press sends one, or raises the shield when a rocket is on its way to you. */
export interface Controls { x: number; y: number; boost: boolean; fire?: boolean; rocket?: boolean }
export interface Flyer {
  id: number; x: number; y: number; z: number; h: number; p: number; v: number; spin: number; rise: number;
  fuel: number; boosting: boolean; cough: number; down: number; safe: number;
  /** Next gate, metres down the river, and whether it is in the shortcut. */
  gate: number; d: number; cut: boolean; stray: number; missed: number; hits: number; low: number; done: number; pull: boolean;
  /** Seconds on the water in this skim, and whether it touches right now. */
  skim: number; wet: boolean; near: number; nearAt: number; closeWait: number; rings: number[]; closes: number; kick: number;
  /** Armed race: energy 0 to 3, the plane in the sights and for how long, seconds of shield, seconds nobody can aim at you. */
  energy: number; aim: number;
  /** Guns: heat 0 to 1, too hot to fire, seconds to the next round, whether they fire now, and what is in the sight (see `Mark`). */
  heat: number; hot: boolean; next: number; firing: boolean; mark: string; hurt: number; calm: number; downed: number;
  /** A shark that holds on: seconds left, which one, and the shaking so far. */
  held: number; holder: number; shake: number; shakeTo: number; lock: number; guard: number; peace: number; trig: boolean; shots: number; struck: number; blocked: number;
  /** A computer's engine: weaker ones for easy pilots. People always have 1. */
  engine: number;
}
export type SharkMode = "patrol" | "warn" | "leap" | "rest" | "hold";
export interface Shark { id: number; d: number; side: number; bold: boolean; dir: number; mode: SharkMode; t: number; x: number; y: number; z: number; h: number; p: number; ax: number; az: number; hit: number[]; far: number; lane: number; wait: number; hurt: number }
/** A shot in the air: it follows its target, but turns less than a plane does. */
export interface Shot { id: number; from: number; to: number; x: number; y: number; z: number; h: number; p: number; t: number; v: number }
/** Things to shoot at on the river. A barrel throws up a wall of water, a balloon gives a rocket. */
export interface Target { id: number; kind: "barrel" | "balloon"; x: number; y: number; z: number; at: number }
export interface Blast { x: number; y: number; z: number; t: number; hit: number[] }
export interface State { armed: boolean; gone: number[]; blasts: Blast[]; hunt: Hunt | null; shots: Shot[]; fired: number; course: Course; t: number; flyers: Flyer[]; sharks: Shark[]; order: number[]; over: boolean; end: number }
export type Event =
  | { k: "gate"; id: number; n: number } | { k: "miss"; id: number; n: number } | { k: "ring"; id: number; n: number } | { k: "close"; id: number; what: "rock" | "shark" | "wall" }
  /** Water: only ever water. `hard` 0 is a skim that begins, 1 is the hardest hit that is not a crash. */
  | { k: "splash"; id: number; x: number; y: number; z: number; hard: number }
  /** Armed race. */
  | { k: "shot"; id: number; to: number; shot: number } | { k: "struck"; id: number; from: number; x: number; y: number; z: number } | { k: "blocked"; id: number; from: number; x: number; y: number; z: number } | { k: "dodged"; id: number; from: number } | { k: "guard"; id: number }
  /** Everything else that is touched, with what it is made of. */
  | { k: "touch"; id: number; x: number; y: number; z: number; of: Exclude<Stuff, "water"> }
  | { k: "crash"; id: number; x: number; y: number; z: number; of: Stuff | "lost" } | { k: "back"; id: number } | { k: "finish"; id: number; place: number }
  | { k: "warn"; shark: number } | { k: "leap"; shark: number; x: number; z: number } | { k: "dive"; shark: number; x: number; z: number } | { k: "bite"; id: number; shark: number } | { k: "free"; id: number; shark: number } | { k: "scared"; id: number; shark: number; x: number; y: number; z: number }
  | { k: "pop"; id: number; target: number; x: number; y: number; z: number } | { k: "blast"; id: number; target: number; x: number; y: number; z: number } | { k: "soaked"; id: number } | { k: "downed"; id: number; from: number; x: number; y: number; z: number };

export function newRace(course: Course, n: number, armed = false): State {
  const m = course.river.main, flyers = Array.from({ length: n }, (_, i): Flyer => { const row = floor(i / 3), p = spot(m, course.start - 66 - row * 20), at = beside(p, ((i % 3) - 1) * 12 + (row % 2 ? 5 : 0)); return { id: i, ...at, y: p.y + 15 + (i % 2) * 3, h: p.h, p: 0, v: NORMAL, spin: 0, rise: 0, fuel: 0.3, boosting: false, cough: 0, down: 0, safe: 1.5, gate: 0, d: course.start - 66 - row * 20, cut: false, stray: 0, missed: 0, hits: 0, low: 0, done: 0, pull: false, skim: 0, wet: false, near: 99, nearAt: 0, closeWait: 0, rings: [], closes: 0, kick: 0, energy: armed ? 1 : 0, heat: 0, hot: false, next: 0, firing: false, mark: "", hurt: 0, calm: 0, downed: 0, held: 0, holder: -1, shake: 0, shakeTo: 0, aim: -1, lock: 0, guard: 0, peace: 12, trig: false, shots: 0, struck: 0, blocked: 0, engine: 1 }; });
  const sharks = course.sharkHomes.map(([d, side, bold, dir], id): Shark => ({ id, d, side, bold: bold > 0, dir, mode: "patrol", t: id * 2.7, x: 0, y: -2, z: 0, h: 0, p: 0, ax: 0, az: 0, hit: [], far: 99, lane: side, wait: WARN, hurt: 0 }));
  const s: State = { armed, gone: [], blasts: [], hunt: null, shots: [], fired: 0, course, t: 0, flyers, sharks, order: [], over: false, end: 0 }; for (const q of sharks) swim(s, q, 0, []); return s;
}
export const far = (_s: State, f: Flyer) => (f.done ? 1e7 - f.done : f.d);
export const ranking = (s: State) => [...s.flyers].sort((a, b) => far(s, b) - far(s, a) || a.id - b.id);
/** A log drifts; everything else stays. */
export function rockAt(c: Course, r: Rock, t: number) { if (!r.log) return r; const q = spot(c.river.main, r.log.d + t * 3.2), w = beside(q, r.log.side * min(1, (q.half - 14) / max(20, abs(r.log.side) + 14))); return { ...r, ...w, base: q.y }; }

/* Sharks: they circle near the surface, then warn for about two seconds, then leap across the river. */
export const WARN = 1.9, LEAP = 1.75, REACH = 36, APEX = 12.5, LOW_PREY = 20, HOLD = 2.8, SHAKES = 4, SCARE = 5;
/** Metres left of the river's middle. */
export const laneOf = (m: Line, x: number, z: number, d: number) => { const q = spot(m, d); return (x - q.x) * cos(q.h) - (z - q.z) * sin(q.h); };
function swim(s: State, q: Shark, dt: number, out: Event[]) {
  const m = s.course.river.main, at = spot(m, q.d); q.t += dt;
  if (q.mode === "hold") { const f = s.flyers[q.hit.at(-1)!]; if (!f || f.held <= 0) { q.mode = "rest"; q.ax = q.t = 0; return; } const wag = f.h + 0.6 * sin(q.t * 8); q.x = f.x - sin(f.h) * 2.4 - sin(wag) * 3.1; q.z = f.z - cos(f.h) * 2.4 - cos(wag) * 3.1; q.y = f.y - 1.7 - sin(f.p) * 4; q.h = f.h + 0.6 * sin(q.t * 8); q.p = 0.5; return; }
  if (q.mode === "patrol" || q.mode === "rest") {
    const a = q.t * 0.36 * q.dir + q.id * 2, o = beside(at, q.side + cos(a) * 24, sin(a) * 40), b = beside(at, q.side + cos(a + 0.05 * q.dir) * 24, sin(a + 0.05 * q.dir) * 40); q.x = o.x; q.z = o.z; q.h = atan2(b.x - o.x, b.z - o.z); q.y = at.y - 1.25 - 0.75 * sin(q.t * 0.5 + q.id); q.p = 0;
    if (q.mode === "rest") { if (q.t - q.ax > 6) { q.mode = "patrol"; q.hurt = 0; } return; }
    if (!q.bold) return; for (const f of s.flyers) { if (f.down > 0 || f.done || f.d > q.d) continue; const eta = (q.d - f.d) / max(40, f.v); if (eta < WARN + LEAP * 0.5 && eta > WARN * 0.8) { q.mode = "warn"; q.t = 0; q.hurt = 0; q.lane = q.side; q.wait = WARN;
      // it hears a plane that flies low, and meets it where it will be if it holds its line: turn, climb or boost and it misses
      const up = f.y - at.y; if (up < LOW_PREY && (q.id * 7 + s.course.seed) % 10 < 5 + s.course.level * 2) { const k = 0.5 - 0.5 * sqrt(max(0, 1 - (min(APEX - 0.4, max(1, up)) + 2) / (APEX + 2))), lim = at.half - 24; q.lane = max(-lim, min(lim, laneOf(m, f.x, f.z, f.d) - q.dir * REACH * (k - 0.5))); q.wait = max(WARN, eta - LEAP * k); } q.ax = q.x; q.az = q.z; q.hit = []; out.push({ k: "warn", shark: q.id }); break; } }
    return;
  }
  // it leaps right across the lane, from its own side to the other
  const a = beside(at, q.lane - q.dir * REACH * 0.5), b = beside(at, q.lane + q.dir * REACH * 0.5), h = atan2(b.x - a.x, b.z - a.z);
  if (q.mode === "warn") { const k = ss(0, 1, min(1, q.t / q.wait)), back = 26 * (1 - k); const tx = a.x - sin(h) * back, tz = a.z - cos(h) * back; q.x = q.ax + (tx - q.ax) * min(1, k * 1.6); q.z = q.az + (tz - q.az) * min(1, k * 1.6); if (k > 0.62) { q.x = tx; q.z = tz; } q.h = h; q.y = at.y - 0.9 - 2.2 * ss(0.7, 1, k); q.p = 0; if (q.t >= q.wait) { q.mode = "leap"; q.t = 0; out.push({ k: "leap", shark: q.id, x: a.x, z: a.z }); } return; }
  const k = q.t / LEAP; q.x = a.x + (b.x - a.x) * k; q.z = a.z + (b.z - a.z) * k; q.y = at.y - 2 + (APEX + 2) * 4 * k * (1 - k); q.h = h; q.p = atan2((APEX + 2) * 4 * (1 - 2 * k), REACH);
  if (k >= 1) { q.mode = "rest"; q.ax = q.t = 0; out.push({ k: "dive", shark: q.id, x: b.x, z: b.z }); }
}

/* Shots: fair by rule. A press waits until the sights are ready, and a shield stays up until the shot has arrived. Only at a plane in front of you, always about two seconds on the way with a warning,
   one at a time on each target, and after a hit nobody can aim at you for a while. A hit slows, it never destroys. */
export const ENERGY = 3, AIM = 0.55, AIM_FAR = 250, AIM_NEAR = 26, FLIGHT = 2.1, SHOT_LIFE = 5, GUARD = 3.2, PEACE = 6;
const clearLine = (a: Flyer, b: Flyer) => { for (const k of [0.25, 0.5, 0.75]) { const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k; if (floorAt(x, z) > a.y + (b.y - a.y) * k + 1) return false; } return true; };
export const coming = (s: State, id: number) => s.shots.find((q) => q.to === id);
/* Guns: what you see is what you hit. The sight is a circle ahead of the nose; it finds the right height by itself, so
   aiming is only left and right. Everything inside the circle is hit, up to GUN_FAR. About a second of good aim downs a plane. */
export const GUN_FAR = 240, GUN_NEAR = 9, CONE = 0.075, ROOM = 4.2, TILT = 0.34, RATE = 0.1, HEAT = 0.062, COOL = 0.42, HIT = 0.105;
export interface Mark { key: string; x: number; y: number; z: number; far: number; off: number; on: boolean }
/** The best thing near the sight: "p2" a plane, "s0" a shark, "t5" a target. `off` is how far beside the nose it is, in radians, left positive; `on` when the circle holds it. */
export function sight(s: State, f: Flyer): Mark | null {
  let best: Mark | null = null, score = 1e9; const look = (key: string, x: number, y: number, z: number, size: number, bias: number) => { const dx = x - f.x, dz = z - f.z, a = dx * sin(f.h) + dz * cos(f.h); if (a < GUN_NEAR || a > GUN_FAR) return; const w = dx * cos(f.h) - dz * sin(f.h), off = atan2(w, a), up = atan2(y - f.y, a) - f.p; if (abs(off) > 0.42 || abs(up) > TILT) return; const on = abs(off) < CONE + (ROOM + size) / a, q = (on ? 0 : 400 + abs(off) * 900) + a + bias; if (q < score) { score = q; best = { key, x, y, z, far: a, off, on }; } };
  for (const o of s.flyers) if (o !== f && o.down <= 0 && !o.done && o.peace <= 0 && clearLine(f, o)) look(`p${o.id}`, o.x, o.y, o.z, 1.5, 0);
  for (const q of s.sharks) if (q.mode === "leap" || q.mode === "warn") look(`s${q.id}`, q.x, max(q.y, water(q.x, q.z)), q.z, 2, -30);
  for (const q of s.course.targets) if (abs(q.at - f.d - 110) < 160 && !s.gone.includes(q.id)) look(`t${q.id}`, q.x, q.y, q.z, 1, 55);
  return best;
}
function guns(s: State, inputs: Controls[], out: Event[]) {
  for (const f of s.flyers) {
    if (f.calm > 0) f.calm -= DT; else f.hurt = max(0, f.hurt - DT * 0.16);
    f.next -= DT; if (f.down > 0 || f.done) { f.firing = false; f.mark = ""; f.heat = 0; continue; }
    const m = sight(s, f); f.mark = m ? (m.on ? "+" : "-") + m.key : ""; f.firing = !!inputs[f.id]?.fire && !f.hot; if (!f.firing) f.heat = max(0, f.heat - DT * COOL); if (f.hot && f.heat < 0.3) f.hot = false;
    // a shark on your own tail is hit by shaking, not by shooting
    if (!f.firing || f.next > 0) continue; f.next = RATE; f.heat += HEAT; if (f.heat >= 1) f.hot = true; if (!m?.on) continue; const n = +m.key.slice(1);
    if (m.key[0] === "p") { const o = s.flyers[n]; if (o.guard > 0) { if (rem(s.t, 0.5) < 0.1) out.push({ k: "blocked", id: n, from: f.id, x: o.x, y: o.y, z: o.z }); continue; } o.hurt += HIT; o.calm = 1.1; if (o.hurt >= 1) { o.hurt = 0; o.v *= 0.74; o.cough = max(o.cough, 1.1); o.peace = PEACE; o.boosting = false; o.struck++; f.downed++; f.fuel = min(1, f.fuel + 0.3); out.push({ k: "downed", id: n, from: f.id, x: o.x, y: o.y, z: o.z }); } }
    else if (m.key[0] === "s") { const q = s.sharks[n]; if (++q.hurt >= SCARE) { out.push({ k: "scared", id: f.id, shark: n, x: q.x, y: max(q.y, water(q.x, q.z)), z: q.z }); q.mode = "rest"; q.ax = q.t = 0; f.fuel = min(1, f.fuel + 0.3); } }
    else { const q = s.course.targets[n]; s.gone.push(n); if (q.kind === "balloon") { f.energy = min(ENERGY, f.energy + 1); out.push({ k: "pop", id: f.id, target: n, x: q.x, y: q.y, z: q.z }); } else { s.blasts.push({ x: q.x, y: q.y, z: q.z, t: 0, hit: [f.id] }); f.fuel = min(1, f.fuel + 0.12); out.push({ k: "blast", id: f.id, target: n, x: q.x, y: q.y, z: q.z }); } }
  }
  // the water a barrel throws up: a wall 13 m wide and 17 m high for a second and a half
  s.blasts = s.blasts.filter((b) => { b.t += DT; for (const f of s.flyers) if (f.down <= 0 && !b.hit.includes(f.id) && b.t > 0.12 && hypot(f.x - b.x, f.z - b.z) < 13 && f.y < b.y + 17) { b.hit.push(f.id); f.v *= 0.8; f.cough = max(f.cough, 0.6); f.rise = max(f.rise, 0.12); out.push({ k: "soaked", id: f.id }); } return b.t < 1.5; });
}
const rem = (a: number, b: number) => a - floor(a / b) * b;
function arms(s: State, inputs: Controls[], out: Event[]) {
  guns(s, inputs, out);
  for (const f of s.flyers) {
    f.guard = max(0, f.guard - DT); f.peace = max(0, f.peace - DT); const press = !!inputs[f.id]?.rocket, now = press && !f.trig; if (!press) f.trig = false; if (f.down > 0 || f.done) { f.aim = -1; f.lock = 0; continue; } f.energy = min(ENERGY, f.energy + DT / 45);
    let best = -1, bd = 1e9; for (const o of s.flyers) { if (o === f || o.down > 0 || o.done || o.peace > 0 || coming(s, o.id)) continue; const dx = o.x - f.x, dz = o.z - f.z, a = dx * sin(f.h) + dz * cos(f.h), w = abs(dx * cos(f.h) - dz * sin(f.h)); if (a < AIM_NEAR || a > AIM_FAR || w > 8 + a * 0.32 || abs(o.y - f.y) > 12 + a * 0.35) continue; const q = a + w * 1.5 - (o.id === f.aim ? 25 : 0); if (q < bd && clearLine(f, o)) { bd = q; best = o.id; } }
    if (best !== f.aim) { f.aim = best; f.lock = 0; } else if (best >= 0) f.lock += DT;
    if (!now || f.energy < 1) continue;
    if (coming(s, f.id) || (f.calm > 0 && f.hurt > 0.15)) { if (f.guard <= 0) { f.trig = true; f.energy -= 1; f.guard = GUARD; out.push({ k: "guard", id: f.id }); } }
    else if (f.aim >= 0 && f.lock >= AIM) { f.trig = true; f.energy -= 1; f.shots++; const q: Shot = { id: s.fired++, from: f.id, to: f.aim, x: f.x + sin(f.h) * 5, y: f.y - 0.6, z: f.z + cos(f.h) * 5, h: f.h, p: f.p, t: 0, v: 0 }; { const o = s.flyers[f.aim]; q.v = max(12, (hypot(o.x - q.x, o.y - q.y, o.z - q.z) - 3) / FLIGHT); } s.shots.push(q); out.push({ k: "shot", id: f.id, to: f.aim, shot: q.id }); f.lock = 0; }
  }
  s.shots = s.shots.filter((q) => {
    const o = s.flyers[q.to]; q.t += DT; if (o.down > 0 || o.done || q.t > SHOT_LIFE) { if (q.t > SHOT_LIFE) out.push({ k: "dodged", id: o.id, from: q.from }); o.guard = min(o.guard, 0.3); return false; }
    // it needs the same time from any distance, so there is always time to react; in its last half second it can hardly turn
    const dx = o.x - q.x, dy = o.y - q.y, dz = o.z - q.z, l = hypot(dx, dy, dz) || 1, v = o.v + q.v * (q.t > FLIGHT ? 1.25 : 1), last = l / q.v < 0.55, bend = (last ? 0.16 : 2.6) * DT, e = turn(q.h, atan2(dx, dz)), up = atan2(dy, hypot(dx, dz)) - q.p; q.h += max(-bend, min(bend, e)); q.p += max(-bend, min(bend, up)); q.x += sin(q.h) * cos(q.p) * v * DT; q.z += cos(q.h) * cos(q.p) * v * DT; q.y += sin(q.p) * v * DT; const fl = floorAt(q.x, q.z); if (q.y < fl + 0.8) { if (!last && q.y > fl - 14) q.y = fl + 0.8; else { out.push({ k: "dodged", id: o.id, from: q.from }); return false; } }
    const now = hypot(o.x - q.x, o.y - q.y, o.z - q.z); if (now < 3.4) { if (o.guard > 0) { o.guard = 0.35; o.blocked++; o.fuel = min(1, o.fuel + 0.12); out.push({ k: "blocked", id: o.id, from: q.from, x: o.x, y: o.y, z: o.z }); } else { o.struck++; o.v *= 0.72; o.cough = max(o.cough, 1); o.peace = PEACE; o.boosting = false; out.push({ k: "struck", id: o.id, from: q.from, x: o.x, y: o.y, z: o.z }); } return false; }
    if (l < 60 && dx * sin(q.h) + dz * cos(q.h) < -2) { o.fuel = min(1, o.fuel + 0.15); out.push({ k: "dodged", id: o.id, from: q.from }); return false; } return true;
  });
}

/* ---------- Be the Shark: you wait in the river while six planes race over you ---------- */
export interface Hunt { d: number; lane: number; vel: number; mode: "swim" | "leap" | "dive" | "move"; t: number; since: number; x: number; y: number; z: number; h: number; p: number; bites: number; leaps: number; places: number; trig: boolean; hit: number[]; from: number }
export const JUMP = 1.35, JUMP_FAR = 30, JUMP_TOP = 17, HUNTS = 9;
/** Bites for one, two and three stars. */
export const STARS = [5, 10, 15];
export function newHunt(course: Course, n = 6): State { const s = newRace(course, n); s.sharks = []; s.hunt = { d: course.start + 180, lane: 0, vel: 0, mode: "swim", t: 0, since: 0, x: 0, y: -1.2, z: 0, h: 0, p: 0, bites: 0, leaps: 0, places: 1, trig: true, hit: [], from: 0 }; place(s, s.hunt); return s; }
function place(s: State, q: Hunt, on = 0, y = -1.15) { const at = spot(s.course.river.main, q.d - on), p = beside(at, q.lane); q.x = p.x; q.z = p.z; q.y = at.y + y; q.h = at.h + PI; }
/** The next good place to wait: ahead of the first plane that can still be caught, away from the falls. */
function ambush(s: State, q: Hunt) { const up = s.flyers.filter((f) => f.down <= 0 && !f.done && f.d > q.d + 5).map((f) => f.d); const front = up.length ? max(...up) : q.d; let d = max(q.d + 260, front + 66 * 3.6); for (let i = 0; i < 40; i++) { if (!s.course.river.falls.some((f) => d > f.d - 60 && d < f.d + 90) && !s.course.beams.some((b) => b.kind !== "cave" && abs(nearest(s.course.river.main, b.x, b.z).d - d) < 40)) break; d += 20; } return d > s.course.length - 380 ? 0 : d; }
function hunting(s: State, q: Hunt, u: Controls, out: Event[]) {
  q.t += DT; q.since += DT; const press = !!u.boost || !!u.fire, now = press && !q.trig; q.trig = press; const at = spot(s.course.river.main, q.d), lim = at.half - 7;
  q.vel += (max(-1, min(1, u.x || 0)) * (q.mode === "leap" ? 11 : 27) - q.vel) * min(1, DT * 5); if (q.mode !== "move") { q.lane = max(-lim, min(lim, q.lane + q.vel * DT)); }
  if (q.mode === "swim") { place(s, q, 0, -0.62 + 0.14 * sin(q.t * 2)); q.h -= q.vel * 0.02; q.p = 0; if (now) { q.mode = "leap"; q.t = 0; q.leaps++; q.hit = []; out.push({ k: "leap", shark: -1, x: q.x, z: q.z }); } }
  else if (q.mode === "leap") { const k = q.t / JUMP; place(s, q, JUMP_FAR * k, -1.4 + JUMP_TOP * 4 * k * (1 - k)); q.p = atan2(JUMP_TOP * 4 * (1 - 2 * k), JUMP_FAR); if (k >= 1) { q.mode = "dive"; q.t = 0; out.push({ k: "dive", shark: -1, x: q.x, z: q.z }); }
    for (const f of s.flyers) { if (f.down > 0 || f.done || q.hit.includes(f.id)) continue; const dx = f.x - q.x, dy = f.y - q.y, dz = f.z - q.z, ex = sin(q.h) * cos(q.p), ey = sin(q.p), ez = cos(q.h) * cos(q.p), e = max(-3.4, min(3.4, dx * ex + dy * ey + dz * ez)); if (hypot(dx - ex * e, dy - ey * e, dz - ez * e) < 2.9) { q.hit.push(f.id); q.bites++; f.v *= 0.6; f.cough = 1.3; f.safe = 1.5; f.hits++; f.spin += dx * cos(f.h) - dz * sin(f.h) > 0 ? 0.8 : -0.8; out.push({ k: "bite", id: f.id, shark: -1 }); } } }
  else if (q.mode === "dive") { const k = min(1, q.t / 1); place(s, q, JUMP_FAR * (1 - k), -1.4 - 1.2 * sin(k * PI)); q.p = 0; if (k >= 1) { q.mode = "swim"; q.t = 0; } }
  else { place(s, q, 0, -5); if (q.t > 0.9) { q.mode = "swim"; q.t = q.since = 0; } }
  // nobody left to come by here: swim ahead unseen
  if (q.mode === "swim" && q.t > 0.4 && (q.since > 15 || !s.flyers.some((f) => !f.done && f.down < 1e6 && f.d < q.d - 4 && f.d > q.d - 1100))) { const d = ambush(s, q); if (!d || q.places >= HUNTS) { s.over = true; return; } q.d = d; q.lane = 0; q.vel = 0; q.mode = "move"; q.t = 0; q.places++; }
}

/** For the ring: the next plane the shark could bite, how late it is for the jump in seconds (0 is now), and how far it must still swim to the side. */
export function prey(s: State): { id: number; ahead: number; late: number; side: number; high: boolean } | null {
  const q = s.hunt!, m = s.course.river.main, w = spot(m, q.d).y; let best: ReturnType<typeof prey> = null, bs = 1e9;
  for (const f of s.flyers) { if (f.down > 0 || f.done || q.d - f.d < 6 || q.d - f.d > 620) continue;
    // where the plane and the shark's mouth meet, a few steps to get it right
    const up = f.y - w + sin(f.p) * f.v * 0.3, high = up > JUMP_TOP - 0.4, k = 0.5 - 0.5 * sqrt(max(0, 1 - (min(JUMP_TOP - 1.7, max(0.5, up)) + 1.4) / JUMP_TOP)), t = k * JUMP, ahead = q.d - f.d, late = (ahead - JUMP_FAR * k - 1.5) / f.v - t, was = spot(m, f.d), side = (f.x - was.x) * cos(was.h) - (f.z - was.z) * sin(was.h) + sin(turn(was.h, f.h)) * f.v * max(0, late + t) * 0.6 - q.lane;
    if (late < -0.16) continue; const sc = late + (high ? 6 : 0) + abs(side) * 0.03; if (sc < bs) { bs = sc; best = { id: f.id, ahead, late, side, high }; } }
  return best;
}
export const JUMP_NOW = 0.1, JUMP_SIDE = 2.6;

export function step(s: State, inputs: Controls[], hunter?: Controls): Event[] {
  const out: Event[] = [], c = s.course, r = c.river; if (s.over) return out; s.t += DT; if (s.hunt) hunting(s, s.hunt, hunter ?? { x: 0, y: 0, boost: false }, out);
  for (const q of s.sharks) { if (q.mode === "patrol" && !s.flyers.some((f) => abs(f.d - q.d) < 420)) { q.t += DT; continue; } swim(s, q, DT, out); }
  for (const f of s.flyers) {
    const u = inputs[f.id] ?? { x: 0, y: 0, boost: false }, ix = max(-1, min(1, u.x || 0)), iy = max(-1, min(1, u.y || 0)), l = f.cut ? r.cut : r.main;
    if (f.down > 0) { if ((f.down -= DT) <= 0) { const p = spot(r.main, f.d), w = beside(p, 0); Object.assign(f, { ...w, y: p.y + 16, h: p.h, p: 0, v: 50, spin: 0, rise: 0, down: 0, safe: 2, stray: 0, cough: 0, cut: false, skim: 0, wet: false, near: 99 }); out.push({ k: "back", id: f.id }); } continue; }
    f.safe = max(0, f.safe - DT); f.cough = max(0, f.cough - DT); f.closeWait = max(0, f.closeWait - DT); f.kick = max(0, f.kick - DT);
    // turning and climbing follow the hand with a little weight; let go and it levels itself
    const s0 = surface(f.x, f.z), above = f.y - s0.y, dive = min(0.66, 0.045 + max(0, above) * 0.038); // near the water the nose does not go down as far: help for every pilot
    let turnTo = -ix * 1.04;
    // hands off: the plane follows the river by itself, firmly in the first seconds and gently later. Not while something is in the sight
    if (abs(ix) < 0.07 && f.held <= 0 && !(s.armed && f.mark)) { const on = spot(l, (f.cut ? nearest(l, f.x, f.z).d : f.d) + 60), help = s.t < 12 ? 0.62 : 0.3; turnTo = max(-help, min(help, turn(f.h, atan2(on.x - f.x, on.z - f.z)) * 1.5)); }
    f.spin += (turnTo - f.spin) * min(1, DT * 5.5); f.h += f.spin * DT * (1.12 - 0.12 * (f.v / NORMAL)); f.rise += (max(iy * 0.66, -dive) - f.rise) * min(1, DT * 4.4); f.p = f.rise;
    // a shark on the tail: it pulls until it is shaken off, by steering hard one way and then the other
    if (f.held > 0) { f.held -= DT; const to = ix > 0.45 ? 1 : ix < -0.45 ? -1 : 0; if (to && to !== f.shakeTo) { if (f.shakeTo) f.shake++; f.shakeTo = to; } const h = s.sharks[f.holder]; if (f.held <= 0 || f.shake >= SHAKES || !h || h.mode !== "hold") { f.held = 0; f.safe = max(f.safe, 0.8); f.cough = 0; if (h?.mode === "hold") { h.mode = "rest"; h.ax = h.t = 0; } out.push({ k: "free", id: f.id, shark: f.holder }); f.holder = -1; } else if (above > 9) f.rise -= 0.5 * DT; }
    // speed: engine, boost, gravity, the pull behind another plane
    f.boosting = u.boost && f.fuel > (f.boosting ? 0 : 0.08) && f.cough <= 0 && f.held <= 0; f.pull = false;
    for (const o of s.flyers) { if (o === f || o.down > 0 || o.done) continue; const dx = o.x - f.x, dy = o.y - f.y, dz = o.z - f.z, a = dx * sin(f.h) + dz * cos(f.h); if (a > 6 && a < 48 && abs(dx * cos(f.h) - dz * sin(f.h)) < 5 && abs(dy) < 5) { f.pull = true; break; } }
    const want = (f.boosting ? FAST : NORMAL) * f.engine + (f.pull ? 5 : 0) + (f.kick > 0 ? 14 : 0) - (f.cough > 0 ? 20 : 0) - (f.held > 0 ? 24 : 0) - abs(f.spin) * 3.5;
    f.v += ((want - f.v) * (f.v < want ? 1.3 : 0.7) - sin(f.p) * 14) * DT; f.v = max(34, min(FAST + 18, f.v));
    const k = cos(f.p) * f.v * DT; f.x += sin(f.h) * k; f.z += cos(f.h) * k; f.y += sin(f.p) * f.v * DT; const lid = spot(l, 0).y * 0 + s0.y + 175; if (f.y > lid) { f.y = lid; f.rise = min(f.rise, 0); }
    const q = surface(f.x, f.z), over = f.y - q.y, sink = max(0, -sin(f.p) * f.v); let crash: Stuff | "lost" | "" = "", close: "rock" | "shark" | "wall" | "" = "", gapTo = 99;
    if (f.boosting) f.fuel = max(0, f.fuel - DT * 0.3); else if (over < LOW && f.cough <= 0) { f.fuel = min(1, f.fuel + DT * (0.1 + 0.16 * (1 - max(0, over - 2) / (LOW - 2)))); f.low += DT; }
    /* touching the water: a skim, a hard hit or a crash, by how fast it sinks and how far it leans */
    if (q.of === "water") {
      if (over < 1.1) {
        if (f.wet || (sink < SKIM && abs(f.spin) < 0.75)) { if (!f.wet) { f.wet = true; out.push({ k: "splash", id: f.id, x: f.x, y: q.y, z: f.z, hard: 0 }); } f.y = q.y + 1.05; f.rise = max(f.rise, -0.02); f.p = f.rise; f.v -= f.v * 0.075 * DT; f.skim += DT; if (!f.boosting && f.cough <= 0) f.fuel = min(1, f.fuel + DT * 0.16);
          if (f.skim > SKIM_TIME) { f.wet = false; f.skim = 0; f.v *= 0.74; f.rise = f.p = 0.2; f.cough = 0.8; f.hits++; f.safe = max(f.safe, 0.6); out.push({ k: "splash", id: f.id, x: f.x, y: q.y, z: f.z, hard: 0.6 }); } }
        else if (sink > CRASH && f.safe <= 0) crash = "water";
        else { const hard = min(1, 0.3 + (0.7 * max(0, sink - SKIM)) / (CRASH - SKIM)); f.y = q.y + 1.15; f.v *= 1 - 0.18 - 0.17 * hard; f.rise = f.p = 0.15 + 0.1 * hard; f.cough = 0.45 + 0.5 * hard; f.hits++; f.safe = max(f.safe, 0.5); out.push({ k: "splash", id: f.id, x: f.x, y: q.y, z: f.z, hard }); }
      } else { if (over > 1.5) f.wet = false; f.skim = max(0, f.skim - DT * 0.7); }
    } else {
      f.wet = false; const e = 5, nx = ground(f.x - e, f.z) - ground(f.x + e, f.z), nz = ground(f.x, f.z - e) - ground(f.x, f.z + e), L = hypot(nx, nz, 2 * e), into = -(nx * sin(f.h) * cos(f.p) + 2 * e * sin(f.p) + nz * cos(f.h) * cos(f.p)) / L;
      if (over < 1.4) { // a bank or a cliff: head-on it is a crash, along it a scrape that turns you back
        if (into > 0.5 && f.safe <= 0) crash = q.of; else { const f2 = hypot(nx, nz) || 1, side = turn(f.h, atan2(nx, nz)); f.x += (nx / f2) * 1.6; f.z += (nz / f2) * 1.6; f.y = max(f.y, floorAt(f.x, f.z) + 1.5); f.h += sign(side) * min(abs(side), 0.05 + 0.5 * max(0, into)); f.rise = f.p = max(f.p, 0.14); if (f.safe <= 0) { f.v *= 0.84; f.hits++; f.safe = 0.4; out.push({ k: "touch", id: f.id, x: f.x, y: q.y, z: f.z, of: q.of as "rock" }); } }
      } }
    // a wall close beside, at the plane's own height
    { const a = cos(f.h), b = -sin(f.h); for (const w of [-9, 9]) if (ground(f.x + a * w, f.z + b * w) > f.y + 3) { close = "wall"; gapTo = 5; } }
    if (!crash) for (const o0 of c.rocks) { if (abs(o0.x - f.x) > (o0.log ? 700 : 40) || abs(o0.z - f.z) > (o0.log ? 700 : 40)) continue; const o = rockAt(c, o0, s.t); if (f.y > o.base + o.top + 5) continue; const pier = o.of === "metal", up = (f.y - o.base) / o.top, w = o.r * (pier ? 1 : 1 - 0.55 * max(0, min(1, up))) + 1.5, d = hypot(f.x - o.x, f.z - o.z); if (d < w && up < 1 + 0.8 / o.top) { if (f.safe <= 0) { if (o.log) { f.v *= 0.8; f.rise = f.p = 0.2; f.hits++; f.safe = 0.6; f.cough = 0.4; out.push({ k: "touch", id: f.id, x: f.x, y: o.base, z: f.z, of: "wood" }); } else crash = o.of; } break; } const g = max(d - w, f.y - o.base - o.top); if (g < gapTo) { gapTo = g; if (g < 4.2 && !o.log) close = "rock"; } }
    if (!crash) for (const b of c.beams) { const dx = f.x - b.x, dz = f.z - b.z; if (abs(dx) > 120 || abs(dz) > 120) continue; const a = dx * sin(b.h) + dz * cos(b.h), w = dx * cos(b.h) - dz * sin(b.h); if (abs(a) > b.wid + 1 || abs(w) > b.len) continue; const lowSide = floorAt(b.x, b.z), under = b.arch ? lowSide + (b.under - lowSide) * sqrt(max(0, 1 - (w / b.len) ** 2 * 0.75)) : b.under; if (f.y > under - 1 && f.y < b.top + 1) { if (f.y > b.top - 4 && f.p < 0.2) { f.y = b.top + 1.4; f.rise = f.p = max(0.1, f.p); if (f.safe <= 0) { f.safe = 0.5; f.v *= 0.86; f.hits++; out.push({ k: "touch", id: f.id, x: f.x, y: b.top, z: f.z, of: b.of as "rock" }); } } else if (f.safe <= 0) { crash = b.of; break; } else f.y = min(f.y, under - 1.2); } else if (under - f.y > 0 && under - f.y < 4) { close = "rock"; gapTo = 3; } }
    // sharks in the air
    if (!crash) for (const h of s.sharks) { if (h.mode !== "leap" || h.hit.includes(f.id)) continue; const dx = f.x - h.x, dz = f.z - h.z, dy = f.y - h.y; if (dx * dx + dz * dz > 900) continue; const ex = sin(h.h) * cos(h.p), ez = cos(h.h) * cos(h.p), ey = sin(h.p), t = max(-3.4, min(3.4, dx * ex + dy * ey + dz * ez)), g = hypot(dx - ex * t, dy - ey * t, dz - ez * t); if (g < 2.7 && f.safe <= 0) { h.hit.push(f.id); h.mode = "hold"; h.t = 0; f.held = HOLD; f.holder = h.id; f.shake = f.shakeTo = 0; f.v *= 0.72; f.hits++; f.safe = 1.1; f.fuel *= 0.75; f.near = 99; f.closeWait = 1.5; out.push({ k: "bite", id: f.id, shark: h.id }); } else if (g < 8.5) { close = "shark"; gapTo = g; } }
    if (close && f.closeWait <= 0) { f.near = gapTo; f.nearAt = 0.35; f.closeWait = 1.6; (f as { nearOf?: string }).nearOf = close; }
    if (f.nearAt > 0 && (f.nearAt -= DT) <= 0 && !crash && f.safe <= 0) { f.near = 99; f.closes++; const what = ((f as { nearOf?: string }).nearOf ?? "rock") as "rock"; f.fuel = min(1, f.fuel + (what === ("shark" as string) ? 0.22 : what === ("wall" as string) ? 0.05 : 0.12)); out.push({ k: "close", id: f.id, what }); } if (f.safe > 0) f.nearAt = 0;
    // along the river, or through the shortcut
    { const was = f.d, i0 = floor(f.d / r.main.step), a = nearest(r.main, f.x, f.z, i0 - 6, i0 + 14); let d = a.d, off = a.far - spot(r.main, a.d).half; f.cut = false; if (f.d > r.from - 30 && f.d < r.to + 30) { const b = nearest(r.cut, f.x, f.z), m = nearest(r.main, f.x, f.z, floor((r.from - 40) / r.main.step), floor((r.to + 40) / r.main.step)), on = b.d / r.cut.length; if (on > 0.13 && on < 0.9 && b.far < m.far) { f.cut = true; d = r.from + on * (r.to - r.from); off = b.far - 20; } else if (m.d > d - 30) { d = max(d, m.far < a.far ? m.d : d); } } f.d = max(was - 40, d); f.stray = off > 150 ? f.stray + DT : 0; if (f.stray > 4) crash = "lost"; }
    if (crash) { out.push({ k: "crash", id: f.id, x: f.x, y: f.y, z: f.z, of: crash }); f.down = BACK_AFTER; f.hits++; f.boosting = false; f.v = 0; f.near = 99; f.nearAt = 0; f.wet = false; f.skim = 0; f.held = 0; f.hurt = 0; continue; }
    // rings
    for (const g of c.rings) { if (abs(g.at - f.d) > 60 || f.rings.includes(g.id)) continue; const dx = f.x - g.x, dy = f.y - g.y, dz = f.z - g.z; if (dx * dx + dy * dy + dz * dz < RING * RING) { f.rings.push(g.id); f.fuel = min(1, f.fuel + 0.22); f.kick = 1.1; if (s.armed) f.energy = min(ENERGY, f.energy + 1); out.push({ k: "ring", id: f.id, n: g.id }); } }
    // gates: the shortcut goes round those of the bend
    while (f.cut && f.gate < c.gates.length - 1 && c.gates[f.gate].at > r.from && c.gates[f.gate].at < r.to) f.gate++;
    const g = c.gates[f.gate]; if (g && !f.cut && f.d > g.at - 40) { const rx = f.x - g.x, rz = f.z - g.z, ahead = rx * sin(g.h) + rz * cos(g.h), side = rx * cos(g.h) - rz * sin(g.h); if (ahead >= 0) {
      const n = f.gate, last = n === c.gates.length - 1, ok = abs(side) < c.gap / 2 && f.y < g.base + GATE_TOP + 2; if (ok || last) out.push({ k: "gate", id: f.id, n }); if (!ok) { f.missed++; if (!last) { f.cough = 1.2; f.boosting = false; } out.push({ k: "miss", id: f.id, n }); } f.gate++;
      if (last) { f.done = s.t; s.order.push(f.id); out.push({ k: "finish", id: f.id, place: s.order.length }); if (!s.end) s.end = s.t + 45; } } }
    if (f.done && f.d > c.length - 90) { f.down = 1e9; }
  }
  if (s.armed) arms(s, inputs, out);
  if (s.order.length === s.flyers.length || (s.end && s.t > s.end)) s.over = true;
  return out;
}

/* ---------- computer pilots ---------- */
export interface Mind { skill: number; side: number; sideTo: number; wait: number; seed: number; low: number; cut: boolean; ring: number; nerve: number; seen: number; will: boolean; burst: number; pause: number; wag: number }
export const SKILL = { easy: 0.25, medium: 0.55, hard: 0.88 } as const;
export const newMind = (skill: number, seed: number): Mind => { const m = { skill, side: 0, sideTo: 0, wait: 0, seed: (Math.imul(seed + 17, 16807 * 31) >>> 0) % 2147483647 || 1, low: 12, cut: false, ring: -1, nerve: 0, seen: -1, will: false, burst: 0, pause: 3, wag: 0 }; rand(m); rand(m); m.cut = rand(m) < skill * 0.75; return m; };
export const engineOf = (skill: number, nth: number) => 0.725 + 0.275 * min(1, skill * 1.1) - (nth % 4) * 0.009;
/** Keeps a race together: computers far ahead of the best person ease off, those far behind press on. Skilled ones hardly do. */
export function tune(s: State, people: number[], minds: Mind[]) { let best = -1e9; for (const i of people) best = max(best, far(s, s.flyers[i])); if (best > 1e6) return; for (const f of s.flyers) { if (people.includes(f.id)) continue; const m = minds[f.id], gap = far(s, f) - best; f.engine = engineOf(m.skill, f.id) * (1 - max(-0.05, min(0.14, gap / 1300)) * (1.2 - m.skill)); } }
export function fly(s: State, id: number, m: Mind): Controls {
  const f = s.flyers[id], c = s.course, r = c.river; if (f.down > 0) { if (f.d > r.from - 20) m.cut = false; return { x: 0, y: 0, boost: false }; } if (m.cut && !f.cut && f.d > r.from + 230) m.cut = false;
  if ((m.wait -= DT) <= 0) { m.wait = 0.8 + rand(m) * 1.6; const wild = (1 - m.skill) * 12 + 2; m.sideTo = (rand(m) * 2 - 1) * wild; m.low = rand(m) < 0.2 + m.skill * 0.7 ? 4.5 + (1 - m.skill) * 6 + rand(m) * 2 : 14 + rand(m) * 6; const next = c.rings.find((g) => g.at > f.d + 90); if (next && next.id !== m.ring && next.at < f.d + 420) m.ring = rand(m) < m.skill * 0.9 ? next.id : -1; }
  const reach = 34 + f.v * (0.42 + 0.2 * (1 - m.skill)), inCut = f.cut || (m.cut && f.d + reach > r.from + 30 && f.d < r.from + 235), mine = inCut && f.d > r.from - 40 ? nearest(r.cut, f.x, f.z).d : 0, at = (d: number) => { if (!inCut) return spot(r.main, d); if (mine > 6) { const along = mine + ((d - f.d) / (r.to - r.from)) * r.cut.length; return along < r.cut.length ? spot(r.cut, along) : spot(r.main, r.to + along - r.cut.length); } const on = (d - r.from) / (r.to - r.from); return on >= 1 ? spot(r.main, d) : on <= 0 ? spot(r.main, d) : spot(r.cut, on * r.cut.length); };
  const scale = inCut ? (r.to - r.from) / r.cut.length : 1, q = at(f.d + reach * scale), here = at(f.d); let side = inCut ? 0 : m.sideTo * (1 - min(1, abs(q.bend) * 40)), y = q.y + (inCut ? 10 : m.low); for (const t of [0.12, 0.35, 0.6]) y = max(y, at(f.d + reach * t * scale).y + 6 - 26 * t * (here.y - q.y > 12 ? 0.2 : 0));
  const see = 80 + m.skill * 90, spin = f.spin;
  // rocks and logs ahead: round them, or over
  for (const o0 of c.rocks) { if (abs(o0.x - f.x) > 700 || abs(o0.z - f.z) > 700 || (!o0.log && (abs(o0.x - f.x) > 190 || abs(o0.z - f.z) > 190))) continue; const o = rockAt(c, o0, s.t), dx = o.x - f.x, dz = o.z - f.z, a = dx * sin(f.h) + dz * cos(f.h); if (a < 4 || a > see) continue; const w = dx * cos(f.h) - dz * sin(f.h); if (abs(w) < o.r + 5) { if (o.log) { y = max(y, o.base + 5); continue; } const t = at(f.d + a * scale), k = (o.x - t.x) * cos(t.h) - (o.z - t.z) * sin(t.h); side = k > 0 ? k - o.r - 9 : k + o.r + 9; if (a < 70 && abs(w) < o.r + 2 && o.top < 14) y = max(y, o.base + o.top + 5); break; } }
  // a shark that warns: away from its landing side, or above it
  for (const h of s.sharks) if (h.mode === "warn" || h.mode === "leap") { const a = h.d - f.d; if (a > 0 && a < 210 && m.skill > 0.2) { if (m.skill > 0.45) y = max(y, q.y + APEX + 7); else side = h.side + (h.side > 0 ? -34 : 34); } }
  if (s.hunt) { const a = s.hunt.d - f.d; y = min(y, q.y + 5 + ((id * 5 + s.hunt.places * 3) % 7)); if (a > 0 && a < 150 && ((id * 3 + s.hunt.places * 7) % 10) / 10 < m.skill * 0.9) { const o = s.hunt.lane; if (abs(o - m.side) < 15) side = o + (m.side >= o ? 17 : -17); } }
  const g = c.gates[f.gate]; let tx = 0, tz = 0; const lim = inCut ? 4 : q.half - 15; side = max(-lim, min(lim, side));
  if (g && !inCut && !(f.d < r.from && g.at > r.from && m.cut)) { const ga = g.at - f.d; if (ga > 0 && ga < 330) { const p = spot(r.main, g.at), o = (g.x - p.x) * cos(p.h) - (g.z - p.z) * sin(p.h), k = ss(330, 120, ga); side += (o - side) * k; } }
  const ring = c.rings[m.ring]; if (ring && ring.at > f.d && ring.at < f.d + 170 && !f.rings.includes(ring.id)) { const l = at(ring.at), o = (ring.x - l.x) * cos(l.h) - (ring.z - l.z) * sin(l.h); if (abs(o) < l.half && !(g && abs(g.at - ring.at) < 60)) { side = o; y = ring.y; } }
  m.side += (side - m.side) * 0.055; tx = q.x + cos(q.h) * m.side; tz = q.z - sin(q.h) * m.side;
  if (g && !inCut) { const gx = g.x - f.x, gz = g.z - f.z, ga = gx * sin(f.h) + gz * cos(f.h); if (ga > 8 && ga < reach + 20) { const l2 = c.gap / 2 - 5, o = max(-l2, min(l2, (tx - g.x) * cos(g.h) - (tz - g.z) * sin(g.h))); tx = g.x + cos(g.h) * o + sin(g.h) * 10; tz = g.z - sin(g.h) * o + cos(g.h) * 10; y = min(g.base + 25, y); } }
  for (const b of c.beams) { const dx = b.x - f.x, dz = b.z - f.z, a = dx * sin(f.h) + dz * cos(f.h); if (a > -12 && a < 130 && abs(dx * cos(f.h) - dz * sin(f.h)) < b.len) y = min(y, b.under - 11); }
  for (const d of [26, 55]) { const x = f.x + sin(f.h) * d, z = f.z + cos(f.h) * d, gr = ground(x, z); if (gr > water(x, z)) y = max(y, gr + 7); }
  const err = turn(f.h, atan2(tx - f.x, tz - f.z)), dist = hypot(tx - f.x, tz - f.z), up = max(atan2(y - f.y, max(20, dist * 0.8)), -0.05 - max(0, f.y - here.y) * 0.013), sharp = max(...[20, 60, 110].map((d) => abs(at(f.d + d * scale).bend)));
  // armed race: a calm trigger finger; whether it raises the shield is decided once for each shot
  let fire = false, shoot = false; if (s.armed) { m.burst -= DT; if (f.mark[0] === "+" && m.burst < -m.pause) { m.burst = 0.35 + m.skill * 0.35; m.pause = 6 + rand(m) * 7 + (1 - m.skill) * 6; } shoot = m.burst > 0 && f.mark[0] === "+" && f.heat < 0.85; m.nerve -= DT; const q = coming(s, id); if (q) { if (q.id !== m.seen) { m.seen = q.id; m.will = rand(m) < 0.15 + m.skill * 0.55; } const l = hypot(q.x - f.x, q.y - f.y, q.z - f.z) / q.v; fire = m.will && l < 0.8 && f.guard <= 0; } else if (m.nerve <= 0 && f.aim >= 0 && f.lock > AIM + 0.2 + (1 - m.skill) * 0.8 && f.energy >= 1) { fire = true; m.nerve = 18 + rand(m) * 14 + (1 - m.skill) * 10; } }
  // held by a shark: shake, quicker with more skill
  if (f.held > 0) { m.wag += DT * (0.55 + m.skill * 0.85); return { x: rem(m.wag, 0.5) < 0.25 ? 1 : -1, y: 0.3, boost: false }; }
  return { x: -max(-1, min(1, err * 3.4 - spin * 0.25)), y: max(-1, min(1, up / 0.62)), boost: f.fuel > (f.boosting ? 0.02 : 0.45 + (1 - m.skill) * 0.4) && sharp < 0.011 && !inCut && m.skill > 0.1, fire: shoot, rocket: fire };
}

/* ---------- online: what the server tells the phones ---------- */
export const EXTRA_NAMES = ["Meera", "Arjun", "Kiran", "Zoya", "Kabir", "Tara", "Dev"];
/** Computers fill a group of friends up to this many planes. */
export const FILL = 4;
/** Numbers of a plane, with how finely each is told. True and false count as 1 and 0. */
const PLANE: Array<[keyof Flyer, number]> = [["x", 100], ["y", 100], ["z", 100], ["h", 1000], ["p", 1000], ["v", 100], ["spin", 1000], ["rise", 1000], ["fuel", 1000], ["boosting", 1], ["cough", 100], ["down", 100], ["safe", 100], ["gate", 1], ["d", 10], ["cut", 1], ["stray", 10], ["missed", 1], ["hits", 1], ["done", 1000], ["skim", 100], ["wet", 1], ["near", 10], ["nearAt", 100], ["closeWait", 10], ["closes", 1], ["kick", 100], ["energy", 100], ["aim", 1], ["lock", 100], ["guard", 100], ["peace", 10], ["trig", 1], ["struck", 1], ["blocked", 1], ["heat", 100], ["hot", 1], ["next", 1000], ["hurt", 100], ["calm", 100], ["downed", 1], ["held", 100], ["holder", 1], ["shake", 1], ["shakeTo", 1], ["engine", 1000]];
const SHARK: Array<[keyof Shark, number]> = [["t", 100], ["x", 10], ["y", 10], ["z", 10], ["h", 100], ["p", 100], ["ax", 10], ["az", 10], ["lane", 10], ["wait", 100], ["hurt", 1]], SHARK_MODES: SharkMode[] = ["patrol", "warn", "leap", "rest", "hold"];
const put = (v: unknown, k: number) => Math.round(+(v as number) * k) / k;
export interface Snap { n: number; t: number; end: number; f: number[][]; q: number[][]; s: number[][]; g: number[]; b: number[][]; o: number[]; acks: Record<string, number>; c: number[][]; ev?: Event[] }
export type SnapState = Omit<Snap, "n" | "acks" | "c" | "ev">;
export function packState(s: State): SnapState {
  return { t: put(s.t, 1000), end: put(s.end, 100), f: s.flyers.map((f) => [...PLANE.map(([k, m]) => put(f[k], m)), f.rings.reduce((a, r) => a + 2 ** r, 0)]), q: s.sharks.map((q) => [SHARK_MODES.indexOf(q.mode), ...SHARK.map(([k, m]) => put(q[k], m)), ...q.hit]), s: s.shots.map((q) => [q.id, q.from, q.to, put(q.x, 10), put(q.y, 10), put(q.z, 10), put(q.h, 1000), put(q.p, 1000), put(q.t, 100), put(q.v, 10)]), g: s.gone, b: s.blasts.map((b) => [put(b.x, 10), put(b.y, 10), put(b.z, 10), put(b.t, 100), ...b.hit]), o: s.order };
}
/** The state a phone goes on from: news from the server laid over what never changes. */
export function unpackState(was: State, n: SnapState): State {
  const flyers = was.flyers.map((f, i) => { const a = n.f[i], o = { ...f } as unknown as Record<string, unknown>; if (!a) return f; PLANE.forEach(([k], j) => { o[k] = typeof f[k] === "boolean" ? a[j] === 1 : a[j]; }); let bits = a[PLANE.length]; const rings: number[] = []; for (let r = 0; bits > 0; r++) { if (bits % 2) rings.push(r); bits = floor(bits / 2); } o.rings = rings; return o as unknown as Flyer; });
  const sharks = was.sharks.map((q, i) => { const a = n.q[i], o = { ...q } as unknown as Record<string, unknown>; if (!a) return q; o.mode = SHARK_MODES[a[0]]; SHARK.forEach(([k], j) => { o[k] = a[j + 1]; }); o.hit = a.slice(SHARK.length + 1); return o as unknown as Shark; });
  return { ...was, t: n.t, end: n.end, over: false, flyers, sharks, order: [...n.o], gone: [...n.g], shots: n.s.map(([id, from, to, x, y, z, h, p, t, v]) => ({ id, from, to, x, y, z, h, p, t, v })), blasts: n.b.map(([x, y, z, t, ...hit]) => ({ x, y, z, t, hit })) };
}
export const packControls = (c: Controls): number[] => [put(c.x, 100), put(c.y, 100), (c.boost ? 1 : 0) + (c.fire ? 2 : 0) + (c.rocket ? 4 : 0)];
/** Controls from outside: anything strange becomes a hand at rest. */
export function readControls(a: unknown): Controls { const q = Array.isArray(a) ? a : [], n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? max(-1, min(1, v)) : 0), k = typeof q[2] === "number" && Number.isInteger(q[2]) ? q[2] & 7 : 0; return { x: n(q[0]), y: n(q[1]), boost: (k & 1) > 0, fire: (k & 2) > 0, rocket: (k & 4) > 0 }; }
export const clock = (t: number) => `${floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
