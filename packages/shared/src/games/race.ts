/**
 * Kerb Rush: arcade racing rules shared by server and client.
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
}

/** Control points of the circuit, clockwise seen from above (x right, z down). */
const CONTROL: Array<[number, number]> = [
  [-60, -72], [0, -76], [60, -74], [104, -50], [118, -6], [100, 36], [62, 46], [34, 26], [4, 44],
  [-30, 74], [-78, 70], [-112, 34], [-118, -14], [-100, -54],
];

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) };
}

export function buildTrack(spacing = 2.5, halfWidth = 9, checkpointCount = 6): Track {
  const cps = CONTROL.map(([x, z]) => ({ x, z }));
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
  const start = Math.round(N * 0.06); // on the long top straight
  const checkpoints = Array.from({ length: checkpointCount - 1 }, (_, j) => (start + Math.round(((j + 1) * N) / checkpointCount)) % N);
  return { pts, tan, halfWidth, start, checkpoints, length: N * spacing };
}

export const TRACK = buildTrack();

/* ------------------------------------------------------------------ */
/* Cars                                                                */
/* ------------------------------------------------------------------ */

export interface CarInput {
  t: 0 | 1; // throttle
  b: 0 | 1; // brake
  s: number; // steer, -1 (left) .. 1 (right)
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
};

export const NO_INPUT: CarInput = { t: 0, b: 0, s: 0 };

export function sanitizeInput(raw: unknown): CarInput {
  const r = (raw ?? {}) as Record<string, unknown>;
  const s = typeof r.s === "number" && Number.isFinite(r.s) ? Math.max(-1, Math.min(1, r.s)) : 0;
  return { t: r.t ? 1 : 0, b: r.b ? 1 : 0, s };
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

function lateralOffset(track: Track, x: number, z: number, i: number): number {
  const p = track.pts[i], t = track.tan[i];
  // left normal = (-t.z, t.x)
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
  const top = car.off ? Math.min(maxSpeed, P.grassMax) : maxSpeed;
  if (input.t && car.v >= 0) car.v += P.accel * dt * (1 - Math.max(0, car.v) / (top * 1.08));
  if (input.b) car.v -= (car.v > 0.5 ? P.brake : P.accel * 0.6) * dt;
  if (!input.t && !input.b) car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), P.roll * dt);
  car.v -= car.v * (car.off ? P.grassDrag : P.drag) * dt;
  if (car.v > top) car.v += (top - car.v) * Math.min(1, 3 * dt);
  car.v = Math.max(-P.reverseMax, car.v);

  const grip = Math.min(1, Math.abs(car.v) / 10) * (1 - 0.3 * Math.min(1, Math.abs(car.v) / P.maxSpeed));
  car.h += input.s * P.turnRate * grip * dt * Math.sign(car.v || 1);
  car.x += Math.sin(car.h) * car.v * dt;
  car.z += Math.cos(car.h) * car.v * dt;

  const N = track.pts.length;
  const prev = car.idx;
  car.idx = nearestIndex(track, car.x, car.z, prev);
  const lat = Math.abs(lateralOffset(track, car.x, car.z, car.idx));
  car.off = lat > track.halfWidth;
  car.offFor = car.off ? car.offFor + dt : 0;
  // Hard boundary well beyond the grass verge: you can cut a corner, not the infield.
  if (lat > track.halfWidth + 10) {
    const p = track.pts[car.idx], t = track.tan[car.idx];
    const side = Math.sign(lateralOffset(track, car.x, car.z, car.idx));
    car.x = p.x + -t.z * side * (track.halfWidth + 10);
    car.z = p.z + t.x * side * (track.halfWidth + 10);
    car.v *= 0.6;
  }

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
  };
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

export const BOT_PACE = { easy: 0.8, medium: 0.9, hard: 0.98 } as const;

/** Look ahead along the racing line and steer for it; lift and brake for tight corners. */
export function botInput(car: Car, level: keyof typeof BOT_PACE, track = TRACK, wobble = 0): CarInput {
  const N = track.pts.length;
  const ahead = Math.round(5 + Math.max(0, car.v) * 0.22);
  const tgt = track.pts[(car.idx + ahead) % N];
  const want = Math.atan2(tgt.x - car.x, tgt.z - car.z);
  let diff = want - car.h;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  // How sharp is the road further ahead?
  const t0 = track.tan[(car.idx + 4) % N], t1 = track.tan[(car.idx + 16) % N];
  const bend = Math.acos(Math.max(-1, Math.min(1, t0.x * t1.x + t0.z * t1.z)));
  const cornerSpeed = PHYS.maxSpeed * BOT_PACE[level] * (1 - Math.min(0.55, bend * 0.9));
  const s = Math.max(-1, Math.min(1, diff * 2.4 + wobble));
  const tooFast = car.v > cornerSpeed + 2;
  return { t: tooFast ? 0 : 1, b: tooFast && car.v > cornerSpeed + 6 ? 1 : 0, s };
}

/* ------------------------------------------------------------------ */
/* Snapshot encoding: compact arrays, ~20 bytes a car                  */
/* ------------------------------------------------------------------ */

/** [x, z, heading, speed, lap, next, idx] rounded for the wire. */
export type CarSnap = [number, number, number, number, number, number, number];

export interface RaceSnapshot {
  t: number; // server time ms
  cars: Record<string, CarSnap>;
  order: string[];
  /** For each car, the sequence number of the last control message the server applied (for client prediction). */
  acks: Record<string, number>;
}

export const snap = (c: Car): CarSnap => [Math.round(c.x * 100) / 100, Math.round(c.z * 100) / 100, Math.round(c.h * 1000) / 1000, Math.round(c.v * 10) / 10, c.lap, c.next, c.idx];
export const unsnap = (s: CarSnap): Car => ({ x: s[0], z: s[1], h: s[2], v: s[3], lap: s[4], next: s[5], idx: s[6], off: false, offFor: 0 });
