/**
 * Quick Clash: six mini-challenges, three picked for each match. One of them
 * is pure reaction, four are "spot it first", and one is about feeling time.
 * The server builds each puzzle and decides who was right and in what order.
 */
export type ClashMode = "tap" | "ink" | "sum" | "odd" | "count" | "clock";

export const CLASH_MODES: Record<ClashMode, { name: string; how: string; /** How long people have, in ms. */ ms: number }> = {
  tap: { name: "Green light", how: "Tap the moment it turns green.", ms: 2200 },
  ink: { name: "Ink trick", how: "Tap the colour of the ink. Ignore the word.", ms: 6000 },
  sum: { name: "Quick sum", how: "Tap the right answer.", ms: 9000 },
  odd: { name: "Odd one out", how: "Tap the one that's different.", ms: 9000 },
  count: { name: "Count up", how: "How many dots? They hide after a moment.", ms: 8000 },
  clock: { name: "Five seconds", how: "Tap when you think 5 seconds have passed.", ms: 9000 },
};
export const ROUNDS = 3;

export interface ClashPuzzle {
  /** ink: the word, and the ink it's printed in. sum: the sum. */
  text?: string;
  ink?: string;
  /** The answers to choose from (ink, sum, count). */
  options?: string[];
  /** odd: what's in each cell. */
  cells?: string[];
  /** count: dot positions, 0–100 across and down, and how long they stay. */
  dots?: Array<[number, number]>;
  hideMs?: number;
  /** clock: the time to hit, and when the counter disappears. */
  targetMs?: number;
}

/** Ink colours that stay apart for most colour-blind players, on a dark card. */
export const INKS: Record<string, string> = { Red: "#ff6b5e", Blue: "#5aa9ff", Yellow: "#ffd84d", White: "#ffffff" };

const ODD: Array<[string, string]> = [["🙂", "🙃"], ["🍎", "🍅"], ["🌕", "🌝"], ["🐻", "🐶"], ["🏐", "⚽"], ["🔒", "🔓"], ["🌻", "🌼"], ["🚕", "🚖"], ["😀", "😃"], ["🐢", "🐸"]];

const int = (rand: () => number, lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
function mix<T>(a: T[], rand: () => number): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
}
/** Four different whole numbers around the right one, right one included. */
function near(right: number, spread: number, rand: () => number): number[] {
  const set = new Set([right]);
  while (set.size < 4) {
    const n = right + int(rand, -spread, spread);
    if (n > 0) set.add(n);
  }
  return mix([...set], rand);
}

/** Three different challenges. Ones this room hasn't had lately come first. */
export function pickModes(rand: () => number, seen: ReadonlySet<string> = new Set()): ClashMode[] {
  const all = mix(Object.keys(CLASH_MODES) as ClashMode[], rand);
  const picked = [...all.filter((m) => !seen.has(m)), ...all.filter((m) => seen.has(m))].slice(0, ROUNDS);
  return mix(picked, rand);
}

/** A puzzle and its right answer (an index into the options or cells; -1 when there is nothing to choose). */
export function makePuzzle(mode: ClashMode, rand: () => number): { puzzle: ClashPuzzle | null; answer: number } {
  switch (mode) {
    case "tap":
      return { puzzle: null, answer: -1 };
    case "clock":
      return { puzzle: { targetMs: 5000, hideMs: 1500 }, answer: -1 };
    case "ink": {
      const names = Object.keys(INKS);
      const ink = names[int(rand, 0, names.length - 1)];
      const others = names.filter((n) => n !== ink);
      const options = mix(names, rand);
      return { puzzle: { text: others[int(rand, 0, others.length - 1)], ink: INKS[ink], options }, answer: options.indexOf(ink) };
    }
    case "sum": {
      const kind = int(rand, 0, 2);
      const [a, b] = kind === 2 ? [int(rand, 3, 9), int(rand, 3, 9)] : [int(rand, 12, 48), int(rand, 6, 39)];
      const [hi, lo] = a >= b ? [a, b] : [b, a];
      const right = kind === 0 ? a + b : kind === 1 ? hi - lo + 5 : a * b;
      const text = kind === 0 ? `${a} + ${b}` : kind === 1 ? `${hi + 5} − ${lo}` : `${a} × ${b}`;
      const options = near(right, 10, rand).map(String);
      return { puzzle: { text, options }, answer: options.indexOf(String(right)) };
    }
    case "odd": {
      const pair = ODD[int(rand, 0, ODD.length - 1)];
      const [many, one] = rand() < 0.5 ? pair : [pair[1], pair[0]];
      const answer = int(rand, 0, 19);
      return { puzzle: { cells: Array.from({ length: 20 }, (_, i) => (i === answer ? one : many)) }, answer };
    }
    case "count": {
      const n = int(rand, 7, 14);
      // One dot per square of a 5×4 grid, nudged, so dots never touch.
      const spots = mix(Array.from({ length: 20 }, (_, i) => i), rand).slice(0, n);
      const dots = spots.map((i): [number, number] => [Math.round(((i % 5) + 0.5) * 20 + (rand() - 0.5) * 8), Math.round((Math.floor(i / 5) + 0.5) * 25 + (rand() - 0.5) * 9)]);
      const options = near(n, 3, rand).map(String);
      return { puzzle: { dots, hideMs: 2500, options }, answer: options.indexOf(String(n)) };
    }
  }
}

/** How good a result is: smaller is better. */
export const score = (mode: ClashMode, ms: number, targetMs = 5000) => (mode === "clock" ? Math.abs(ms - targetMs) : ms);
/** Points for the first, second and third right answer. */
export const PLACE_POINTS = [3, 2, 1];
