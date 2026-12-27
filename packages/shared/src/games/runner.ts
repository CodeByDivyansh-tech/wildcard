import { mulberry32, seededShuffle } from "./rng";

/**
 * Terrace Dash: an endless runner across three lanes of rooftops.
 *
 * Fully deterministic: 60 fixed steps a second, obstacles made from a seed as
 * you go. A run is just (seed, list of inputs with the step they happened on),
 * so the server can replay it and get exactly the same score. No trig, only
 * + - * /, so every browser and the server agree.
 */
export const TPS = 60;
export const LANES = 3;
export const MAX_TICKS = TPS * 180; // a run stops at 3 minutes
const JUMP_TICKS = 38;
const SLIDE_TICKS = 40;
const ROW_GAP_MIN = 11;
const ROW_GAP_MAX = 19;

export type Cell = "none" | "low" | "high" | "block";
export type Action = "L" | "R" | "J" | "S";
export interface Row {
  z: number;
  cells: Cell[]; // per lane
}
export interface Coin {
  z: number;
  lane: number;
  taken: boolean;
}
export interface RunInput {
  t: number; // tick the action happened on
  a: Action;
}

export interface RunState {
  tick: number;
  lane: number;
  /** Lane we're sliding towards, for drawing; position used for collisions is `lane`. */
  fromLane: number;
  laneT: number; // ticks since the last lane change
  jump: number; // ticks left in the air
  slide: number; // ticks left sliding
  dist: number; // metres run
  speed: number; // metres per second
  coins: number;
  rows: Row[];
  coinList: Coin[];
  nextZ: number;
  crashed: boolean;
  crashCell: Cell | null;
  rand: () => number;
}

export function createRun(seed: number): RunState {
  const s: RunState = {
    tick: 0,
    lane: 1,
    fromLane: 1,
    laneT: 99,
    jump: 0,
    slide: 0,
    dist: 0,
    speed: 11,
    coins: 0,
    rows: [],
    coinList: [],
    nextZ: 30,
    crashed: false,
    crashCell: null,
    rand: mulberry32(seed),
  };
  generate(s);
  return s;
}

/** Keep about 120 m of rooftop ahead. Rows only depend on the seed and how far you've run. */
function generate(s: RunState) {
  while (s.nextZ < s.dist + 140) {
    const r = s.rand;
    const hard = Math.min(1, s.nextZ / 1600); // more obstacles further in
    const cells: Cell[] = ["none", "none", "none"];
    const count = r() < 0.35 + hard * 0.4 ? 2 : 1;
    const pick = seededShuffle([0, 1, 2], r).slice(0, count);
    for (const lane of pick) {
      const k = r();
      cells[lane] = k < 0.4 ? "low" : k < 0.72 ? "high" : "block";
    }
    // Never three solid walls in a row: there's always a way through.
    if (cells.every((c) => c === "block")) (cells as Cell[])[Math.floor(r() * 3)] = "low";
    s.rows.push({ z: s.nextZ, cells });
    // Coins in a free lane, in a little run of 3–5
    const free = [0, 1, 2].filter((l) => cells[l] === "none");
    if (free.length && r() < 0.75) {
      const lane = free[Math.floor(r() * free.length)];
      const n = 3 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) s.coinList.push({ z: s.nextZ + 2 + i * 1.6, lane, taken: false });
    }
    s.nextZ += ROW_GAP_MIN + r() * (ROW_GAP_MAX - ROW_GAP_MIN) * (1 - hard * 0.35);
  }
  // Forget what's far behind
  while (s.rows.length && s.rows[0].z < s.dist - 20) s.rows.shift();
  while (s.coinList.length && s.coinList[0].z < s.dist - 20) s.coinList.shift();
}

export function act(s: RunState, a: Action) {
  if (s.crashed) return;
  if (a === "L" && s.lane > 0) {
    s.fromLane = s.lane;
    s.lane -= 1;
    s.laneT = 0;
  } else if (a === "R" && s.lane < LANES - 1) {
    s.fromLane = s.lane;
    s.lane += 1;
    s.laneT = 0;
  } else if (a === "J" && s.jump === 0) {
    s.jump = JUMP_TICKS;
    s.slide = 0;
  } else if (a === "S" && s.slide === 0) {
    s.slide = SLIDE_TICKS;
    s.jump = 0;
  }
}

/** One fixed step. */
export function step(s: RunState) {
  if (s.crashed || s.tick >= MAX_TICKS) return;
  s.tick += 1;
  s.laneT += 1;
  if (s.jump > 0) s.jump -= 1;
  if (s.slide > 0) s.slide -= 1;
  const before = s.dist;
  s.speed = Math.min(27, 11 + s.dist * 0.0075);
  s.dist += s.speed / TPS;
  for (const row of s.rows) {
    if (row.z > before && row.z <= s.dist) {
      const c = row.cells[s.lane];
      const hit = c === "block" || (c === "low" && s.jump === 0) || (c === "high" && s.slide === 0);
      if (hit) {
        s.crashed = true;
        s.crashCell = c;
        s.dist = row.z - 0.3;
        return;
      }
    }
  }
  for (const coin of s.coinList) {
    if (!coin.taken && coin.lane === s.lane && coin.z > before && coin.z <= s.dist && s.slide === 0) {
      coin.taken = true;
      s.coins += 1;
    }
  }
  generate(s);
}

export const runScore = (s: { dist: number; coins: number }) => Math.floor(s.dist) + s.coins * 10;

/** Replay a run from its inputs. Inputs must be in order and inside the run. */
export function simulateRun(seed: number, inputs: RunInput[], maxTicks = MAX_TICKS): { ok: boolean; score: number; dist: number; coins: number; ticks: number; crashed: boolean } {
  const s = createRun(seed);
  let i = 0;
  let last = -1;
  for (const inp of inputs) {
    if (!Number.isInteger(inp.t) || inp.t < last || inp.t > maxTicks || !["L", "R", "J", "S"].includes(inp.a)) return { ok: false, score: 0, dist: 0, coins: 0, ticks: 0, crashed: true };
    last = inp.t;
  }
  while (!s.crashed && s.tick < maxTicks) {
    while (i < inputs.length && inputs[i].t === s.tick) act(s, inputs[i++].a);
    step(s);
  }
  return { ok: true, score: runScore(s), dist: Math.floor(s.dist), coins: s.coins, ticks: s.tick, crashed: s.crashed };
}

/**
 * A computer runner: looks at the next row and dodges, with reaction time and
 * mistakes depending on level. Plays through the same rules, so its score is real.
 */
export function botRun(seed: number, level: "easy" | "medium" | "hard", maxTicks = MAX_TICKS, rand = Math.random): { inputs: RunInput[]; score: number; ticks: number } {
  const s = createRun(seed);
  const inputs: RunInput[] = [];
  const look = { easy: 9, medium: 13, hard: 18 }[level];
  const slip = { easy: 0.012, medium: 0.004, hard: 0.0008 }[level];
  let planned = -1;
  let laneDone = -1;
  while (!s.crashed && s.tick < maxTicks) {
    const next = s.rows.find((r) => r.z > s.dist);
    if (next) {
      const dz = next.z - s.dist;
      const here = next.cells[s.lane];
      // Change lane early if the lane ahead is walled off
      if (here === "block" && dz < look && laneDone !== next.z && s.laneT > 6) {
        laneDone = next.z;
        if (rand() > slip * 40) {
          const opts = [s.lane - 1, s.lane + 1].filter((l) => l >= 0 && l < 3 && next.cells[l] !== "block");
          const pick = opts.find((l) => next.cells[l] === "none") ?? opts[0];
          if (pick !== undefined) {
            const a: Action = pick < s.lane ? "L" : "R";
            inputs.push({ t: s.tick, a });
            act(s, a);
          }
        }
      }
      // Jump or slide just before a low or high obstacle
      const cell = next.cells[s.lane];
      const window = (s.speed * JUMP_TICKS) / TPS;
      if ((cell === "low" || cell === "high") && dz < window * 0.7 && planned !== next.z) {
        planned = next.z;
        if (rand() > slip * 40) {
          const a: Action = cell === "low" ? "J" : "S";
          inputs.push({ t: s.tick, a });
          act(s, a);
        }
      }
    }
    step(s);
  }
  return { inputs, score: runScore(s), ticks: s.tick };
}
