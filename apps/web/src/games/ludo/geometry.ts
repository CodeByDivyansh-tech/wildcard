import { Ludo } from "@toli/shared";

/** Board cells on a 15 x 15 grid: [col, row]. */
export type Cell = [number, number];

/**
 * The 52 shared squares, clockwise, starting at red's start square (index 0).
 * Seat s starts at index s * 13: red (top-left yard), green (top-right),
 * yellow (bottom-right), blue (bottom-left).
 */
export const TRACK_CELLS: Cell[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6],
];

/** Each seat's five home-column squares, from the entry to the centre. */
export const HOME_CELLS: Cell[][] = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];

/** Where each seat's yard is (top-left corner of its 6x6 block). */
export const YARD_ORIGIN: Cell[] = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
];

/** Four parking spots inside a yard, in grid units (fractional). */
export function yardSpot(seat: number, token: number): [number, number] {
  const [ox, oy] = YARD_ORIGIN[seat];
  const spots: Array<[number, number]> = [
    [1.9, 1.9],
    [4.1, 1.9],
    [1.9, 4.1],
    [4.1, 4.1],
  ];
  const [x, y] = spots[token];
  return [ox + x, oy + y];
}

/** Where a finished token sits: in its seat's triangle of the centre. */
export function homeSpot(seat: number, token: number): [number, number] {
  const c: Array<[number, number]> = [
    [6.55, 7.5],
    [7.5, 6.55],
    [8.45, 7.5],
    [7.5, 8.45],
  ];
  const [x, y] = c[seat];
  const spread = (token - 1.5) * 0.28;
  return seat % 2 === 0 ? [x, y + spread] : [x + spread, y];
}

/** The centre (in grid units) of where a token at `progress` is drawn. */
export function tokenSpot(seat: number, token: number, progress: number): [number, number] {
  if (progress === Ludo.YARD) return yardSpot(seat, token);
  if (progress === Ludo.HOME) return homeSpot(seat, token);
  let cell: Cell;
  if (progress <= Ludo.LAST_TRACK) cell = TRACK_CELLS[(Ludo.startSquare(seat) + progress) % 52];
  else cell = HOME_CELLS[seat][progress - Ludo.LAST_TRACK - 1];
  return [cell[0] + 0.5, cell[1] + 0.5];
}

/** Every square a token passes through going from `from` to `to` (for the step-by-step walk). */
export function walkPath(seat: number, token: number, from: number, to: number): Array<[number, number]> {
  if (from === Ludo.YARD) return [tokenSpot(seat, token, 0)];
  const out: Array<[number, number]> = [];
  for (let p = from + 1; p <= to; p++) out.push(tokenSpot(seat, token, p));
  return out;
}

export const SAFE_CELLS = new Set([...Ludo.SAFE_SQUARES].map((i) => TRACK_CELLS[i].join(",")));
export const START_CELLS = [0, 1, 2, 3].map((s) => TRACK_CELLS[Ludo.startSquare(s)].join(","));
