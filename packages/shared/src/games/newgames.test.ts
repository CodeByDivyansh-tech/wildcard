import { describe, expect, it } from "vitest";
import * as Carrom from "./carrom";
import * as Imposter from "./imposter";
import * as Quiz from "./quiz";
import * as Snakes from "./snakes";
import { incompatibility } from "./meta";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("Snakes & Ladders", () => {
  it("climbs ladders, slides down snakes, needs an exact roll for 100", () => {
    let s = Snakes.newSnakes(["a", "b"]);
    let r = Snakes.applyRoll(s, 0, 4, 0);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pos[0]).toBe(14); // ladder 4 → 14
    expect(r.state.last?.via).toBe("ladder");
    s = { ...r.state, pos: [14, 13], turn: 1 };
    r = Snakes.applyRoll(s, 1, 3, s.turnNo); // 13 + 3 = 16 → snake to 6
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pos[1]).toBe(6);
    s = { ...r.state, pos: [97, 6], turn: 0 };
    r = Snakes.applyRoll(s, 0, 5, s.turnNo); // 102: bounce, stay
    if (!r.ok) throw new Error(r.error);
    expect(r.state.pos[0]).toBe(97);
    expect(r.state.last?.bounced).toBe(true);
  });

  it("rejects out-of-turn and double taps; a 6 rolls again; three 6s lose the turn", () => {
    const s = Snakes.newSnakes(["a", "b"]);
    expect(Snakes.applyRoll(s, 1, 3, 0)).toMatchObject({ ok: false, error: "not_your_turn" });
    expect(Snakes.applyRoll(s, 0, 3, 5)).toMatchObject({ ok: false, error: "stale_turn" });
    let st = s;
    for (let i = 0; i < 2; i++) {
      const r = Snakes.applyRoll(st, 0, 6, st.turnNo);
      if (!r.ok) throw new Error();
      st = r.state;
      expect(st.turn).toBe(0);
    }
    const before = st.pos[0];
    const r = Snakes.applyRoll(st, 0, 6, st.turnNo);
    if (!r.ok) throw new Error();
    expect(r.state.pos[0]).toBe(before);
    expect(r.state.turn).toBe(1);
  });

  it("always finishes and ranks everyone", () => {
    const rand = rng(3);
    for (let g = 0; g < 200; g++) {
      let s = Snakes.newSnakes(["a", "b", "c", "d", "e", "f"]);
      let n = 0;
      while (s.winner === null && n++ < 5000) {
        const r = Snakes.applyRoll(s, s.turn, 1 + Math.floor(rand() * 6), s.turnNo);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      expect(s.winner).not.toBeNull();
      const rank = Snakes.ranking(s);
      expect(rank[0]).toEqual({ seat: s.winner, place: 1 });
      expect(rank).toHaveLength(6);
    }
  });
});

describe("Carrom", () => {
  it("sets up 9 white, 9 black, the queen and the striker", () => {
    const s = Carrom.newCarrom(["a", "b"]);
    expect(s.discs.filter((d) => d.kind === "w")).toHaveLength(9);
    expect(s.discs.filter((d) => d.kind === "b")).toHaveLength(9);
    expect(s.discs.map((d) => d.id)).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // No two coins overlap.
    const on = s.discs.filter((d) => d.on);
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) expect(Math.hypot(on[i].x - on[j].x, on[i].y - on[j].y)).toBeGreaterThan(Carrom.COIN_R * 2 - 0.01);
  });

  it("physics is deterministic: the same shot gives the same result (server and phones agree)", () => {
    const s = Carrom.newCarrom(["a", "b"]);
    const shot = { pos: 0.1, angle: -0.05, power: 0.9 };
    const a = Carrom.simulate(s.discs, 0, shot);
    const b = Carrom.simulate(s.discs, 0, shot, 3);
    expect(a.discs).toEqual(b.discs);
    expect(a.pocketed).toEqual(b.pocketed);
    // Things moved, and everything came to rest inside the board.
    expect(a.discs.some((d, i) => d.on && (d.x !== s.discs[i].x || d.y !== s.discs[i].y))).toBe(true);
    for (const d of a.discs) if (d.on) expect(d.x >= 0 && d.x <= Carrom.SIZE && d.y >= 0 && d.y <= Carrom.SIZE).toBe(true);
  });

  it("validates shots and turns", () => {
    const s = Carrom.newCarrom(["a", "b"]);
    expect(Carrom.applyShot(s, 1, { pos: 0, angle: 0, power: 0.5 }, 0)).toMatchObject({ ok: false, error: "not_your_turn" });
    expect(Carrom.applyShot(s, 0, { pos: 0, angle: 3, power: 0.5 }, 0)).toMatchObject({ ok: false, error: "bad_shot" });
    expect(Carrom.applyShot(s, 0, { pos: 0, angle: 0, power: 0.5 }, 9)).toMatchObject({ ok: false, error: "stale_turn" });
  });

  it("pocketing the striker is a foul and returns a pocketed coin", () => {
    const s = Carrom.newCarrom(["a", "b"]);
    // Give white one pocketed coin, then shoot the striker straight into the bottom-left pocket region.
    s.discs[2].on = false;
    // Clear the path: put remaining coins far away isn't needed; aim hard left along the baseline.
    let found = false;
    for (let a = -1.5; a <= -1.0 && !found; a += 0.01) {
      const r = Carrom.applyShot(s, 0, { pos: -1, angle: a, power: 1 }, 0);
      if (r.ok && r.state.last?.foul) {
        found = true;
        expect(r.state.turn).toBe(1);
        expect(r.state.discs[2].on || r.state.discs.filter((d) => d.kind === "w" && d.on).length === 9).toBe(true);
      }
    }
    expect(found).toBe(true);
  });

  it("computer players finish games and pocket coins (hard beats easy most of the time)", () => {
    const rand = rng(11);
    let hardWins = 0;
    const games = 12;
    for (let g = 0; g < games; g++) {
      let s = Carrom.newCarrom(["h", "e"]);
      let shots = 0;
      while (s.winner === null && shots++ < 200) {
        const level = s.turn === 0 ? "hard" : "easy";
        const r = Carrom.applyShot(s, s.turn, Carrom.botShot(s, level, rand), s.turnNo);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      expect(s.winner).not.toBeNull();
      if (s.winner === 0) hardWins++;
    }
    console.log(`carrom: hard won ${hardWins}/${games}`);
    expect(hardWins).toBeGreaterThan(games / 2);
  }, 120_000);
});

describe("Quiz", () => {
  it("has 12 original questions in each of 6 categories, each with 4 different options", () => {
    for (const c of Object.keys(Quiz.QUIZ_CATEGORIES)) expect(Quiz.QUESTIONS.filter((q) => q.cat === c)).toHaveLength(12);
    for (const q of Quiz.QUESTIONS) expect(new Set(q.a).size).toBe(4);
    expect(new Set(Quiz.QUESTIONS.map((q) => q.id)).size).toBe(Quiz.QUESTIONS.length);
  });
  it("scores 500 + speed bonus for right answers, 0 for wrong", () => {
    expect(Quiz.answerPoints(true, 0)).toBe(1000);
    expect(Quiz.answerPoints(true, Quiz.QUESTION_MS)).toBe(500);
    expect(Quiz.answerPoints(false, 100)).toBe(0);
  });
  it("mixes categories and never repeats a question", () => {
    const qs = Quiz.pickQuestions(["cricket", "science"], 10, rng(2));
    expect(new Set(qs.map((q) => q.id)).size).toBe(10);
    expect(qs.filter((q) => q.cat === "cricket")).toHaveLength(5);
  });
});

describe("Imposter", () => {
  it("cleans clues", () => {
    expect(Imposter.cleanClue("  <b>Spicy</b>!!  ")).toBe("bSpicyb");
    expect(Imposter.cleanClue("x".repeat(50))).toHaveLength(20);
    expect(Imposter.cleanClue("   ")).toBeNull();
    expect(Imposter.cleanClue(42)).toBeNull();
  });
  it("needs a clear majority to vote someone out", () => {
    expect(Imposter.tallyVotes({ a: "c", b: "c", c: "a" }).out).toBe("c");
    expect(Imposter.tallyVotes({ a: "c", b: "a" }).out).toBeNull();
    expect(Imposter.tallyVotes({ a: "skip", b: "skip", c: "a" }).out).toBeNull();
  });
  it("every category has at least 6 words, each with clues and bluffs", () => {
    for (const [cat, words] of Object.entries(Imposter.IMPOSTER_WORDS)) {
      expect(words.length).toBeGreaterThanOrEqual(6);
      expect(Imposter.BLUFFS[cat].length).toBeGreaterThan(2);
      for (const w of words) expect(w.clues.length).toBeGreaterThan(2);
    }
  });
});

describe("Player-count compatibility", () => {
  it("explains why a game can't be played", () => {
    expect(incompatibility("carrom", 3)).toMatch(/exactly 2 or 4/);
    expect(incompatibility("four", 4)).toMatch(/at most 2/);
    expect(incompatibility("imposter", 2)).toMatch(/at least 3/);
    expect(incompatibility("draw", 4)).toMatch(/coming soon/);
    expect(incompatibility("race", 8)).toBeNull();
  });
});
