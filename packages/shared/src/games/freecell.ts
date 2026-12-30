import { mulberry32, seededShuffle } from "./rng";

/**
 * FreeCell. Every deal comes from a seed, so a daily deal or a party
 * challenge is the same for everyone, and a finished game is a list of moves
 * the server can check one by one.
 *
 * Cards are numbers 0–51: suit = Math.floor(c / 13) (0 ♠, 1 ♥, 2 ♦, 3 ♣),
 * rank = c % 13 + 1 (1 = Ace … 13 = King). Hearts and diamonds are red.
 */
export type Card = number;
export const suitOf = (c: Card) => Math.floor(c / 13);
export const rankOf = (c: Card) => (c % 13) + 1;
export const isRed = (c: Card) => suitOf(c) === 1 || suitOf(c) === 2;
export const SUITS = ["♠", "♥", "♦", "♣"];
export const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

/** Where a move starts or ends: a column 0–7, a free cell 0–3, or the foundations. */
export type Spot = { k: "col"; i: number } | { k: "cell"; i: number } | { k: "home" };
export interface FcMove {
  from: Spot;
  to: Spot;
  n: number; // cards moved (more than 1 only from column to column)
}

export interface FcState {
  cols: Card[][];
  cells: Array<Card | null>;
  home: number[]; // top rank on each suit's foundation (0 = empty)
  moves: number;
}

/** Deals a solver has really finished with that many free cells, so a hard game is never an impossible one. */
export const SOLVABLE: Record<number, number[]> = {
  3: [2, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 17, 19, 20, 21, 22, 24, 25, 27, 31, 32, 33, 34, 35, 36, 37, 39, 40, 41, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 62, 63, 65, 66, 67, 68, 69, 70, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 88, 89, 90, 92, 93, 94, 95, 97, 98, 99, 100, 101, 102, 103, 104, 106, 107, 108, 110, 111, 112, 113, 114, 115, 116, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 131, 132, 134, 136, 137, 138, 139, 140, 141, 142, 143, 145, 147, 148, 149, 150, 152],
  2: [4, 5, 7, 8, 9, 11, 12, 13, 17, 18, 19, 20, 21, 25, 26, 28, 31, 32, 33, 36, 37, 39, 41, 42, 44, 45, 47, 49, 52, 53, 54, 55, 56, 57, 63, 66, 67, 68, 69, 70, 71, 74, 76, 79, 83, 84, 87, 89, 91, 92, 93, 94, 95, 97, 98, 99, 100, 101, 104, 105, 106, 107, 108, 112, 113, 115, 116, 117, 120, 124, 126, 127, 128, 129, 132, 135, 136, 137, 140, 142, 147, 148, 149, 151, 155, 158, 161, 162, 166, 167, 169, 171, 172, 174, 176, 177, 181, 183, 185, 186, 187, 189, 190, 191, 192, 195, 198, 199, 200, 201, 202, 203, 205, 208, 209, 212, 213, 214, 215, 218],
};
/** How many free cells level 1, 2 and 3 have. */
export const LEVEL_CELLS = [4, 3, 2];
export const cellsAt = (level: number) => LEVEL_CELLS[Math.min(LEVEL_CELLS.length, Math.max(1, level)) - 1];
/** The deal to use for any random number: with fewer cells, one from the list above. */
export const dealFor = (seed: number, cells: number) => (SOLVABLE[cells] ? SOLVABLE[cells][seed % SOLVABLE[cells].length] : seed);

/** `cells` free cells: four is the usual game, three is harder. */
export function deal(seed: number, cells = 4): FcState {
  const cards = seededShuffle(
    Array.from({ length: 52 }, (_, i) => i),
    mulberry32(seed),
  );
  const cols: Card[][] = Array.from({ length: 8 }, () => []);
  cards.forEach((c, i) => cols[i % 8].push(c));
  return { cols, cells: Array.from({ length: cells }, () => null), home: [0, 0, 0, 0], moves: 0 };
}

export const homeCount = (s: FcState) => s.home.reduce((a, b) => a + b, 0);
export const solved = (s: FcState) => homeCount(s) === 52;

const canStack = (below: Card, top: Card) => isRed(below) !== isRed(top) && rankOf(below) === rankOf(top) + 1;

/** Most cards you can move at once to a column (empty columns double it, free cells add one each). */
export function maxMove(s: FcState, toEmptyColumn: boolean) {
  const free = s.cells.filter((c) => c === null).length;
  const empty = s.cols.filter((c) => c.length === 0).length - (toEmptyColumn ? 1 : 0);
  return (free + 1) * 2 ** Math.max(0, empty);
}

/** How many cards from the bottom of column i form a valid run (alternating colours, falling ranks). */
export function runLength(col: Card[]) {
  if (!col.length) return 0;
  let n = 1;
  for (let k = col.length - 1; k > 0; k--) {
    if (canStack(col[k - 1], col[k])) n++;
    else break;
  }
  return n;
}

const sameSpot = (a: Spot, b: Spot) => a.k === b.k && (a.k === "home" || (a as { i: number }).i === (b as { i: number }).i);

/** Is this move allowed? Returns a reason when it isn't. */
export function check(s: FcState, m: FcMove): string | null {
  if (!m || !m.from || !m.to || !Number.isInteger(m.n) || m.n < 1) return "bad move";
  if (sameSpot(m.from, m.to)) return "same place";
  const valid = (p: Spot) => p.k === "home" || (p.k === "col" && Number.isInteger(p.i) && p.i >= 0 && p.i < 8) || (p.k === "cell" && Number.isInteger(p.i) && p.i >= 0 && p.i < s.cells.length);
  if (!valid(m.from) || !valid(m.to) || m.from.k === "home") return "bad move";
  let cards: Card[];
  if (m.from.k === "cell") {
    const c = s.cells[m.from.i];
    if (c === null || m.n !== 1) return "empty cell";
    cards = [c];
  } else {
    const col = s.cols[(m.from as { i: number }).i];
    if (m.n > col.length || m.n > runLength(col)) return "those cards aren't a run";
    cards = col.slice(col.length - m.n);
  }
  const first = cards[0];
  if (m.to.k === "home") {
    if (m.n !== 1) return "one card at a time to the foundations";
    return s.home[suitOf(first)] === rankOf(first) - 1 ? null : "not the next card for that suit";
  }
  if (m.to.k === "cell") {
    if (m.n !== 1) return "one card per free cell";
    return s.cells[m.to.i] === null ? null : "that cell is taken";
  }
  const dest = s.cols[m.to.i];
  if (m.n > maxMove(s, dest.length === 0)) return "not enough free cells to move that many";
  if (dest.length === 0) return null;
  return canStack(dest[dest.length - 1], first) ? null : "doesn't fit there";
}

export function apply(s: FcState, m: FcMove): FcState {
  const n: FcState = { cols: s.cols.map((c) => [...c]), cells: [...s.cells], home: [...s.home], moves: s.moves + 1 };
  let cards: Card[];
  if (m.from.k === "cell") {
    cards = [n.cells[m.from.i]!];
    n.cells[m.from.i] = null;
  } else {
    const col = n.cols[(m.from as { i: number }).i];
    cards = col.splice(col.length - m.n, m.n);
  }
  if (m.to.k === "home") n.home[suitOf(cards[0])] = rankOf(cards[0]);
  else if (m.to.k === "cell") n.cells[m.to.i] = cards[0];
  else n.cols[m.to.i].push(...cards);
  return n;
}

/** A card that can safely go home now (both opposite-colour cards one lower are already home). */
export function safeAutoMove(s: FcState): FcMove | null {
  const ok = (c: Card) => {
    const r = rankOf(c);
    if (s.home[suitOf(c)] !== r - 1) return false;
    if (r <= 2) return true;
    const opp = isRed(c) ? [0, 3] : [1, 2];
    return opp.every((su) => s.home[su] >= r - 1);
  };
  for (let i = 0; i < s.cells.length; i++) {
    const c = s.cells[i];
    if (c !== null && ok(c)) return { from: { k: "cell", i }, to: { k: "home" }, n: 1 };
  }
  for (let i = 0; i < 8; i++) {
    const col = s.cols[i];
    if (col.length && ok(col[col.length - 1])) return { from: { k: "col", i }, to: { k: "home" }, n: 1 };
  }
  return null;
}

/** Replay a game's moves from the deal. */
export function replay(seed: number, moves: FcMove[], cells = 4): { ok: boolean; state: FcState; error?: string; at?: number } {
  let s = deal(seed, cells);
  for (let i = 0; i < moves.length; i++) {
    const why = check(s, moves[i]);
    if (why) return { ok: false, state: s, error: why, at: i };
    s = apply(s, moves[i]);
  }
  return { ok: true, state: s };
}

/** Every legal move from a position (col→col uses the longest run that fits). */
export function legalMoves(s: FcState): FcMove[] {
  const out: FcMove[] = [];
  const firstFree = s.cells.indexOf(null);
  for (let a = 0; a < 8; a++) {
    const col = s.cols[a];
    if (!col.length) continue;
    out.push({ from: { k: "col", i: a }, to: { k: "home" }, n: 1 });
    if (firstFree >= 0) out.push({ from: { k: "col", i: a }, to: { k: "cell", i: firstFree }, n: 1 });
    const run = runLength(col);
    let toEmptyDone = false;
    for (let b = 0; b < 8; b++) {
      if (a === b) continue;
      if (!s.cols[b].length) {
        if (toEmptyDone) continue; // all empty columns are the same
        toEmptyDone = true;
      }
      for (let n = run; n >= 1; n--) out.push({ from: { k: "col", i: a }, to: { k: "col", i: b }, n });
    }
  }
  for (let c = 0; c < s.cells.length; c++) {
    if (s.cells[c] === null) continue;
    out.push({ from: { k: "cell", i: c }, to: { k: "home" }, n: 1 });
    let toEmptyDone = false;
    for (let b = 0; b < 8; b++) {
      if (!s.cols[b].length) {
        if (toEmptyDone) continue;
        toEmptyDone = true;
      }
      out.push({ from: { k: "cell", i: c }, to: { k: "col", i: b }, n: 1 });
    }
  }
  return out.filter((m) => !check(s, m));
}

function score(s: FcState) {
  let buried = 0;
  for (let su = 0; su < 4; su++) {
    const need = su * 13 + s.home[su]; // next card of this suit
    if (s.home[su] === 13) continue;
    for (const col of s.cols) {
      const k = col.indexOf(need);
      if (k >= 0) buried += col.length - 1 - k;
    }
  }
  const free = s.cells.filter((c) => c === null).length;
  const empty = s.cols.filter((c) => !c.length).length;
  return homeCount(s) * 14 + free * 3 + empty * 6 - buried * 2;
}

/**
 * A computer player: a best-first search over legal moves, with a node budget
 * by level. Its moves are replayed by the same rules, so its result is real.
 * It doesn't always solve the deal, especially on Easy.
 */
export function botPlay(seed: number, level: "easy" | "medium" | "hard", rand = Math.random, cells = 4): FcMove[] {
  const budget = { easy: 250, medium: 1500, hard: 6000 }[level];
  const key = (x: FcState) => x.cols.map((c) => c.join(",")).sort().join("|") + "#" + x.home.join(",");
  type Node = { s: FcState; path: FcMove[]; v: number };
  const start = deal(seed, cells);
  const open: Node[] = [{ s: start, path: [], v: score(start) }];
  const seen = new Set([key(start)]);
  let best: Node = open[0];
  for (let n = 0; n < budget && open.length; n++) {
    // Take the best node (small lists, so a linear scan is fine)
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].v > open[bi].v) bi = i;
    const node = open.splice(bi, 1)[0];
    if (homeCount(node.s) > homeCount(best.s) || (homeCount(node.s) === homeCount(best.s) && node.v > best.v)) best = node;
    if (solved(node.s)) return node.path;
    // Safe cards home straight away
    let s = node.s;
    const path = [...node.path];
    for (let m = safeAutoMove(s); m; m = safeAutoMove(s)) {
      s = apply(s, m);
      path.push(m);
    }
    if (path.length > node.path.length) {
      const k = key(s);
      if (!seen.has(k)) {
        seen.add(k);
        open.push({ s, path, v: score(s) + rand() });
      }
      continue;
    }
    for (const m of legalMoves(s)) {
      const t = apply(s, m);
      const k = key(t);
      if (seen.has(k)) continue;
      seen.add(k);
      open.push({ s: t, path: [...path, m], v: score(t) - path.length * 0.05 + rand() * (level === "easy" ? 6 : 1) });
    }
    if (open.length > 4000) {
      open.sort((a, b) => b.v - a.v);
      open.length = 2000;
    }
  }
  return best.path;
}
