/**
 * Carrom: board, physics and rules. Pure and deterministic: the server runs a
 * shot and decides the result; every phone runs the SAME simulation from the
 * same start positions and shot to animate it, then snaps to the server's
 * final state. Units are millimetres of a real board (740 mm playing area).
 *
 * Rules used (ICF-style, simplified where noted):
 * - 2 players: seat 0 plays white, seat 1 black. 4 players: partners sit
 *   opposite (sides 0+2 white, 1+3 black).
 * - Pocketing one of your own coins (or the queen, cleanly) earns another shot.
 * - Pocketing the striker is a foul: one of your pocketed coins goes back to the
 *   centre and the turn passes.
 * - The queen must be "covered": pocket one of your own coins in the same shot
 *   or your very next shot, or the queen goes back to the centre.
 * - First side to pocket all nine of its coins wins (+3 if it holds the queen).
 *   Simplification: there is a shot limit; if it's reached, most coins wins.
 */

export const SIZE = 740;
export const C = SIZE / 2;
export const POCKET_R = 22.5;
export const COIN_R = 15.9;
export const STRIKER_R = 20.6;
export const POCKETS: Array<[number, number]> = [
  [POCKET_R, POCKET_R],
  [SIZE - POCKET_R, POCKET_R],
  [POCKET_R, SIZE - POCKET_R],
  [SIZE - POCKET_R, SIZE - POCKET_R],
];
const BASE_D = 118; // baseline distance from the edge
const BASE_HALF = 235; // half the baseline's length
const COIN_M = 5.5;
const STRIKER_M = 15;
const FRICTION = 320; // mm/s² rolling friction
const DAMP = 0.35; // extra speed-proportional drag, 1/s
const E_DISC = 0.9;
const E_WALL = 0.72;
const MAX_SPEED = 3000; // mm/s at full power
export const DT = 1 / 120;
const MAX_STEPS = 120 * 14;
export const MAX_SHOTS = 90;

export type Kind = "w" | "b" | "q" | "s";
export interface Disc {
  id: number; // 0 = striker, 1 = queen, 2–10 white, 11–19 black
  kind: Kind;
  x: number;
  y: number;
  on: boolean; // still on the board
}

export interface Shot {
  /** Striker position along the baseline, -1 (left) .. 1 (right), seen from the shooter. */
  pos: number;
  /** Aim in radians from straight ahead; negative = left. Must point forward (|angle| < 1.5). */
  angle: number;
  /** 0.05 .. 1 */
  power: number;
}

export interface CarromState {
  seats: string[]; // player id per seat, in turn order
  sides: number[]; // board side per seat: 0 bottom, 1 left, 2 top, 3 right
  teams: number[]; // 0 white, 1 black, per seat
  discs: Disc[]; // striker is discs[0], kept off-board between shots
  turn: number;
  turnNo: number;
  shotNo: number;
  queen: { owner: number | null; pending: number | null };
  last: null | { seat: number; shot: Shot; start: Array<[number, number, number]>; events: string[]; foul: boolean; again: boolean };
  winner: number | "draw" | null; // team
  coverDue: boolean; // the shooter must cover the queen with this shot
}

/* ---------------------------------------------------------------- */
/* Geometry                                                          */
/* ---------------------------------------------------------------- */

/** Rotate a point about the centre by side * 90° (clockwise on screen). */
function rot(x: number, y: number, side: number): [number, number] {
  let dx = x - C, dy = y - C;
  for (let i = 0; i < ((side % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx];
  return [C + dx, C + dy];
}

/** Where the striker sits, and which way is "forward", for a side and baseline position. */
export function strikerSpot(side: number, pos: number): { x: number; y: number; fx: number; fy: number } {
  const p = Math.max(-1, Math.min(1, pos));
  const [x, y] = rot(C + p * BASE_HALF, SIZE - BASE_D, side);
  const [fx0, fy0] = rot(C, C - 1, side);
  return { x, y, fx: fx0 - C, fy: fy0 - C };
}

export function newCarrom(seats: string[]): CarromState {
  const four = seats.length === 4;
  const sides = four ? [0, 1, 2, 3] : [0, 2];
  const teams = four ? [0, 1, 0, 1] : [0, 1];
  const discs: Disc[] = [{ id: 0, kind: "s", x: C, y: SIZE - BASE_D, on: false }, { id: 1, kind: "q", x: C, y: C, on: true }];
  const d = COIN_R * 2 + 0.6;
  const spots: Array<[number, number]> = [];
  for (let k = 0; k < 6; k++) spots.push([C + d * Math.cos((k * Math.PI) / 3), C + d * Math.sin((k * Math.PI) / 3)]);
  for (let k = 0; k < 6; k++) spots.push([C + 2 * d * Math.cos((k * Math.PI) / 3), C + 2 * d * Math.sin((k * Math.PI) / 3)]);
  for (let k = 0; k < 6; k++) spots.push([C + Math.sqrt(3) * d * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), C + Math.sqrt(3) * d * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)]);
  // Inner ring alternates; outer rings alternate so each colour gets 9.
  const kinds: Kind[] = ["w", "b", "w", "b", "w", "b", "b", "w", "b", "w", "b", "w", "w", "b", "w", "b", "w", "b"];
  let w = 2, b = 11;
  spots.forEach(([x, y], i) => discs.push({ id: kinds[i] === "w" ? w++ : b++, kind: kinds[i], x, y, on: true }));
  discs.sort((a, b2) => a.id - b2.id);
  return { seats, sides, teams, discs, turn: 0, turnNo: 0, shotNo: 0, queen: { owner: null, pending: null }, last: null, winner: null, coverDue: false };
}

export const teamKind = (team: number): Kind => (team === 0 ? "w" : "b");
export const coinsLeft = (s: CarromState, team: number) => s.discs.filter((d) => d.kind === teamKind(team) && d.on).length;

/** Is the striker free to be placed here (not on top of a coin)? */
export function placementOk(s: CarromState, side: number, pos: number): boolean {
  const { x, y } = strikerSpot(side, pos);
  return s.discs.every((d) => d.kind === "s" || !d.on || (d.x - x) ** 2 + (d.y - y) ** 2 > (COIN_R + STRIKER_R) ** 2);
}

/* ---------------------------------------------------------------- */
/* Physics                                                           */
/* ---------------------------------------------------------------- */

interface Body {
  i: number; // index into discs
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  m: number;
  on: boolean;
}

export interface SimResult {
  discs: Disc[];
  pocketed: Array<{ id: number; pocket: number; step: number }>;
  frames?: Float32Array[]; // positions every `every` steps, [x0,y0,x1,y1,...], NaN when off
  steps: number;
}

/**
 * Run one shot to rest. Pure and deterministic: same inputs, same output, on
 * the server and on every phone.
 */
export function simulate(discs: Disc[], side: number, shot: Shot, every = 0): SimResult {
  const spot = strikerSpot(side, shot.pos);
  const ang = Math.max(-1.5, Math.min(1.5, shot.angle));
  const power = Math.max(0.05, Math.min(1, shot.power));
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // Rotate "forward" by the aim angle (positive = right of the shooter).
  const dirX = spot.fx * ca - spot.fy * sa;
  const dirY = spot.fx * sa + spot.fy * ca;
  const bodies: Body[] = discs.map((d, i) =>
    d.kind === "s"
      ? { i, x: spot.x, y: spot.y, vx: dirX * MAX_SPEED * power, vy: dirY * MAX_SPEED * power, r: STRIKER_R, m: STRIKER_M, on: true }
      : { i, x: d.x, y: d.y, vx: 0, vy: 0, r: COIN_R, m: COIN_M, on: d.on },
  );
  const pocketed: SimResult["pocketed"] = [];
  const frames: Float32Array[] = [];
  const snap = () => {
    const f = new Float32Array(bodies.length * 2);
    bodies.forEach((b, k) => {
      f[k * 2] = b.on ? b.x : NaN;
      f[k * 2 + 1] = b.on ? b.y : NaN;
    });
    frames.push(f);
  };
  if (every) snap();
  let step = 0;
  for (; step < MAX_STEPS; step++) {
    let moving = false;
    for (const b of bodies) {
      if (!b.on) continue;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp === 0) continue;
      const dec = FRICTION * DT + sp * DAMP * DT;
      const ns = sp > dec ? sp - dec : 0;
      b.vx = (b.vx / sp) * ns;
      b.vy = (b.vy / sp) * ns;
      if (ns > 0) {
        moving = true;
        b.x += b.vx * DT;
        b.y += b.vy * DT;
      }
    }
    // Pockets
    for (const b of bodies) {
      if (!b.on) continue;
      for (let p = 0; p < 4; p++) {
        const [px, py] = POCKETS[p];
        if ((b.x - px) ** 2 + (b.y - py) ** 2 < POCKET_R ** 2) {
          b.on = false;
          b.vx = b.vy = 0;
          pocketed.push({ id: discs[b.i].id, pocket: p, step });
          break;
        }
      }
    }
    // Disc–disc collisions
    for (let a = 0; a < bodies.length; a++) {
      const A = bodies[a];
      if (!A.on) continue;
      for (let c = a + 1; c < bodies.length; c++) {
        const B = bodies[c];
        if (!B.on) continue;
        const dx = B.x - A.x, dy = B.y - A.y;
        const min = A.r + B.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        // Separate
        const overlap = min - d;
        const tot = A.m + B.m;
        A.x -= nx * overlap * (B.m / tot);
        A.y -= ny * overlap * (B.m / tot);
        B.x += nx * overlap * (A.m / tot);
        B.y += ny * overlap * (A.m / tot);
        // Impulse
        const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
        if (rel > 0) continue;
        const j = (-(1 + E_DISC) * rel) / (1 / A.m + 1 / B.m);
        A.vx -= (j / A.m) * nx;
        A.vy -= (j / A.m) * ny;
        B.vx += (j / B.m) * nx;
        B.vy += (j / B.m) * ny;
        moving = true;
      }
    }
    // Cushions
    for (const b of bodies) {
      if (!b.on) continue;
      if (b.x < b.r) {
        b.x = b.r;
        b.vx = Math.abs(b.vx) * E_WALL;
      } else if (b.x > SIZE - b.r) {
        b.x = SIZE - b.r;
        b.vx = -Math.abs(b.vx) * E_WALL;
      }
      if (b.y < b.r) {
        b.y = b.r;
        b.vy = Math.abs(b.vy) * E_WALL;
      } else if (b.y > SIZE - b.r) {
        b.y = SIZE - b.r;
        b.vy = -Math.abs(b.vy) * E_WALL;
      }
    }
    if (every && step % every === 0) snap();
    if (!moving) break;
  }
  if (every) snap();
  const out = discs.map((d, k) => ({ ...d, x: bodies[k].x, y: bodies[k].y, on: bodies[k].on }));
  return { discs: out, pocketed, frames: every ? frames : undefined, steps: step };
}

/** Put a returned coin as close to the centre as possible without overlapping anything. */
function freeSpot(discs: Disc[], r: number): [number, number] {
  for (let ring = 0; ring < 40; ring++) {
    const n = Math.max(1, ring * 6);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = C + Math.cos(a) * ring * (COIN_R + 1);
      const y = C + Math.sin(a) * ring * (COIN_R + 1);
      if (discs.every((d) => !d.on || d.kind === "s" || (d.x - x) ** 2 + (d.y - y) ** 2 > (r + COIN_R + 0.5) ** 2)) return [x, y];
    }
  }
  return [C, C];
}

export type CarromError = "game_over" | "not_your_turn" | "stale_turn" | "bad_shot" | "striker_blocked";

/** Take a shot: validate, simulate, apply the rules. */
export function applyShot(s: CarromState, seat: number, shot: Shot, turnNo: number): { ok: true; state: CarromState } | { ok: false; error: CarromError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (![shot.pos, shot.angle, shot.power].every(Number.isFinite) || Math.abs(shot.pos) > 1 || Math.abs(shot.angle) > 1.5 || shot.power < 0.05 || shot.power > 1)
    return { ok: false, error: "bad_shot" };
  const side = s.sides[seat];
  if (!placementOk(s, side, shot.pos)) return { ok: false, error: "striker_blocked" };

  const start: Array<[number, number, number]> = s.discs.map((d) => [Math.round(d.x * 100) / 100, Math.round(d.y * 100) / 100, d.on ? 1 : 0]);
  // Use the rounded start, so phones replaying from `start` get exactly the same result.
  const startDiscs: Disc[] = s.discs.map((d, i) => ({ ...d, x: start[i][0], y: start[i][1], on: start[i][2] === 1 }));
  const sim = simulate(startDiscs, side, shot);
  const discs = sim.discs.map((d) => ({ ...d }));
  const team = s.teams[seat];
  const own = teamKind(team);
  const ids = new Set(sim.pocketed.map((p) => p.id));
  const byKind = (k: Kind) => sim.pocketed.filter((p) => discs[p.id].kind === k).length;
  const ownIn = byKind(own);
  const oppIn = byKind(own === "w" ? "b" : "w");
  const queenIn = ids.has(1);
  const strikerIn = ids.has(0);
  const events: string[] = [];
  const queen = { ...s.queen };
  let foul = false;
  let again = false;

  // The striker always comes back off the board.
  discs[0] = { ...discs[0], on: false, x: C, y: SIZE - BASE_D };

  if (strikerIn) {
    foul = true;
    events.push("striker pocketed: foul");
    // Return one of the shooter's pocketed coins (not one pocketed this shot) to the centre.
    const back = discs.find((d) => d.kind === own && !d.on && !ids.has(d.id)) ?? discs.find((d) => d.kind === own && !d.on);
    if (back) {
      const [x, y] = freeSpot(discs, COIN_R);
      Object.assign(back, { on: true, x, y });
      events.push("a coin returns to the centre");
    }
    if (queenIn) {
      const [x, y] = freeSpot(discs, COIN_R);
      Object.assign(discs[1], { on: true, x, y });
      events.push("the queen returns");
    }
    if (queen.pending === team) {
      queen.pending = null;
      const q = discs[1];
      if (!q.on) {
        const [x, y] = freeSpot(discs, COIN_R);
        Object.assign(q, { on: true, x, y });
      }
    }
  } else {
    if (ownIn) events.push(`${ownIn} coin${ownIn > 1 ? "s" : ""} pocketed`);
    if (oppIn) events.push(`${oppIn} opponent coin${oppIn > 1 ? "s" : ""} pocketed`);
    if (queenIn) {
      if (ownIn) {
        queen.owner = team;
        events.push("queen pocketed and covered!");
      } else {
        queen.pending = team;
        events.push("queen pocketed: cover it next shot");
      }
    } else if (queen.pending === team) {
      if (ownIn) {
        queen.owner = team;
        queen.pending = null;
        events.push("queen covered!");
      } else {
        queen.pending = null;
        const [x, y] = freeSpot(discs, COIN_R);
        Object.assign(discs[1], { on: true, x, y });
        events.push("queen not covered: it returns to the centre");
      }
    }
    again = ownIn > 0 || queenIn;
  }

  const n: CarromState = {
    ...s,
    discs,
    queen,
    turnNo: s.turnNo + 1,
    shotNo: s.shotNo + 1,
    last: { seat, shot, start, events, foul, again },
    coverDue: queen.pending === team && again,
  };
  if (!again) n.turn = (seat + 1) % s.seats.length;

  // Win: a side has pocketed all nine of its coins.
  for (const t of [team, 1 - team]) {
    if (coinsLeft(n, t) === 0) {
      n.winner = t;
      return { ok: true, state: n };
    }
  }
  if (n.shotNo >= MAX_SHOTS) {
    const a = 9 - coinsLeft(n, 0) + (queen.owner === 0 ? 1 : 0);
    const b = 9 - coinsLeft(n, 1) + (queen.owner === 1 ? 1 : 0);
    n.winner = a === b ? "draw" : a > b ? 0 : 1;
  }
  return { ok: true, state: n };
}

/** The discs as they stood before the last shot, for replaying it (server and phones use the same numbers). */
export function discsFromStart(start: Array<[number, number, number]>): Disc[] {
  return start.map(([x, y, on], id) => ({ id, kind: id === 0 ? "s" : id === 1 ? "q" : id <= 10 ? "w" : "b", x, y, on: on === 1 }));
}

/** Board points for the winning side: opponent coins left, +3 for the queen. */
export function boardPoints(s: CarromState): number {
  if (s.winner === null || s.winner === "draw") return 0;
  return coinsLeft(s, 1 - s.winner) + (s.queen.owner === s.winner ? 3 : 0);
}

/* ---------------------------------------------------------------- */
/* Computer player                                                   */
/* ---------------------------------------------------------------- */

const NOISE = { easy: 0.07, medium: 0.035, hard: 0.012 } as const;

/**
 * Pick a shot: for each of our coins (or the queen) and each pocket, find the
 * contact point that sends the coin into the pocket, then the baseline spot
 * with the clearest, straightest line to it. Adds aiming error by level.
 */
export function botShot(s: CarromState, level: keyof typeof NOISE, rand = Math.random): Shot {
  const seat = s.turn;
  const side = s.sides[seat];
  const own = teamKind(s.teams[seat]);
  const targets = s.discs.filter((d) => d.on && (d.kind === own || (d.kind === "q" && coinsLeft(s, s.teams[seat]) <= 7)));
  let best: { shot: Shot; score: number } | null = null;
  for (const t of targets)
    for (const [px, py] of POCKETS) {
      const dx = px - t.x, dy = py - t.y;
      const dl = Math.hypot(dx, dy);
      const ux = dx / dl, uy = dy / dl;
      const cx = t.x - ux * (COIN_R + STRIKER_R), cy = t.y - uy * (COIN_R + STRIKER_R);
      for (let k = -10; k <= 10; k++) {
        const pos = k / 10;
        if (!placementOk(s, side, pos)) continue;
        const sp = strikerSpot(side, pos);
        const ax = cx - sp.x, ay = cy - sp.y;
        const al = Math.hypot(ax, ay);
        // Angle between forward and the aim line.
        const fwdDot = (ax * sp.fx + ay * sp.fy) / al;
        if (fwdDot < 0.15) continue;
        const cross = sp.fx * ay - sp.fy * ax;
        const angle = Math.atan2(cross, ax * sp.fx + ay * sp.fy);
        if (Math.abs(angle) > 1.45) continue;
        const cut = (ax * ux + ay * uy) / al; // 1 = straight shot
        if (cut < 0.35) continue;
        // Anything in the way of the striker?
        let blocked = 0;
        for (const o of s.discs) {
          if (!o.on || o === t || o.kind === "s") continue;
          const tt = ((o.x - sp.x) * ax + (o.y - sp.y) * ay) / (al * al);
          if (tt <= 0 || tt >= 1) continue;
          const qx = sp.x + ax * tt, qy = sp.y + ay * tt;
          if ((o.x - qx) ** 2 + (o.y - qy) ** 2 < (COIN_R + STRIKER_R) ** 2) blocked++;
        }
        const score = cut * 2 - blocked * 3 - dl / 900 - al / 1500;
        const power = Math.min(1, 0.32 + (al + dl * 1.6) / 1700);
        if (!best || score > best.score) best = { shot: { pos, angle, power }, score };
      }
    }
  const n = NOISE[level];
  const jitter = () => (rand() - 0.5) * 2 * n;
  if (!best) {
    // Nothing clean: break the cluster from the middle.
    const pos = [0, 0.3, -0.3, 0.6, -0.6].find((p) => placementOk(s, side, p)) ?? 0;
    return { pos, angle: jitter(), power: 0.75 };
  }
  return { pos: best.shot.pos, angle: Math.max(-1.49, Math.min(1.49, best.shot.angle + jitter())), power: Math.max(0.1, Math.min(1, best.shot.power * (1 + jitter()))) };
}
