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
  // Pinball Hall: bumpers and banks.
  {
    name: "The gap",
    par: 2,
    tee: { x: 100, y: 292 },
    cup: { x: 100, y: 44 },
    walls: [{ x: 0, y: 170, w: 84, h: 12 }, { x: 116, y: 170, w: 84, h: 12 }],
    bumpers: [],
    sand: [],
  },
  {
    name: "Triangle",
    par: 3,
    tee: { x: 40, y: 290 },
    cup: { x: 160, y: 44 },
    walls: [],
    bumpers: [{ x: 100, y: 120, r: 16 }, { x: 70, y: 180, r: 16 }, { x: 130, y: 180, r: 16 }],
    sand: [],
  },
  {
    name: "Bank shot",
    par: 2,
    tee: { x: 36, y: 286 },
    cup: { x: 164, y: 286 },
    walls: [{ x: 94, y: 120, w: 12, h: 200 }],
    bumpers: [{ x: 100, y: 60, r: 14 }],
    sand: [],
  },
  {
    name: "Bumper lane",
    par: 3,
    tee: { x: 100, y: 292 },
    cup: { x: 100, y: 40 },
    walls: [{ x: 40, y: 90, w: 10, h: 140 }, { x: 150, y: 90, w: 10, h: 140 }],
    bumpers: [{ x: 100, y: 200, r: 12 }, { x: 76, y: 140, r: 11 }, { x: 124, y: 140, r: 11 }],
    sand: [],
  },
  {
    name: "Letterbox",
    par: 3,
    tee: { x: 170, y: 290 },
    cup: { x: 30, y: 44 },
    walls: [{ x: 50, y: 230, w: 150, h: 12 }, { x: 0, y: 150, w: 60, h: 12 }, { x: 96, y: 150, w: 104, h: 12 }],
    bumpers: [{ x: 150, y: 90, r: 13 }],
    sand: [],
  },
  {
    name: "Clockwork",
    par: 4,
    tee: { x: 30, y: 290 },
    cup: { x: 100, y: 160 },
    walls: [{ x: 60, y: 110, w: 80, h: 10 }, { x: 60, y: 110, w: 10, h: 90 }, { x: 130, y: 110, w: 10, h: 60 }, { x: 60, y: 200, w: 50, h: 10 }],
    bumpers: [{ x: 170, y: 230, r: 14 }, { x: 170, y: 70, r: 14 }],
    sand: [],
  },
  // Desert Course: sand, and the long way round.
  {
    name: "First dune",
    par: 2,
    tee: { x: 100, y: 292 },
    cup: { x: 100, y: 46 },
    walls: [],
    bumpers: [],
    sand: [{ x: 50, y: 140, w: 100, h: 44 }],
  },
  {
    name: "Oasis",
    par: 3,
    tee: { x: 30, y: 290 },
    cup: { x: 160, y: 60 },
    walls: [],
    bumpers: [{ x: 100, y: 170, r: 20 }],
    sand: [{ x: 120, y: 90, w: 70, h: 30 }, { x: 120, y: 30, w: 20, h: 60 }],
  },
  {
    name: "Canyon",
    par: 4,
    tee: { x: 30, y: 292 },
    cup: { x: 170, y: 44 },
    walls: [{ x: 66, y: 96, w: 12, h: 224 }, { x: 122, y: 0, w: 12, h: 224 }],
    bumpers: [],
    sand: [{ x: 82, y: 30, w: 36, h: 36 }],
  },
  {
    name: "Sandstorm",
    par: 3,
    tee: { x: 100, y: 292 },
    cup: { x: 100, y: 50 },
    walls: [{ x: 84, y: 120, w: 32, h: 12 }],
    bumpers: [],
    sand: [{ x: 20, y: 180, w: 60, h: 40 }, { x: 120, y: 180, w: 60, h: 40 }, { x: 20, y: 70, w: 50, h: 30 }, { x: 130, y: 70, w: 50, h: 30 }],
  },
  {
    name: "The long way",
    par: 4,
    tee: { x: 170, y: 292 },
    cup: { x: 170, y: 120 },
    walls: [{ x: 60, y: 200, w: 140, h: 12 }, { x: 120, y: 60, w: 12, h: 152 }],
    bumpers: [{ x: 30, y: 60, r: 13 }],
    sand: [{ x: 136, y: 20, w: 64, h: 30 }],
  },
  {
    name: "Last light",
    par: 4,
    tee: { x: 100, y: 296 },
    cup: { x: 100, y: 100 },
    walls: [{ x: 50, y: 150, w: 100, h: 12 }, { x: 50, y: 60, w: 12, h: 102 }, { x: 138, y: 60, w: 12, h: 60 }],
    bumpers: [{ x: 24, y: 110, r: 11 }, { x: 176, y: 200, r: 13 }],
    sand: [{ x: 66, y: 20, w: 68, h: 26 }],
  },
];

/** Three courses of six. */
export const COURSES = [
  { name: "Garden Green", holes: [0, 1, 2, 3, 4, 5] },
  { name: "Pinball Hall", holes: [6, 7, 8, 9, 10, 11] },
  { name: "Desert Course", holes: [12, 13, 14, 15, 16, 17] },
];
export const courseOf = (hole: number) => Math.floor(hole / 6);

/** The holes for a round: a seeded few from all eighteen in a party challenge. */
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

const CELL = 10;
const fields = new Map<Hole, Float32Array>();
/** How far each spot is from the cup going round the walls, worked out once per hole. */
function distanceField(hole: Hole): Float32Array {
  const known = fields.get(hole);
  if (known) return known;
  const cw = W / CELL, ch = H / CELL;
  const blocked = (i: number) => {
    const x = ((i % cw) + 0.5) * CELL, y = (Math.floor(i / cw) + 0.5) * CELL;
    return hole.walls.some((r) => x > r.x - BALL_R && x < r.x + r.w + BALL_R && y > r.y - BALL_R && y < r.y + r.h + BALL_R) || hole.bumpers.some((b) => (x - b.x) ** 2 + (y - b.y) ** 2 < b.r * b.r);
  };
  const d = new Float32Array(cw * ch).fill(1e6);
  const at = Math.floor(hole.cup.y / CELL) * cw + Math.floor(hole.cup.x / CELL);
  d[at] = 0;
  // Plain relaxation is quick enough for 640 cells.
  const queue = [at];
  while (queue.length) {
    const i = queue.shift()!;
    const x = i % cw, y = Math.floor(i / cw);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * cw + nx;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= cw || ny >= ch || blocked(j) || (dx && dy && (blocked(y * cw + nx) || blocked(ny * cw + x)))) continue;
        const nd = d[i] + (dx && dy ? CELL * 1.414 : CELL);
        if (nd < d[j] - 0.01) {
          d[j] = nd;
          queue.push(j);
        }
      }
  }
  fields.set(hole, d);
  return d;
}

/** A computer golfer: tries several shots in its head and takes the one that leaves the shortest way to the cup (round the walls, not through them), with error by level. */
export function botGolf(holes: number[], level: "easy" | "medium" | "hard", rand = Math.random): GolfRound {
  const tries = { easy: 6, medium: 14, hard: 30 }[level];
  const wobble = { easy: 0.16, medium: 0.08, hard: 0.03 }[level];
  const shots: Shot[][] = [];
  for (const hi of holes) {
    const hole = HOLES[hi];
    const field = distanceField(hole);
    const toCup = (x: number, y: number) => {
      const f = field[Math.min(H / CELL - 1, Math.floor(y / CELL)) * (W / CELL) + Math.min(W / CELL - 1, Math.floor(x / CELL))];
      const straight = Math.sqrt((x - hole.cup.x) ** 2 + (y - hole.cup.y) ** 2);
      return straight < 24 ? straight : Math.max(straight, f);
    };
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
        const d = toCup(r.x, r.y);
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
