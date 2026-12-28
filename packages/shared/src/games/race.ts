/**
 * Kerb Rush: arcade racing rules shared by server and client.
 *
 * Three circuits, each in both directions. Hold Drift through a corner to turn
 * tighter and charge up; let go and the charge becomes a boost. Boost pads lie
 * on the straights. Follow a car closely and its slipstream pulls you along.
 *
 * The SERVER runs `stepCar` for every car at a fixed 30 Hz from each player's
 * latest controls (throttle, brake, steer), decides checkpoints, laps,
 * positions and the finish order. The CLIENT runs the same `stepCar` for its
 * own car only, to feel instant, and is corrected by the server's snapshots.
 * A client never reports its own position.
 */

export interface Vec2 {
  x: number;
  z: number;
}

export interface Track {
  /** Evenly spaced centre-line samples around the loop. */
  pts: Vec2[];
  /** Unit tangent (direction of travel) at each sample. */
  tan: Vec2[];
  halfWidth: number;
  /** Index of the start/finish line. */
  start: number;
  /** Sample indices of checkpoints 1..K-1 (the start line is the last one of each lap). */
  checkpoints: number[];
  length: number;
  /** Boost pads: a sample index and how far right (+) or left (−) of the centre line. */
  pads: Array<{ idx: number; side: number }>;
}

/** The three places. */
export type PlaceId = "meadow" | "harbour" | "dunes";
/** A place driven the usual way, or the other way round ("-r"). */
export type TrackId = PlaceId | `${PlaceId}-r`;
export const PLACE_IDS: PlaceId[] = ["meadow", "harbour", "dunes"];
const NAMES: Record<PlaceId, string> = { meadow: "Meadow Loop", harbour: "Harbour Run", dunes: "Dune Sweep" };
export const placeOf = (id: TrackId) => id.replace("-r", "") as PlaceId;
export const isReversed = (id: TrackId) => id.endsWith("-r");

/** Control points of each circuit, clockwise seen from above (x right, z down). */
const CONTROL: Record<PlaceId, Array<[number, number]>> = {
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
const START_AT: Record<PlaceId, number> = { meadow: 0.06, harbour: 0.05, dunes: 0.06 };
const START_BACK: Record<PlaceId, [number, number]> = { meadow: [16, -76], harbour: [6, -80], dunes: [6, -96] };

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

export function buildTrack(id: TrackId = "meadow", spacing = 2.5, halfWidth = 9, checkpointCount = 6): Track {
  const place = placeOf(id), back = isReversed(id);
  const cps = (back ? [...CONTROL[place]].reverse() : CONTROL[place]).map(([x, z]) => ({ x, z }));
  const dense: Vec2[] = [];
  const n = cps.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [cps[(i - 1 + n) % n], cps[i], cps[(i + 1) % n], cps[(i + 2) % n]];
    for (let k = 0; k < 60; k++) dense.push(catmull(p0, p1, p2, p3, k / 60));
  }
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
  const N = pts.length;
  const tan = pts.map((_, i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  });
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
  return { pts, tan, halfWidth, start, checkpoints, length: N * spacing, pads };
}

export const TRACK_IDS: TrackId[] = [...PLACE_IDS, ...PLACE_IDS.map((p) => `${p}-r` as const)];
export const TRACK_NAMES = Object.fromEntries(TRACK_IDS.map((id) => [id, NAMES[placeOf(id)] + (isReversed(id) ? ", reversed" : "")])) as Record<TrackId, string>;
export const TRACKS = Object.fromEntries(TRACK_IDS.map((id) => [id, buildTrack(id)])) as Record<TrackId, Track>;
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
  towKeep: 0.7, // the pull lasts this long after you steer out to pass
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
export const edge = (track: Track, car: Pick<Car, "x" | "z" | "idx">) => Math.abs(lateralOffset(track, car.x, car.z, car.idx)) / track.halfWidth;
/** Metres of ground beside the road before the barrier. */
export const VERGE = 10;
/** Pressed against the barrier? */
export const atBarrier = (track: Track, car: Pick<Car, "x" | "z" | "idx">) => Math.abs(lateralOffset(track, car.x, car.z, car.idx)) > track.halfWidth + VERGE - 0.15;

/** Is this spot off the road? */
export function isOff(track: Track, x: number, z: number, idx: number): boolean {
  return Math.abs(lateralOffset(track, x, z, idx)) > track.halfWidth;
}

function lateralOffset(track: Track, x: number, z: number, i: number): number {
  const p = track.pts[i], t = track.tan[i];
  // The driver's right-hand side = (-t.z, t.x)
  return (x - p.x) * -t.z + (z - p.z) * t.x;
}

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
export function stepCar(car: Car, input: CarInput, dt: number, track = TRACK, maxSpeed = PHYS.maxSpeed): boolean {
  const P = PHYS;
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
  const top = car.off ? Math.min(maxSpeed, P.grassMax) : road;
  if (throttle && car.v >= 0) car.v += P.accel * (boosted ? 1.9 : pulled ? 1.25 : 1) * dt * (1 - Math.max(0, car.v) / (top * 1.08));
  if (input.b) car.v -= (car.v > 0.5 ? P.brake : P.accel * 0.6) * dt;
  if (!throttle && !input.b) car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), P.roll * dt);
  car.v -= car.v * (car.off ? P.grassDrag : P.drag) * dt;
  if (car.v > top) car.v += (top - car.v) * Math.min(1, 3 * dt);
  car.v = Math.max(-P.reverseMax, car.v);

  const grip = Math.min(1, Math.abs(car.v) / 10) * (1 - 0.3 * Math.min(1, Math.abs(car.v) / P.maxSpeed));
  const turn = turnTo * P.turnRate * (drifting ? P.driftTurn : 1) * grip * dt * Math.sign(car.v || 1);
  car.h += turn;
  if (drifting) car.charge = Math.max(-P.chargeMax, Math.min(P.chargeMax, car.charge + turn));
  car.x += Math.sin(car.h) * car.v * dt;
  car.z += Math.cos(car.h) * car.v * dt;

  const N = track.pts.length;
  const prev = car.idx;
  car.idx = nearestIndex(track, car.x, car.z, prev);
  const lat = Math.abs(lateralOffset(track, car.x, car.z, car.idx));
  car.off = lat > track.halfWidth;
  car.offFor = car.off ? car.offFor + dt : 0;
  // Hard boundary well beyond the grass verge: you can cut a corner, not the infield.
  if (lat > track.halfWidth + VERGE) {
    const p = track.pts[car.idx], t = track.tan[car.idx];
    const side = Math.sign(lateralOffset(track, car.x, car.z, car.idx));
    car.x = p.x + -t.z * side * (track.halfWidth + VERGE);
    car.z = p.z + t.x * side * (track.halfWidth + VERGE);
    car.v *= 0.6;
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
export function botInput(car: Car, level: keyof typeof BOT_PACE, track = TRACK, wobble = 0, side = 0): CarInput {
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
  const cornerSpeed = PHYS.maxSpeed * BOT_PACE[level] * (1 - Math.min(0.55, bend * (d ? 0.62 : 0.9)));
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
