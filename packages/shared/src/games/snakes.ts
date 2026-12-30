/**
 * Snakes & Ladders. Pure rules: the server rolls the die and calls these.
 *
 * - Everyone starts off the board (square 0).
 * - On your turn you roll two dice and choose ONE of them to move. So every
 *   turn is a decision: the bigger step, the ladder, or away from the snake.
 * - Landing on a ladder's foot climbs it; landing on a snake's head slides down.
 * - You must land exactly on 100; a roll that would go past it leaves you where you are.
 * - Moving with a 6 earns another roll, at most twice in one turn.
 * - The first to reach 100 wins; everyone else is ranked by how far they got.
 */

export const LADDERS: Record<number, number> = { 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
export const SNAKES: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
/** A room plays the three boards in turn. The second and third have fewer good ladders and longer snakes. */
export const BOARDS: Array<{ name: string; ladders: Record<number, number>; snakes: Record<number, number> }> = [
  { name: "Garden", ladders: LADDERS, snakes: SNAKES },
  { name: "Snow Peak", ladders: { 9: 19, 26: 52, 31: 49, 38: 60, 53: 61, 67: 89, 79: 88 }, snakes: { 15: 11, 27: 16, 32: 23, 39: 22, 50: 45, 57: 4, 66: 51, 76: 36, 90: 68, 91: 41 } },
  { name: "Desert", ladders: { 9: 28, 44: 58, 47: 57, 50: 67, 77: 94, 80: 97 }, snakes: { 17: 4, 27: 22, 32: 5, 43: 21, 45: 31, 60: 51, 68: 16, 73: 65, 79: 61, 91: 87, 95: 48 } },
];
export const boardOf = (s: Pick<SnakesState, "board">) => BOARDS[s.board ?? 0] ?? BOARDS[0];
export const GOAL = 100;
/** Extra rolls one turn can earn from sixes. */
export const MAX_EXTRA = 2;

export interface SnakesState {
  seats: string[]; // player ids in turn order
  pos: number[];
  turn: number; // index into seats
  /** The two dice waiting for a choice, or null before the roll. */
  options: [number, number] | null;
  rollNo: number; // how many times the pair has been rolled (for the fair-dice seed)
  moveNo: number; // how many moves have been made
  turnNo: number; // changes on every roll and every choice, to reject double taps
  sixes: number; // extra rolls already earned this turn
  last: null | ({ seat: number; dice: number; /** The die that wasn't used. */ other: number; from: number } & Step);
  winner: number | null; // seat index
  climbs: number[];
  slides: number[];
  /** Which board: an index into BOARDS. Left out by a server from before there were three. */
  board?: number;
}

export type SnakesError = "game_over" | "not_your_turn" | "stale_turn" | "must_choose" | "must_roll";

export function newSnakes(seats: string[], board = 0): SnakesState {
  return {
    board,
    seats,
    pos: seats.map(() => 0),
    turn: 0,
    options: null,
    rollNo: 0,
    moveNo: 0,
    turnNo: 0,
    sixes: 0,
    last: null,
    winner: null,
    climbs: seats.map(() => 0),
    slides: seats.map(() => 0),
  };
}

/** Both dice, as rolled. Two the same leave nothing to choose, so that one is played at once. */
export function applyRoll(s: SnakesState, seat: number, dice: [number, number], turnNo: number): { ok: true; state: SnakesState } | { ok: false; error: SnakesError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (s.options) return { ok: false, error: "must_choose" };
  const rolled: SnakesState = { ...s, options: dice, rollNo: s.rollNo + 1, turnNo: s.turnNo + 1 };
  return dice[0] === dice[1] ? applyChoice(rolled, seat, 0, rolled.turnNo) : { ok: true, state: rolled };
}

export interface Step {
  landed: number;
  to: number;
  via: "ladder" | "snake" | null;
  /** The roll goes past 100, so the counter stays where it is. */
  bounced: boolean;
}

/** Where a counter on `from` would end up with this die. */
export function preview(from: number, dice: number, board = 0): Step {
  const { ladders, snakes } = BOARDS[board] ?? BOARDS[0];
  if (from + dice > GOAL) return { landed: from, to: from, via: null, bounced: true };
  const landed = from + dice;
  if (ladders[landed]) return { landed, to: ladders[landed], via: "ladder", bounced: false };
  if (snakes[landed]) return { landed, to: snakes[landed], via: "snake", bounced: false };
  return { landed, to: landed, via: null, bounced: false };
}

/** Play one of the two dice. */
export function applyChoice(s: SnakesState, seat: number, which: 0 | 1, turnNo: number): { ok: true; state: SnakesState } | { ok: false; error: SnakesError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  if (!s.options) return { ok: false, error: "must_roll" };
  const dice = s.options[which];
  const from = s.pos[seat];
  const { landed, to, via, bounced } = preview(from, dice, s.board);
  const n: SnakesState = { ...s, pos: [...s.pos], climbs: [...s.climbs], slides: [...s.slides], options: null, turnNo: s.turnNo + 1, moveNo: s.moveNo + 1 };
  if (via === "ladder") n.climbs[seat] += 1;
  if (via === "snake") n.slides[seat] += 1;
  n.pos[seat] = to;
  n.last = { seat, dice, other: s.options[1 - which], from, to, via, landed, bounced };
  const again = to !== GOAL && dice === 6 && s.sixes < MAX_EXTRA;
  if (to === GOAL) n.winner = seat;
  n.sixes = again ? s.sixes + 1 : 0;
  if (!again && to !== GOAL) n.turn = (seat + 1) % s.seats.length;
  return { ok: true, state: n };
}

/** A computer's choice. Easy guesses; medium usually takes the higher square; hard also values the extra roll. */
export function botChoice(s: SnakesState, level: "easy" | "medium" | "hard", rand: () => number = Math.random): 0 | 1 {
  const [a, b] = s.options!;
  const from = s.pos[s.turn];
  const worth = (d: number) => preview(from, d, s.board).to + (level === "hard" && d === 6 && s.sixes < MAX_EXTRA ? 5 : 0);
  if (rand() < { easy: 0.6, medium: 0.15, hard: 0 }[level]) return rand() < 0.5 ? 0 : 1;
  return worth(a) >= worth(b) ? 0 : 1;
}

/** Final order: the winner, then by square reached (equal squares share a place). Returns [seat, place] pairs. */
export function ranking(s: SnakesState): Array<{ seat: number; place: number }> {
  const seats = s.seats.map((_, i) => i).sort((a, b) => (a === s.winner ? -1 : b === s.winner ? 1 : s.pos[b] - s.pos[a]));
  const out: Array<{ seat: number; place: number }> = [];
  seats.forEach((seat, i) => {
    const prev = out[i - 1];
    const same = prev && seat !== s.winner && prev.seat !== s.winner && s.pos[prev.seat] === s.pos[seat];
    out.push({ seat, place: same ? prev.place : i + 1 });
  });
  return out;
}
