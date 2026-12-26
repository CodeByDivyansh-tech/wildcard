import { describe, expect, it } from "vitest";
import {
  HOME,
  YARD,
  applyMove,
  applyRoll,
  botChoose,
  globalSquare,
  legalTokens,
  newLudo,
  seatsFor,
  type Difficulty,
  type LudoState,
} from "./ludo";

function roll(s: LudoState, d: number) {
  const r = applyRoll(s, s.turn, d, s.turnNo);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
function move(s: LudoState, t: number) {
  const r = applyMove(s, s.turn, t, s.turnNo);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
/** Seeded random numbers so simulations are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("Ludo rules", () => {
  it("seats two players opposite each other", () => {
    expect(seatsFor(2)).toEqual([0, 2]);
    expect(seatsFor(4)).toEqual([0, 1, 2, 3]);
  });

  it("needs a 6 to leave the yard; otherwise the turn passes", () => {
    let s = newLudo([0, 2]);
    s = roll(s, 3);
    expect(s.lastEvent).toBe("pass");
    expect(s.turn).toBe(2);
    s = roll(s, 6);
    expect(legalTokens(s)).toEqual([0, 1, 2, 3]);
    s = move(s, 0);
    expect(s.tokens[2][0]).toBe(0);
    expect(s.turn).toBe(2); // a 6 gives another roll
  });

  it("three sixes in a row forfeit the turn", () => {
    let s = newLudo([0, 2]);
    s = move(roll(s, 6), 0);
    s = move(roll(s, 6), 0);
    s = roll(s, 6);
    expect(s.lastEvent).toBe("forfeit");
    expect(s.turn).toBe(2);
    expect(s.tokens[0][0]).toBe(6);
  });

  it("captures an opponent on an unsafe square and grants another roll", () => {
    let s = newLudo([0, 2]);
    // put red token 0 at progress 4 (global 4) and yellow token 0 at global 1 (yellow progress 27)
    s.tokens[0][0] = 4;
    s.tokens[2][0] = 27;
    expect(globalSquare(2, 27)).toBe(1);
    s.turn = 2;
    s = roll(s, 3); // yellow 27 -> 30 = global 4
    s = move(s, 0);
    expect(s.tokens[0][0]).toBe(YARD);
    expect(s.lastMove?.captured).toHaveLength(1);
    expect(s.turn).toBe(2);
  });

  it("never captures on a safe square", () => {
    let s = newLudo([0, 2]);
    s.tokens[0][0] = 8; // global 8 is a star square
    s.tokens[2][0] = 30; // global 4
    s.turn = 2;
    s = move(roll(s, 4), 0); // lands on global 8
    expect(s.tokens[0][0]).toBe(8);
    expect(s.lastMove?.captured).toHaveLength(0);
    expect(s.turn).toBe(0);
  });

  it("home column is private and home needs an exact roll", () => {
    let s = newLudo([0, 2]);
    s.tokens[0] = [54, YARD, YARD, YARD];
    s = roll(s, 3);
    expect(s.lastEvent).toBe("pass"); // 54 + 3 = 57 overshoots
    s.turn = 0;
    s = roll(s, 2);
    s = move(s, 0);
    expect(s.tokens[0][0]).toBe(HOME);
    expect(s.turn).toBe(0); // reaching home gives another roll
  });

  it("the first player home with every token wins; the rest are ranked by distance", () => {
    let s = newLudo([0, 1, 2], 2);
    s.tokens[0] = [HOME, 55];
    s.tokens[1] = [20, 10];
    s.tokens[2] = [40, 30];
    s = move(roll(s, 1), 1);
    expect(s.winner).toBe(0);
    expect(s.ranking).toEqual([0, 2, 1]);
    expect(applyRoll(s, s.turn, 4, s.turnNo)).toEqual({ ok: false, error: "game_over" });
  });

  it("rejects out-of-turn, stale, unrolled, repeated and illegal actions", () => {
    let s = newLudo([0, 2]);
    expect(applyRoll(s, 2, 6, 0)).toEqual({ ok: false, error: "not_your_turn" });
    expect(applyRoll(s, 0, 6, 9)).toEqual({ ok: false, error: "stale_turn" });
    expect(applyMove(s, 0, 0, 0)).toEqual({ ok: false, error: "must_roll_first" });
    s = roll(s, 6);
    expect(applyRoll(s, 0, 6, s.turnNo)).toEqual({ ok: false, error: "already_rolled" });
    expect(applyMove(s, 0, 7, s.turnNo)).toEqual({ ok: false, error: "bad_token" });
    const before = s.turnNo;
    s = move(s, 0);
    expect(applyMove(s, 0, 0, before)).toEqual({ ok: false, error: "stale_turn" }); // a double tap
    s = roll(s, 2);
    s.tokens[0] = [0, YARD, YARD, YARD];
    expect(applyMove(s, 0, 1, s.turnNo)).toEqual({ ok: false, error: "illegal_move" }); // yard token without a 6
  });
});

describe("Ludo computer players", () => {
  function playOut(difficulties: Difficulty[], seed: number, tokens = 4) {
    const r = rng(seed);
    let s = newLudo(seatsFor(difficulties.length), tokens);
    const levelOf = Object.fromEntries(s.seats.map((seat, i) => [seat, difficulties[i]]));
    let steps = 0;
    while (s.winner === null) {
      if (++steps > 20000) throw new Error("game did not finish");
      const dice = 1 + Math.floor(r() * 6);
      s = roll(s, dice);
      if (s.awaitingMove) {
        const legal = legalTokens(s);
        const pick = botChoose(s, levelOf[s.turn], r);
        if (!legal.includes(pick)) throw new Error(`bot picked illegal token ${pick}`); // never an illegal move
        s = move(s, pick);
      }
      // invariants after every step
      for (const seat of s.seats) for (const p of s.tokens[seat]) if (p < YARD || p > HOME) throw new Error(`token out of range: ${p}`);
    }
    return s;
  }

  it("bots only ever make legal moves and every game finishes (300 four-player games)", () => {
    for (let g = 0; g < 300; g++) {
      const s = playOut(["easy", "medium", "hard", "medium"], 1000 + g);
      expect(s.ranking).toHaveLength(4);
      expect(s.tokens[s.winner!].every((p) => p === HOME)).toBe(true);
    }
  }, 120_000);

  it("difficulty matters: hard beats easy most of the time (400 two-player games)", () => {
    let hardWins = 0;
    for (let g = 0; g < 400; g++) {
      // alternate who goes first so the first-move advantage cancels out
      const hardFirst = g % 2 === 0;
      const s = playOut(hardFirst ? ["hard", "easy"] : ["easy", "hard"], 5000 + g);
      const hardSeat = hardFirst ? 0 : 2;
      if (s.winner === hardSeat) hardWins++;
    }
    expect(hardWins / 400).toBeGreaterThan(0.6);
    console.log(`hard beat easy in ${hardWins}/400 games`);
  }, 120_000);

  it("medium sits between: beats easy, loses to hard (400 games each)", () => {
    const rate = (a: Difficulty, b: Difficulty, base: number) => {
      let aWins = 0;
      for (let g = 0; g < 400; g++) {
        const aFirst = g % 2 === 0;
        const s = playOut(aFirst ? [a, b] : [b, a], base + g);
        if (s.winner === (aFirst ? 0 : 2)) aWins++;
      }
      return aWins / 400;
    };
    const mVsE = rate("medium", "easy", 9000);
    const hVsM = rate("hard", "medium", 13000);
    console.log(`medium beat easy ${Math.round(mVsE * 100)}%, hard beat medium ${Math.round(hVsM * 100)}%`);
    expect(mVsE).toBeGreaterThan(0.55);
    expect(hVsM).toBeGreaterThan(0.5);
  }, 120_000);
});
