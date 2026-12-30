/**
 * Quick Clash: ten mini-challenges, three picked for each match. One of them
 * is pure reaction, eight are "spot it first", and one is about feeling time.
 * Every time a room plays again (`level`) they get harder.
 * The server builds each puzzle and decides who was right and in what order.
 */
export type ClashMode = "tap" | "ink" | "sum" | "odd" | "count" | "clock" | "next" | "gone" | "flip" | "word";

export const CLASH_MODES: Record<ClashMode, { name: string; how: string; /** How long people have, in ms. */ ms: number }> = {
  tap: { name: "Green light", how: "Tap the moment it turns green.", ms: 2200 },
  ink: { name: "Ink trick", how: "Tap the colour of the ink. Ignore the word.", ms: 6000 },
  sum: { name: "Quick sum", how: "Tap the right answer.", ms: 9000 },
  odd: { name: "Odd one out", how: "Tap the one that's different.", ms: 9000 },
  count: { name: "Count up", how: "How many dots? They hide after a moment.", ms: 8000 },
  clock: { name: "Five seconds", how: "Tap when you think 5 seconds have passed.", ms: 9000 },
  next: { name: "What's next?", how: "Which number comes next in the row?", ms: 11000 },
  gone: { name: "Who left?", how: "Remember the pictures. One of them will go.", ms: 11000 },
  flip: { name: "Flip it", how: "Green arrow: tap the same way. Red arrow: tap the opposite way.", ms: 6000 },
  word: { name: "Word jumble", how: "Which word do these letters make?", ms: 11000 },
};
const CLOCKS = [5000, 7000, 10000];
export const clockTarget = (level: number) => CLOCKS[Math.min(CLOCKS.length, Math.max(1, level)) - 1];
const NUMBER: Record<number, string> = { 5000: "Five", 7000: "Seven", 10000: "Ten" };
/** Name, instructions and time for a mini-challenge at this level. */
export function modeInfo(mode: ClashMode, level = 1): { name: string; how: string; ms: number } {
  const m = CLASH_MODES[mode];
  if (mode === "clock") {
    const t = clockTarget(level);
    return { name: `${NUMBER[t]} seconds`, how: `Tap when you think ${t / 1000} seconds have passed.`, ms: t + 4000 };
  }
  if (mode === "tap" && level > 1) return { ...m, how: "Tap the moment it turns green. Careful: orange is a trick." };
  if (mode === "ink" && level > 1) return { ...m, how: "Read what it asks: the ink, or the word." };
  return m;
}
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
  /** ink, on harder levels: what to answer. */
  ask?: "ink" | "word";
  /** gone: the pictures that are left once `cells` have been shown for `hideMs`. */
  after?: string[];
  /** flip: which way the arrow points, and whether to tap the opposite way. */
  arrow?: "up" | "down" | "left" | "right";
  opposite?: boolean;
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

const HARD_ODD: Array<[string, string]> = [["🕐", "🕑"], ["🌒", "🌘"], ["👈", "👉"], ["🔍", "🔎"], ["🐫", "🐪"], ["😺", "😸"], ["🚶", "🚶‍♀️"], ["🔔", "🔕"], ["📖", "📕"], ["🥇", "🥈"]];
const PICTURES = ["🥭", "🌶️", "🍋", "🪁", "🎲", "🏏", "🪔", "🥥", "🍌", "🛺", "🌸", "⭐", "🐘", "🦚", "☕", "🎧"];
const ARROWS = ["left", "up", "down", "right"] as const;
export const ARROW_SIGNS = { left: "←", up: "↑", down: "↓", right: "→" } as const;
const AGAINST = { left: "right", right: "left", up: "down", down: "up" } as const;
/** Words of the same length, so the number of letters gives nothing away. */
const WORDS = [
  ["MANGO", "TIGER", "TRAIN", "CHAIR", "RIVER", "BREAD", "CLOUD", "PIANO", "LEMON", "SHIRT", "WATCH", "PHONE", "SUGAR", "HORSE", "PLANT"],
  ["CARROM", "BANANA", "PLANET", "JUNGLE", "GUITAR", "CAMERA", "ROCKET", "WINDOW", "BRIDGE", "PENCIL", "MARKET", "SCHOOL", "MONKEY", "GARDEN", "CASTLE"],
  ["CRICKET", "MONSOON", "PEACOCK", "KITCHEN", "HOLIDAY", "COCONUT", "RAINBOW", "BICYCLE", "PYRAMID", "DOLPHIN", "LIBRARY", "STADIUM", "BLANKET", "MORNING", "VILLAGE"],
];

/** Three different challenges. Ones this room hasn't had lately come first. */
export function pickModes(rand: () => number, seen: ReadonlySet<string> = new Set()): ClashMode[] {
  const all = mix(Object.keys(CLASH_MODES) as ClashMode[], rand);
  const picked = [...all.filter((m) => !seen.has(m)), ...all.filter((m) => seen.has(m))].slice(0, ROUNDS);
  return mix(picked, rand);
}

/** A puzzle and its right answer (an index into the options or cells; -1 when there is nothing to choose). */
export function makePuzzle(mode: ClashMode, rand: () => number, level = 1): { puzzle: ClashPuzzle | null; answer: number } {
  switch (mode) {
    case "tap":
      return { puzzle: null, answer: -1 };
    case "clock":
      return { puzzle: { targetMs: clockTarget(level), hideMs: 1500 }, answer: -1 };
    case "ink": {
      const names = Object.keys(INKS);
      const ink = names[int(rand, 0, names.length - 1)];
      const others = names.filter((n) => n !== ink);
      const options = mix(names, rand);
      const word = others[int(rand, 0, others.length - 1)];
      if (level > 1) {
        const ask = rand() < 0.5 ? "ink" : "word";
        return { puzzle: { text: word, ink: INKS[ink], options, ask }, answer: options.indexOf(ask === "ink" ? ink : word) };
      }
      return { puzzle: { text: word, ink: INKS[ink], options }, answer: options.indexOf(ink) };
    }
    case "sum": {
      if (level > 1) {
        // Two steps, and from the third time on a bigger table.
        const [x, y, z] = [int(rand, 3, level > 2 ? 12 : 9), int(rand, 4, 9), int(rand, 6, 29)], plus = rand() < 0.5, right = plus ? x * y + z : x * y - Math.min(z, x * y - 1);
        const text = plus ? `${x} × ${y} + ${z}` : `${x} × ${y} − ${Math.min(z, x * y - 1)}`;
        // The wrong answers end in likely digits, so the last digit alone doesn't give it away.
        const options = mix([...new Set([right, right + 10, Math.max(1, right - 10) === right ? right + 20 : Math.max(1, right - 10), right + (rand() < 0.5 ? 1 : 2)])], rand).map(String);
        if (options.length === 4) return { puzzle: { text, options }, answer: options.indexOf(String(right)) };
      }
      const kind = int(rand, 0, 2);
      const [a, b] = kind === 2 ? [int(rand, 3, 9), int(rand, 3, 9)] : [int(rand, 12, 48), int(rand, 6, 39)];
      const [hi, lo] = a >= b ? [a, b] : [b, a];
      const right = kind === 0 ? a + b : kind === 1 ? hi - lo + 5 : a * b;
      const text = kind === 0 ? `${a} + ${b}` : kind === 1 ? `${hi + 5} − ${lo}` : `${a} × ${b}`;
      const options = near(right, 10, rand).map(String);
      return { puzzle: { text, options }, answer: options.indexOf(String(right)) };
    }
    case "odd": {
      const set = level > 2 ? HARD_ODD : ODD;
      const pair = set[int(rand, 0, set.length - 1)], size = level > 1 ? 30 : 20;
      const [many, one] = rand() < 0.5 ? pair : [pair[1], pair[0]];
      const answer = int(rand, 0, size - 1);
      return { puzzle: { cells: Array.from({ length: size }, (_, i) => (i === answer ? one : many)) }, answer };
    }
    case "count": {
      const n = level > 1 ? int(rand, 10, 17) : int(rand, 7, 14);
      // One dot per square of a 5×4 grid, nudged, so dots never touch.
      const spots = mix(Array.from({ length: 20 }, (_, i) => i), rand).slice(0, n);
      const dots = spots.map((i): [number, number] => [Math.round(((i % 5) + 0.5) * 20 + (rand() - 0.5) * 8), Math.round((Math.floor(i / 5) + 0.5) * 25 + (rand() - 0.5) * 9)]);
      const options = near(n, 3, rand).map(String);
      return { puzzle: { dots, hideMs: level > 2 ? 1500 : level > 1 ? 1900 : 2500, options }, answer: options.indexOf(String(n)) };
    }
    case "next": {
      const kind = int(rand, 0, level > 1 ? 4 : 2), a = int(rand, 2, 9), d = int(rand, 3, level > 1 ? 12 : 8);
      const row =
        kind === 0
          ? Array.from({ length: 5 }, (_, i) => a + d * i) // add the same each time
          : kind === 1
            ? Array.from({ length: 5 }, (_, i) => a * 2 ** i) // double each time
            : kind === 2
              ? Array.from({ length: 5 }, (_, i) => a + 60 + d * 5 - d * i) // take away the same each time
              : kind === 3
                ? Array.from({ length: 5 }, (_, i) => a + (i * (i + 1)) / 2 + i * (d % 4)) // the step grows by one
                : (() => {
                    const f = [a, a + int(rand, 1, 6)];
                    while (f.length < 6) f.push(f[f.length - 1] + f[f.length - 2]); // the last two added up
                    return f;
                  })();
      const right = row[row.length - 1];
      const options = near(right, Math.max(4, Math.min(12, Math.round(right / 6))), rand).map(String);
      return { puzzle: { text: [...row.slice(0, -1), "?"].join("  "), options }, answer: options.indexOf(String(right)) };
    }
    case "gone": {
      const n = level > 2 ? 9 : level > 1 ? 8 : 6;
      const shown = mix(PICTURES, rand).slice(0, n), left = shown[int(rand, 0, n - 1)];
      const rest = mix(shown.filter((x) => x !== left), rand);
      // The other three answers were never there, or are still there for anyone to see.
      const never = mix(PICTURES.filter((x) => !shown.includes(x)), rand);
      const options = mix([left, ...never.slice(0, 3)], rand);
      return { puzzle: { cells: shown, after: rest, hideMs: level > 2 ? 2500 : 3200, options }, answer: options.indexOf(left) };
    }
    case "flip": {
      const arrow = ARROWS[int(rand, 0, 3)], opposite = rand() < 0.7;
      const options = ARROWS.map((x) => ARROW_SIGNS[x]);
      return { puzzle: { arrow, opposite, options }, answer: ARROWS.indexOf(opposite ? AGAINST[arrow] : arrow) };
    }
    case "word": {
      const list = WORDS[Math.min(3, Math.max(1, level)) - 1], options = mix(list, rand).slice(0, 4), answer = int(rand, 0, 3), word = options[answer];
      let text = word;
      while (text === word) text = mix([...word], rand).join("");
      return { puzzle: { text, options }, answer };
    }
  }
}

/** How good a result is: smaller is better. */
export const score = (mode: ClashMode, ms: number, targetMs = 5000) => (mode === "clock" ? Math.abs(ms - targetMs) : ms);
/** Points for the first, second and third right answer. */
export const PLACE_POINTS = [3, 2, 1];
