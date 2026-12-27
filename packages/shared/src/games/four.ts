/**
 * Four in a Row: pure rules, no UI, no network.
 * The same module will run inside the Colyseus room in Phase 3; the client
 * only uses it to highlight legal moves.
 */
export const COLS = 7;
export const ROWS = 6;
export type Cell = 0 | 1 | 2; // 0 empty, 1 first player, 2 second player
export type Board = Cell[][]; // board[row][col], row 0 is the top

export interface FourState {
  board: Board;
  turn: 1 | 2;
  turnNo: number;
  winner: 0 | 1 | 2 | "draw";
  line: Array<[number, number]> | null;
  lastMove: { row: number; col: number } | null;
}

export type MoveError = "game_over" | "not_your_turn" | "bad_column" | "column_full" | "stale_turn";

/** `turnNo` carries on from the last game of a match, so a late tap can never count in the next one. */
export function newGame(turn: 1 | 2 = 1, turnNo = 0): FourState {
  return { board: Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0)), turn, turnNo, winner: 0, line: null, lastMove: null };
}

export function legalColumns(s: FourState): number[] {
  if (s.winner) return [];
  return [...Array(COLS).keys()].filter((c) => s.board[0][c] === 0);
}

export function dropRow(board: Board, col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (board[r][col] === 0) return r;
  return -1;
}

const DIRS: Array<[number, number]> = [[0, 1], [1, 0], [1, 1], [1, -1]];

export function findLine(board: Board, row: number, col: number): Array<[number, number]> | null {
  const who = board[row][col];
  if (!who) return null;
  for (const [dr, dc] of DIRS) {
    const cells: Array<[number, number]> = [[row, col]];
    for (const sign of [1, -1]) {
      let r = row + dr * sign, c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === who) {
        cells.push([r, c]);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

/**
 * Validate and apply a move. `expectedTurnNo` is the turn number the client
 * saw; a mismatch means a stale or repeated action and is rejected.
 */
export function applyMove(s: FourState, player: 1 | 2, col: number, expectedTurnNo: number): { ok: true; state: FourState } | { ok: false; error: MoveError } {
  if (s.winner) return { ok: false, error: "game_over" };
  if (expectedTurnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (player !== s.turn) return { ok: false, error: "not_your_turn" };
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return { ok: false, error: "bad_column" };
  const row = dropRow(s.board, col);
  if (row < 0) return { ok: false, error: "column_full" };
  const board = s.board.map((r) => r.slice()) as Board;
  board[row][col] = player;
  const line = findLine(board, row, col);
  const full = board[0].every((c) => c !== 0);
  return {
    ok: true,
    state: {
      board,
      turn: player === 1 ? 2 : 1,
      turnNo: s.turnNo + 1,
      winner: line ? player : full ? "draw" : 0,
      line,
      lastMove: { row, col },
    },
  };
}

/** A friendly bot: wins if it can, blocks if it must, prefers the centre, avoids gifting a win. */
export function botMove(s: FourState, me: 1 | 2, rand: () => number = Math.random): number {
  const legal = legalColumns(s);
  const them: 1 | 2 = me === 1 ? 2 : 1;
  const tryCol = (who: 1 | 2, c: number) => {
    const b = s.board.map((r) => r.slice()) as Board;
    const r = dropRow(b, c);
    b[r][c] = who;
    return { b, r };
  };
  for (const c of legal) { const { b, r } = tryCol(me, c); if (findLine(b, r, c)) return c; }
  for (const c of legal) { const { b, r } = tryCol(them, c); if (findLine(b, r, c)) return c; }
  const safe = legal.filter((c) => {
    const { b } = tryCol(me, c);
    const r2 = dropRow(b, c);
    if (r2 < 0) return true;
    b[r2][c] = them;
    return !findLine(b, r2, c);
  });
  const pool = safe.length ? safe : legal;
  const weights = pool.map((c) => 4 - Math.abs(3 - c) + rand() * 2.5);
  return pool[weights.indexOf(Math.max(...weights))];
}
