/**
 * Rust Rumble: the rules. Hold the most scrap when the horn sounds.
 *
 * No drawing and no clock in here: `step` moves everything on by one sixtieth
 * of a second, and the same seed with the same controls always gives the same
 * round. So a server can run it, and a phone can run it ahead for its own truck.
 */
export const DT = 1 / 60;
/** The arena: half its width and half its length, in metres. */
export const HALL = { w: 20, l: 34 };
/** The flooded dock in the floor. */
export const DOCK = { x0: 7, x1: 19, z0: -10, z1: 20 };
export const TRUCK = { r: 1.2, off: 1.05 };
const START = 5, SAFE = 1.6, RAM_FOR = 0.75, RAM_WAIT = 4.5, WARN = 1.8, DOWN = 1.5;

export type PlaceId = "hall" | "yard" | "ship";
export interface RoundPlan {
  place: PlaceId;
  name: string;
  how: string;
  seconds: number;
  /** A drop every so many seconds, `piles` at a time, `size` pieces each. */
  every: number;
  piles: number;
  size: number;
  /** When it gets worse: the hall floods, the storm reaches the ship. */
  trouble: number;
  /** How hard the ship rolls, in radians: before and after the storm arrives. */
  roll: [number, number];
  /** There is something to fall into: the dock in the hall, the hold of the ship. */
  hole: boolean;
  /** The floor climbs gently away from the dock (only the hall). */
  slope: boolean;
  columns: Array<[x: number, z: number]>;
  /** Deep mud: slow, and it slides. x, z, radius. */
  mud: Array<[x: number, z: number, r: number]>;
}
type Place = Omit<RoundPlan, "seconds" | "columns" | "mud"> & { layouts: Array<{ columns: RoundPlan["columns"]; mud?: RoundPlan["mud"] }> };
/** Three places, each harder than the one before. Every place has more than one layout. */
export const PLACES: Place[] = [
  {
    place: "hall", name: "Shipyard hall", how: "Mind the dock. Late in the round the pumps fail and the water rises: keep to the high side.",
    every: 8, piles: 1, size: 10, trouble: 46, roll: [0, 0], hole: true, slope: true,
    layouts: [{ columns: [[-9, -22], [-9, 0], [-9, 22]] }, { columns: [[-9, -14], [-9, 14], [-1, -28], [-1, 28]] }, { columns: [[-13, -10], [-13, 10], [-2, -22], [-2, 0], [-2, 25]] }],
  },
  {
    place: "yard", name: "Scrapyard", how: "Two piles at a time, far apart. Mud slows you down and makes you slide.",
    every: 9, piles: 2, size: 7, trouble: 999, roll: [0, 0], hole: false, slope: false,
    layouts: [
      { columns: [[-9, -18], [9, -18], [0, 0], [-9, 18], [9, 18]], mud: [[-11, 0, 5], [11, 0, 5]] },
      { columns: [[0, -22], [-10, -8], [10, 8], [0, 22]], mud: [[8, -14, 5.5], [-8, 14, 5.5]] },
      { columns: [[-6, -12], [6, -12], [-6, 12], [6, 12], [-14, 26], [14, -26]], mud: [[0, 0, 6]] },
    ],
  },
  {
    place: "ship", name: "Ship's deck", how: "The ship rolls and pushes you sideways. Don't fall in the hold when the storm comes.",
    every: 7, piles: 1, size: 12, trouble: 28, roll: [0.022, 0.07], hole: true, slope: false,
    layouts: [{ columns: [[-13, -24], [-3, -24], [-13, 26], [-3, 26]] }, { columns: [[-10, -20], [-10, 0], [-10, 20], [2, -28], [2, 28]] }, { columns: [[-14, -10], [-4, -20], [-14, 12], [-4, 4], [-4, 27]] }],
  },
];
/** Pieces picked up in the last seconds count double. */
export const GOLD = 10;
export const POWER = { magnet: 1, shield: 2 } as const;
const MAGNET_FOR = 6, SHIELD_FOR = 15, PULL = 10;
export const COLUMN = 0.85;

export interface Controls {
  /** -1 left, 1 right. */
  steer: number;
  /** 1 drive, -1 brake and reverse. */
  go: number;
  ram: boolean;
}
export interface Truck {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Heading: 0 looks along +z. */
  h: number;
  spin: number;
  scrap: number;
  /** Seconds of ram left, and seconds until the next one. */
  ram: number;
  cool: number;
  /** Can't lose scrap for this long. */
  safe: number;
  /** Hit so hard that the kerb of the dock doesn't hold it. */
  shove: number;
  /** In the water: seconds until the crane puts it back. */
  down: number;
  hits: number;
  stolen: number;
  /** The most taken in one hit. */
  best: number;
  leak: number;
  /** 0 nothing, 1 magnet, 2 shield, and for how much longer. */
  power: number;
  left: number;
}
export interface Bit {
  id: number;
  x: number;
  z: number;
  /** Where it flew from, and for how long it still flies. */
  fx: number;
  fz: number;
  wait: number;
  crane: boolean;
  /** Not scrap but a magnet (1) or a shield (2). */
  gift: number;
}
export type Event =
  | { k: "hit"; by: number; on: number; lost: number; power: number; x: number; z: number }
  | { k: "bump"; id: number; power: number; x: number; z: number }
  | { k: "grab"; id: number; n: number }
  | { k: "gift"; id: number; gift: number }
  | { k: "block"; by: number; on: number; x: number; z: number }
  | { k: "ram"; id: number }
  | { k: "splash"; id: number; lost: number }
  | { k: "drop"; x: number; z: number }
  | { k: "trouble" }
  | { k: "gold" }
  | { k: "lead"; id: number };
export interface State {
  plan: RoundPlan;
  t: number;
  trucks: Truck[];
  bits: Bit[];
  /** The next drops: marked on the floor before they fall. */
  marks: Array<{ x: number; z: number; at: number }>;
  leader: number;
  rng: number;
  next: number;
  /** Drops so far: every second one brings a gift. */
  drops: number;
  /** When the lead last changed. */
  took: number;
  over: boolean;
}

const { sin, cos, atan2, hypot, abs, min, max, PI, sign } = Math;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
const random = (s: { rng: number }) => {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const inDock = (x: number, z: number, m = 0) => x > DOCK.x0 - m && x < DOCK.x1 + m && z > DOCK.z0 - m && z < DOCK.z1 + m;
/** The height of the floor. In the hall it rises gently away from the dock. */
export const floorAt = (p: { slope: boolean }, x: number) => (p.slope ? 0.03 + 0.92 * clamp((DOCK.x0 - x) / 27, 0, 1) : 0.03);
/** How high the water stands. */
export const waterAt = (s: State) => (s.plan.place === "hall" ? (s.t < s.plan.trouble ? -0.3 : -0.3 + 0.98 * min(1, (s.t - s.plan.trouble) / (s.plan.seconds - s.plan.trouble))) : s.plan.place === "ship" ? -1.7 : -9);
/** How far the ship leans now, in radians. More than 0 pushes towards +x, where the hold is. */
export const rollAt = (s: State) => {
  const [calm, storm] = s.plan.roll;
  if (!storm) return 0;
  return (calm + (storm - calm) * clamp((s.t - s.plan.trouble) / 6, 0, 1)) * sin((s.t * 2 * PI) / 8.5);
};
export const inMud = (p: RoundPlan, x: number, z: number) => p.mud.some(([mx, mz, r]) => hypot(x - mx, z - mz) < r);
export const goldTime = (s: State) => s.t > s.plan.seconds - GOLD;
export const topSpeed = (c: Truck) => (c.ram > 0 ? 37 : 26) * (1 - min(0.18, c.scrap * 0.006));

/** `level`: how often this group has played. Trouble comes earlier and the ship rolls harder each time, up to level 4. */
export function newRound(seed: number, trucks: number, round = 0, level = 1): State {
  const { layouts, ...place } = PLACES[round % PLACES.length], more = clamp(level, 1, 4) - 1, look = layouts[(abs(seed) + more) % layouts.length];
  const plan: RoundPlan = { ...place, seconds: 75, columns: look.columns, mud: look.mud ?? [], every: place.every - more * 0.5, trouble: place.trouble - more * 5, roll: [place.roll[0], place.roll[1] * (1 + more * 0.12)] };
  const s: State = { plan, t: 0, trucks: [], bits: [], marks: [], leader: -1, rng: seed | 0, next: 1, drops: 0, took: 0, over: false };
  s.trucks = Array.from({ length: trucks }, (_, id) => {
    const a = (id / trucks) * 2 * PI + 0.35, mid = plan.hole ? -6 : 0, x = plan.hole ? clamp(-6 + cos(a) * 11, -17, 3.5) : cos(a) * 14, z = sin(a) * HALL.l * 0.74;
    return { id, x, z, vx: 0, vz: 0, h: atan2(mid - x, -z * 0.6), spin: 0, scrap: START, ram: 0, cool: 1.5, safe: 1.5, shove: 0, down: 0, hits: 0, stolen: 0, best: 0, leak: 0, power: 0, left: 0 };
  });
  for (const c of s.trucks) [c.x, c.z] = freeSpot(s, c.x, c.z);
  mark(s, 2.4);
  return s;
}

const freeSpot = (s: State, x: number, z: number): [number, number] => {
  x = clamp(x, -HALL.w + 1.2, HALL.w - 1.2);
  z = clamp(z, -HALL.l + 1.2, HALL.l - 1.2);
  if (s.plan.hole && inDock(x, z, 1)) x = DOCK.x0 - 1.4 - random(s) * 2;
  for (const [cx, cz] of s.plan.columns) {
    const d = hypot(x - cx, z - cz) || 0.01;
    if (d < COLUMN + 1.3) [x, z] = [cx + ((x - cx) / d) * (COLUMN + 1.4), cz + ((z - cz) / d) * (COLUMN + 1.4)];
  }
  return [x, z];
};
/** Choose where the next piles come down: on floor that will still be dry. */
function mark(s: State, at: number) {
  const { piles, trouble, seconds, slope, hole } = s.plan, side = random(s) < 0.5 ? 1 : -1;
  const wet = slope && at > trouble ? clamp((at - trouble) / (seconds - trouble), 0, 1) : 0;
  for (let k = 0; k < piles; k++) {
    const z = piles > 1 ? side * (k ? -1 : 1) * (12 + random(s) * 14) : (random(s) * 2 - 1) * 25;
    const [x, zz] = freeSpot(s, hole ? -6 - wet * 8 + (random(s) * 2 - 1) * (9 - wet * 5) : (random(s) * 2 - 1) * 14, z);
    s.marks.push({ x, z: zz, at });
  }
}
function spill(s: State, x: number, z: number, n: number, r: number, crane = false) {
  for (let i = 0; i < n; i++) {
    const a = random(s) * 2 * PI, d = r * (0.35 + random(s) * 0.75), [X, Z] = freeSpot(s, x + cos(a) * d, z + sin(a) * d);
    s.bits.push({ id: s.next++, x: X, z: Z, fx: x, fz: z, wait: crane ? 0.35 : 0.55, crane, gift: 0 });
  }
}
const turn = (a: number) => {
  while (a > PI) a -= 2 * PI;
  while (a < -PI) a += 2 * PI;
  return a;
};

/** Moves everything on by DT. Changes `s`, and tells what happened. */
export function step(s: State, input: Controls[]): Event[] {
  const out: Event[] = [];
  if (s.over) return out;
  const before = s.t;
  s.t += DT;
  const water = waterAt(s), { plan } = s;
  if (before < plan.trouble && s.t >= plan.trouble) out.push({ k: "trouble" });
  const gold = goldTime(s), lean = rollAt(s);
  if (gold && before <= plan.seconds - GOLD) out.push({ k: "gold" });

  /* the crane */
  const due = s.marks.filter((m) => m.at <= s.t);
  if (due.length) {
    s.marks = s.marks.filter((m) => m.at > s.t);
    for (const m of due) {
      spill(s, m.x, m.z, plan.size, 3.6, true);
      out.push({ k: "drop", x: m.x, z: m.z });
      // Every second time something better lies in the middle.
      if (++s.drops % 2 === 0) s.bits.push({ id: s.next++, x: m.x, z: m.z, fx: m.x, fz: m.z, wait: 0.35, crane: true, gift: random(s) < 0.5 ? POWER.magnet : POWER.shield });
    }
    const at = due[0].at + plan.every;
    if (at < plan.seconds - 3) mark(s, at);
  }
  for (const b of s.bits) b.wait = max(0, b.wait - DT);

  /* driving */
  for (const c of s.trucks) {
    const i = input[c.id] ?? { steer: 0, go: 0, ram: false };
    c.cool = max(0, c.cool - DT);
    c.ram = max(0, c.ram - DT);
    c.safe = max(0, c.safe - DT);
    c.shove = max(0, c.shove - DT);
    if (c.power && (c.left -= DT) <= 0) c.power = 0;
    if (c.down > 0) {
      c.down -= DT;
      if (c.down <= 0) {
        // The crane puts it back on the dry side, facing the hall.
        const [x, z] = freeSpot(s, -4 - random(s) * 8, clamp(c.z + (random(s) * 2 - 1) * 8, -28, 28));
        Object.assign(c, { x, z, vx: 0, vz: 0, spin: 0, h: random(s) < 0.5 ? 0 : PI, down: 0, safe: 2.2, ram: 0 });
      }
      continue;
    }
    const wet = max(0, water - floorAt(plan, c.x)), mud = inMud(plan, c.x, c.z);
    if (i.ram && c.cool === 0 && c.ram === 0) {
      c.ram = RAM_FOR;
      c.cool = RAM_WAIT;
      out.push({ k: "ram", id: c.id });
    }
    const fx = sin(c.h), fz = cos(c.h);
    let f = c.vx * fx + c.vz * fz, l = c.vx * fz - c.vz * fx;
    const top = topSpeed(c) * (1 - 0.55 * min(1, wet / 0.6)) * (mud ? 0.5 : 1), go = c.ram > 0 ? 1 : clamp(i.go, -1, 1);
    if (go > 0) f += (c.ram > 0 ? 62 : 25) * go * DT * (1 - max(0, f) / (top * 1.05));
    else if (go < 0) f += (f > 0 ? 46 : 18) * go * DT * (f < -10 ? 0 : 1);
    f -= f * (go === 0 ? 0.9 : 0.35) * DT;
    if (f > top) f += (top - f) * 3 * DT;
    if (mud && f > top) f += (top - f) * 4 * DT;
    l *= Math.exp((mud ? -2 : -5.2) * DT);
    c.vx = fx * f + fz * l + lean * 130 * DT;
    c.vz = fz * f - fx * l;
    const want = clamp(i.steer, -1, 1) * 2.75 * min(1, abs(f) / 6.5) * (f < -0.5 ? -1 : 1) * (1 - 0.18 * min(1, abs(f) / 30));
    c.spin += (want - c.spin) * min(1, 9.5 * DT);
    c.h = turn(c.h + c.spin * DT);
    c.x += c.vx * DT;
    c.z += c.vz * DT;
    // Deep water washes scrap away.
    if (wet > 0.42) {
      c.leak += DT;
      if (c.leak > 1 && c.scrap > 0) {
        c.leak = 0;
        c.scrap--;
      }
    }
  }

  /* walls, columns, the dock */
  for (const c of s.trucks) {
    if (c.down > 0) continue;
    for (const e of [TRUCK.off, -TRUCK.off]) {
      const px = c.x + sin(c.h) * e, pz = c.z + cos(c.h) * e;
      const push = (nx: number, nz: number, deep: number, bounce: number) => {
        c.x += nx * deep;
        c.z += nz * deep;
        const v = c.vx * nx + c.vz * nz;
        if (v < 0) {
          c.vx -= nx * v * (1 + bounce);
          c.vz -= nz * v * (1 + bounce);
          c.spin += clamp((nx * cos(c.h) - nz * sin(c.h)) * sign(e) * abs(v) * 0.09, -2, 2);
          if (v < -7) out.push({ k: "bump", id: c.id, power: -v, x: px, z: pz });
        }
      };
      const r = TRUCK.r;
      if (px > HALL.w - r) push(-1, 0, px - HALL.w + r, 0.35);
      if (px < -HALL.w + r) push(1, 0, -HALL.w + r - px, 0.35);
      if (pz > HALL.l - r) push(0, -1, pz - HALL.l + r, 0.35);
      if (pz < -HALL.l + r) push(0, 1, -HALL.l + r - pz, 0.35);
      for (const [cx, cz] of plan.columns) {
        const d = hypot(px - cx, pz - cz) || 0.01;
        if (d < COLUMN + r) push((px - cx) / d, (pz - cz) / d, COLUMN + r - d, 0.4);
      }
      if (plan.hole && c.shove <= 0) {
        // The kerb round the dock or the hold.
        const qx = clamp(px, DOCK.x0, DOCK.x1), qz = clamp(pz, DOCK.z0, DOCK.z1), dx = px - qx, dz = pz - qz, d = hypot(dx, dz);
        if (d === 0) {
          // Already over it without a shove: out by the nearest side.
          const gaps: Array<[number, number, number]> = [[px - DOCK.x0, -1, 0], [DOCK.x1 - px, 1, 0], [pz - DOCK.z0, 0, -1], [DOCK.z1 - pz, 0, 1]];
          const [g, nx, nz] = gaps.sort((a, b) => a[0] - b[0])[0];
          push(nx, nz, g + r * 0.8, 0.2);
        } else if (d < r * 0.8) push(dx / d, dz / d, r * 0.8 - d, 0.3);
      }
    }
    if (plan.hole && inDock(c.x, c.z)) {
      const lost = Math.floor(c.scrap / 2);
      c.scrap -= lost;
      c.down = DOWN;
      c.ram = 0;
      spill(s, DOCK.x0 - 2.5, clamp(c.z, DOCK.z0, DOCK.z1), lost, 3);
      out.push({ k: "splash", id: c.id, lost });
    }
  }

  /* truck against truck: two circles each, the deepest pair counts */
  for (let a = 0; a < s.trucks.length; a++)
    for (let b = a + 1; b < s.trucks.length; b++) {
      const A = s.trucks[a], B = s.trucks[b];
      if (A.down > 0 || B.down > 0 || abs(A.x - B.x) > 5 || abs(A.z - B.z) > 5) continue;
      let best = 0, nx = 0, nz = 0, ea = 0, eb = 0;
      for (const i of [TRUCK.off, -TRUCK.off])
        for (const j of [TRUCK.off, -TRUCK.off]) {
          const dx = B.x + sin(B.h) * j - A.x - sin(A.h) * i, dz = B.z + cos(B.h) * j - A.z - cos(A.h) * i, d = hypot(dx, dz) || 0.01;
          if (2 * TRUCK.r - d > best) [best, nx, nz, ea, eb] = [2 * TRUCK.r - d, dx / d, dz / d, i, j];
        }
      if (!best) continue;
      A.x -= (nx * best) / 2;
      A.z -= (nz * best) / 2;
      B.x += (nx * best) / 2;
      B.z += (nz * best) / 2;
      const va = A.vx * nx + A.vz * nz, vb = B.vx * nx + B.vz * nz, closing = va - vb;
      if (closing <= 0) continue;
      const J = closing * 0.74;
      A.vx -= J * nx;
      A.vz -= J * nz;
      B.vx += J * nx;
      B.vz += J * nz;
      A.spin += clamp(-(nx * cos(A.h) - nz * sin(A.h)) * sign(ea) * closing * 0.1, -3, 3);
      B.spin += clamp((nx * cos(B.h) - nz * sin(B.h)) * sign(eb) * closing * 0.1, -3, 3);
      const x = (A.x + B.x) / 2, z = (A.z + B.z) / 2;
      if (closing < 4) continue;
      // Whoever brought more speed is the attacker.
      const [by, on, m] = va > -vb ? [A, B, 1] : [B, A, -1];
      let lost = 0;
      if (closing > 9 && on.safe <= 0) {
        // How far the hit came from the front of the one who was hit.
        const front = -(sin(on.h) * nx + cos(on.h) * nz) * m;
        lost = min(on.scrap, Math.round((closing - 6) * 0.45 * (front > 0.75 ? 0.35 : 1)));
        if (on.power === POWER.shield) {
          // The shield takes one hit, and is gone.
          Object.assign(on, { power: 0, left: 0, safe: 1 });
          out.push({ k: "block", by: by.id, on: on.id, x, z });
          continue;
        }
        if (lost > 0) {
          on.scrap -= lost;
          on.safe = SAFE;
          by.hits++;
          by.stolen += lost;
          by.best = max(by.best, lost);
          spill(s, on.x, on.z, lost, 5);
        }
        if (closing > 17) on.shove = 0.8;
      }
      out.push(lost > 0 ? { k: "hit", by: by.id, on: on.id, lost, power: closing, x, z } : { k: "bump", id: by.id, power: closing, x, z });
    }

  /* grabbing */
  for (const c of s.trucks)
    if (c.power === POWER.magnet && c.down <= 0)
      for (const b of s.bits) {
        const d = hypot(c.x - b.x, c.z - b.z);
        if (b.wait > 0 || b.gift || d > PULL || d < 0.5) continue;
        b.x += ((c.x - b.x) / d) * 17 * DT;
        b.z += ((c.z - b.z) / d) * 17 * DT;
      }
  s.bits = s.bits.filter((b) => {
    if (b.wait > 0) return true;
    for (const c of s.trucks)
      if (c.down <= 0 && hypot(b.x - c.x, b.z - c.z) < 2.5) {
        if (b.gift) {
          c.power = b.gift;
          c.left = b.gift === POWER.magnet ? MAGNET_FOR : SHIELD_FOR;
          out.push({ k: "gift", id: c.id, gift: b.gift });
        } else {
          c.scrap += gold ? 2 : 1;
          out.push({ k: "grab", id: c.id, n: gold ? 2 : 1 });
        }
        return false;
      }
    return true;
  });

  const [first, second] = [...s.trucks].sort((p, q) => q.scrap - p.scrap);
  if (first.scrap > (second?.scrap ?? 0) && first.id !== s.leader) {
    s.leader = first.id;
    s.took = s.t;
    out.push({ k: "lead", id: first.id });
  }
  if (s.t >= plan.seconds) s.over = true;
  return out;
}

/** Best first: most scrap, then most hits. */
export const ranking = (s: State) => [...s.trucks].sort((a, b) => b.scrap - a.scrap || b.hits - a.hits || a.id - b.id);
export const WARNING = WARN;

/* ---------- computer drivers ---------- */
export const SKILL = { easy: 0.3, medium: 0.6, hard: 0.88 } as const;
export interface Mind {
  skill: number;
  think: number;
  foe: number;
  x: number;
  z: number;
  back: number;
  stuck: number;
  wobble: number;
  rng: number;
}
export const newMind = (skill: number, seed: number): Mind => ({ skill, think: 0, foe: -1, x: 0, z: 0, back: 0, stuck: 0, wobble: 0, rng: seed | 0 });

/** What a computer driver does now. It sees what a player sees: scrap, marks, trucks, water. */
export function drive(s: State, id: number, m: Mind): Controls {
  const c = s.trucks[id], k = m.skill, r = () => random(m), water = waterAt(s);
  if (c.down > 0) return { steer: 0, go: 0, ram: false };
  if ((m.think -= DT) <= 0) {
    m.think = 0.55 - 0.38 * k;
    m.wobble = (r() - 0.5) * (1 - k) * 1.1;
    let best = 0;
    m.foe = -1;
    [m.x, m.z] = [s.plan.hole ? -8 : 4, c.z > 0 ? -8 : 8];
    const noise = () => 1 + (r() - 0.5) * (1 - k) * 1.8;
    for (const b of s.bits) {
      if (water - floorAt(s.plan, b.x) > 0.4) continue;
      let near = 0;
      for (const o of s.bits) if (hypot(o.x - b.x, o.z - b.z) < 5) near++;
      const v = ((b.gift ? 3 + 5 * k : 1 + near * k) / (6 + hypot(b.x - c.x, b.z - c.z))) * noise();
      if (v > best) [best, m.x, m.z] = [v, b.x, b.z];
    }
    // Better drivers are already on their way to the next pile.
    for (const q of s.marks) {
      const v = ((s.plan.size * k * 0.8) / (9 + hypot(q.x - c.x, q.z - c.z))) * (q.at - s.t < WARN + k * 2 ? 1 : 0) * noise();
      if (v > best) [best, m.x, m.z] = [v, q.x, q.z];
    }
    for (const o of s.trucks) {
      if (o === c || o.safe > 0.3 || o.down > 0 || o.scrap < 3 || (o.power === POWER.shield && k > 0.5)) continue;
      const v = ((o.scrap * (0.2 + 0.16 * k)) / (10 + hypot(o.x - c.x, o.z - c.z))) * noise() * (c.cool < 1 ? 1.25 : 0.8);
      if (v > best) [best, m.foe] = [v, o.id];
    }
  }
  let gx = m.x, gz = m.z;
  const foe = s.trucks[m.foe];
  if (foe) {
    const lead = min(0.8, hypot(foe.x - c.x, foe.z - c.z) / 26) * k;
    [gx, gz] = [foe.x + foe.vx * lead, foe.z + foe.vz * lead];
  }
  const dist = hypot(gx - c.x, gz - c.z);
  // Round the dock, never through it.
  const past = c.x > DOCK.x0 - 0.5, over = gx > DOCK.x0 - 0.5;
  if (s.plan.hole && (past || over)) {
    const away = c.z > (DOCK.z0 + DOCK.z1) / 2 ? DOCK.z1 + 5 : DOCK.z0 - 5, beside = c.z > DOCK.z1 || c.z < DOCK.z0;
    if (past && beside && !(over && sign(c.z - 5) === sign(gz - 5))) [gx, gz] = [DOCK.x0 - 5, away];
    else if (over && !past && c.z > DOCK.z0 - 2 && c.z < DOCK.z1 + 2) [gx, gz] = [DOCK.x0 - 4, gz > 5 ? DOCK.z1 + 6 : DOCK.z0 - 6];
  }
  let ax = gx - c.x, az = gz - c.z;
  const al = hypot(ax, az) || 1;
  ax /= al;
  az /= al;
  // Lean away from columns and the kerb ahead.
  const look = 0.55, px = c.x + c.vx * look, pz = c.z + c.vz * look;
  for (const [cx, cz] of s.plan.columns) {
    const d = hypot(px - cx, pz - cz);
    if (d < 4 && dist > 4) {
      const side = sign((c.x - cx) * az - (c.z - cz) * ax) || 1;
      ax += az * side * (1 - d / 4) * 1.6 * (0.4 + k);
      az -= ax * side * (1 - d / 4) * 1.6 * (0.4 + k);
    }
  }
  if (inDock(px, pz, 1.2) && c.x < DOCK.x0 + 0.5) ax -= 1.2 * (0.4 + k);
  const off = turn(atan2(ax, az) - c.h), f = c.vx * sin(c.h) + c.vz * cos(c.h);
  if (m.back > 0) {
    m.back -= DT;
    return { steer: off > 0 ? -1 : 1, go: -1, ram: false };
  }
  m.stuck = abs(f) < 1.6 && s.t > 1 ? m.stuck + DT : 0;
  if (m.stuck > 0.5) {
    m.stuck = 0;
    m.back = 0.55 + r() * 0.4;
  }
  const ram = !!foe && abs(off) < 0.22 && dist < 17 && dist > 3 && r() < k * 0.16;
  return { steer: clamp(off * 2.1 + m.wobble, -1, 1), go: abs(off) > 1.4 && f > 12 && dist < 16 ? -0.6 : 1, ram };
}

/* ---------- badges for the end of a match ---------- */
export interface Tally {
  hits: number;
  best: number;
}
export type BadgeId = "hits" | "steal" | "late";
/** `late`: who took the lead of a round in its last five seconds and kept it. */
export function badges(tally: Tally[], late: number[]): Array<{ id: BadgeId; truck: number; n: number }> {
  const top = (f: (t: Tally) => number) => tally.map((t, i) => [f(t), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])[0];
  const out: ReturnType<typeof badges> = [], hits = top((t) => t.hits), steal = top((t) => t.best);
  if (hits?.[0] > 0) out.push({ id: "hits", truck: hits[1], n: hits[0] });
  if (steal?.[0] > 2) out.push({ id: "steal", truck: steal[1], n: steal[0] });
  if (late.length) out.push({ id: "late", truck: late[late.length - 1], n: 1 });
  return out;
}
/** Whoever snatched this round in its last five seconds, or null. */
export const lateWinner = (s: State) => (s.over && s.leader >= 0 && s.took > s.plan.seconds - 5 ? s.leader : null);

/* ---------- controls and news over the network ---------- */
export const sanitize = (raw: unknown): Controls => {
  const o = (raw ?? {}) as Record<string, unknown>, n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, -1, 1) : 0);
  return { steer: Math.round(n(o.s) * 100) / 100, go: Math.round(n(o.g)), ram: o.r === 1 };
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
type Row = number[];
/** What the server tells everyone, several times a second. Scrap is sent only when it comes or goes; now and then all of it. */
export interface Snap {
  round: number;
  /** Server steps of 1/30 s since this round began. */
  n: number;
  t: number;
  tr: Row[];
  add?: Row[];
  del?: number[];
  all?: Row[];
  marks: Row[];
  s: [leader: number, rng: number, next: number, drops: number, took: number];
  ev?: Event[];
  /** The newest control of each player that has been used, and what every truck is doing. */
  acks: Record<string, number>;
  c: Row[];
}
export const packBit = (b: Bit): Row => [b.id, r3(b.x), r3(b.z), r3(b.fx), r3(b.fz), r3(b.wait), b.crane ? 1 : 0, b.gift];
/** A piece, and when it will have landed. */
export type KnownBit = Bit & { lands: number };
const bitOf = (r: Row, t: number): KnownBit => ({ id: r[0], x: r[1], z: r[2], fx: r[3], fz: r[4], wait: r[5], lands: t + r[5], crane: r[6] === 1, gift: r[7] });
export const packTruck = (c: Truck): Row => [c.x, c.z, c.vx, c.vz, c.h, c.spin, c.scrap, c.ram, c.cool, c.safe, c.shove, c.down, c.hits, c.stolen, c.best, c.leak, c.power, c.left].map(r3);
const truckOf = (r: Row, id: number): Truck => ({ id, x: r[0], z: r[1], vx: r[2], vz: r[3], h: r[4], spin: r[5], scrap: r[6], ram: r[7], cool: r[8], safe: r[9], shove: r[10], down: r[11], hits: r[12], stolen: r[13], best: r[14], leak: r[15], power: r[16], left: r[17] });
/** The state the server had, from its news and the scrap we already knew of. */
export function unpack(plan: RoundPlan, n: Snap, bits: Map<number, KnownBit>): State {
  if (n.all) {
    bits.clear();
    for (const r of n.all) bits.set(r[0], bitOf(r, n.t));
  }
  for (const r of n.add ?? []) bits.set(r[0], bitOf(r, n.t));
  for (const id of n.del ?? []) bits.delete(id);
  return { plan, t: n.t, trucks: n.tr.map(truckOf), bits: [...bits.values()].map(({ lands, ...b }) => ({ ...b, wait: max(0, lands - n.t) })), marks: n.marks.map(([x, z, at]) => ({ x, z, at })), leader: n.s[0], rng: n.s[1], next: n.s[2], drops: n.s[3], took: n.s[4], over: n.t >= plan.seconds };
}

/** A round of a match, from what everyone in the room knows. The server and every phone build the same one. */
export function roundOf(m: { seed: number; level: number; trucks: string[]; places: number[]; seconds: number }, round: number): State {
  const s = newRound(m.seed + round * 101, m.trucks.length, m.places[round], m.level + round);
  if (m.seconds !== s.plan.seconds) Object.assign(s.plan, { seconds: m.seconds, trouble: min(s.plan.trouble, m.seconds * 0.6) });
  return s;
}
/** Computers that fill a small group up to this many trucks: two alone are dull. */
export const FILL = 4;
export const EXTRA_NAMES = ["Rusty", "Bolt", "Sparky"];
