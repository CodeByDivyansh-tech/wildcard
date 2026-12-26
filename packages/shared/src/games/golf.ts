import { mulberry32, seededShuffle } from "./rng";

/**
 * Mini Golf on a 200 × 320 course. A shot is a direction (dx, dy) and a
 * power; the ball rolls with friction, bounces off walls and bumpers, slows
 * in sand and drops if it's slow enough over the cup. Pure arithmetic and
 * square roots only, so the server can replay every shot and get exactly the
 * same strokes.
 */
export const W = 200;
export const H = 320;
export const BALL_R = 4;
export const CUP_R = 7.5;
export const MAX_STROKES = 8;
const DT = 1 / 120;
const MAX_SPEED = 520;

export interface Rect { x: number; y: number; w: number; h: number }
export interface Circle { x: number; y: number; r: number }
export interface Hole {
  name: string;
  par: number;
  tee: { x: number; y: number };
  cup: { x: number; y: number };
  walls: Rect[];
  bumpers: Circle[];
  sand: Rect[];
}

export const HOLES: Hole[] = [
  { name: "Straight shot", par: 2, tee: { x: 100, y: 280 }, cup: { x: 100, y: 52 }, walls: [], bumpers: [], sand: [] },
  {
    name: "Round the bend",
    par: 3,
    tee: { x: 40, y: 285 },
    cup: { x: 42, y: 50 },
    walls: [{ x: 0, y: 150, w: 140, h: 14 }],
    bumpers: [],
    sand: [],
  },
  {
    name: "Pinball",
    par: 2,
    tee: { x: 100, y: 290 },
    cup: { x: 100, y: 42 },
    walls: [],
    bumpers: [
      { x: 100, y: 165, r: 18 },
      { x: 58, y: 108, r: 12 },
      { x: 142, y: 108, r: 12 },
    ],
    sand: [],
  },
  {
    name: "Beach",
    par: 3,
    tee: { x: 155, y: 290 },
    cup: { x: 48, y: 52 },
    walls: [{ x: 110, y: 110, w: 12, h: 90 }],
    bumpers: [],
    sand: [{ x: 40, y: 110, w: 70, h: 70 }],
  },
  {
    name: "Zigzag",
    par: 4,
    tee: { x: 30, y: 292 },
    cup: { x: 170, y: 40 },
    walls: [
      { x: 60, y: 222, w: 140, h: 12 },
      { x: 0, y: 128, w: 140, h: 12 },
    ],
    bumpers: [],
    sand: [],
  },
  {
    name: "Fort",
    par: 3,
    tee: { x: 100, y: 292 },
    cup: { x: 100, y: 78 },
    walls: [
      { x: 58, y: 40, w: 12, h: 82 },
      { x: 130, y: 40, w: 12, h: 82 },
      { x: 58, y: 40, w: 84, h: 12 },
    ],
    bumpers: [{ x: 62, y: 185, r: 13 }],
    sand: [{ x: 128, y: 215, w: 52, h: 42 }],
  },
];

/** The holes for a round: all six solo, or a seeded three in a party challenge. */
export function courseFor(seed: number, holes: number): number[] {
  if (holes >= HOLES.length) return HOLES.map((_, i) => i);
  return seededShuffle(
    HOLES.map((_, i) => i),
    mulberry32(seed),
  )
    .slice(0, holes)
    .sort((a, b) => a - b);
}

export interface Shot {
  dx: number;
  dy: number;
  power: number; // 0.05 – 1
}

export interface ShotResult {
  x: number;
  y: number;
  holed: boolean;
  /** Ball positions every few steps, for drawing. */
  path: Array<[number, number]>;
}

function inRect(x: number, y: number, r: Rect) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** Roll one shot to rest. */
export function roll(hole: Hole, from: { x: number; y: number }, shot: Shot, every = 3): ShotResult {
  const len = Math.sqrt(shot.dx * shot.dx + shot.dy * shot.dy);
  const p = Math.min(1, Math.max(0.05, shot.power));
  let x = from.x, y = from.y;
  let vx = len > 0 ? (shot.dx / len) * p * MAX_SPEED : 0;
  let vy = len > 0 ? (shot.dy / len) * p * MAX_SPEED : 0;
  const path: Array<[number, number]> = [[x, y]];
  for (let i = 0; i < 120 * 14; i++) {
    const sand = hole.sand.some((r) => inRect(x, y, r));
    const speed = Math.sqrt(vx * vx + vy * vy);
    const drag = (sand ? 4.2 : 1.05) * DT;
    const roll = (sand ? 160 : 34) * DT;
    const k = speed > 0 ? Math.max(0, speed - roll - speed * drag) / speed : 0;
    vx *= k;
    vy *= k;
    x += vx * DT;
    y += vy * DT;
    // Course edges
    if (x < BALL_R) { x = BALL_R; vx = -vx * 0.78; }
    if (x > W - BALL_R) { x = W - BALL_R; vx = -vx * 0.78; }
    if (y < BALL_R) { y = BALL_R; vy = -vy * 0.78; }
    if (y > H - BALL_R) { y = H - BALL_R; vy = -vy * 0.78; }
    // Walls
    for (const r of hole.walls) {
      const cx = Math.max(r.x, Math.min(x, r.x + r.w));
      const cy = Math.max(r.y, Math.min(y, r.y + r.h));
      const ddx = x - cx, ddy = y - cy;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < BALL_R * BALL_R) {
        if (d2 === 0) {
          // Inside: push out the shortest way
          const left = x - r.x, right = r.x + r.w - x, top = y - r.y, bottom = r.y + r.h - y;
          const m = Math.min(left, right, top, bottom);
          if (m === left) { x = r.x - BALL_R; vx = -Math.abs(vx) * 0.78; }
          else if (m === right) { x = r.x + r.w + BALL_R; vx = Math.abs(vx) * 0.78; }
          else if (m === top) { y = r.y - BALL_R; vy = -Math.abs(vy) * 0.78; }
          else { y = r.y + r.h + BALL_R; vy = Math.abs(vy) * 0.78; }
        } else {
          const d = Math.sqrt(d2);
          const nx = ddx / d, ny = ddy / d;
          x = cx + nx * BALL_R;
          y = cy + ny * BALL_R;
          const dot = vx * nx + vy * ny;
          if (dot < 0) {
            vx -= 1.78 * dot * nx;
            vy -= 1.78 * dot * ny;
          }
        }
      }
    }
    // Bumpers (springy)
    for (const b of hole.bumpers) {
      const ddx = x - b.x, ddy = y - b.y;
      const d2 = ddx * ddx + ddy * ddy;
      const min = b.r + BALL_R;
      if (d2 < min * min && d2 > 0) {
        const d = Math.sqrt(d2);
        const nx = ddx / d, ny = ddy / d;
        x = b.x + nx * min;
        y = b.y + ny * min;
        const dot = vx * nx + vy * ny;
        if (dot < 0) {
          vx -= 1.95 * dot * nx;
          vy -= 1.95 * dot * ny;
        }
      }
    }
    if (i % every === 0) path.push([x, y]);
    // The cup: drops if slow enough
    const cx = x - hole.cup.x, cy = y - hole.cup.y;
    const sp = Math.sqrt(vx * vx + vy * vy);
    if (cx * cx + cy * cy < CUP_R * CUP_R && sp < 230) {
      path.push([hole.cup.x, hole.cup.y]);
      return { x: hole.cup.x, y: hole.cup.y, holed: true, path };
    }
    if (sp < 2.5) break;
  }
  path.push([x, y]);
  return { x, y, holed: false, path };
}

export interface GolfRound {
  holes: number[];
  shots: Shot[][]; // per hole
}

/** Replay a whole round. Each hole ends when holed or at the stroke limit. */
export function scoreRound(round: GolfRound): { ok: boolean; strokes: number[]; total: number; error?: string } {
  const strokes: number[] = [];
  for (let h = 0; h < round.holes.length; h++) {
    const hole = HOLES[round.holes[h]];
    if (!hole) return { ok: false, strokes, total: 0, error: "bad hole" };
    const shots = round.shots[h] ?? [];
    if (shots.length > MAX_STROKES) return { ok: false, strokes, total: 0, error: "too many shots" };
    let pos = { ...hole.tee };
    let holed = false;
    for (const s of shots) {
      if (holed) return { ok: false, strokes, total: 0, error: "shot after holing" };
      if (![s.dx, s.dy, s.power].every(Number.isFinite)) return { ok: false, strokes, total: 0, error: "bad shot" };
      const r = roll(hole, pos, s, 99);
      pos = { x: r.x, y: r.y };
      holed = r.holed;
    }
    // Not holed in time: the stroke limit is your score for the hole.
    strokes.push(holed ? shots.length : MAX_STROKES);
  }
  return { ok: true, strokes, total: strokes.reduce((a, b) => a + b, 0) };
}

/** A computer golfer: tries several shots in its head and takes the one that ends nearest the cup, with error by level. */
export function botGolf(holes: number[], level: "easy" | "medium" | "hard", rand = Math.random): GolfRound {
  const tries = { easy: 6, medium: 14, hard: 30 }[level];
  const wobble = { easy: 0.16, medium: 0.08, hard: 0.03 }[level];
  const shots: Shot[][] = [];
  for (const hi of holes) {
    const hole = HOLES[hi];
    let pos = { ...hole.tee };
    const list: Shot[] = [];
    for (let k = 0; k < MAX_STROKES; k++) {
      let best: { s: Shot; d: number; holed: boolean } | null = null;
      for (let t = 0; t < tries; t++) {
        // A few straight at the cup, the rest anywhere on the course (to find a way round walls)
        const aimX = t < 3 ? hole.cup.x : rand() * W;
        const aimY = t < 3 ? hole.cup.y : rand() * H;
        const dist = Math.sqrt((aimX - pos.x) ** 2 + (aimY - pos.y) ** 2);
        const s = { dx: aimX - pos.x, dy: aimY - pos.y, power: Math.min(1, 0.12 + dist / 520 + rand() * 0.25) };
        const r = roll(hole, pos, s, 99);
        const d = Math.sqrt((r.x - hole.cup.x) ** 2 + (r.y - hole.cup.y) ** 2);
        if (!best || (r.holed && !best.holed) || (!best.holed && d < best.d)) best = { s, d, holed: r.holed };
      }
      // Human-like error on the chosen shot
      const s = { dx: best!.s.dx * (1 + (rand() - 0.5) * wobble), dy: best!.s.dy * (1 + (rand() - 0.5) * wobble), power: Math.min(1, best!.s.power * (1 + (rand() - 0.5) * wobble)) };
      const r = roll(hole, pos, s, 99);
      list.push(s);
      pos = { x: r.x, y: r.y };
      if (r.holed) break;
    }
    shots.push(list);
  }
  return { holes, shots };
}
