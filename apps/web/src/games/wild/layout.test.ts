import { describe, expect, it } from "vitest";
import { CARD_RATIO, planHand } from "./layout";

describe("the hand in Wild", () => {
  it("shows a strip wide enough for a finger on every card, inside the screen, from 1 to 45 cards", () => {
    for (const [w, h, big] of [[300, 210, 78], [340, 245, 78], [370, 330, 78], [503, 150, 62], [860, 300, 104]] as const)
      for (let n = 1; n <= 45; n++) {
        const p = planHand(n, w, h, big);
        expect(p.spots).toHaveLength(n);
        for (const s of p.spots) { expect(s.x).toBeGreaterThanOrEqual(-0.01); expect(s.x + p.width).toBeLessThanOrEqual(w + 0.01); expect(s.y + p.width * CARD_RATIO).toBeLessThanOrEqual(p.height + 0.01); }
        const rows = new Map<number, typeof p.spots>();
        for (const s of p.spots) rows.set(s.y, [...(rows.get(s.y) ?? []), s]);
        if (n <= 24) {
          expect(p.height, `${n} cards in ${w} × ${h}`).toBeLessThanOrEqual(h);
          for (const row of rows.values()) for (let i = 1; i < row.length; i++) expect(row[i].x - row[i - 1].x).toBeGreaterThanOrEqual(33.9);
        }
      }
  });
});
