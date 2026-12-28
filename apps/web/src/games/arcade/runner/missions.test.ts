import { describe, expect, it } from "vitest";
import { type Book, type Counted, goal, progress, rank, settle } from "./missions";

const run = (x: Partial<Record<Counted, number>> = {}): Record<Counted, number> => ({ dist: 0, coins: 0, jumps: 0, slides: 0, close: 0, powers: 0, gaps: 0, decks: 0, flow: 1, score: 0, ...x });
const start = (): Book => ({ next: 3, done: 0, slots: [0, 1, 2].map((i) => ({ i, have: 0 })) });

describe("Terrace Dash goals", () => {
  it("adds jumps up over several runs, but starts coins again each run", () => {
    let b = settle(start(), run({ coins: 12, jumps: 10 }));
    b = settle(b, run({ coins: 20, jumps: 10 }));
    const [coins, jumps] = progress(b, run());
    expect(coins.have).toBe(0);
    expect(jumps.have).toBe(20);
    expect(b.done).toBe(0);
  });

  it("gives a finished goal's place to the next one and leaves the others alone", () => {
    const b = settle(start(), run({ coins: 30, jumps: 5 }));
    expect(b.done).toBe(1);
    expect(b.slots.map((s) => s.i)).toEqual([3, 1, 2]);
    expect(b.slots[1].have).toBe(5);
  });

  it("never asks for more than a three-minute run can give", () => {
    for (let i = 0; i < 200; i++) {
      const g = goal(i);
      expect(g.need).toBeGreaterThan(0);
      if (g.of === "flow") expect(g.need).toBeLessThanOrEqual(5);
      if (g.of === "dist") expect(g.need).toBeLessThanOrEqual(3600);
      // 300 clean runs collected 227 coins and 27,497 points at the very least.
      if (g.of === "coins") expect(g.need).toBeLessThanOrEqual(200);
      if (g.of === "score") expect(g.need).toBeLessThanOrEqual(25000);
    }
    expect(rank(0)).toBe("Newcomer");
    expect(rank(9999)).toBe("Master of the terraces");
  });
});
