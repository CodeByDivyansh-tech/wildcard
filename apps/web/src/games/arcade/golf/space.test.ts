import { describe, expect, it } from "vitest";
import * as G from "@toli/shared/games/golf";
import { DEEP, level, openness, sandLevel, stand, toCourse, toWorld } from "./space";

describe("the 3D golf course", () => {
  it("puts every spot of the course sheet in one place and back", () => {
    for (const [x, y] of [[0, 0], [200, 320], [37, 251], [100, 160]]) {
      const [a, b] = toWorld(x, y), c = toCourse(a, b);
      expect(c.x).toBeCloseTo(x, 9);
      expect(c.y).toBeCloseTo(y, 9);
    }
  });
  it("shows the whole green and the flag in every picture shape", () => {
    for (const aspect of [0.5, 0.655, 0.8, 1, 1.04, 1.4, 2]) {
      const s = stand(aspect, 0.5), tv = Math.tan(s.fov / 2), sin = Math.sin(s.pitch), cos = Math.cos(s.pitch);
      for (const [x, y, z] of [[-1, 0, -1.6], [1, 0, -1.6], [-1, 0, 1.6], [1, 0, 1.6], [0.9, 0.5, -1.35]]) {
        const along = s.far - (y * sin + (z - s.aim) * cos), over = (y * cos - (z - s.aim) * sin) / (along * tv), side = x / (along * tv * aspect);
        expect(Math.abs(over), `${aspect} ${x},${z}`).toBeLessThan(1);
        expect(Math.abs(side), `${aspect} ${x},${z}`).toBeLessThan(1);
      }
    }
  });
  it("keeps cups and tees out of the sand's slope and never lifts the ball", () => {
    for (const h of G.HOLES) {
      expect(level(h, h.cup.x, h.cup.y)).toBe(0);
      expect(level(h, h.tee.x, h.tee.y)).toBe(0);
      for (const s of h.sand) {
        const mid = sandLevel(s, s.x + s.w / 2, s.y + s.h / 2);
        expect(mid).toBeLessThan(-0.03);
        expect(mid).toBeGreaterThanOrEqual(-DEEP);
        expect(level(h, s.x + s.w / 2, s.y + s.h / 2)).toBe(mid);
      }
    }
  });
  it("is darker beside a wall than in the open", () => {
    const h = G.HOLES[1];
    expect(openness(h, 70, 149)).toBeLessThan(openness(h, 70, 100) - 0.2);
    for (const q of G.HOLES) expect(openness(q, q.cup.x, q.cup.y)).toBeGreaterThan(0.4);
  });
});
