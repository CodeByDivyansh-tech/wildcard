/**
 * 8 Ball Pool: table, physics, rules and computer players.
 *
 * Pure and deterministic. The server runs every shot and decides the result;
 * each screen runs the SAME simulation from the same start and shot to animate
 * it, then snaps to the server's state. To make that exact across browsers the
 * simulation uses only + − × ÷ and Math.sqrt (IEEE-754 correctly rounded),
 * never Math.sin/cos/hypot/pow, and always visits balls in the same order.
 *
 * Units: millimetres, seconds. Coordinates: x along the table (0 = head rail),
 * y across it, y grows "down" on screen.
 *
 * PHYSICS MODEL (and why the constants are what they are)
 * - Each ball has a velocity v and a contact-point slip u: the speed of the
 *   bit of ball touching the cloth relative to the cloth. A ball rolling
 *   naturally has u = 0. While u ≠ 0 the ball SLIDES: kinetic friction
 *   μs·g acts against u, changing v by −μs·g·û and u by −(7/2)·μs·g·û (the
 *   7/2 comes from a solid sphere, I = 2/5·m·R²). Once u reaches 0 the ball
 *   ROLLS and only rolling resistance μr·g slows it.
 * - A cue strike at height b (−0.5…0.5 of R above centre) gives
 *   u = V·(1 − 2.5·b) along the aim: b = 0.4 is instant natural roll, b = 0
 *   slides first, b < 0 is backspin (draw). Side offset a gives side spin.
 * - Ball–ball: an impulse along the line of centres,
 *   J = −(1 + e)·(v_rel·n) / (1/m₁ + 1/m₂), applied to both balls. Spin is
 *   unchanged by the impulse, so each ball's slip changes by its Δv. That one
 *   rule produces stun (stop shot), follow and draw without any special cases.
 * - Cushions: the normal velocity reverses with restitution e_c; side spin
 *   grips the cushion and bends the rebound. Pocket jaws are rounded points.
 * - μs = 0.2 (cloth sliding friction, measured 0.15–0.4), μr = 0.015
 *   (a lag shot at 1.2 m/s rolls ≈ 5 m, about two table lengths),
 *   e = 0.94 between phenolic balls, e_c = 0.78 for rubber cushions.
 *   Fixed step 1/500 s: the fastest ball (7 m/s) moves 14 mm per step,
 *   half a ball radius, so balls can't tunnel through each other.
 *
 * RULES (WPA 8-ball, with the simplifications noted)
 * - Break from behind the head string. A legal break pockets a ball or
 *   drives at least four object balls to cushions; otherwise the turn passes.
 *   The 8 pocketed on the break is re-spotted. The table stays open.
 * - Groups are set by the first legal shot after the break that pockets a
 *   solid or stripe. The shooter keeps going while pocketing their own group.
 * - Fouls: no ball hit, wrong ball first (including the 8 on an open table),
 *   no ball pocketed and nothing reaching a cushion after contact, cue ball
 *   pocketed. The opponent gets ball in hand anywhere.
 * - Pocket the 8 legally after clearing your group to win. Pocketing it
 *   early, or on a foul, loses.
 * - Simplification: no called pockets (any pocket counts). Doubles: partners
 *   share a group and take turns (seat order alternates teams).
 */

import { mulberry32, seededShuffle } from "./rng";

export const L = 1980; // playing length (7-ft table)
export const W = 990; // playing width
export const R = 28.575; // ball radius (57.15 mm balls)
export const HEAD_X = L / 4; // head string
export const FOOT = { x: (L * 3) / 4, y: W / 2 };
const CORNER_GAP = 82; // cushion stops this far from each corner (mouth ≈ 116 mm)
const SIDE_GAP = 64; // half the side pocket mouth
export const POCKETS: Array<{ x: number; y: number; aimX: number; aimY: number; corner: boolean }> = [
  { x: -16, y: -16, aimX: 14, aimY: 14, corner: true },
  { x: L / 2, y: -30, aimX: L / 2, aimY: -6, corner: false },
  { x: L + 16, y: -16, aimX: L - 14, aimY: 14, corner: true },
  { x: -16, y: W + 16, aimX: 14, aimY: W - 14, corner: true },
  { x: L / 2, y: W + 30, aimX: L / 2, aimY: W + 6, corner: false },
  { x: L + 16, y: W + 16, aimX: L - 14, aimY: W - 14, corner: true },
];

export const G = 9810;
export const MU_SLIDE = 0.2;
export const MU_ROLL = 0.015;
export const E_BALL = 0.94;
export const E_CUSHION = 0.78;
const SPIN_DECAY = 450; // side-spin surface speed lost per second (mm/s²): spin friction acts through a contact patch of a few mm, so english lasts
const CUSHION_GRIP = 0.3; // share of side spin turned into sideways rebound
export const DT = 1 / 500;
export const MAX_STEPS = 500 * 25;
export const V_MIN = 250;
export const V_MAX = 7000;
export const MAX_SHOTS = 220;

/* Cushion segments (cushion nose lines) and jaw points. */
const RAILS: Array<{ axis: "x" | "y"; at: number; from: number; to: number; sign: 1 | -1 }> = [
  { axis: "y", at: 0, from: CORNER_GAP, to: L / 2 - SIDE_GAP, sign: 1 },
  { axis: "y", at: 0, from: L / 2 + SIDE_GAP, to: L - CORNER_GAP, sign: 1 },
  { axis: "y", at: W, from: CORNER_GAP, to: L / 2 - SIDE_GAP, sign: -1 },
  { axis: "y", at: W, from: L / 2 + SIDE_GAP, to: L - CORNER_GAP, sign: -1 },
  { axis: "x", at: 0, from: CORNER_GAP, to: W - CORNER_GAP, sign: 1 },
  { axis: "x", at: L, from: CORNER_GAP, to: W - CORNER_GAP, sign: -1 },
];
export const JAWS: Array<[number, number]> = [];
for (const r of RAILS) for (const t of [r.from, r.to]) JAWS.push(r.axis === "y" ? [t, r.at] : [r.at, t]);
export const RAIL_SEGMENTS = RAILS;

export type Group = "solids" | "stripes";
export const groupOf = (id: number): Group | "eight" | "cue" => (id === 0 ? "cue" : id === 8 ? "eight" : id < 8 ? "solids" : "stripes");

export interface Ball {
  id: number; // 0 = cue ball, 1–7 solids, 8, 9–15 stripes
  x: number;
  y: number;
  on: boolean;
}

export interface Shot {
  /** Aim direction; normalised by the simulation. */
  dx: number;
  dy: number;
  /** 0.02 … 1 */
  power: number;
  /** Cue tip offset from centre, in ball radii: a = right(+)/left(−), b = top(+)/bottom(−). a² + b² ≤ 0.25. */
  a: number;
  b: number;
  /** Where the cue ball goes, when you have ball in hand. */
  cue?: { x: number; y: number };
}

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ux: number;
  uy: number;
  sz: number; // side spin as surface speed (mm/s), z = x × y
  on: boolean;
}

export interface SimEvents {
  firstHit: number | null;
  railAfterContact: boolean;
  /** Object balls that touched a cushion at least once (for the break). */
  cushioned: number[];
  pocketed: Array<{ id: number; pocket: number; step: number }>;
  steps: number;
}

export interface SimResult extends SimEvents {
  balls: Ball[];
  /** Positions every `every` steps: [x0, y0, x1, y1, …], NaN when pocketed. */
  frames?: Float32Array[];
}

export const speedOf = (power: number) => V_MIN + (V_MAX - V_MIN) * power * power;

/** Unit vector from (dx, dy) using sqrt only. */
export function unit(dx: number, dy: number): [number, number] {
  const d = Math.sqrt(dx * dx + dy * dy);
  return d > 0 ? [dx / d, dy / d] : [1, 0];
}

/** Ball–ball impulse for equal masses. Exposed for tests. Returns J (0 if separating). */
export function collide(a: { vx: number; vy: number; ux?: number; uy?: number }, b: { vx: number; vy: number; ux?: number; uy?: number }, nx: number, ny: number, e = E_BALL): number {
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (rel <= 0) return 0;
  // J = (1 + e)·rel / (1/m + 1/m) with m = 1
  const J = ((1 + e) * rel) / 2;
  a.vx -= J * nx;
  a.vy -= J * ny;
  b.vx += J * nx;
  b.vy += J * ny;
  if (a.ux !== undefined) {
    a.ux -= J * nx;
    a.uy! -= J * ny;
  }
  if (b.ux !== undefined) {
    b.ux += J * nx;
    b.uy! += J * ny;
  }
  return J;
}

/** Advance one ball's velocity and slip by friction for dt. Exposed for tests. */
export function friction(b: Body, dt = DT) {
  const slip = Math.sqrt(b.ux * b.ux + b.uy * b.uy);
  if (slip > 2) {
    const hx = b.ux / slip, hy = b.uy / slip;
    const du = 3.5 * MU_SLIDE * G * dt;
    const f = du >= slip ? slip / du : 1; // reach pure rolling mid-step
    const dv = MU_SLIDE * G * dt * f;
    b.vx -= hx * dv;
    b.vy -= hy * dv;
    if (f < 1) {
      b.ux = 0;
      b.uy = 0;
    } else {
      b.ux -= hx * du;
      b.uy -= hy * du;
    }
  } else {
    b.ux = 0;
    b.uy = 0;
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const dec = MU_ROLL * G * dt;
    if (sp <= dec) {
      b.vx = 0;
      b.vy = 0;
    } else {
      b.vx -= (b.vx / sp) * dec;
      b.vy -= (b.vy / sp) * dec;
    }
  }
  if (b.sz !== 0) {
    const d = SPIN_DECAY * dt;
    b.sz = b.sz > d ? b.sz - d : b.sz < -d ? b.sz + d : 0;
  }
}

function cushionHit(b: Body, nx: number, ny: number) {
  // nx, ny: unit normal pointing back onto the table.
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return false;
  const dvn = -(1 + E_CUSHION) * vn;
  // Side spin grips the rubber: contact point moves at sz·(−ny', nx') where n' points into the cushion.
  const ix = -nx, iy = -ny;
  const sx = b.sz * -iy, sy = b.sz * ix;
  const dvx = nx * dvn - CUSHION_GRIP * sx;
  const dvy = ny * dvn - CUSHION_GRIP * sy;
  b.vx += dvx;
  b.vy += dvy;
  b.ux += dvx;
  b.uy += dvy;
  b.sz *= 0.5;
  return true;
}

/**
 * Run one shot to rest. `every` > 0 also records positions for animation.
 */
export function simulate(start: Ball[], shot: Shot, every = 0, maxSteps = MAX_STEPS): SimResult {
  const n = start.length;
  const bodies: Body[] = start.map((b) => ({ x: b.x, y: b.y, vx: 0, vy: 0, ux: 0, uy: 0, sz: 0, on: b.on }));
  const ids = start.map((b) => b.id);
  const cueIdx = ids.indexOf(0);
  const [dx, dy] = unit(shot.dx, shot.dy);
  const V = speedOf(clamp(shot.power, 0.02, 1));
  const cue = bodies[cueIdx];
  cue.vx = dx * V;
  cue.vy = dy * V;
  const slip = V * (1 - 2.5 * shot.b);
  cue.ux = dx * slip;
  cue.uy = dy * slip;
  cue.sz = -2.5 * shot.a * V;

  const ev: SimEvents = { firstHit: null, railAfterContact: false, cushioned: [], pocketed: [], steps: 0 };
  const cushioned = new Set<number>();
  const frames: Float32Array[] | undefined = every > 0 ? [] : undefined;
  const snap = () => {
    const f = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      f[i * 2] = bodies[i].on ? bodies[i].x : NaN;
      f[i * 2 + 1] = bodies[i].on ? bodies[i].y : NaN;
    }
    frames!.push(f);
  };
  if (frames) snap();
  const R2 = 2 * R;
  const R2sq = R2 * R2;
  let step = 0;
  for (; step < maxSteps; step++) {
    let moving = false;
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      if (!b.on) continue;
      if (b.vx === 0 && b.vy === 0 && b.ux === 0 && b.uy === 0) continue;
      friction(b);
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      moving = true;
    }
    if (!moving) break;
    // Ball–ball contacts, two passes so packed racks settle.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const a = bodies[i];
        if (!a.on) continue;
        for (let j = i + 1; j < n; j++) {
          const b = bodies[j];
          if (!b.on) continue;
          const ddx = b.x - a.x, ddy = b.y - a.y;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 >= R2sq || d2 === 0) continue;
          const d = Math.sqrt(d2);
          const nx = ddx / d, ny = ddy / d;
          const J = collide(a, b, nx, ny);
          if (J > 0 && ev.firstHit === null) {
            if (i === cueIdx) ev.firstHit = ids[j];
            else if (j === cueIdx) ev.firstHit = ids[i];
          }
          const push = (R2 - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
    // Cushions, jaws, pockets.
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      if (!b.on) continue;
      let hit = false;
      for (const r of RAILS) {
        if (r.axis === "y") {
          if (b.x < r.from || b.x > r.to) continue;
          const pen = r.sign === 1 ? R - b.y : b.y - (W - R);
          if (pen > 0) {
            b.y = r.sign === 1 ? R : W - R;
            hit = cushionHit(b, 0, r.sign) || hit;
          }
        } else {
          if (b.y < r.from || b.y > r.to) continue;
          const pen = r.sign === 1 ? R - b.x : b.x - (L - R);
          if (pen > 0) {
            b.x = r.sign === 1 ? R : L - R;
            hit = cushionHit(b, r.sign, 0) || hit;
          }
        }
      }
      for (const [jx, jy] of JAWS) {
        const ddx = b.x - jx, ddy = b.y - jy;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = ddx / d, ny = ddy / d;
        b.x = jx + nx * R;
        b.y = jy + ny * R;
        hit = cushionHit(b, nx, ny) || hit;
      }
      if (hit) {
        if (ids[i] !== 0) cushioned.add(ids[i]);
        if (ev.firstHit !== null) ev.railAfterContact = true;
      }
      // Off the cloth through a gap = in a pocket.
      const out = R * 0.5;
      if (b.x < -out || b.x > L + out || b.y < -out || b.y > W + out) {
        let best = 0, bd = Infinity;
        for (let p = 0; p < POCKETS.length; p++) {
          const ddx = b.x - POCKETS[p].x, ddy = b.y - POCKETS[p].y;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < bd) {
            bd = d2;
            best = p;
          }
        }
        b.on = false;
        b.vx = b.vy = b.ux = b.uy = b.sz = 0;
        ev.pocketed.push({ id: ids[i], pocket: best, step });
      } else {
        // Settle tiny motion so shots end cleanly.
        if (b.ux === 0 && b.uy === 0 && b.vx * b.vx + b.vy * b.vy < 1) {
          b.vx = 0;
          b.vy = 0;
          b.sz = 0;
        }
      }
    }
    if (frames && step % every === 0) snap();
  }
  if (frames) snap();
  ev.steps = step;
  ev.cushioned = [...cushioned].sort((x, y) => x - y);
  return {
    ...ev,
    balls: start.map((b, i) => ({ id: b.id, x: round2(bodies[i].x), y: round2(bodies[i].y), on: bodies[i].on })),
    frames,
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/* ------------------------------------------------------------------ rules */

export interface PoolLast {
  seat: number;
  shot: Shot;
  start: Ball[];
  events: string[];
  foul: string | null;
  again: boolean;
  pocketed: number[];
}

export interface PoolState {
  seats: string[];
  teams: number[]; // seat → team (0/1); seats alternate teams
  balls: Ball[];
  turn: number;
  /** Group per team; null while the table is open. */
  groups: [Group | null, Group | null];
  ballInHand: boolean;
  /** Ball in hand is limited to behind the head string (the break). */
  kitchen: boolean;
  breakShot: boolean;
  winner: number | "draw" | null;
  /** How the match ended, for the results screen. */
  ending: string | null;
  shotNo: number;
  turnNo: number;
  last: PoolLast | null;
}

export function rack(seed: number): Ball[] {
  const rand = mulberry32(seed);
  const rowStep = R * 1.7320508075688772 + 0.05; // rows 2R·cos30° apart, plus a hair
  // Spots in a 15-ball triangle, apex toward the head of the table.
  const spots: Array<[number, number]> = [];
  for (let k = 0; k < 5; k++) for (let j = 0; j <= k; j++) spots.push([FOOT.x + k * rowStep, FOOT.y + (j - k / 2) * (2 * R + 0.05)]);
  // Apex = 1, centre of row 3 = 8, back corners one of each group, the rest shuffled.
  const ids = new Array<number>(15).fill(0);
  ids[0] = 1;
  ids[4] = 8;
  const solids = seededShuffle([2, 3, 4, 5, 6, 7], rand);
  const stripes = seededShuffle([9, 10, 11, 12, 13, 14, 15], rand);
  const flip = rand() < 0.5;
  ids[10] = flip ? solids.pop()! : stripes.pop()!;
  ids[14] = flip ? stripes.pop()! : solids.pop()!;
  const rest = seededShuffle([...solids, ...stripes], rand);
  for (let i = 0; i < 15; i++) if (!ids[i]) ids[i] = rest.pop()!;
  const balls: Ball[] = [{ id: 0, x: HEAD_X - 120, y: W / 2 + (rand() - 0.5) * 120, on: true }];
  spots.forEach(([x, y], i) => balls.push({ id: ids[i], x: round2(x), y: round2(y), on: true }));
  balls[0].x = round2(balls[0].x);
  balls[0].y = round2(balls[0].y);
  return balls.sort((a, b) => a.id - b.id);
}

export function newPool(seats: string[], seed: number): PoolState {
  return {
    seats,
    teams: seats.map((_, i) => i % 2),
    balls: rack(seed),
    turn: 0,
    groups: [null, null],
    ballInHand: true,
    kitchen: true,
    breakShot: true,
    winner: null,
    ending: null,
    shotNo: 0,
    turnNo: 0,
    last: null,
  };
}

export const teamOf = (s: PoolState, seat: number) => s.teams[seat];
export const ballsLeft = (s: PoolState, g: Group) => s.balls.filter((b) => b.on && groupOf(b.id) === g).length;
export const groupCleared = (s: PoolState, team: number) => {
  const g = s.groups[team];
  return g !== null && ballsLeft(s, g) === 0;
};

/** Which balls the shooter may hit first. */
export function legalTargets(s: PoolState, seat: number): number[] {
  const team = s.teams[seat];
  const g = s.groups[team];
  const on = s.balls.filter((b) => b.on && b.id !== 0);
  if (s.breakShot) return on.map((b) => b.id);
  if (g === null) return on.filter((b) => b.id !== 8).map((b) => b.id);
  if (ballsLeft(s, g) === 0) return [8];
  return on.filter((b) => groupOf(b.id) === g).map((b) => b.id);
}

/** Can the cue ball go here? */
export function placementOk(s: PoolState, x: number, y: number, kitchen = s.kitchen): boolean {
  if (!(x >= R && x <= L - R && y >= R && y <= W - R)) return false;
  if (kitchen && x > HEAD_X) return false;
  for (const b of s.balls) {
    if (!b.on || b.id === 0) continue;
    const dx = b.x - x, dy = b.y - y;
    if (dx * dx + dy * dy < 4 * R * R + 1) return false;
  }
  return true;
}

/** Nearest free spot for the 8 on the long string, from the foot spot toward the foot rail, then back. */
function respot(balls: Ball[], id: number) {
  const free = (x: number) => balls.every((b) => !b.on || b.id === id || (b.x - x) * (b.x - x) + (b.y - FOOT.y) * (b.y - FOOT.y) >= 4 * R * R + 1);
  let x = FOOT.x;
  while (x < L - R && !free(x)) x += 2;
  if (!free(x)) for (x = FOOT.x; x > HEAD_X && !free(x); x -= 2);
  const b = balls.find((v) => v.id === id)!;
  b.x = round2(x);
  b.y = FOOT.y;
  b.on = true;
}

export type PoolError = "game_over" | "not_your_turn" | "stale_turn" | "bad_shot" | "bad_placement";

export function cleanShot(shot: Shot): Shot | null {
  if (!shot || ![shot.dx, shot.dy, shot.power, shot.a, shot.b].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  if (shot.dx * shot.dx + shot.dy * shot.dy < 1e-6) return null;
  if (shot.a * shot.a + shot.b * shot.b > 0.2501) return null;
  if (shot.power < 0.02 || shot.power > 1) return null;
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  const out: Shot = { dx: r5(shot.dx), dy: r5(shot.dy), power: Math.round(shot.power * 1000) / 1000, a: Math.round(shot.a * 100) / 100, b: Math.round(shot.b * 100) / 100 };
  if (shot.cue) {
    if (![shot.cue.x, shot.cue.y].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
    out.cue = { x: Math.round(shot.cue.x * 10) / 10, y: Math.round(shot.cue.y * 10) / 10 };
  }
  return out;
}

export function applyShot(s: PoolState, seat: number, rawShot: Shot, turnNo: number): { ok: true; state: PoolState; sim: SimResult } | { ok: false; error: PoolError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (turnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  const shot = cleanShot(rawShot);
  if (!shot) return { ok: false, error: "bad_shot" };
  const balls = s.balls.map((b) => ({ ...b }));
  const cue = balls.find((b) => b.id === 0)!;
  if (s.ballInHand) {
    const at = shot.cue ?? (cue.on ? { x: cue.x, y: cue.y } : null);
    if (!at || !placementOk(s, at.x, at.y)) return { ok: false, error: "bad_placement" };
    cue.x = at.x;
    cue.y = at.y;
    cue.on = true;
  } else delete shot.cue;
  const start = balls.map((b) => ({ ...b }));
  const sim = simulate(start, shot);
  const next: PoolState = { ...s, balls: sim.balls, groups: [...s.groups] as PoolState["groups"], shotNo: s.shotNo + 1, turnNo: s.turnNo + 1, ballInHand: false, kitchen: false, breakShot: false };
  const team = s.teams[seat];
  const opp = 1 - team;
  const potted = sim.pocketed.map((p) => p.id);
  const objects = potted.filter((id) => id !== 0);
  const scratch = potted.includes(0);
  const eight = potted.includes(8);
  const events: string[] = [];
  let foul: string | null = null;
  const legal = legalTargets(s, seat);

  if (sim.firstHit === null) foul = "No ball hit";
  else if (!s.breakShot && !legal.includes(sim.firstHit)) foul = sim.firstHit === 8 ? "Hit the 8 first" : `Hit the wrong group first (${groupOf(sim.firstHit)})`;
  else if (!s.breakShot && objects.length === 0 && !sim.railAfterContact) foul = "No cushion after contact";
  if (scratch) foul = foul ? `${foul} · cue ball pocketed` : "Cue ball pocketed";

  let again = false;
  if (s.breakShot) {
    const legalBreak = objects.length > 0 || sim.cushioned.length >= 4;
    if (eight) {
      respot(next.balls, 8);
      events.push("8 re-spotted");
    }
    const kept = objects.filter((id) => id !== 8);
    if (kept.length) events.push(`${kept.length} on the break`);
    if (!foul && !legalBreak) events.push("Weak break: turn passes");
    again = !foul && kept.length > 0;
  } else {
    // Groups: the first pocketed solid/stripe of a clean shot on an open table.
    if (s.groups[team] === null && !foul) {
      const first = objects.find((id) => id !== 8);
      if (first !== undefined) {
        const g = groupOf(first) as Group;
        next.groups[team] = g;
        next.groups[opp] = g === "solids" ? "stripes" : "solids";
        events.push(`${g === "solids" ? "Solids" : "Stripes"} for this side`);
      }
    }
    if (eight) {
      const clearedBefore = groupCleared(s, team);
      if (!foul && clearedBefore) {
        next.winner = team;
        next.ending = "Pocketed the 8";
      } else {
        next.winner = opp;
        next.ending = foul ? `8 pocketed on a foul (${foul.toLowerCase()})` : "8 pocketed too early";
      }
    }
    const mine = next.groups[team];
    const own = objects.filter((id) => id !== 8 && mine !== null && groupOf(id) === mine);
    if (objects.length) events.push(`Pocketed ${objects.join(", ")}`);
    again = !foul && own.length > 0;
  }
  if (foul) events.push(`Foul: ${foul}`);
  if (scratch || foul) {
    const c = next.balls.find((b) => b.id === 0)!;
    if (scratch) {
      c.on = false;
      c.x = HEAD_X;
      c.y = W / 2;
    }
  }
  if (next.winner === null) {
    if (!again) next.turn = (seat + 1) % s.seats.length;
    if (foul) next.ballInHand = true;
    if (next.shotNo >= MAX_SHOTS) {
      const left = [0, 1].map((t) => (next.groups[t] ? ballsLeft(next, next.groups[t]!) : 7));
      next.winner = left[0] === left[1] ? "draw" : left[0] < left[1] ? 0 : 1;
      next.ending = "Shot limit reached";
    }
  }
  next.last = { seat, shot, start, events, foul, again, pocketed: potted };
  return { ok: true, state: next, sim };
}

/* ------------------------------------------------------- computer players */

export type Level = "easy" | "medium" | "hard";
const NOISE: Record<Level, number> = { easy: 0.03, medium: 0.011, hard: 0.0035 }; // radians, ~1.7°, 0.6°, 0.2°
const EVALS: Record<Level, number> = { easy: 2, medium: 5, hard: 9 };

interface Plan {
  dx: number;
  dy: number;
  power: number;
  cue: { x: number; y: number };
  target: number;
  ease: number;
}

function pathClear(balls: Ball[], ax: number, ay: number, bx: number, by: number, skip: number[]): boolean {
  const vx = bx - ax, vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return true;
  for (const o of balls) {
    if (!o.on || skip.includes(o.id)) continue;
    let t = ((o.x - ax) * vx + (o.y - ay) * vy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + vx * t - o.x, py = ay + vy * t - o.y;
    if (px * px + py * py < 4 * R * R) return false;
  }
  return true;
}

/** Straight-line pots available from a cue position: target, pocket, aim and how easy it looks. */
export function potPlans(s: PoolState, seat: number, cue: { x: number; y: number }): Plan[] {
  const out: Plan[] = [];
  const balls = s.balls;
  for (const id of legalTargets(s, seat)) {
    const t = balls.find((b) => b.id === id)!;
    for (const p of POCKETS) {
      const [nx, ny] = unit(p.aimX - t.x, p.aimY - t.y);
      const tp = Math.sqrt((p.aimX - t.x) ** 2 + (p.aimY - t.y) ** 2);
      // Side pockets only take balls coming in fairly square.
      if (!p.corner && Math.abs(ny) < 0.55) continue;
      const gx = t.x - nx * 2 * R, gy = t.y - ny * 2 * R;
      const cx = gx - cue.x, cy = gy - cue.y;
      const cd = Math.sqrt(cx * cx + cy * cy);
      if (cd < 1) continue;
      const dx = cx / cd, dy = cy / cd;
      const cos = dx * nx + dy * ny;
      if (cos < 0.3) continue;
      if (!pathClear(balls, cue.x, cue.y, gx, gy, [0, id])) continue;
      if (!pathClear(balls, t.x, t.y, p.aimX, p.aimY, [0, id])) continue;
      // Speed: object ball should reach the pocket with some pace to spare.
      const vObj = Math.sqrt(2 * MU_ROLL * G * (tp + 260)) * 1.35;
      const vHit = vObj / (0.5 * (1 + E_BALL) * cos);
      const v0 = Math.sqrt(vHit * vHit + 2 * 650 * cd);
      const power = clamp(Math.sqrt(Math.max(0, v0 - V_MIN) / (V_MAX - V_MIN)), 0.08, 0.95);
      out.push({ dx, dy, power, cue, target: id, ease: cos * cos * 3 - cd / 900 - tp / 1100 });
    }
  }
  return out.sort((a, b) => b.ease - a.ease);
}

function score(s: PoolState, seat: number, shot: Shot, level: Level): number {
  const r = applyShot(s, seat, shot, s.turnNo);
  if (!r.ok) return -1e6;
  const n = r.state;
  const team = s.teams[seat];
  if (n.winner === team) return 1e5;
  if (n.winner !== null) return -1e5;
  let v = 0;
  if (n.last?.foul) v -= 400;
  if (n.turn === seat) {
    v += 300;
    // Leave yourself something: count easy follow-up pots (medium/hard only).
    if (level !== "easy") {
      const cue = n.balls.find((b) => b.id === 0)!;
      if (cue.on) v += Math.min(4, potPlans(n, seat, cue).filter((p) => p.ease > 1).length) * 40;
    }
  } else if (level === "hard" && !n.last?.foul) {
    // Safety: leave the opponent as little as possible.
    const cue = n.balls.find((b) => b.id === 0)!;
    if (cue.on) v -= potPlans(n, n.turn, cue).filter((p) => p.ease > 0.8).length * 35;
  }
  const mine = n.groups[team];
  if (mine) v += (7 - ballsLeft(n, mine)) * 20 - (7 - ballsLeft(n, mine === "solids" ? "stripes" : "solids")) * 12;
  return v;
}

/** A computer shot. Same physics and rules as people; the bot just plans with them and then misses a little. */
export function botShot(s: PoolState, level: Level, rand: () => number = Math.random): Shot {
  const seat = s.turn;
  const cueBall = s.balls.find((b) => b.id === 0)!;
  let cue = { x: cueBall.x, y: cueBall.y };

  if (s.breakShot) {
    const apex = s.balls.find((b) => b.id === 1)!;
    cue = { x: HEAD_X - 60, y: W / 2 + (rand() - 0.5) * 200 };
    if (!placementOk(s, cue.x, cue.y)) cue = { x: HEAD_X - 60, y: W / 2 };
    const [dx, dy] = unit(apex.x - cue.x, apex.y - cue.y);
    return jitter({ dx, dy, power: level === "easy" ? 0.82 : 0.97, a: 0, b: level === "hard" ? -0.05 : 0, cue: s.ballInHand ? cue : undefined }, level, rand);
  }

  // Ball in hand: put the cue ball behind a straight-in pot.
  const spots: Array<{ x: number; y: number }> = [];
  if (s.ballInHand) {
    for (const id of legalTargets(s, seat)) {
      const t = s.balls.find((b) => b.id === id)!;
      for (const p of POCKETS) {
        const [nx, ny] = unit(p.aimX - t.x, p.aimY - t.y);
        for (const back of [260, 420]) {
          const x = t.x - nx * (2 * R + back), y = t.y - ny * (2 * R + back);
          if (placementOk(s, x, y)) spots.push({ x: round2(x), y: round2(y) });
        }
      }
    }
    if (!spots.length) {
      for (let i = 0; i < 40 && !spots.length; i++) {
        const x = R + rand() * (L - 2 * R), y = R + rand() * (W - 2 * R);
        if (placementOk(s, x, y)) spots.push({ x: round2(x), y: round2(y) });
      }
    }
  } else spots.push(cue);

  const plans: Plan[] = [];
  for (const c of spots.slice(0, 12)) plans.push(...potPlans(s, seat, c).slice(0, 3));
  plans.sort((a, b) => b.ease - a.ease);

  const candidates: Shot[] = [];
  for (const p of plans.slice(0, EVALS[level])) {
    const base = { dx: p.dx, dy: p.dy, a: 0, cue: s.ballInHand ? p.cue : undefined };
    candidates.push({ ...base, power: p.power, b: 0 });
    if (level !== "easy") candidates.push({ ...base, power: clamp(p.power * 1.2, 0.08, 1), b: 0.3 }, { ...base, power: clamp(p.power * 1.1, 0.08, 1), b: -0.3 });
  }
  // No pot on: play a safe, legal hit on the nearest own ball.
  const c0 = spots[0];
  const near = legalTargets(s, seat)
    .map((id) => s.balls.find((b) => b.id === id)!)
    .filter((b) => pathClear(s.balls, c0.x, c0.y, b.x, b.y, [0, b.id]))
    .sort((a, b) => (a.x - c0.x) ** 2 + (a.y - c0.y) ** 2 - ((b.x - c0.x) ** 2 + (b.y - c0.y) ** 2));
  for (const t of near.slice(0, 2)) {
    const [dx, dy] = unit(t.x - c0.x, t.y - c0.y);
    candidates.push({ dx, dy, power: 0.32, a: 0, b: 0, cue: s.ballInHand ? c0 : undefined });
    if (level === "hard") candidates.push({ dx, dy, power: 0.22, a: 0, b: -0.2, cue: s.ballInHand ? c0 : undefined });
  }
  if (!candidates.length) {
    // Snookered: hit toward the table centre and hope.
    const [dx, dy] = unit(L / 2 - c0.x, W / 2 - c0.y);
    candidates.push({ dx, dy, power: 0.5, a: 0, b: 0, cue: s.ballInHand ? c0 : undefined });
  }

  let best = candidates[0], bestV = -Infinity;
  for (const c of candidates) {
    const v = score(s, seat, c, level) + rand() * 5;
    if (v > bestV) {
      bestV = v;
      best = c;
    }
  }
  return jitter(best, level, rand);
}

function jitter(shot: Shot, level: Level, rand: () => number): Shot {
  const t = (rand() * 2 - 1) * NOISE[level];
  // Small-angle rotation (bots only; the simulation itself never uses trig).
  const [dx, dy] = unit(shot.dx - t * shot.dy, shot.dy + t * shot.dx);
  const pw = clamp(shot.power * (1 + (rand() * 2 - 1) * NOISE[level] * 2), 0.05, 1);
  return { ...shot, dx, dy, power: pw };
}

/* --------------------------------------------------------------- practice */

/** Solo practice: clear all 15 balls, the 8 last. Fewest shots wins. */
export interface Practice {
  balls: Ball[];
  shots: number;
  penalties: number;
  ballInHand: boolean;
  kitchen: boolean;
  done: boolean;
  last: { start: Ball[]; shot: Shot; events: string[] } | null;
}

export function newPractice(seed: number): Practice {
  return { balls: rack(seed), shots: 0, penalties: 0, ballInHand: true, kitchen: true, done: false, last: null };
}

export function practiceShot(p: Practice, rawShot: Shot): { ok: true; state: Practice; sim: SimResult } | { ok: false } {
  const shot = cleanShot(rawShot);
  if (!shot || p.done) return { ok: false };
  const balls = p.balls.map((b) => ({ ...b }));
  const cue = balls[0];
  if (p.ballInHand) {
    const fake: PoolState = { ...newPool(["x"], 1), balls };
    const at = shot.cue ?? { x: cue.x, y: cue.y };
    if (!placementOk(fake, at.x, at.y, p.kitchen)) return { ok: false };
    cue.x = at.x;
    cue.y = at.y;
    cue.on = true;
  }
  const start = balls.map((b) => ({ ...b }));
  const sim = simulate(start, shot);
  const next: Practice = { ...p, balls: sim.balls, shots: p.shots + 1, ballInHand: false, kitchen: false };
  const events: string[] = [];
  const potted = sim.pocketed.map((x) => x.id);
  const others = next.balls.filter((b) => b.on && b.id !== 0 && b.id !== 8).length;
  if (potted.includes(8) && (others > 0 || potted.includes(0))) {
    respot(next.balls, 8);
    next.penalties++;
    events.push("8 too early: re-spotted, +1 penalty");
  }
  if (potted.includes(0)) {
    next.penalties++;
    next.ballInHand = true;
    const c = next.balls[0];
    c.on = false;
    events.push("Scratch: +1 penalty, ball in hand");
  } else if (sim.firstHit === null) {
    next.penalties++;
    events.push("Missed everything: +1 penalty");
  }
  const obj = potted.filter((id) => id !== 0);
  if (obj.length) events.unshift(`Pocketed ${obj.join(", ")}`);
  next.done = next.balls.every((b) => b.id === 0 || !b.on);
  next.last = { start, shot, events };
  return { ok: true, state: next, sim };
}

/** First object a ray from the cue ball would touch: for the aiming guide. Shows only the first contact, like a real guide line. */
export function aimRay(balls: Ball[], from: { x: number; y: number }, dx: number, dy: number): { x: number; y: number; ball: number | null; nx: number; ny: number } {
  const [ux, uy] = unit(dx, dy);
  let tBest = Infinity, hit: number | null = null;
  for (const b of balls) {
    if (!b.on || b.id === 0) continue;
    const ox = b.x - from.x, oy = b.y - from.y;
    const proj = ox * ux + oy * uy;
    if (proj <= 0) continue;
    const perp2 = ox * ox + oy * oy - proj * proj;
    const rr = 4 * R * R;
    if (perp2 > rr) continue;
    const t = proj - Math.sqrt(rr - perp2);
    if (t < tBest) {
      tBest = t;
      hit = b.id;
    }
  }
  // Cushion (simple box) if nothing is hit first.
  const tx = ux > 0 ? (L - R - from.x) / ux : ux < 0 ? (R - from.x) / ux : Infinity;
  const ty = uy > 0 ? (W - R - from.y) / uy : uy < 0 ? (R - from.y) / uy : Infinity;
  const tWall = Math.min(tx, ty);
  if (tWall < tBest) return { x: from.x + ux * tWall, y: from.y + uy * tWall, ball: null, nx: 0, ny: 0 };
  const gx = from.x + ux * tBest, gy = from.y + uy * tBest;
  const b = balls.find((v) => v.id === hit)!;
  const [nx, ny] = unit(b.x - gx, b.y - gy);
  return { x: gx, y: gy, ball: hit, nx, ny };
}

export { mulberry32 };
