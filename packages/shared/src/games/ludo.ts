/**
 * Ludo rules, as played in most Indian homes and apps.
 *
 * Board: 52 track squares shared by everyone, then a 5-square home column per
 * colour, then home. Every token is described by its `progress` along its own
 * route:
 *   -1         in the yard (base)
 *   0..50      on the shared track (0 is the colour's start square)
 *   51..55     in its own home column (nobody else can enter)
 *   56         home (finished)
 *
 * Rules implemented:
 * - A 6 is needed to bring a token out of the yard onto its start square.
 * - Rolling a 6 gives another roll. Three 6s in a row forfeits the turn.
 * - Landing on an opponent on an unsafe square sends every opponent token
 *   there back to its yard, and gives another roll.
 * - Start squares and the four star squares are safe: no captures there.
 * - A token needs the exact number to reach home; reaching home gives another roll.
 * - The match ends when the first player brings all their tokens home; the
 *   others are ranked by how far their tokens have travelled.
 *
 * Pure functions only: the game server runs them; the web app uses them only
 * to show which tokens can move.
 */

export const TRACK = 52;
export const LAST_TRACK = 50; // progress of the last shared square before the home column
export const HOME = 56;
export const YARD = -1;

/** Seat 0 red (top-left), 1 green (top-right), 2 yellow (bottom-right), 3 blue (bottom-left): clockwise play. */
export const SEAT_COLORS = ["red", "green", "yellow", "blue"] as const;
export type SeatColor = (typeof SEAT_COLORS)[number];

/** Global track index (0..51) of each seat's start square. */
export const startSquare = (seat: number) => seat * 13;
/** Start squares and star squares: no captures. */
export const SAFE_SQUARES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

export interface LudoMoveRecord {
  seat: number;
  token: number;
  from: number;
  to: number;
  captured: Array<{ seat: number; token: number; from: number }>;
}

export interface LudoState {
  /** Seats in play, in turn order (clockwise). */
  seats: number[];
  tokensPerPlayer: number;
  /** tokens[seat][i] = progress, for every seat 0..3 (unused seats stay empty). */
  tokens: number[][];
  turn: number; // seat whose turn it is
  dice: number | null; // the roll waiting to be used, or the last roll shown
  awaitingMove: boolean;
  sixesInRow: number;
  turnNo: number; // increments on every roll and move; clients echo it to prove they acted on the current state
  rollNo: number; // counts rolls, for the dice-fairness proof
  winner: number | null;
  ranking: number[] | null; // seats, first place first, once the match ends
  lastMove: LudoMoveRecord | null;
  lastEvent: "roll" | "move" | "pass" | "forfeit" | null;
}

export type LudoError = "game_over" | "not_your_turn" | "stale_turn" | "must_roll_first" | "already_rolled" | "illegal_move" | "bad_token";

/** Seat layout for 2, 3 or 4 players. Two players sit opposite each other, as on a real board. */
export function seatsFor(players: number): number[] {
  if (players <= 2) return [0, 2];
  if (players === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

/** `quick`: everyone's first token is already out on its start square, so nobody waits for a first 6. */
export function newLudo(seats: number[], tokensPerPlayer = 4, quick = false): LudoState {
  const tokens = [0, 1, 2, 3].map((s) => (seats.includes(s) ? Array.from({ length: tokensPerPlayer }, (_, i) => (quick && i === 0 ? 0 : YARD)) : []));
  return {
    seats: [...seats],
    tokensPerPlayer,
    tokens,
    turn: seats[0],
    dice: null,
    awaitingMove: false,
    sixesInRow: 0,
    turnNo: 0,
    rollNo: 0,
    winner: null,
    ranking: null,
    lastMove: null,
    lastEvent: null,
  };
}

/** Global track square (0..51) for a token on the shared track, or null in yard, home column or home. */
export function globalSquare(seat: number, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK) return null;
  return (startSquare(seat) + progress) % TRACK;
}

export function isSafeProgress(seat: number, progress: number): boolean {
  const g = globalSquare(seat, progress);
  return g === null || SAFE_SQUARES.has(g);
}

/** Where a token would land with this roll, or null if it can't move. */
export function target(progress: number, dice: number): number | null {
  if (progress === HOME) return null;
  if (progress === YARD) return dice === 6 ? 0 : null;
  const to = progress + dice;
  return to > HOME ? null : to;
}

export function legalTokens(s: LudoState, seat = s.turn, dice = s.dice): number[] {
  if (dice === null || s.winner !== null) return [];
  return s.tokens[seat].map((p, i) => (target(p, dice) !== null ? i : -1)).filter((i) => i >= 0);
}

function nextSeat(s: LudoState, from: number): number {
  const i = s.seats.indexOf(from);
  return s.seats[(i + 1) % s.seats.length];
}

function clone(s: LudoState): LudoState {
  return { ...s, seats: [...s.seats], tokens: s.tokens.map((t) => [...t]), ranking: s.ranking ? [...s.ranking] : null, lastMove: s.lastMove };
}

/**
 * Apply a dice roll (the server supplies the number). If no token can move,
 * the turn passes. Three 6s in a row forfeit the turn.
 */
export function applyRoll(s: LudoState, seat: number, dice: number, expectedTurnNo: number): { ok: true; state: LudoState } | { ok: false; error: LudoError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (expectedTurnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (s.awaitingMove) return { ok: false, error: "already_rolled" };
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) throw new Error("dice out of range");

  const n = clone(s);
  n.dice = dice;
  n.turnNo += 1;
  n.rollNo += 1;
  n.lastMove = null;
  n.sixesInRow = dice === 6 ? s.sixesInRow + 1 : 0;

  if (n.sixesInRow === 3) {
    n.sixesInRow = 0;
    n.awaitingMove = false;
    n.turn = nextSeat(n, seat);
    n.lastEvent = "forfeit";
    return { ok: true, state: n };
  }
  if (legalTokens(n, seat, dice).length === 0) {
    n.awaitingMove = false;
    n.sixesInRow = 0;
    n.turn = nextSeat(n, seat);
    n.lastEvent = "pass";
    return { ok: true, state: n };
  }
  n.awaitingMove = true;
  n.lastEvent = "roll";
  return { ok: true, state: n };
}

/** Move one token by the current roll. Validates turn, freshness and legality. */
export function applyMove(s: LudoState, seat: number, token: number, expectedTurnNo: number): { ok: true; state: LudoState } | { ok: false; error: LudoError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (expectedTurnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (!s.awaitingMove || s.dice === null) return { ok: false, error: "must_roll_first" };
  if (!Number.isInteger(token) || token < 0 || token >= s.tokensPerPlayer) return { ok: false, error: "bad_token" };
  const from = s.tokens[seat][token];
  const to = target(from, s.dice);
  if (to === null) return { ok: false, error: "illegal_move" };

  const n = clone(s);
  n.tokens[seat][token] = to;
  n.turnNo += 1;
  n.awaitingMove = false;
  n.lastEvent = "move";

  // Captures: only on the shared track, never on a safe square.
  const captured: LudoMoveRecord["captured"] = [];
  const g = globalSquare(seat, to);
  if (g !== null && !SAFE_SQUARES.has(g)) {
    for (const other of n.seats) {
      if (other === seat) continue;
      n.tokens[other].forEach((p, i) => {
        if (globalSquare(other, p) === g) {
          captured.push({ seat: other, token: i, from: p });
          n.tokens[other][i] = YARD;
        }
      });
    }
  }
  n.lastMove = { seat, token, from, to, captured };

  if (n.tokens[seat].every((p) => p === HOME)) {
    n.winner = seat;
    n.ranking = rankSeats(n);
    n.dice = s.dice;
    return { ok: true, state: n };
  }

  const bonus = s.dice === 6 || captured.length > 0 || to === HOME;
  if (!bonus) {
    n.turn = nextSeat(n, seat);
    n.sixesInRow = 0;
  } else if (s.dice !== 6) {
    n.sixesInRow = 0; // a bonus roll from a capture or reaching home starts a fresh count
  }
  return { ok: true, state: n };
}

/** Total distance travelled: the tie-breaker for places after the winner. */
export function travelled(s: LudoState, seat: number): number {
  return s.tokens[seat].reduce((sum, p) => sum + (p === YARD ? 0 : p + 1), 0);
}

export function rankSeats(s: LudoState): number[] {
  return [...s.seats].sort((a, b) => {
    if (s.winner === a) return -1;
    if (s.winner === b) return 1;
    return travelled(s, b) - travelled(s, a);
  });
}

/* ------------------------------------------------------------------ */
/* Computer players                                                    */
/* ------------------------------------------------------------------ */

export type Difficulty = "easy" | "medium" | "hard";

/** How many opponent tokens could land on this square with one roll (1..6 behind it on the track). */
function threatsAt(s: LudoState, seat: number, progress: number): number {
  const g = globalSquare(seat, progress);
  if (g === null || SAFE_SQUARES.has(g)) return 0;
  let n = 0;
  for (const other of s.seats) {
    if (other === seat) continue;
    for (const p of s.tokens[other]) {
      const og = globalSquare(other, p);
      if (og === null) {
        // a token in the yard threatens the square right in front of its start
        if (p === YARD && g === startSquare(other)) n += 0.5;
        continue;
      }
      const dist = (g - og + TRACK) % TRACK;
      // the opponent must still be on the shared track when it lands
      if (dist >= 1 && dist <= 6 && p + dist <= LAST_TRACK) n += 1;
    }
  }
  return n;
}

/** Score one legal move for the medium and hard players. Higher is better. */
export function scoreMove(s: LudoState, seat: number, token: number, hard: boolean): number {
  const dice = s.dice!;
  const from = s.tokens[seat][token];
  const to = target(from, dice)!;
  let score = 0;

  const g = globalSquare(seat, to);
  let capturedProgress = 0;
  if (g !== null && !SAFE_SQUARES.has(g)) {
    for (const other of s.seats) {
      if (other === seat) continue;
      for (const p of s.tokens[other]) if (globalSquare(other, p) === g) capturedProgress += p + 10;
    }
  }
  if (capturedProgress) score += 60 + capturedProgress;
  if (to === HOME) score += 50;
  if (from === YARD) score += 35;
  if (from <= LAST_TRACK && to > LAST_TRACK) score += 30; // safely into the home column
  if (isSafeProgress(seat, to) && from >= 0) score += 12;
  score += to * 0.3; // prefer progress

  if (hard) {
    const before = from >= 0 ? threatsAt(s, seat, from) : 0;
    const after = to <= LAST_TRACK ? threatsAt(s, seat, to) : 0;
    score += before * (12 + from * 0.6); // escaping danger, more for valuable tokens
    score -= after * (14 + to * 0.6); // walking into danger
    // Keep one token ready to leave the yard rather than racing a single token.
    if (from === YARD && s.tokens[seat].filter((p) => p >= 0 && p < HOME).length === 0) score += 10;
  }
  return score;
}

/** Choose a legal token for a computer player. Never returns an illegal move. */
export function botChoose(s: LudoState, difficulty: Difficulty, rand: () => number = Math.random): number {
  const legal = legalTokens(s);
  if (legal.length === 0) throw new Error("bot asked to move with no legal moves");
  if (difficulty === "easy") {
    // Easy plays like a beginner: grabs captures it notices half the time, otherwise picks at random.
    if (rand() < 0.5) {
      const caps = legal.filter((t) => scoreMove(s, s.turn, t, false) >= 60);
      if (caps.length) return caps[Math.floor(rand() * caps.length)];
    }
    return legal[Math.floor(rand() * legal.length)];
  }
  const hard = difficulty === "hard";
  let best = legal[0];
  let bestScore = -Infinity;
  for (const t of legal) {
    const sc = scoreMove(s, s.turn, t, hard) + (hard ? 0 : rand() * 8); // medium adds a little noise
    if (sc > bestScore) {
      bestScore = sc;
      best = t;
    }
  }
  return best;
}

/** True when every legal token lands on the same square from the same place: no real choice to make. */
export function onlyOneChoice(s: LudoState): boolean {
  const legal = legalTokens(s);
  if (legal.length <= 1) return true;
  const firstFrom = s.tokens[s.turn][legal[0]];
  return legal.every((t) => s.tokens[s.turn][t] === firstFrom);
}
