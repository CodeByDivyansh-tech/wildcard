import { describe, expect, it } from "vitest";
import { applyMove, botMove, legalColumns, newGame, type FourState } from "./four";

function play(cols: number[]): FourState {
  let s = newGame();
  for (const c of cols) {
    const r = applyMove(s, s.turn, c, s.turnNo);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  return s;
}

describe("Four in a Row rules", () => {
  it("drops discs to the lowest empty row and alternates turns", () => {
    const s = play([3, 3]);
    expect(s.board[5][3]).toBe(1);
    expect(s.board[4][3]).toBe(2);
    expect(s.turn).toBe(1);
    expect(s.turnNo).toBe(2);
  });

  it("detects horizontal, vertical and diagonal wins", () => {
    expect(play([0, 0, 1, 1, 2, 2, 3]).winner).toBe(1);
    expect(play([0, 1, 0, 1, 0, 1, 0]).winner).toBe(1);
    // diagonal for player 1: (5,0) (4,1) (3,2) (2,3)
    const diag = play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
    expect(diag.winner).toBe(1);
    expect(diag.line).toHaveLength(4);
  });

  it("rejects out-of-turn, stale, bad and full-column moves", () => {
    const s = newGame();
    expect(applyMove(s, 2, 3, 0)).toEqual({ ok: false, error: "not_your_turn" });
    expect(applyMove(s, 1, 3, 5)).toEqual({ ok: false, error: "stale_turn" });
    expect(applyMove(s, 1, 9, 0)).toEqual({ ok: false, error: "bad_column" });
    const full = play([0, 0, 0, 0, 0, 0]);
    expect(applyMove(full, full.turn, 0, full.turnNo)).toEqual({ ok: false, error: "column_full" });
  });

  it("ignores a repeated action (same turn number sent twice)", () => {
    const s = newGame();
    const first = applyMove(s, 1, 3, 0);
    expect(first.ok).toBe(true);
    if (first.ok) expect(applyMove(first.state, 1, 3, 0)).toEqual({ ok: false, error: "stale_turn" });
  });

  it("rejects moves after the game ends", () => {
    const won = play([0, 1, 0, 1, 0, 1, 0]);
    expect(applyMove(won, won.turn, 5, won.turnNo)).toEqual({ ok: false, error: "game_over" });
    expect(legalColumns(won)).toEqual([]);
  });

  it("bot takes a win and blocks a loss", () => {
    const canWin = play([0, 6, 1, 6, 2]); // player 2 to move; player 1 threatens col 3
    expect(botMove(canWin, 2, () => 0)).toBe(3);
    const s = play([0, 6, 1, 6, 2, 6]); // player 1 to move and can win at col 3
    expect(botMove(s, 1, () => 0)).toBe(3);
  });
});
