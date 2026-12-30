import { describe, expect, it } from "vitest";
import * as R from "./rumble";

/** Plays a whole round with computers. */
function round(seed: number, n: number, place: number, level = 1, look?: (s: R.State, ev: R.Event[]) => void) {
  const s = R.newRound(seed, n, place, level), minds = s.trucks.map((_, i) => R.newMind(0.6, seed + i));
  while (!s.over) { const ev = R.step(s, s.trucks.map((_, i) => R.drive(s, i, minds[i]))); look?.(s, ev); }
  return s;
}

describe("Rust Rumble rules", () => {
  it("gives the same round for the same seed and controls", () => {
    for (const place of [0, 1, 2]) expect(JSON.stringify(round(42, 6, place))).toBe(JSON.stringify(round(42, 6, place)));
  });
  it("keeps every truck and piece inside the arena, in every place and layout", () => {
    for (const place of [0, 1, 2]) for (const seed of [1, 2, 3])
      round(seed, 8, place, 4, (s) => {
        const ok = s.trucks.every((c) => Math.abs(c.x) < 20.2 && Math.abs(c.z) < 34.2 && Number.isFinite(c.vx + c.vz + c.h + c.spin) && c.scrap >= 0) && s.bits.every((b) => Math.abs(b.x) <= 20 && Math.abs(b.z) <= 34);
        if (!ok) expect({ place, seed, t: s.t }).toBe("inside");
      });
  });
  it("starts nobody inside a column, the dock or the hold", () => {
    for (const place of [0, 1, 2]) for (let seed = 0; seed < 30; seed++) {
      const s = R.newRound(seed, 8, place, 1 + (seed % 4));
      for (const c of s.trucks) { if (s.plan.hole) expect(R.inDock(c.x, c.z)).toBe(false); for (const [x, z] of s.plan.columns) expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(R.COLUMN + 1); }
    }
  });
  it("moves scrap from the one who is hit, and the shield stops one hit", () => {
    const meet = (power: number) => {
      const s = R.newRound(7, 2, 1); s.bits = []; s.marks = [];
      Object.assign(s.trucks[0], { x: -8, z: 8, h: Math.PI / 2, vx: 25, vz: 0, safe: 0 }); Object.assign(s.trucks[1], { x: -3, z: 8, h: 0, vx: 0, vz: 0, scrap: 9, safe: 0, power, left: 9 });
      const ev: R.Event[] = []; for (let i = 0; i < 20; i++) ev.push(...R.step(s, [{ steer: 0, go: 1, ram: false }, { steer: 0, go: 0, ram: false }]));
      return { s, ev };
    };
    const plain = meet(0), hit = plain.ev.find((e) => e.k === "hit"); expect(hit && hit.k === "hit" && hit.lost).toBeGreaterThan(2); expect(plain.s.trucks[1].scrap).toBeLessThan(9);
    const safe = meet(R.POWER.shield); expect(safe.ev.some((e) => e.k === "block")).toBe(true); expect(safe.ev.some((e) => e.k === "hit")).toBe(false); expect(safe.s.trucks[1].scrap).toBe(9); expect(safe.s.trucks[1].power).toBe(0);
  });
  it("counts pieces double in gold time, and pulls them in with a magnet", () => {
    const take = (t: number) => { const s = R.newRound(3, 2, 1); s.t = t; s.marks = []; const c = s.trucks[0]; s.bits = [{ id: 9, x: c.x, z: c.z, fx: c.x, fz: c.z, wait: 0, crane: false, gift: 0 }]; const was = c.scrap; R.step(s, []); return c.scrap - was; };
    expect(take(20)).toBe(1); expect(take(70)).toBe(2);
    const s = R.newRound(3, 2, 1), c = s.trucks[0]; s.marks = []; Object.assign(c, { x: 0, z: 10, power: R.POWER.magnet, left: 5 }); s.bits = [{ id: 9, x: 7, z: 10, fx: 7, fz: 10, wait: 0, crane: false, gift: 0 }]; const was = c.scrap;
    for (let i = 0; i < 40; i++) R.step(s, []); expect(c.scrap).toBe(was + 1);
  });
  it("brings trouble earlier at a higher level, and never repeats the same three layouts in a row", () => {
    expect(R.newRound(1, 4, 0, 3).plan.trouble).toBeLessThan(R.newRound(1, 4, 0, 1).plan.trouble);
    expect(new Set([1, 2, 3].map((l) => JSON.stringify(R.newRound(30, 4, 1, l).plan.columns))).size).toBe(3);
  });
  it("lets better drivers win more often, but not always", () => {
    let hard = 0, n = 0;
    for (let g = 0; g < 24; g++) { const s = R.newRound(g * 31, 4, g % 3), m = [0.88, 0.3, 0.3, 0.3].map((k, i) => R.newMind(k, g * 5 + i)); while (!s.over) R.step(s, s.trucks.map((_, i) => R.drive(s, i, m[i]))); n++; if (R.ranking(s)[0].id === 0) hard++; }
    expect(hard / n).toBeGreaterThan(0.3); expect(hard).toBeLessThan(n);
  }, 20_000);
  it("sends a state that a phone can rebuild", () => {
    const s = round(5, 4, 0, 1), bits = new Map(); s.t = 40; s.over = false;
    const n: R.Snap = { round: 0, n: 1, t: s.t, tr: s.trucks.map(R.packTruck), all: s.bits.map(R.packBit), marks: s.marks.map((m) => [m.x, m.z, m.at]), s: [s.leader, s.rng, s.next, s.drops, s.took], acks: {}, c: [] };
    const got = R.unpack(s.plan, JSON.parse(JSON.stringify(n)), bits); expect(got.trucks.length).toBe(4); expect(got.bits.length).toBe(s.bits.length);
    got.trucks.forEach((c, i) => { expect(c.x).toBeCloseTo(s.trucks[i].x, 2); expect(c.scrap).toBe(s.trucks[i].scrap); });
  });
  it("cleans up controls from anyone", () => {
    expect(R.sanitize({ s: 99, g: "x", r: 5 })).toEqual({ steer: 1, go: 0, ram: false }); expect(R.sanitize(null)).toEqual({ steer: 0, go: 0, ram: false }); expect(R.sanitize({ s: NaN, g: -7, r: 1 })).toEqual({ steer: 0, go: -1, ram: true });
  });
});
