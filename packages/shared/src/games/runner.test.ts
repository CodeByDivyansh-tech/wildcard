import { describe, expect, it } from "vitest";
import * as Ch from "./challenge";
import { mulberry32 } from "./rng";
import * as Run from "./runner";

const flat = (): Run.RunState => {
  const s = Run.createRun(1);
  s.rows = [];
  s.decks = [];
  s.gaps = [];
  s.coinList = [];
  s.pickups = [];
  s.nextZ = 1e9; // nothing new is built
  return s;
};
const go = (s: Run.RunState, n: number) => {
  for (let i = 0; i < n; i++) Run.step(s);
};
const wall = (z: number, cells: Run.Cell[]): Run.Row => ({ z, cells, look: 0, full: false });

describe("Terrace Dash", () => {
  it("every run can be finished: a careful runner gets through 1,000 seeds without a single crash", () => {
    let knocks = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const s = Run.createRun(seed * 7919 + 3);
      while (!s.crashed && s.tick < Run.MAX_TICKS) {
        const a = Run.advise(s);
        if (a) Run.act(s, a);
        Run.step(s);
        if (s.events.includes("stumble")) knocks++;
        s.events.length = 0;
      }
      expect(s.crashed, `seed ${seed} ended at ${s.dist.toFixed(0)} m on ${s.crashCell}`).toBe(false);
    }
    expect(knocks).toBeLessThan(20);
  }, 120_000);

  it("changing lanes alone never gets past 400 m", () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = Run.createRun(seed * 13 + 1);
      while (!s.crashed && s.tick < Run.MAX_TICKS) {
        const a = Run.advise(s);
        if (a === "L" || a === "R") Run.act(s, a);
        Run.step(s);
      }
      expect(s.dist, `seed ${seed}`).toBeLessThan(400);
    }
  });

  it("the first 150 m are gentle and each building brings something new", () => {
    for (let seed = 0; seed < 50; seed++) {
      const s = Run.createRun(seed);
      expect(s.rows.filter((r) => r.z < 150 && r.full)).toHaveLength(0);
      expect(s.rows[0].z).toBeGreaterThan(30);
    }
    const s = Run.createRun(5), themes = new Set<string>();
    while (s.tick < Run.MAX_TICKS && !s.crashed) {
      const a = Run.advise(s);
      if (a) Run.act(s, a);
      Run.step(s);
      for (const r of s.roofs) themes.add(r.theme);
    }
    expect(themes.size).toBe(4);
    expect(s.stats.gaps).toBeGreaterThan(15);
    expect(s.stats.decks).toBeGreaterThan(3);
    expect(s.stats.powers).toBeGreaterThan(3);
  });

  it("the server gets the same score from the moves as the phone did, for 300 runs with pick-ups", () => {
    for (let k = 0; k < 300; k++) {
      const level = (["easy", "medium", "hard"] as const)[k % 3];
      const bot = Run.botRun(k * 101, level, 60 * 110, mulberry32(k));
      const again = Run.simulateRun(k * 101, JSON.parse(JSON.stringify(bot.inputs)), 60 * 110);
      expect(again.score).toBe(bot.score);
      expect(again.ticks).toBe(bot.ticks);
    }
  });

  it("jumps clear a low thing, slides clear a high one, and nothing clears a wall", () => {
    const meet = (cell: Run.Cell, a: Run.Action | null, before = 2.4) => {
      const s = flat();
      s.rows = [wall(12, ["none", cell, "none"])];
      while (s.dist < 12 - before) Run.step(s);
      if (a) Run.act(s, a);
      while (s.dist < 13 && !s.crashed) Run.step(s);
      return s;
    };
    expect(meet("low", "J").crashed).toBe(false);
    expect(meet("low", null).crashed).toBe(true);
    expect(meet("high", "S").crashed).toBe(false);
    expect(meet("high", "J").crashed).toBe(true);
    expect(meet("block", "J").crashed).toBe(true);
    expect(meet("block", "L").crashed).toBe(false);
    // Leaving a wall's lane at the last moment is worth points; clipping a low thing is only a stumble.
    expect(meet("block", "L", 1).stats.close).toBe(1);
    const clip = meet("low", "J", 1.0);
    expect(clip.crashed).toBe(false);
    expect(clip.stumble).toBeGreaterThan(0);
  });

  it("a street has to be jumped, and an umbrella saves you once", () => {
    const s = flat();
    s.gaps = [{ z: 10, len: 5 }];
    go(s, 90);
    expect(s.crashCell).toBe("gap");
    const j = flat();
    j.gaps = [{ z: 10, len: 5 }];
    while (j.dist < 9) Run.step(j);
    Run.act(j, "J");
    go(j, 60);
    expect(j.crashed).toBe(false);
    expect(j.stats.gaps).toBe(1);
    const u = flat();
    u.power.umbrella = true;
    u.gaps = [{ z: 10, len: 5 }, { z: 60, len: 5 }];
    while (u.dist < 40) Run.step(u);
    expect(u.crashed).toBe(false);
    expect(u.power.umbrella).toBe(false);
    go(u, 120);
    expect(u.crashCell).toBe("gap");
  });

  it("raised roofs: up the ramp, off the end, and a knock from the side", () => {
    const s = flat();
    s.decks = [{ z0: 10, z1: 30, lane: 1, ramp: true }];
    while (s.dist < 20) Run.step(s);
    expect(s.y).toBeCloseTo(Run.DECK_H, 5);
    expect(s.air).toBe(false);
    while (s.dist < 40) Run.step(s);
    expect(s.y).toBe(0);
    expect(s.crashed).toBe(false);
    const k = flat();
    k.decks = [{ z0: 5, z1: 60, lane: 0, ramp: false }];
    while (k.dist < 12) Run.step(k);
    Run.act(k, "L");
    expect(k.lane).toBe(1);
    expect(k.stumble).toBeGreaterThan(0);
    expect(k.crashed).toBe(false);
    go(k, 20);
    Run.act(k, "L"); // twice in a row is once too often
    expect(k.crashed).toBe(true);
    const f = flat();
    f.decks = [{ z0: 10, z1: 30, lane: 1, ramp: false }];
    go(f, 90);
    expect(f.crashCell).toBe("deck");
  });

  it("a move pressed a moment early still happens; one pressed far too early doesn't", () => {
    const early = (ticks: number) => {
      const s = flat();
      Run.act(s, "J");
      while (s.air && !(s.vy < 0 && s.y < Math.abs(s.vy) * (ticks / 60))) Run.step(s);
      Run.act(s, "J");
      let again = false;
      for (let i = 0; i < 25; i++) {
        Run.step(s);
        if (!s.air) again = false;
        else if (s.stats.jumps === 2) again = true;
      }
      return again;
    };
    expect(early(5)).toBe(true);
    expect(early(16)).toBe(false);
  });

  it("clean moves raise the multiplier, a stumble takes it away, and double points double", () => {
    const s = flat();
    s.rows = Array.from({ length: 14 }, (_, i) => wall(20 + i * 14, ["low", "low", "low"]));
    while (s.dist < 210 && !s.crashed) {
      const a = Run.advise(s);
      if (a) Run.act(s, a);
      Run.step(s);
    }
    expect(s.crashed).toBe(false);
    expect(Run.multiplier(s)).toBe(3);
    const p = s.points;
    s.power.double = 60;
    go(s, 10);
    const with2 = s.points - p, q = s.points;
    s.power.double = 0;
    go(s, 10);
    expect(with2 / (s.points - q)).toBeCloseTo(2, 1);
    s.decks = [{ z0: s.dist - 5, z1: s.dist + 30, lane: 0, ramp: false }];
    Run.act(s, "L");
    expect(Run.multiplier(s)).toBe(1);
  });

  it("a kite carries you over everything and never drops you on something you can't avoid", () => {
    const s = flat();
    s.pickups = [{ z: 6, lane: 1, y: 0.95, taken: false, kind: "kite" }];
    s.rows = [15, 25, 35, 45].map((z) => wall(z, ["block", "block", "block"]));
    s.gaps = [{ z: 50, len: 5 }];
    while (s.dist < 49 && !s.crashed) Run.step(s);
    expect(s.crashed).toBe(false);
    expect(s.coins).toBeGreaterThan(3);
    // And in real runs, taking every kite is always safe for a careful runner (the 1,000 runs above take them).
  });

  it("a run made with other rules isn't counted, and says why", () => {
    const spec = Ch.makeSpec("runner", 5), bot = Run.botRun(5, "easy", spec.maxTicks, mulberry32(1));
    expect(Ch.verify(spec, { game: "runner", inputs: bot.inputs, rules: Run.RULES }, 1000).ok).toBe(true);
    const old = Ch.verify(spec, { game: "runner", inputs: bot.inputs, rules: 1 }, 1000);
    expect(old.ok).toBe(false);
    expect(old.error).toMatch(/Refresh/);
  });
});
