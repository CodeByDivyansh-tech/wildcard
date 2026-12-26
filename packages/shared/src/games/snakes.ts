/**
 * Snakes & Ladders. Pure rules: the server rolls the die and calls these.
 *
 * - Everyone starts off the board (square 0) and moves by the roll.
 * - Landing on a ladder's foot climbs it; landing on a snake's head slides down.
 * - You must land exactly on 100; a roll that would go past it leaves you where you are.
 * - A 6 earns another roll; a third 6 in a row ends your turn without moving.
 * - The first to reach 100 wins; everyone else is ranked by how far they got.
 */

export const LADDERS: Record<number, number> = { 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
export const SNAKES: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
export const GOAL = 100;

export interface SnakesState {
  seats: string[]; // player ids in turn order
  pos: number[];
  turn: number; // index into seats
  dice: number | null;
  rollNo: number; // how many dice have been rolled (for the fair-dice seed)
  turnNo: number; // changes on every roll, to reject double taps
  sixes: number;
  last: null | { seat: number; dice: number; from: number; to: number; via: "ladder" | "snake" | null; landed: number; bounced: boolean; forfeit: boolean };
  winner: number | null; // seat index
  climbs: number[];
  slides: number[];
}

export type SnakesError = "game_over" | "not_your_turn" | "stale_turn";

export function newSnakes(seats: string[]): SnakesState {
  return {
    seats,
    pos: seats.map(() => 0),
    turn: 0,
    dice: null,
    rollNo: 0,
    turnNo: 0,
    sixes: 0,
    last: null,
    winner: null,
    climbs: seats.map(() => 0),
    slides: seats.map(() => 0),
  };
}

export function applyRoll(s: SnakesState, seat: number, dice: number, turnNo: number): { ok: true; state: SnakesState } | { ok: false; error: SnakesError } {
  if (s.winner !== null) return { ok: false, error: "game_over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== s.turnNo) return { ok: false, error: "stale_turn" };
  const n: SnakesState = { ...s, pos: [...s.pos], climbs: [...s.climbs], slides: [...s.slides], dice, rollNo: s.rollNo + 1, turnNo: s.turnNo + 1 };
  const from = s.pos[seat];
  const sixes = dice === 6 ? s.sixes + 1 : 0;
  if (sixes === 3) {
    // Third six in a row: the turn is lost.
    n.last = { seat, dice, from, to: from, via: null, landed: from, bounced: false, forfeit: true };
    n.sixes = 0;
    n.turn = (seat + 1) % s.seats.length;
    return { ok: true, state: n };
  }
  let landed = from + dice;
  let bounced = false;
  if (landed > GOAL) {
    landed = from;
    bounced = true;
  }
  let to = landed;
  let via: "ladder" | "snake" | null = null;
  if (LADDERS[landed]) {
    to = LADDERS[landed];
    via = "ladder";
    n.climbs[seat] += 1;
  } else if (SNAKES[landed]) {
    to = SNAKES[landed];
    via = "snake";
    n.slides[seat] += 1;
  }
  n.pos[seat] = to;
  n.last = { seat, dice, from, to, via, landed, bounced, forfeit: false };
  if (to === GOAL) {
    n.winner = seat;
    n.sixes = 0;
    return { ok: true, state: n };
  }
  if (dice === 6) n.sixes = sixes;
  else {
    n.sixes = 0;
    n.turn = (seat + 1) % s.seats.length;
  }
  return { ok: true, state: n };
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
