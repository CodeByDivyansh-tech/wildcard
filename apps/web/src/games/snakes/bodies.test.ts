import { describe, expect, it } from "vitest";
import * as Snakes from "@toli/shared/games/snakes";
import { ALL_BODIES, BODIES } from "./bodies";

const centre = (n: number) => {
  const k = n - 1, row = Math.floor(k / 10), col = row % 2 === 0 ? k % 10 : 9 - (k % 10);
  return [col * 100 + 50, (9 - row) * 100 + 50];
};

describe("the snakes in the picture", () => {
  it("are the snakes of the rules, head and tail on the right squares", () => {
    expect(Object.keys(BODIES).sort()).toEqual(Object.keys(Snakes.SNAKES).sort());
    for (const [head, tail] of Object.entries(Snakes.SNAKES)) {
      const b = BODIES[Number(head)];
      expect(b[0]).toEqual(centre(Number(head)));
      expect(b[b.length - 1]).toEqual(centre(tail));
    }
  });
  it("lie on the board without a jump", () => {
    for (const b of Object.values(BODIES))
      b.forEach(([x, y], i) => {
        expect(x > 10 && x < 990 && y > 10 && y < 990).toBe(true);
        if (i) expect(Math.hypot(x - b[i - 1][0], y - b[i - 1][1])).toBeLessThan(45);
      });
  });
  it("match the rules on all three boards", () => {
    Snakes.BOARDS.forEach((board, k) => {
      const bodies = ALL_BODIES[k];
      expect(Object.keys(bodies).sort(), board.name).toEqual(Object.keys(board.snakes).sort());
      for (const [head, tail] of Object.entries(board.snakes)) {
        const b = bodies[Number(head)];
        expect(b[0]).toEqual(centre(Number(head)));
        expect(b[b.length - 1]).toEqual(centre(tail));
        b.forEach(([x, y], i) => {
          expect(x > 0 && x < 1000 && y > 0 && y < 1000).toBe(true);
          if (i) expect(Math.hypot(x - b[i - 1][0], y - b[i - 1][1])).toBeLessThan(45);
        });
      }
      // No square is the end of two things, and nothing leads to another start.
      const ends = [...Object.entries(board.ladders), ...Object.entries(board.snakes)].flat().map(Number);
      expect(new Set(ends).size, board.name).toBe(ends.length);
      for (const [a, b] of Object.entries(board.ladders)) expect(b).toBeGreaterThan(Number(a));
      for (const [a, b] of Object.entries(board.snakes)) expect(b).toBeLessThan(Number(a));
    });
  });
});
