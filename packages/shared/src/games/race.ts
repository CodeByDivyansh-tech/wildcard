/**
 * Kerb Rush: arcade racing rules shared by server and client.
 *
 * Three short circuits and six long routes, each in both directions. A long
 * route climbs and falls, changes width and surface, and has things standing
 * on it. Hold Drift through a corner to turn
 * tighter and charge up; let go and the charge becomes a boost. Boost pads lie
 * on the straights. Follow a car closely and its slipstream pulls you along.
 *
 * The SERVER runs `stepCar` for every car at a fixed 30 Hz from each player's
 * latest controls (throttle, brake, steer), decides checkpoints, laps,
 * positions and the finish order. The CLIENT runs the same `stepCar` for its
 * own car only, to feel instant, and is corrected by the server's snapshots.
 * A client never reports its own position.
 */
import type { CarModel } from "../protocol";
import { ROUTES, type HazardKind, type LongPlaceId, type Route, type Surface } from "./raceRoutes";
export type { HazardKind, LongPlaceId, Route, Surface } from "./raceRoutes";

export interface Vec2 {
  x: number;
  z: number;
}

export interface Track {
  /** Evenly spaced centre-line samples around the loop. */
  pts: Vec2[];
  /** Unit tangent (direction of travel) at each sample. */
  tan: Vec2[];
  /** A long route, with everything that can be on one. */
  long: boolean;
  /** Half the road's width where it is widest. Ask `half` for a certain spot. */
  halfWidth: number;
  /** Half the road's width at each sample. */
  half: number[];
  /** Distance from the middle to the barrier at each sample. */
  wall: number[];
  /** Height of the road at each sample, and how steeply it climbs the way you drive (0.1 = 10%). */
  y: number[];
  climb: number[];
  /** What each sample is made of. */
  surface: Surface[];
  /** Things to go round. `side` is metres to the driver's right. */
  hazards: Hazard[];
  /** Stretches for the scenery: sample numbers, always counted the way you drive. */
  tunnels: Array<{ from: number; to: number; kind: "tunnel" | "gallery" | "arch" }>;
  bridges: Array<{ from: number; to: number }>;
  islands: Array<{ from: number; to: number; side: number }>;
  /** Index of the start/finish line. */
  start: number;
  /** Sample indices of checkpoints 1..K-1 (the start line is the last one of each lap). */
  checkpoints: number[];
  length: number;
  /** Boost pads: a sample index and how far right (+) or left (−) of the centre line. */
  pads: Array<{ idx: number; side: number }>;
}

export interface Hazard extends Vec2 {
  idx: number;
  side: number;
  /** How much room it takes, metres. */
  r: number;
  kind: HazardKind | "island";
}
const HAZARD_R: Record<HazardKind, number> = { barrels: 1.5, rock: 1.6, crate: 1.4, log: 1.5, roadworks: 1.6, tyres: 1.5 };

/** The places: three short circuits, then six long routes. */
export type ShortPlaceId = "meadow" | "harbour" | "dunes";
export type PlaceId = ShortPlaceId | LongPlaceId;
/** A place driven the usual way, or the other way round ("-r"). */
export type TrackId = PlaceId | `${PlaceId}-r`;
export const SHORT_PLACES: ShortPlaceId[] = ["meadow", "harbour", "dunes"];
export const LONG_PLACES: LongPlaceId[] = ["coast", "pass", "canyon", "city", "forest", "works"];
export const PLACE_IDS: PlaceId[] = [...LONG_PLACES, ...SHORT_PLACES];
const NAMES: Record<PlaceId, string> = { coast: "Lighthouse Coast", pass: "Summit Pass", canyon: "Red Canyon", city: "Midnight City", forest: "Fern Valley", works: "Ironworks", meadow: "Meadow Loop", harbour: "Harbour Run", dunes: "Dune Sweep" };
export const placeOf = (id: TrackId) => id.replace("-r", "") as PlaceId;
export const isReversed = (id: TrackId) => id.endsWith("-r");
export const isLong = (id: TrackId) => !(SHORT_PLACES as string[]).includes(placeOf(id));
/** A long route is about three times a short lap, so three laps there are one here. */
export const lapsOn = (id: TrackId, laps: number) => (isLong(id) ? Math.max(1, Math.round(laps / 2)) : laps);

/** Control points of each circuit, clockwise seen from above (x right, z down). */
const CONTROL: Record<ShortPlaceId, Array<[number, number]>> = {
  // Fast and open, with one tight S on the far side.
  meadow: [
    [-60, -72], [0, -76], [60, -74], [104, -50], [118, -6], [100, 36], [62, 46], [34, 26], [4, 44],
    [-30, 74], [-74, 74], [-112, 56], [-118, 28], [-88, 10], [-86, -12], [-116, -26], [-112, -56], [-88, -70],
  ],
  // Long straights and hairpins: brake late, drift out.
  harbour: [
    [-70, -78], [0, -80], [70, -78], [118, -62], [122, -28], [84, -14], [30, -16], [6, 6], [30, 28],
    [88, 28], [122, 44], [116, 76], [60, 84], [0, 80], [-46, 66], [-64, 30], [-88, 4], [-122, -14], [-124, -54],
  ],
  // Fast sweepers with one tight corner in the middle.
  dunes: [
    [-80, -86], [0, -96], [80, -88], [128, -48], [130, 12], [98, 56], [48, 66], [14, 36], [-14, 4], [-46, 14],
    [-54, 50], [-82, 84], [-124, 66], [-138, 14], [-128, -46],
  ],
};
/** Where the start line sits along each lap (on a straight), and the spot nearest to it when driven the other way. */
const START_AT: Record<ShortPlaceId, number> = { meadow: 0.06, harbour: 0.05, dunes: 0.06 };
const START_BACK: Record<ShortPlaceId, [number, number]> = { meadow: [16, -76], harbour: [6, -80], dunes: [6, -96] };

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

/** The same curve as points `spacing` metres apart. */
function evenly(dense: Vec2[], spacing: number): Vec2[] {
  // Resample at even spacing along the curve.
  const pts: Vec2[] = [dense[0]];
  let carry = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    let seg = Math.hypot(b.x - a.x, b.z - a.z);
    let ax = a.x, az = a.z;
    while (carry + seg >= spacing) {
      const need = spacing - carry;
      const r = need / seg;
      ax += (b.x - ax) * r;
      az += (b.z - az) * r;
      pts.push({ x: ax, z: az });
      seg -= need;
      carry = 0;
    }
    carry += seg;
  }
  if (Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].z - pts[0].z) < spacing * 0.5) pts.pop();
  return pts;
}
function tangents(pts: Vec2[]): Vec2[] {
  const N = pts.length;
  return pts.map((_, i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  });
}

/** A long route from its map. */
function buildRoute(r: Route, back: boolean, spacing: number): Track {
  const n = r.points.length, dense: Vec2[] = [];
  const P = r.points.map(([x, z]) => ({ x, z }));
  let w = r.points.find((p) => p[3] !== undefined)![3]!;
  const Y = r.points.map((p) => p[2] ?? 0), W = r.points.map((p) => (w = p[3] ?? w));
  for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) dense.push(catmull(P[(i - 1 + n) % n], P[i], P[(i + 1) % n], P[(i + 2) % n], k / 60));
  const pts = evenly(dense, spacing), N = pts.length;
  // Where each sample lies, counted in points of the map.
  const u: number[] = [];
  for (let i = 0, at = 0; i < N; i++) {
    let best = at, d = Infinity;
    for (let k = 0; k < 14; k++) {
      const j = Math.min(dense.length - 1, at + k), q = (dense[j].x - pts[i].x) ** 2 + (dense[j].z - pts[i].z) ** 2;
      if (q < d) [best, d] = [j, q];
    }
    at = best;
    u.push(best / 60);
  }
  const mix = (list: number[], v: number) => {
    const i = Math.floor(v) % n, t = v - Math.floor(v), k = t * t * (3 - 2 * t);
    return list[i] + (list[(i + 1) % n] - list[i]) * k;
  };
  /** Heights go through their points in one smooth line, like the road itself. */
  const rise = (v: number) => {
    const i = Math.floor(v) % n, q = (k: number) => ({ x: Y[(i + k + n) % n], z: 0 });
    return catmull(q(-1), q(0), q(1), q(2), v - Math.floor(v)).x;
  };
  /** Averaged over its neighbours, so nothing changes with a jolt. */
  const soft = (list: number[], reach: number) => list.map((_, i) => {
    let t = 0;
    for (let k = -reach; k <= reach; k++) t += list[(i + k + N) % N];
    return t / (2 * reach + 1);
  });
  const within = (v: number, a: number, b: number) => v >= a && v < b;
  let y = soft(u.map(rise), 6), half = soft(u.map((v) => mix(W, v)), 4);
  let verge = soft(u.map((v) => r.narrow?.find(([a, b]) => within(v, a, b))?.[2] ?? r.verge), 5);
  let surface = u.map((v) => r.surfaces?.find(([a, b]) => within(v, a, b))?.[2] ?? ("tar" as Surface));
  const spot = (v: number) => u.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(u[best] - v) ? i : best), 0);
  const flip = <T>(l: T[]) => (back ? [...l].reverse() : l), idx = (i: number) => (back ? N - 1 - i : i), side = back ? -1 : 1;
  const road = flip(pts), tan = tangents(road);
  [y, half, verge] = [flip(y), flip(half), flip(verge)];
  surface = flip(surface);
  const span = (a: number, b: number) => (back ? { from: idx(spot(b)), to: idx(spot(a)) } : { from: spot(a), to: spot(b) });
  const beside = (i: number, d: number) => ({ x: road[i].x - tan[i].z * d, z: road[i].z + tan[i].x * d });
  const islands = (r.islands ?? []).map(([a, b, d]) => ({ ...span(a, b), side: d * side }));
  const hazards: Hazard[] = (r.hazards ?? []).map(([v, d, kind]) => {
    const i = idx(spot(v));
    return { ...beside(i, d * side), idx: i, side: d * side, r: HAZARD_R[kind], kind };
  });
  for (const s of islands) for (let i = s.from; i <= s.to; i++) hazards.push({ ...beside(i, s.side), idx: i, side: s.side, r: 1.3, kind: "island" });
  hazards.sort((a, b) => a.idx - b.idx);
  const start = idx(spot(r.start)), K = 7;
  return {
    long: true, pts: road, tan, half, y, surface, hazards, islands, start,
    halfWidth: Math.max(...half),
    wall: half.map((h, i) => h + verge[i]),
    climb: y.map((_, i) => (y[(i + 1) % N] - y[(i - 1 + N) % N]) / (2 * spacing)),
    tunnels: (r.tunnels ?? []).map(([a, b, kind]) => ({ ...span(a, b), kind })),
    bridges: (r.bridges ?? []).map(([a, b]) => span(a, b)),
    checkpoints: Array.from({ length: K - 1 }, (_, j) => (start + Math.round(((j + 1) * N) / K)) % N),
    length: N * spacing,
    pads: r.pads.map(([v, d]) => ({ idx: idx(spot(v)), side: d * side })),
  };
}

/** Metres of ground beside the road before the barrier, on the short circuits. */
export const VERGE = 10;
export function buildTrack(id: TrackId = "meadow", spacing = 2.5, halfWidth = 9, checkpointCount = 6): Track {
  const at = placeOf(id), back = isReversed(id);
  if (at in ROUTES) return buildRoute(ROUTES[at as LongPlaceId], back, spacing);
  const place = at as ShortPlaceId;
  const cps = (back ? [...CONTROL[place]].reverse() : CONTROL[place]).map(([x, z]) => ({ x, z }));
  const dense: Vec2[] = [];
  const n = cps.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [cps[(i - 1 + n) % n], cps[i], cps[(i + 1) % n], cps[(i + 2) % n]];
    for (let k = 0; k < 60; k++) dense.push(catmull(p0, p1, p2, p3, k / 60));
  }
  const pts = evenly(dense, spacing), N = pts.length, tan = tangents(pts);
  // On the long top straight.
  let start = Math.round(N * START_AT[place]);
  if (back) {
    const [x, z] = START_BACK[place];
    start = pts.reduce((best, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(pts[best].x - x, pts[best].z - z) ? i : best), 0);
  }
  const checkpoints = Array.from({ length: checkpointCount - 1 }, (_, j) => (start + Math.round(((j + 1) * N) / checkpointCount)) % N);
  // Pads go on the three straightest stretches that aren't near the start or each other.
  const bend = (i: number) => {
    let b = 0;
    for (let k = -8; k < 12; k++) {
      const a = tan[(i + k + N) % N], c = tan[(i + k + 1 + N) % N];
      b += Math.abs(a.x * c.z - a.z * c.x);
    }
    return b;
  };
  const gap = (a: number, b: number) => Math.min((a - b + N) % N, (b - a + N) % N);
  const pads: Track["pads"] = [];
  for (const { i } of pts.map((_, i) => ({ i, b: bend(i) })).sort((a, b) => a.b - b.b)) {
    if (pads.length === 3) break;
    if (gap(i, start) > 30 && pads.every((p) => gap(p.idx, i) > N / 6)) pads.push({ idx: i, side: pads.length % 2 ? -4 : 4 });
  }
  const flat = <T>(v: T) => pts.map(() => v);
  return { long: false, pts, tan, halfWidth, half: flat(halfWidth), wall: flat(halfWidth + VERGE), y: flat(0), climb: flat(0), surface: flat<Surface>("tar"), hazards: [], tunnels: [], bridges: [], islands: [], start, checkpoints, length: N * spacing, pads };
}

export const TRACK_IDS: TrackId[] = [...PLACE_IDS, ...PLACE_IDS.map((p) => `${p}-r` as const)];
export const TRACK_NAMES = Object.fromEntries(TRACK_IDS.map((id) => [id, NAMES[placeOf(id)] + (isReversed(id) ? ", reversed" : "")])) as Record<TrackId, string>;
/** Every track, worked out the first time someone asks for it. */
export const TRACKS = Object.defineProperties({}, Object.fromEntries(TRACK_IDS.map((id) => [id, {
  enumerable: true,
  configurable: true,
  get() {
    const value = buildTrack(id);
    Object.defineProperty(TRACKS, id, { value, enumerable: true });
    return value;
  },
}]))) as Record<TrackId, Track>;
/** The first circuit, and the default everywhere a track isn't given. */
export const TRACK = TRACKS.meadow;

/* ------------------------------------------------------------------ */
/* Cars                                                                */
/* ------------------------------------------------------------------ */

export interface CarInput {
  t: 0 | 1; // throttle
  b: 0 | 1; // brake
  s: number; // steer, -1 (left) .. 1 (right)
  /** Drift: keeps the power on and turns tighter. */
  d?: 0 | 1;
}

export interface Car {
  x: number;
  z: number;
  h: number; // heading in radians; 0 = +z
  v: number; // speed, units per second
  idx: number; // nearest track sample
  next: number; // next checkpoint number: 1..K-1, then K = the finish line
  lap: number; // laps completed
  off: boolean; // on the grass
  offFor: number; // seconds spent off the road
  /** Drift charge: radians turned in one direction while drifting. The sign is the direction. */
  charge: number;
  /** Seconds of boost left. */
  boost: number;
  /** Slipstream: seconds spent close behind another car. From `towTime` on, it pulls. Only `updateTows` changes it. */
  tow: number;
}

export const PHYS = {
  maxSpeed: 40,
  accel: 22,
  brake: 48,
  drag: 0.28,
  roll: 3,
  grassMax: 15,
  grassDrag: 2.2,
  turnRate: 2.3,
  reverseMax: 8,
  driftMin: 15, // slowest speed you can drift at
  driftTurn: 1.45, // how much tighter a drift turns
  driftSpeed: 0.99, // a drift holds just under full speed
  chargeMin: 0.45, // radians before a drift is worth a boost
  chargeMax: 2,
  boostPerRad: 1, // seconds of boost for each radian
  boostSpeed: 1.28,
  padBoost: 0.8,
  towTime: 1, // seconds behind a car before its slipstream pulls
  towSpeed: 1.08,
  towNear: 3.2, // how far behind counts, in metres
  towFar: 16,
  towSide: 2.1, // and how far to the side
  gravity: 16,
  towKeep: 0.7, // the pull lasts this long after you steer out to pass
};

/* ---------- what makes one car different from another ---------- */

/** Multiplied into the numbers above: 1 is the middle of the field. */
export interface CarSpec {
  accel: number;
  top: number;
  turn: number;
  brake: number;
  /** Stability: how little loose ground, grass and knocks upset it, and how hard it is to push aside. */
  hold: number;
}
export const STOCK: CarSpec = { accel: 1, top: 1, turn: 1, brake: 1, hold: 1 };
/** Every car is good at something and pays for it. Checked by racing them all on every track (see raceRoutes.test.ts). */
export const SPECS: Record<CarModel, CarSpec> = {
  sprinter: { accel: 1, top: 1, turn: 1, brake: 1, hold: 1 },
  buggy: { accel: 1.12, top: 0.968, turn: 1, brake: 0.96, hold: 1.16 },
  rocket: { accel: 1.02, top: 0.976, turn: 1.08, brake: 1.12, hold: 0.8 },
  hammer: { accel: 1.18, top: 0.982, turn: 0.92, brake: 0.9, hold: 1.06 },
  pepper: { accel: 1.08, top: 0.953, turn: 1.1, brake: 1.06, hold: 0.9 },
  gravel: { accel: 1.04, top: 0.974, turn: 1.05, brake: 1.02, hold: 1.18 },
  blade: { accel: 0.92, top: 1.03, turn: 1.0, brake: 1.08, hold: 0.86 },
  boulder: { accel: 1, top: 1.014, turn: 0.95, brake: 0.98, hold: 1.28 },
};
/** How well tyres hold, and how much the ground slows you, on each surface. */
export const SURFACES: Record<Surface, { grip: number; drag: number }> = {
  tar: { grip: 1, drag: 0 },
  wet: { grip: 0.88, drag: 0 },
  planks: { grip: 0.95, drag: 0 },
  stone: { grip: 0.94, drag: 0.01 },
  dirt: { grip: 0.78, drag: 0.09 },
  sand: { grip: 0.74, drag: 0.13 },
};

/** The server runs the race at this rate, and so does each phone for its own car. */
export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;

export const NO_INPUT: CarInput = { t: 0, b: 0, s: 0, d: 0 };

export function sanitizeInput(raw: unknown): CarInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const s = typeof r.s === "number" && Number.isFinite(r.s) ? Math.max(-1, Math.min(1, r.s)) : 0;
  return { t: r.t ? 1 : 0, b: r.b ? 1 : 0, s, d: r.d ? 1 : 0 };
}

/** Find the nearest sample, searching near the last known one (cheap, and can't jump across the infield). */
export function nearestIndex(track: Track, x: number, z: number, hint: number, window = 14): number {
  const N = track.pts.length;
  let best = hint, bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (hint + k + N) % N;
    const p = track.pts[i];
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** How far from the middle of the road a car is, as a share of its half width: 1 is the edge. */
export const edge = (track: Track, car: Pick<Car, "x" | "z" | "idx">) => Math.abs(lateralOffset(track, car.x, car.z, car.idx)) / track.half[car.idx];
/** Pressed against the barrier? */
export const atBarrier = (track: Track, car: Pick<Car, "x" | "z" | "idx">) => Math.abs(lateralOffset(track, car.x, car.z, car.idx)) > track.wall[car.idx] - 0.15;

/** Is this spot off the road? */
export function isOff(track: Track, x: number, z: number, idx: number): boolean {
  return Math.abs(lateralOffset(track, x, z, idx)) > track.half[idx];
}

function lateralOffset(track: Track, x: number, z: number, i: number): number {
  const p = track.pts[i], t = track.tan[i];
  // The driver's right-hand side = (-t.z, t.x)
  return (x - p.x) * -t.z + (z - p.z) * t.x;
}

/** Half a car across, for touching things. */
const CAR_HALF = 1.15;

/** Does moving forward from sample `a` to sample `b` cross sample `target`? */
function crossed(N: number, a: number, b: number, target: number): boolean {
  const step = (b - a + N) % N;
  if (step === 0 || step > N / 2) return false; // not moving forward
  const toTarget = (target - a + N) % N;
  return toTarget > 0 && toTarget <= step;
}

/**
 * Advance one car by dt seconds. Returns true if it just completed a lap.
 * Deterministic: the same inputs give the same result on server and client.
 */
export function stepCar(car: Car, input: CarInput, dt: number, track = TRACK, maxSpeed = PHYS.maxSpeed, spec: CarSpec = STOCK): boolean {
  const P = PHYS;
  // Loose ground: less grip and a little slower. A steady car feels less of it, a nervous one more.
  const ground = SURFACES[track.surface[car.idx]], loose = Math.max(0, 1 - ground.grip) * (2.2 - 1.2 * spec.hold), grass = Math.min(1.25, spec.hold);
  maxSpeed *= spec.top * (1 - ground.drag * Math.max(0.2, 3 - 2 * spec.hold));
  // Seen from behind the car, turning right makes the heading smaller (x points left on screen when driving along +z).
  const turnTo = -input.s;
  // Drift: only at speed, on the road, and started by steering. Changing direction starts the charge again.
  const side = Math.sign(turnTo);
  const drifting = !!input.d && !car.off && car.v > P.driftMin && (car.charge === 0 ? Math.abs(input.s) > 0.2 : side === 0 || Math.sign(car.charge) === side);
  if (!drifting && car.charge !== 0) {
    const c = Math.min(P.chargeMax, Math.abs(car.charge));
    if (!car.off && c >= P.chargeMin) car.boost = Math.max(car.boost, c * P.boostPerRad);
    car.charge = 0;
  }
  car.boost = car.off ? 0 : Math.max(0, car.boost - dt);
  const boosted = car.boost > 0;
  const throttle = input.t || input.d;
  const pulled = car.tow >= P.towTime;
  const road = maxSpeed * (boosted ? P.boostSpeed : pulled ? P.towSpeed : drifting ? P.driftSpeed : 1);
  const top = car.off ? Math.min(maxSpeed, P.grassMax * grass) : road;
  if (throttle && car.v >= 0) car.v += P.accel * spec.accel * (boosted ? 1.9 : pulled ? 1.25 : 1) * dt * (1 - Math.max(0, car.v) / (top * 1.08));
  else if (throttle && !input.b) car.v = Math.min(P.accel * spec.accel * dt, car.v + P.brake * dt); // rolling back: gas stops you, then you go
  if (input.b) car.v -= (car.v > 0.5 ? P.brake * spec.brake : P.accel * 0.6) * dt;
  if (!throttle && !input.b) car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), P.roll * dt);
  car.v -= car.v * (car.off ? P.grassDrag / grass : P.drag) * dt;
  // Uphill holds you back, downhill helps.
  if (track.long) {
    const t = track.tan[car.idx];
    const pull = (Math.sin(car.h) * t.x + Math.cos(car.h) * t.z) * track.climb[car.idx] * P.gravity * dt;
    if (throttle || input.b || Math.abs(car.v) > 0.6) car.v -= pull;
    else car.v = 0; // left standing, a car stays where it is
  }
  if (car.v > top) car.v += (top - car.v) * Math.min(1, 3 * dt);
  car.v = Math.max(-P.reverseMax, car.v);

  const grip = Math.min(1, Math.abs(car.v) / 10) * (1 - 0.3 * Math.min(1, Math.abs(car.v) / P.maxSpeed));
  const turn = turnTo * P.turnRate * spec.turn * (1 - loose) * (drifting ? P.driftTurn : 1) * grip * dt * Math.sign(car.v || 1);
  car.h += turn;
  if (drifting) car.charge = Math.max(-P.chargeMax, Math.min(P.chargeMax, car.charge + turn));
  car.x += Math.sin(car.h) * car.v * dt;
  car.z += Math.cos(car.h) * car.v * dt;

  const N = track.pts.length;
  const prev = car.idx;
  car.idx = nearestIndex(track, car.x, car.z, prev);
  const lat = Math.abs(lateralOffset(track, car.x, car.z, car.idx));
  car.off = lat > track.half[car.idx];
  car.offFor = car.off ? car.offFor + dt : 0;
  // Hard boundary well beyond the grass verge: you can cut a corner, not the infield.
  const wall = track.wall[car.idx];
  if (lat > wall) {
    const t = track.tan[car.idx], side = Math.sign(lateralOffset(track, car.x, car.z, car.idx));
    // Only the part beyond the barrier is taken back, so a car slides along it instead of sticking to one spot.
    car.x += t.z * side * (lat - wall);
    car.z -= t.x * side * (lat - wall);
    // On a short circuit a barrier always costs the same. A bridge or tunnel wall is close, so brushing along it costs little.
    const along = Math.abs(Math.sin(car.h) * t.x + Math.cos(car.h) * t.z);
    car.v *= track.long ? 0.6 + 0.37 * along ** 4 : 0.6;
    // A long rail also turns the nose along it, so gas alone gets you moving again.
    if (track.long && car.v > 0) {
      const way = Math.sin(car.h) * t.x + Math.cos(car.h) * t.z < 0 ? -1 : 1, off = Math.atan2(t.x * way, t.z * way) - car.h;
      car.h += Math.atan2(Math.sin(off), Math.cos(off)) * 0.12;
    }
  }
  // Something standing on the road: slide off it and lose speed.
  for (const o of track.hazards) {
    const gap = Math.abs(o.idx - car.idx);
    if (gap > 3 && gap < N - 3) continue;
    const dx = car.x - o.x, dz = car.z - o.z, d = Math.hypot(dx, dz), need = o.r + CAR_HALF;
    if (d >= need || d === 0) continue;
    const nx = dx / d, nz = dz / d, into = -(Math.sin(car.h) * nx + Math.cos(car.h) * nz) * Math.sign(car.v || 1);
    car.x = o.x + nx * need;
    car.z = o.z + nz * need;
    if (into > 0) car.v *= 1 - Math.min(0.75, into * (o.kind === "island" ? 0.5 : 0.8)) * (2 - spec.hold);
  }

  // Boost pads: drive over one.
  if (!car.off && car.v > 5)
    for (const pad of track.pads)
      if (Math.abs(((car.idx - pad.idx + N + N / 2) % N) - N / 2) <= 2 && Math.abs(lateralOffset(track, car.x, car.z, car.idx) - pad.side) < 3.2) car.boost = Math.max(car.boost, P.padBoost);

  // Checkpoints in order, then the finish line.
  const K = track.checkpoints.length + 1;
  const target = car.next < K ? track.checkpoints[car.next - 1] : track.start;
  if (crossed(N, prev, car.idx, target)) {
    if (car.next < K) car.next += 1;
    else {
      car.lap += 1;
      car.next = 1;
      return true;
    }
  }
  return false;
}

/** Put a stuck car back on the road, facing the right way. */
export function respawn(car: Car, track = TRACK) {
  const p = track.pts[car.idx], t = track.tan[car.idx];
  car.x = p.x;
  car.z = p.z;
  car.h = Math.atan2(t.x, t.z);
  car.v = 0;
  car.off = false;
  car.offFor = 0;
  car.charge = 0;
  car.boost = 0;
  car.tow = 0;
}

/** Grid slot i: two columns, staggered, behind the start line. */
export function gridSlot(i: number, track = TRACK): Car {
  const N = track.pts.length;
  const row = Math.floor(i / 2);
  const idx = (track.start - 3 - row * 3 + N) % N;
  const p = track.pts[idx], t = track.tan[idx];
  const side = i % 2 === 0 ? -1 : 1;
  const back = i % 2 === 0 ? 0 : 1.2; // stagger
  return {
    x: p.x + -t.z * side * 4 - t.x * back,
    z: p.z + t.x * side * 4 - t.z * back,
    h: Math.atan2(t.x, t.z),
    v: 0,
    idx,
    next: 1,
    lap: 0,
    off: false,
    offFor: 0,
    charge: 0,
    boost: 0,
    tow: 0,
  };
}

/**
 * Slipstream for every car, once per step and before the cars move. The server
 * does this, because only it knows where everyone really is.
 */
export function updateTows(cars: Iterable<Car>, dt: number) {
  const P = PHYS, list = [...cars];
  for (const c of list) {
    const s = Math.sin(c.h), k = Math.cos(c.h);
    const behind = !c.off && c.v > 18 && list.some((o) => {
      if (o === c || o.v < 14) return false;
      const dx = o.x - c.x, dz = o.z - c.z, ahead = dx * s + dz * k;
      return ahead > P.towNear && ahead < P.towFar && Math.abs(dx * k - dz * s) < P.towSide && Math.sin(o.h) * s + Math.cos(o.h) * k > 0.8;
    });
    c.tow = behind ? Math.min(P.towTime + P.towKeep, c.tow + dt) : c.off ? 0 : Math.max(0, c.tow - dt);
  }
}

/** Distance (in samples) still to go to the car's next checkpoint: smaller is further ahead. */
function toNext(car: Car, track: Track): number {
  const N = track.pts.length;
  const K = track.checkpoints.length + 1;
  const target = car.next < K ? track.checkpoints[car.next - 1] : track.start;
  return (target - car.idx + N) % N;
}

/** Order cars by race position (ids in order). Finished cars first, in finishing order. */
export function standings(cars: Map<string, Car>, finished: string[], track = TRACK): string[] {
  const rest = [...cars.keys()].filter((id) => !finished.includes(id));
  rest.sort((a, b) => {
    const A = cars.get(a)!, B = cars.get(b)!;
    return B.lap - A.lap || B.next - A.next || toNext(A, track) - toNext(B, track);
  });
  return [...finished, ...rest];
}

/* ------------------------------------------------------------------ */
/* Computer drivers                                                    */
/* ------------------------------------------------------------------ */

export const BOT_PACE = { easy: 0.8, medium: 0.9, hard: 0.94 } as const;

/** A computer that has caught someone: which way to go round, in metres from the middle of the road (0 = stay). */
export function passingLine(car: Car, others: Iterable<Car>, track = TRACK): number {
  const s = Math.sin(car.h), k = Math.cos(car.h);
  for (const o of others) {
    if (o === car) continue;
    const dx = o.x - car.x, dz = o.z - car.z, ahead = dx * s + dz * k;
    if (ahead < 1 || ahead > 11 || Math.abs(dx * k - dz * s) > 2.6 || (car.tow < PHYS.towTime && car.v < o.v + 1)) continue;
    return lateralOffset(track, o.x, o.z, o.idx) > 0 ? -4.2 : 4.2;
  }
  return 0;
}

/** Look ahead along the racing line (or `side` metres beside it) and steer for it; lift and brake for tight corners. */
/** What is standing ahead, and which side has more room: metres from the middle to aim for, or null if the way is clear. */
export function wayRound(car: Car, track: Track): number | null {
  if (!track.hazards.length) return null;
  const N = track.pts.length, reach = 8 + Math.round(Math.max(0, car.v) * 0.5);
  let best: Hazard | null = null, near = Infinity;
  for (const o of track.hazards) {
    const d = (o.idx - car.idx + N) % N;
    if (d <= reach && d < near && d > (o.kind === "island" ? 0 : 1)) [best, near] = [o, d];
  }
  if (!best) return null;
  const h = track.half[best.idx], room = h - 2.4, here = lateralOffset(track, car.x, car.z, car.idx);
  // Round an island: whichever way it is already on. Otherwise the wide side.
  const right = best.kind === "island" && Math.abs(here - best.side) > 1 ? here > best.side : best.side < 0;
  const clear = best.r + CAR_HALF + 1.5;
  return Math.max(-room, Math.min(room, right ? Math.max(best.side + clear, best.kind === "island" ? h * 0.5 : 0) : Math.min(best.side - clear, best.kind === "island" ? -h * 0.5 : 0)));
}

export function botInput(car: Car, level: keyof typeof BOT_PACE, track = TRACK, wobble = 0, side = 0, spec: CarSpec = STOCK): CarInput {
  side = wayRound(car, track) ?? side;
  const N = track.pts.length;
  const ahead = Math.round(5 + Math.max(0, car.v) * 0.22);
  const at = (car.idx + ahead) % N, tgt = track.pts[at], dir = track.tan[at];
  const want = Math.atan2(tgt.x - dir.z * side - car.x, tgt.z + dir.x * side - car.z);
  let diff = want - car.h;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  // How sharp is the road further ahead?
  const t0 = track.tan[(car.idx + 4) % N], t1 = track.tan[(car.idx + 16) % N];
  const bend = Math.acos(Math.max(-1, Math.min(1, t0.x * t1.x + t0.z * t1.z)));
  const to = Math.max(-1, Math.min(1, diff * 2.4 + wobble)); // the way the heading has to turn
  // Hard drivers drift the long corners: tighter, so they can carry more speed, and out with a boost.
  const d = level === "hard" && (car.charge !== 0 ? bend > 0.15 && Math.sign(to) === Math.sign(car.charge) : bend > 0.35) && car.v > PHYS.driftMin ? 1 : 0;
  const cornerSpeed = PHYS.maxSpeed * spec.top * BOT_PACE[level] * Math.min(1.06, 1 + (spec.turn * SURFACES[track.surface[(car.idx + 8) % N]].grip - 1) * 0.55) * (1 - Math.min(0.55, bend * (d ? 0.62 : 0.9)));
  const tooFast = car.v > cornerSpeed + 2;
  return { t: tooFast ? 0 : 1, b: tooFast && car.v > cornerSpeed + 6 ? 1 : 0, s: -to, d: tooFast ? 0 : d };
}

/* ------------------------------------------------------------------ */
/* Snapshot encoding: compact arrays, ~20 bytes a car                  */
/* ------------------------------------------------------------------ */

/** [x, z, heading, speed, lap, next, idx, charge, boost, tow] rounded for the wire. */
export type CarSnap = [number, number, number, number, number, number, number, number, number, number];

export interface RaceSnapshot {
  t: number; // race time on the server, ms: exactly 1/30 s for every step
  cars: Record<string, CarSnap>;
  order: string[];
  /** For each car, the sequence number of the last control message the server applied (for client prediction). */
  acks: Record<string, number>;
  /** Cars that hit each other since the last snapshot, and how hard (metres a second). */
  bumps?: Array<[string, string, number]>;
}

export const snap = (c: Car): CarSnap => [Math.round(c.x * 100) / 100, Math.round(c.z * 100) / 100, Math.round(c.h * 10000) / 10000, Math.round(c.v * 100) / 100, c.lap, c.next, c.idx, Math.round(c.charge * 1000) / 1000, Math.round(c.boost * 1000) / 1000, Math.round(c.tow * 1000) / 1000];
export const unsnap = (s: CarSnap): Car => ({ x: s[0], z: s[1], h: s[2], v: s[3], lap: s[4], next: s[5], idx: s[6], off: false, offFor: 0, charge: s[7] ?? 0, boost: s[8] ?? 0, tow: s[9] ?? 0 });
