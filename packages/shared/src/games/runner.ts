import { mulberry32, seededShuffle } from "./rng";

/**
 * Terrace Dash: a run across the rooftops, three lanes wide.
 *
 * Fully deterministic: 60 fixed steps a second, and roofs made from a seed as
 * you go. A run is just (seed, list of moves with the step they happened on),
 * so the server can replay it and get exactly the same score. No trig, only
 * + - * /, so every browser and the server agree.
 */
export const TPS = 60;
export const LANES = 3;
export const MAX_TICKS = TPS * 180; // a run stops at 3 minutes
/** Goes up when the same moves would give a different run. */
export const RULES = 2;

/** Jump: 0.64 s in the air, 1.5 m high. */
const GRAVITY = 29.3;
const JUMP_V = 9.4;
const SLIDE_TICKS = 40;
/** A move made this many steps too early waits for its moment, so no swipe feels ignored. */
const EARLY = 8;
/** Running up a ramp or a kerb is fine; anything taller is a wall. */
const STEP_UP = 0.6;
export const DECK_H = 2;
export const RAMP = 5;
const STUMBLE_TICKS = 170;
export const POWER_TICKS = { kite: 200, magnet: 420, double: 480 } as const;
const KITE_Y = 3.4;
export const MAX_FLOW = 5;
/** Clean moves for each step of the multiplier. */
export const FLOW_STEP = 6;

export type Cell = "none" | "low" | "high" | "block";
export type Action = "L" | "R" | "J" | "S";
export type Power = "kite" | "magnet" | "umbrella" | "double";
export const THEMES = ["tiles", "tin", "garden", "works"] as const;
export type Theme = (typeof THEMES)[number];

/** Things across the lanes at one distance: yellow to jump, purple to slide under, red to go round. */
export interface Row {
  z: number;
  cells: Cell[]; // per lane
  /** Which of several looks each thing has. Drawing only. */
  look: number;
  /** Every lane has something: changing lanes is not enough. */
  full: boolean;
}
/** A raised roof in one lane. With a ramp you run up it; without one its front is a wall. */
export interface Deck {
  z0: number;
  z1: number;
  lane: number;
  ramp: boolean;
}
/** Nothing underfoot between two buildings. */
export interface Gap {
  z: number;
  len: number;
}
/** One building's roof. */
export interface Roof {
  z0: number;
  z1: number;
  theme: Theme;
  n: number;
}
export interface Coin {
  z: number;
  lane: number;
  y: number;
  taken: boolean;
}
export interface Pickup extends Coin {
  kind: Power;
}
export interface RunInput {
  t: number; // tick the action happened on
  a: Action;
}
/** Things that just happened, for sounds and sparks. Emptied by whoever shows them. */
export type RunEvent = "jump" | "land" | "slide" | "lane" | "coin" | "close" | "clean" | "stumble" | "saved" | "power" | "gap" | "flow" | "kiteEnd";

export interface RunState {
  tick: number;
  lane: number;
  /** The lane we came from, for drawing; `lane` counts for collisions. */
  fromLane: number;
  laneT: number; // ticks since the last lane change
  /** Height of the feet above the roof, m, and how fast it changes. */
  y: number;
  vy: number;
  air: boolean;
  slide: number; // ticks left sliding
  /** A jump or slide pressed a moment early. */
  early: { a: "J" | "S"; t: number } | null;
  dist: number; // metres run
  speed: number; // metres per second
  /** 1 normally, less just after a stumble. */
  pace: number;
  stumble: number; // ticks in which another stumble ends the run
  safe: number; // ticks in which nothing can hit you
  coins: number;
  /** Points, before rounding. */
  points: number;
  /** Clean moves in a row; every FLOW_STEP of them is one more on the multiplier. */
  flow: number;
  power: { kite: number; magnet: number; double: number; umbrella: boolean };
  /** Counted for missions and the summary. */
  stats: { jumps: number; slides: number; close: number; powers: number; gaps: number; decks: number; bestFlow: number };
  rows: Row[];
  decks: Deck[];
  gaps: Gap[];
  roofs: Roof[];
  coinList: Coin[];
  pickups: Pickup[];
  nextZ: number;
  crashed: boolean;
  /** What ended the run. */
  crashCell: Cell | "gap" | "deck" | null;
  events: RunEvent[];
  rand: () => number;
  /** How far since the last row that needs a jump or a slide, and since the last pick-up. */
  sinceFull: number;
  sincePower: number;
}

/** The pace at a distance: quick from the start, flat out after about 70 seconds. */
export const speedAt = (dist: number) => Math.min(26, 12 + dist * 0.0108);
export const multiplier = (s: { flow: number }) => 1 + Math.min(MAX_FLOW - 1, Math.floor(s.flow / FLOW_STEP));

export function createRun(seed: number): RunState {
  const s: RunState = {
    tick: 0, lane: 1, fromLane: 1, laneT: 99, y: 0, vy: 0, air: false, slide: 0, early: null,
    dist: 0, speed: 12, pace: 1, stumble: 0, safe: 0, coins: 0, points: 0, flow: 0,
    power: { kite: 0, magnet: 0, double: 0, umbrella: false },
    stats: { jumps: 0, slides: 0, close: 0, powers: 0, gaps: 0, decks: 0, bestFlow: 1 },
    rows: [], decks: [], gaps: [], roofs: [], coinList: [], pickups: [],
    nextZ: 0, crashed: false, crashCell: null, events: [], rand: mulberry32(seed), sinceFull: 0, sincePower: 0,
  };
  generate(s);
  return s;
}

/* ------------------------------------------------------------------ */
/* Building roofs                                                      */
/* ------------------------------------------------------------------ */

/** Keep about 150 m of rooftops ahead, one whole building at a time. They only depend on the seed. */
function generate(s: RunState) {
  while (s.nextZ < s.dist + 150) roof(s);
  const past = s.dist - 25;
  while (s.rows.length && s.rows[0].z < past) s.rows.shift();
  while (s.coinList.length && s.coinList[0].z < past) s.coinList.shift();
  while (s.pickups.length && s.pickups[0].z < past) s.pickups.shift();
  while (s.gaps.length && s.gaps[0].z + s.gaps[0].len < past) s.gaps.shift();
  while (s.roofs.length && s.roofs[0].z1 < past) s.roofs.shift();
  while (s.decks.length && s.decks[0].z1 < past) s.decks.shift();
}

function roof(s: RunState) {
  const r = s.rand, z0 = s.nextZ, first = z0 === 0, n = first ? 0 : s.roofs[s.roofs.length - 1].n + 1;
  const length = first ? 150 : 75 + r() * 55, end = z0 + length;
  // Two buildings of one kind, then the next kind.
  s.roofs.push({ z0, z1: end, theme: THEMES[Math.floor(n / 2) % THEMES.length], n });
  let z = z0 + (first ? 34 : 13 + speedAt(z0) * 0.35);
  for (;;) {
    const hard = Math.min(1, z / 1500), v = speedAt(z);
    const beat = v * (1.16 - 0.4 * hard); // metres between one thing to do and the next
    if (z > end - beat * 0.75) break;
    const was = z;
    z = pattern(s, z, beat, hard, end - beat * 0.6);
    s.sinceFull += z - was;
    s.sincePower += z - was;
  }
  if (first) s.nextZ = end;
  else {
    // The street between this building and the next. Longer when faster: always about a third of a second.
    const len = 2.6 + speedAt(end) * 0.17;
    s.gaps.push({ z: end, len });
    for (let i = 0; i < 3; i++) s.coinList.push({ z: end + (len * (i + 0.5)) / 3, lane: 1, y: 1.9 + (i === 1 ? 0.35 : 0), taken: false });
    s.nextZ = end + len;
  }
  s.coinList.sort((a, b) => a.z - b.z);
}

const row = (s: RunState, z: number, cells: Cell[]) => s.rows.push({ z, cells, look: Math.floor(s.rand() * 1000), full: cells.every((c) => c !== "none") });
const any = <T>(r: () => number, list: readonly T[]) => list[Math.floor(r() * list.length)];
/** A line of coins along a lane; over something to jump it makes an arc. */
function coins(s: RunState, z: number, lane: number, count: number, y = 0.9, arc = false) {
  for (let i = 0; i < count; i++) {
    const k = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
    s.coinList.push({ z: z + i * 1.7, lane, y: arc ? 0.95 + 1.15 * (1 - k * k) : y, taken: false });
  }
}

/** One idea of 1 to 4 things to get past. Returns where the next may start. */
function pattern(s: RunState, z: number, beat: number, hard: number, end: number): number {
  const r = s.rand, lanes = seededShuffle([0, 1, 2], r), [a, b, c] = lanes;
  const needFull = z > 150 && s.sinceFull > 95 + r() * 50;
  // Something to pick up now and then, in plain sight.
  if (z > 90 && s.sincePower > 230 + r() * 130) {
    s.sincePower = 0;
    s.pickups.push({ z: z - beat * 0.45, lane: a, y: 0.95, taken: false, kind: any(r, ["kite", "magnet", "umbrella", "double"] as const) });
  }
  if (needFull) {
    s.sinceFull = 0;
    const kind = r();
    if (kind < 0.35) {
      row(s, z, ["low", "low", "low"]);
      coins(s, z - 2.6, a, 4, 0, true);
    } else if (kind < 0.65) row(s, z, ["high", "high", "high"]);
    else {
      const cells: Cell[] = ["none", "none", "none"];
      cells[a] = "block";
      cells[b] = "low";
      cells[c] = "high";
      row(s, z, cells);
    }
    return z + beat * 1.05;
  }
  const pick = r();
  // A raised roof with a ramp: run up it for the coins, or stay below and work for it.
  if (z > 60 && pick < 0.24 && z + beat * 2.6 < end) {
    const lane = a, long = beat * (1.7 + r() * 0.6);
    s.decks.push({ z0: z, z1: z + long, lane, ramp: true });
    coins(s, z + RAMP + 1, lane, Math.min(9, Math.floor((long - RAMP - 2) / 1.7)), DECK_H + 0.9);
    const below: Cell[] = ["none", "none", "none"];
    below[b] = hard > 0.3 && r() < 0.6 ? "block" : any(r, ["low", "high"] as const);
    if (r() < hard) below[c] = any(r, ["low", "high"] as const);
    row(s, z + beat * 0.95, below);
    s.decks.sort((p, q) => p.z0 - q.z0);
    if (hard > 0.25 && z + long + beat * 1.9 < end && r() < 0.55) {
      // A second one beside it that can only be reached from the first.
      const next = lane === 1 ? b : 1, from = z + long * 0.55;
      if (next !== b || from > z + beat * 0.95 + 1) {
        s.decks.push({ z0: from + (from < z + beat * 0.95 + 1 ? beat * 0.5 : 0), z1: from + beat * 1.75, lane: next, ramp: false });
        coins(s, from + beat * 0.9, next, 5, DECK_H + 0.9);
        s.decks.sort((p, q) => p.z0 - q.z0);
        return from + beat * 2.5;
      }
    }
    return z + long + beat * 0.7;
  }
  // Two walls: one way through, marked with coins.
  if (pick < 0.42) {
    const cells: Cell[] = ["block", "block", "block"];
    cells[a] = hard > 0.45 && r() < 0.4 ? any(r, ["low", "high"] as const) : "none";
    row(s, z, cells);
    if (cells[a] === "none") coins(s, z - 3.4, a, 5);
    return z + beat;
  }
  // Slalom: walls that send you from side to side.
  if (pick < 0.58 && z + beat * 2 < end) {
    const side = r() < 0.5 ? 0 : 2;
    for (let i = 0; i < 3; i++) {
      const open = i % 2 ? 2 - side : side, cells: Cell[] = ["none", "none", "none"];
      cells[1] = "block";
      cells[2 - open] = i === 1 && hard > 0.5 ? "low" : "block";
      row(s, z + i * beat * 1.05, cells);
      coins(s, z + i * beat * 1.05 - 1.7, open, 3);
    }
    return z + beat * 3.15;
  }
  // Up, then down: a jump straight into a slide, or the other way round.
  if (pick < 0.74 && hard > 0.12 && z + beat < end) {
    const one: Cell[] = ["none", "none", "none"], two: Cell[] = ["none", "none", "none"], up = r() < 0.5;
    one[a] = one[b] = up ? "low" : "high";
    two[a] = two[b] = up ? "high" : "low";
    if (hard > 0.4) one[c] = "block";
    else if (r() < 0.5) two[c] = "block";
    row(s, z, one);
    row(s, z + beat * 0.86, two);
    if (up) coins(s, z - 2.6, a, 4, 0, true);
    return z + beat * 1.95;
  }
  // One or two things, and a free lane for whoever finds it.
  const cells: Cell[] = ["none", "none", "none"];
  cells[a] = any(r, ["low", "high", "block"] as const);
  if (r() < 0.35 + hard * 0.45) cells[b] = any(r, ["low", "high", "block"] as const);
  row(s, z, cells);
  if (cells[a] === "low" && r() < 0.5) coins(s, z - 2.6, a, 4, 0, true);
  else if (r() < 0.6) coins(s, z - 2, c, 3 + Math.floor(r() * 3));
  return z + beat;
}

/* ------------------------------------------------------------------ */
/* Running                                                             */
/* ------------------------------------------------------------------ */

/** The height of the ground in a lane, or null over a street. */
export function floorAt(s: Pick<RunState, "decks" | "gaps">, lane: number, z: number): number | null {
  for (const g of s.gaps) if (z > g.z && z < g.z + g.len) return null;
  let h = 0;
  for (const d of s.decks) {
    if (d.lane !== lane || z < d.z0 || z > d.z1) continue;
    h = Math.max(h, d.ramp ? DECK_H * Math.min(1, (z - d.z0) / RAMP) : DECK_H);
  }
  return h;
}

export function act(s: RunState, a: Action) {
  if (s.crashed) return;
  if (a === "L" || a === "R") {
    const to = s.lane + (a === "L" ? -1 : 1);
    if (to < 0 || to >= LANES) return;
    const h = floorAt(s, to, s.dist);
    // Into the side of a raised roof: you bounce off it.
    if (h !== null && h > s.y + STEP_UP && !s.power.kite) return trip(s, "deck");
    s.fromLane = s.lane;
    s.lane = to;
    s.laneT = 0;
    s.events.push("lane");
  } else if (s.power.kite > 0) return;
  else if (a === "J") {
    if (s.air) s.early = { a: "J", t: EARLY };
    else jump(s);
  } else if (s.air) {
    // Down fast, and slide on landing.
    s.vy = Math.min(s.vy, -17);
    s.early = { a: "S", t: 30 };
  } else slide(s);
}
function jump(s: RunState) {
  s.air = true;
  s.vy = JUMP_V;
  s.slide = 0;
  s.early = null;
  s.stats.jumps += 1;
  s.events.push("jump");
}
function slide(s: RunState) {
  s.slide = SLIDE_TICKS;
  s.early = null;
  s.stats.slides += 1;
  s.events.push("slide");
}

/** A knock: the first one costs your pace and your multiplier, a second soon after ends the run. */
function trip(s: RunState, on: RunState["crashCell"]) {
  if (s.safe > 0) return;
  if (s.stumble > 0) return crash(s, on);
  s.stumble = STUMBLE_TICKS;
  s.pace = 0.72;
  s.flow = 0;
  s.events.push("stumble");
}
function crash(s: RunState, on: RunState["crashCell"]) {
  if (s.safe > 0) return;
  if (s.power.umbrella) {
    s.power.umbrella = false;
    s.safe = 75;
    s.stumble = 0;
    if (on === "gap") {
      s.air = true;
      s.y = 0.05;
      s.vy = 11;
    }
    s.events.push("saved");
    return;
  }
  s.crashed = true;
  s.crashCell = on;
}
function clean(s: RunState, points: number, e: RunEvent) {
  const before = multiplier(s);
  s.flow = Math.min(FLOW_STEP * (MAX_FLOW - 1) + FLOW_STEP - 1, s.flow + 1);
  score(s, points);
  s.events.push(e);
  if (multiplier(s) > before) {
    s.stats.bestFlow = Math.max(s.stats.bestFlow, multiplier(s));
    s.events.push("flow");
  }
}
const score = (s: RunState, points: number) => void (s.points += points * multiplier(s) * (s.power.double > 0 ? 2 : 1));

/** One fixed step. */
export function step(s: RunState) {
  if (s.crashed || s.tick >= MAX_TICKS) return;
  s.tick += 1;
  s.laneT += 1;
  if (s.slide > 0) s.slide -= 1;
  if (s.stumble > 0) s.stumble -= 1;
  if (s.safe > 0) s.safe -= 1;
  if (s.power.magnet > 0) s.power.magnet -= 1;
  if (s.power.double > 0) s.power.double -= 1;
  s.pace = Math.min(1, s.pace + 0.0035);
  const before = s.dist, wasY = s.y;
  s.speed = speedAt(s.dist) * s.pace;
  s.dist += s.speed / TPS;
  score(s, s.dist - before);

  /* ---- up and down ---- */
  const floor = floorAt(s, s.lane, s.dist);
  if (s.power.kite > 0) {
    s.power.kite -= 1;
    s.y += (KITE_Y - s.y) * 0.09;
    s.vy = 0;
    s.air = true;
    if (s.power.kite === 0) {
      s.safe = Math.max(s.safe, 70); // time to come down and look around
      s.events.push("kiteEnd");
    }
  } else if (s.air) {
    s.vy -= GRAVITY / TPS;
    s.y += s.vy / TPS;
    if (floor !== null && s.vy <= 0 && s.y <= floor) {
      if (floor - wasY > STEP_UP) crash(s, "deck");
      s.y = floor;
      s.vy = 0;
      s.air = false;
      s.events.push("land");
      if (s.early) (s.early.a === "J" ? jump : slide)(s);
    } else if (floor === null && s.y < -0.9) {
      crash(s, "gap");
      if (s.crashed) return;
    }
  } else if (floor === null) {
    if (s.safe > 0) s.y = Math.max(0, s.y);
    else {
      s.air = true;
      s.vy = 0;
    }
  } else if (floor > s.y + STEP_UP) crash(s, "deck");
  else if (floor < s.y - 0.12) {
    // Off the end or the side of a raised roof.
    s.air = true;
    s.vy = 0;
  } else s.y = floor;
  if (s.crashed) return;
  if (s.early && --s.early.t <= 0) s.early = null;

  /* ---- things across the lanes ---- */
  for (const w of s.rows) {
    if (w.z <= before || w.z > s.dist) continue;
    const c = w.cells[s.lane], over = s.y - 0.0;
    // Up on a raised roof, or under a kite: all of it is below you.
    if (s.power.kite > 0 || over >= DECK_H - 0.1) continue;
    if (c === "none") {
      const from = s.laneT < 14 ? w.cells[s.fromLane] : "none";
      if (from === "block") {
        s.stats.close += 1;
        clean(s, 15, "close");
      }
      continue;
    }
    if (s.safe > 0) continue;
    if (c === "block") {
      if (s.laneT < 4 && w.cells[s.fromLane] !== "block") trip(s, c); // clipped its corner
      else crash(s, c);
    } else if (c === "low") {
      if (over < 0.42) crash(s, c);
      else if (over < 0.7) trip(s, c);
      else clean(s, over < 1 ? 15 : 5, over < 1 ? "close" : "clean");
      if (over >= 0.7 && over < 1) s.stats.close += 1;
    } else if (s.slide === 0) crash(s, c);
    else clean(s, 5, "clean");
    if (s.crashed) {
      s.dist = w.z - 0.4;
      return;
    }
  }
  for (const g of s.gaps)
    if (g.z + g.len > before && g.z + g.len <= s.dist && !s.power.kite) {
      s.stats.gaps += 1;
      clean(s, 10, "gap");
    }
  for (const d of s.decks) if (d.lane === s.lane && d.z0 + RAMP > before && d.z0 + RAMP <= s.dist && s.y > DECK_H - 0.3) s.stats.decks += 1;

  /* ---- things to take ---- */
  const chest = s.y + (s.slide > 0 ? 0.45 : 0.95), pull = s.power.magnet > 0;
  for (const coin of s.coinList) {
    if (coin.z > s.dist + (pull ? 5 : 0)) break;
    if (coin.taken || coin.z <= before - (pull ? 1 : 0)) continue;
    if (!pull && (coin.lane !== s.lane || coin.z > s.dist || Math.abs(coin.y - chest) > 1.05)) continue;
    coin.taken = true;
    s.coins += 1;
    score(s, 10);
    s.events.push("coin");
  }
  for (const p of s.pickups) {
    if (p.z > s.dist) break;
    if (p.taken || p.z <= before || p.lane !== s.lane || Math.abs(p.y - chest) > 1.3) continue;
    p.taken = true;
    s.stats.powers += 1;
    if (p.kind === "umbrella") s.power.umbrella = true;
    else s.power[p.kind] = POWER_TICKS[p.kind];
    if (p.kind === "kite") {
      s.slide = 0;
      s.early = null;
      // A trail in the sky that wanders from lane to lane.
      let lane = s.lane;
      for (let i = 0; i < 16; i++) {
        if (i % 5 === 4) lane = Math.max(0, Math.min(2, lane + (((p.z * 7) | 0) + i) % 3 - 1));
        s.coinList.push({ z: s.dist + s.speed * (0.7 + i * 0.15), lane, y: KITE_Y + 0.95, taken: false });
      }
      s.coinList.sort((a, b) => a.z - b.z);
    }
    s.events.push("power");
  }
  generate(s);
}

export const runScore = (s: { points: number }) => Math.floor(s.points);

/** Replay a run from its moves. They must be in order and inside the run. */
export function simulateRun(seed: number, inputs: RunInput[], maxTicks = MAX_TICKS): { ok: boolean; score: number; dist: number; coins: number; ticks: number; crashed: boolean } {
  const bad = { ok: false, score: 0, dist: 0, coins: 0, ticks: 0, crashed: true };
  let last = -1;
  for (const inp of inputs) {
    if (!Number.isInteger(inp.t) || inp.t < last || inp.t > maxTicks || !["L", "R", "J", "S"].includes(inp.a)) return bad;
    last = inp.t;
  }
  const s = createRun(seed);
  let i = 0;
  while (!s.crashed && s.tick < maxTicks) {
    while (i < inputs.length && inputs[i].t === s.tick) act(s, inputs[i++].a);
    step(s);
    s.events.length = 0;
  }
  return { ok: true, score: runScore(s), dist: Math.floor(s.dist), coins: s.coins, ticks: s.tick, crashed: s.crashed };
}

/* ------------------------------------------------------------------ */
/* Computer runners                                                    */
/* ------------------------------------------------------------------ */

/** What it costs to be in `lane` at the next thing to get past. Infinity: a wall. */
function toll(s: RunState, lane: number, z: number, cells: Cell[] | null): number {
  const ramp = s.decks.find((d) => d.lane === lane && d.z0 <= z && d.z1 > z);
  if (ramp) {
    // On top of it nothing is in the way, if you can get on top.
    if (ramp.z0 > s.dist) return ramp.ramp ? 0 : s.y >= DECK_H - 0.3 && s.lane === lane ? 0 : Infinity;
    return (floorAt(s, lane, s.dist) ?? 0) <= s.y + STEP_UP ? 0 : Infinity;
  }
  const c = cells?.[lane] ?? "none";
  return c === "block" ? Infinity : c === "none" ? 0 : 1;
}

/**
 * The move a careful runner would make now, or null. It sees `look` metres
 * ahead and chooses the lane that is best for the next two things together.
 */
export function advise(s: RunState, look = 60): Action | null {
  if (s.crashed) return null;
  const spots: Array<{ z: number; cells: Cell[] | null }> = [];
  for (const w of s.rows) if (w.z > s.dist) spots.push({ z: w.z, cells: w.cells });
  for (const d of s.decks) if (!d.ramp && d.z0 > s.dist) spots.push({ z: d.z0 + 0.1, cells: null });
  spots.sort((a, b) => a.z - b.z);
  const near = spots.filter((p) => p.z < s.dist + look), gap = s.gaps.find((g) => g.z + g.len > s.dist);
  if (near.length && s.laneT > 5) {
    const a = near[0], b = near[1];
    let best = s.lane, least = Infinity;
    for (let lane = 0; lane < LANES; lane++) {
      const way = lane - s.lane, side = Math.sign(way);
      let cost = toll(s, lane, a.z, a.cells) * 1.2 + Math.abs(way) * 0.3;
      if (way) {
        const h = floorAt(s, s.lane + side, s.dist);
        if (h !== null && h > s.y + STEP_UP) cost = Infinity; // the side of a raised roof is in between
        // Passing through a wall's lane is only fine with room to spare.
        if (Math.abs(way) === 2 && toll(s, 1, a.z, a.cells) === Infinity && a.z - s.dist < s.speed * 0.3) cost = Infinity;
      }
      if (b && cost < Infinity) {
        let then = Infinity;
        for (let l = 0; l < LANES; l++) if (Math.abs(l - lane) * 0.16 * s.speed < b.z - a.z - 0.5) then = Math.min(then, toll(s, l, b.z, b.cells) + Math.abs(l - lane) * 0.3);
        cost += Math.min(50, then) * 0.6;
      }
      if (cost < least - 1e-9) [least, best] = [cost, lane];
    }
    if (best !== s.lane && !(s.stumble && floorAt(s, s.lane + Math.sign(best - s.lane), s.dist)! > s.y + STEP_UP)) return best < s.lane ? "L" : "R";
  }
  if (gap && !s.air && gap.z - s.dist < Math.max(0.6, s.speed * 0.07) && gap.z > s.dist) return "J";
  const next = near[0], c = next?.cells?.[s.lane];
  if (next && toll(s, s.lane, next.z, next.cells) === 1) {
    const secs = (next.z - s.dist) / s.speed;
    if (c === "low" && !s.air && secs < 0.26) return "J";
    if (c === "high" && s.slide < secs * TPS + 1 && secs < (s.air ? 0.3 : 0.4) && s.early?.a !== "S") return "S";
  }
  return null;
}

/**
 * A computer runner, with reaction time and mistakes depending on level. It
 * plays through the same rules, so its score is real.
 */
export function botRun(seed: number, level: "easy" | "medium" | "hard" | "perfect", maxTicks = MAX_TICKS, rand = Math.random): { inputs: RunInput[]; score: number; ticks: number; dist: number } {
  const s = createRun(seed), inputs: RunInput[] = [];
  const look = { easy: 17, medium: 24, hard: 38, perfect: 60 }[level];
  // The chance of missing a move altogether.
  const slip = { easy: 0.12, medium: 0.05, hard: 0.016, perfect: 0 }[level];
  let blind = 0;
  while (!s.crashed && s.tick < maxTicks) {
    if (blind > 0) blind -= 1;
    else {
      const a = advise(s, look);
      if (a && slip && rand() < slip) blind = 14;
      else if (a) {
        inputs.push({ t: s.tick, a });
        act(s, a);
      }
    }
    step(s);
    s.events.length = 0;
  }
  return { inputs, score: runScore(s), ticks: s.tick, dist: s.dist };
}
