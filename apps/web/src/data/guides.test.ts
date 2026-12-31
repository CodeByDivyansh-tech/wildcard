import { describe, expect, it } from "vitest";
import { GAMES } from "./games";
import { GUIDES, guideOf } from "./guides";

const live = GAMES.filter((g) => g.status === "live");

describe("How to Play", () => {
  it("has a whole guide for every game that can be played", () => {
    expect(live.length).toBeGreaterThanOrEqual(17);
    for (const { id } of live) {
      const g = guideOf(id)!;
      expect(g, id).toBeDefined();
      expect(g.goal.length, id).toBeGreaterThan(10);
      expect(g.win.length, id).toBeGreaterThan(10);
      expect(g.rules.length, id).toBeGreaterThanOrEqual(2);
      expect(g.phone.length, id).toBeGreaterThan(0);
      expect(g.computer.length, id).toBeGreaterThan(0);
    }
    expect(Object.keys(GUIDES).length).toBe(live.length);
  });

  it("stays short: nobody reads a wall of text before a game", () => {
    for (const [id, g] of Object.entries(GUIDES)) {
      expect(g.rules.length, id).toBeLessThanOrEqual(5);
      const all = [g.goal, g.win, ...g.rules, ...g.special.map((s) => s.text), ...g.phone.flatMap((p) => p.lines), ...g.computer.map((c) => c.text)];
      for (const line of all) expect(line.length, `${id}: ${line}`).toBeLessThanOrEqual(175);
    }
  });

  it("draws every numbered control inside the phone and explains each number", () => {
    for (const [id, g] of Object.entries(GUIDES))
      for (const w of g.phone) {
        for (const s of w.spots) {
          expect(s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100, `${id} ${w.id}`).toBe(true);
          if (s.n) expect(w.lines[s.n - 1], `${id} ${w.id} ${s.n}`).toBeDefined();
          if (s.kind === "button" || s.kind === "side" || s.kind === "board") expect(s.w, `${id} ${w.id}`).toBeGreaterThan(0);
        }
        expect(w.spots.some((s) => s.n === 1), `${id} ${w.id}`).toBe(true);
      }
  });

  it("covers what the big games must explain", () => {
    const text = (id: keyof typeof GUIDES) => JSON.stringify(GUIDES[id]).toLowerCase();
    for (const word of ["gate", "ring", "shark", "touch", "boost", "there is no brake", "armed race", "first at the sea"]) expect(text("sky"), word).toContain(word);
    expect(GUIDES.race.phone.map((p) => p.id)).toEqual(["buttons", "tilt", "drag"]); // the same names as the setting
    for (const word of ["left side to brake", "right side of the screen to go", "checkpoint", "drift"]) expect(text("race"), word).toContain(word);
    for (const word of ["swipe left or right", "jump", "slide", "score", "the run ends", "multiplier"]) expect(text("runner"), word).toContain(word);
  });
});
