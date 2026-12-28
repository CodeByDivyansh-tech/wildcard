import type { RunState } from "@toli/shared/games/runner";

/**
 * Three small goals at a time. Finish one and the next, slightly harder one
 * takes its place. They live on this device and never change a score, so
 * nobody starts a challenge round ahead of anyone else.
 */
export type Counted = "dist" | "coins" | "jumps" | "slides" | "close" | "powers" | "gaps" | "decks" | "flow" | "score";
interface Kind {
  of: Counted;
  /** All in one run, or added up over several. */
  once: boolean;
  start: number;
  grow: number;
  say: (n: string) => string;
}
const KINDS: Kind[] = [
  { of: "coins", once: true, start: 30, grow: 1.35, say: (n) => `Collect ${n} coins in one run` },
  { of: "jumps", once: false, start: 25, grow: 1.5, say: (n) => `Jump ${n} times` },
  { of: "dist", once: true, start: 500, grow: 1.3, say: (n) => `Run ${n} m without crashing` },
  { of: "slides", once: false, start: 15, grow: 1.5, say: (n) => `Slide ${n} times` },
  { of: "close", once: true, start: 3, grow: 1.4, say: (n) => `${n} close calls in one run` },
  { of: "powers", once: false, start: 4, grow: 1.5, say: (n) => `Pick up ${n} power-ups` },
  { of: "gaps", once: true, start: 5, grow: 1.35, say: (n) => `Jump ${n} streets in one run` },
  { of: "decks", once: false, start: 6, grow: 1.5, say: (n) => `Run up ${n} ramps` },
  { of: "flow", once: true, start: 3, grow: 1.2, say: (n) => `Reach a ×${n} multiplier` },
  { of: "score", once: true, start: 4000, grow: 1.45, say: (n) => `Score ${n} in one run` },
];
const LIMIT: Partial<Record<Counted, number>> = { flow: 5, dist: 3600, gaps: 28, coins: 200, score: 25000, close: 12 };

/** Goal number `i`: the kinds take turns and get harder each time round. */
export function goal(i: number) {
  const k = KINDS[i % KINDS.length], raw = k.start * k.grow ** Math.floor(i / KINDS.length), step = raw >= 1000 ? 100 : raw >= 100 ? 10 : raw >= 30 ? 5 : 1;
  const need = Math.min(LIMIT[k.of] ?? Infinity, Math.round(raw / step) * step);
  return { of: k.of, once: k.once, need, text: k.say(need.toLocaleString("en-IN")) };
}

export interface Slot {
  i: number;
  have: number;
}
export interface Book {
  next: number;
  done: number;
  slots: Slot[];
}
const KEY = "wildcard.runner.goals";
const fresh = (): Book => ({ next: 3, done: 0, slots: [0, 1, 2].map((i) => ({ i, have: 0 })) });
export function loadBook(): Book {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || "null") as Book | null;
    if (x && Array.isArray(x.slots) && x.slots.length === 3 && x.slots.every((s) => Number.isInteger(s.i) && s.have >= 0)) return x;
  } catch {
    /* start again */
  }
  return fresh();
}
export function saveBook(b: Book) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* kept for this visit only */
  }
}

export function counts(s: RunState): Record<Counted, number> {
  return { dist: Math.floor(s.dist), coins: s.coins, jumps: s.stats.jumps, slides: s.stats.slides, close: s.stats.close, powers: s.stats.powers, gaps: s.stats.gaps, decks: s.stats.decks, flow: s.stats.bestFlow, score: Math.floor(s.points) };
}
/** How far each goal is, with this run counted. */
export const progress = (b: Book, run: Record<Counted, number>) =>
  b.slots.map((s) => {
    const g = goal(s.i), have = Math.min(g.need, g.once ? Math.max(s.have, run[g.of]) : s.have + run[g.of]);
    return { ...g, i: s.i, have, done: have >= g.need };
  });
/** After a run: finished goals make room for new ones, the others remember what was added. */
export function settle(b: Book, run: Record<Counted, number>): Book {
  const next = { ...b, slots: [...b.slots] };
  progress(b, run).forEach((g, k) => {
    if (g.done) {
      next.done += 1;
      next.slots[k] = { i: next.next++, have: 0 };
    } else next.slots[k] = { i: g.i, have: g.once ? 0 : g.have };
  });
  return next;
}
const RANKS = ["Newcomer", "Neighbour", "Roof runner", "Street jumper", "Skyline regular", "Night runner", "Master of the terraces"];
/** A title for goals finished, for the pleasure of it. */
export const rank = (done: number) => RANKS[Math.min(RANKS.length - 1, Math.floor(Math.sqrt(done / 1.5)))];
