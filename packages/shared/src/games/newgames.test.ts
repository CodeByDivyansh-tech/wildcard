import { describe, expect, it } from "vitest";
import * as Carrom from "./carrom";
import * as Clash from "./clash";
import * as Imposter from "./imposter";
import * as Quiz from "./quiz";
import * as Snakes from "./snakes";
import { incompatibility } from "./meta";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("Snakes & Ladders: roll two dice, use one", () => {
  const ok = (r: ReturnType<typeof Snakes.applyRoll>) => {
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  it("climbs ladders, slides down snakes, needs an exact roll for 100", () => {
    let s = ok(Snakes.applyRoll(Snakes.newSnakes(["a", "b"]), 0, [4, 2], 0));
    expect(s.options).toEqual([4, 2]);
    expect(s.pos[0]).toBe(0); // nothing moves until a die is chosen
    s = ok(Snakes.applyChoice(s, 0, 0, s.turnNo));
    expect(s.pos[0]).toBe(14); // ladder 4 → 14
    expect(s.last).toMatchObject({ via: "ladder", dice: 4, other: 2 });
    expect(s.turn).toBe(1);
    s = ok(Snakes.applyChoice(ok(Snakes.applyRoll({ ...s, pos: [14, 13] }, 1, [3, 1], s.turnNo)), 1, 0, s.turnNo + 1));
    expect(s.pos[1]).toBe(6); // 13 + 3 = 16 → snake
    s = ok(Snakes.applyChoice(ok(Snakes.applyRoll({ ...s, pos: [97, 6] }, 0, [5, 3], s.turnNo)), 0, 0, s.turnNo + 1));
    expect(s.pos[0]).toBe(97); // 102 is too far: stay
    expect(s.last?.bounced).toBe(true);
  });

  it("the choice matters: the other die would have won", () => {
    const s = ok(Snakes.applyRoll({ ...Snakes.newSnakes(["a", "b"]), pos: [97, 0] }, 0, [5, 3], 0));
    expect(Snakes.preview(97, 3).to).toBe(100);
    expect(ok(Snakes.applyChoice(s, 0, 1, s.turnNo)).winner).toBe(0);
  });

  it("refuses the wrong person, double taps, choosing before rolling and rolling twice", () => {
    const s = Snakes.newSnakes(["a", "b"]);
    expect(Snakes.applyRoll(s, 1, [3, 4], 0)).toMatchObject({ ok: false, error: "not_your_turn" });
    expect(Snakes.applyRoll(s, 0, [3, 4], 5)).toMatchObject({ ok: false, error: "stale_turn" });
    expect(Snakes.applyChoice(s, 0, 0, 0)).toMatchObject({ ok: false, error: "must_roll" });
    const r = ok(Snakes.applyRoll(s, 0, [3, 5], 0));
    expect(Snakes.applyRoll(r, 0, [6, 6], r.turnNo)).toMatchObject({ ok: false, error: "must_choose" });
    expect(Snakes.applyChoice(r, 1, 0, r.turnNo)).toMatchObject({ ok: false, error: "not_your_turn" });
  });

  it("two the same are played at once; moving with a 6 rolls again, at most twice", () => {
    let s = ok(Snakes.applyRoll(Snakes.newSnakes(["a", "b"]), 0, [2, 2], 0));
    expect(s.pos[0]).toBe(2);
    expect(s.turn).toBe(1);
    for (let i = 0; i < 2; i++) {
      s = ok(Snakes.applyRoll(s, 1, [6, 6], s.turnNo));
      expect(s.turn).toBe(1);
    }
    s = ok(Snakes.applyRoll(s, 1, [6, 6], s.turnNo));
    expect(s.pos[1]).toBe(18);
    expect(s.turn).toBe(0);
  });

  it("always finishes and ranks everyone, and choosing well beats guessing", () => {
    const rand = rng(3);
    const d = () => 1 + Math.floor(rand() * 6);
    let clever = 0;
    for (let g = 0; g < 300; g++) {
      let s = Snakes.newSnakes(["hard", "easy"]);
      let n = 0;
      while (s.winner === null && n++ < 5000) s = ok(s.options ? Snakes.applyChoice(s, s.turn, Snakes.botChoice(s, s.turn ? "easy" : "hard", rand), s.turnNo) : Snakes.applyRoll(s, s.turn, [d(), d()], s.turnNo));
      expect(s.winner).not.toBeNull();
      const rank = Snakes.ranking(s);
      expect(rank[0]).toEqual({ seat: s.winner, place: 1 });
      expect(rank).toHaveLength(2);
      if (s.winner === 0) clever++;
    }
    console.log(`snakes: choosing well won ${clever}/300`);
    expect(clever).toBeGreaterThan(180);
  });
});

describe("Quick Clash", () => {
  it("picks three different challenges, and new ones first", () => {
    const rand = rng(5);
    for (let i = 0; i < 50; i++) {
      const a = Clash.pickModes(rand);
      expect(new Set(a).size).toBe(3);
      const b = Clash.pickModes(rand, new Set(a));
      expect(b.some((m) => a.includes(m))).toBe(false);
    }
  });
  it("every puzzle has exactly one right answer", () => {
    const rand = rng(9);
    for (let i = 0; i < 400; i++) {
      const ink = Clash.makePuzzle("ink", rand);
      expect(Clash.INKS[ink.puzzle!.options![ink.answer]]).toBe(ink.puzzle!.ink);
      expect(ink.puzzle!.text).not.toBe(ink.puzzle!.options![ink.answer]); // the word is always a trick
      const sum = Clash.makePuzzle("sum", rand);
      const [a, op, b] = sum.puzzle!.text!.split(" ");
      const right = op === "+" ? +a + +b : op === "−" ? +a - +b : +a * +b;
      expect(sum.puzzle!.options!.map(Number).filter((x) => x === right)).toHaveLength(1);
      expect(Number(sum.puzzle!.options![sum.answer])).toBe(right);
      const odd = Clash.makePuzzle("odd", rand).puzzle!.cells!;
      const counts = odd.reduce<Record<string, number>>((m, c) => ({ ...m, [c]: (m[c] ?? 0) + 1 }), {});
      expect(Object.values(counts).sort((x, y) => x - y)).toEqual([1, 19]);
      const count = Clash.makePuzzle("count", rand);
      expect(Number(count.puzzle!.options![count.answer])).toBe(count.puzzle!.dots!.length);
      expect(new Set(count.puzzle!.options!).size).toBe(4);
      for (const [x, y] of count.puzzle!.dots!) expect(x > 3 && x < 97 && y > 3 && y < 97).toBe(true);
    }
  });
  it("five seconds: closest wins, early or late", () => {
    expect(Clash.score("clock", 4900)).toBeLessThan(Clash.score("clock", 5200));
    expect(Clash.score("tap", 240)).toBeLessThan(Clash.score("tap", 300));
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
  it("has 40 original questions in each of 6 categories, each with 4 different options and no question twice", () => {
    for (const c of Object.keys(Quiz.QUIZ_CATEGORIES)) expect(Quiz.QUESTIONS.filter((q) => q.cat === c)).toHaveLength(40);
    for (const q of Quiz.QUESTIONS) expect(new Set(q.a.map((x) => x.toLowerCase())).size, q.q).toBe(4);
    expect(new Set(Quiz.QUESTIONS.map((q) => q.q.toLowerCase())).size).toBe(240);
    for (const q of Quiz.QUESTIONS) expect(q.q.length, q.q).toBeLessThanOrEqual(85); // longer ones don't fit a small phone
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
  it("a room sees every question once before any comes back", () => {
    const seen = new Set<string>();
    const all = Object.keys(Quiz.QUIZ_CATEGORIES) as Quiz.QuizCategory[];
    for (let game = 0; game < 24; game++) {
      const qs = Quiz.pickQuestions(all.slice(0, 5), 10, rng(game + 1), seen);
      for (const q of qs) {
        if (game < 20) expect(seen.has(q.id)).toBe(false); // 5 categories × 40 = 20 games of 10
        seen.add(q.id);
      }
      expect(qs).toHaveLength(10);
    }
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
  it("has 25 different words in every category, each with clues that never give the word away", () => {
    for (const [cat, words] of Object.entries(Imposter.IMPOSTER_WORDS)) {
      expect(new Set(words.map((w) => w.word)).size).toBe(25);
      expect(Imposter.BLUFFS[cat].length).toBeGreaterThan(2);
      for (const w of words) {
        expect(new Set(w.clues).size, w.word).toBe(4);
        for (const c of w.clues) expect(w.word.toLowerCase().includes(c.toLowerCase()), `${w.word}: ${c}`).toBe(false);
      }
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
