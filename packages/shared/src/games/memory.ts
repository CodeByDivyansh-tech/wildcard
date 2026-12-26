import { mulberry32, seededShuffle } from "./rng";

/**
 * Memory Match. Cards are face down; flip two, keep them if they match.
 * In a Game Party the faces stay on the server and are only sent when a
 * card is flipped, so nobody can peek. Solo games run on your device.
 */
export const ICONS = ["🥭", "🌶️", "🍋", "🪁", "🎲", "🏏", "🪔", "🥥", "🍌", "🛺", "🌸", "⭐", "🐘", "🦚", "☕", "🎧"];

export interface MemState {
  faces: number[]; // icon index per card
  matched: boolean[];
  /** Cards face up right now (0, 1 or 2). */
  open: number[];
  flips: number;
  pairs: number;
}

export function layout(seed: number, pairs: number): number[] {
  const p = Math.min(pairs, ICONS.length);
  return seededShuffle(
    Array.from({ length: p * 2 }, (_, i) => i % p),
    mulberry32(seed),
  );
}

export function createMemory(seed: number, pairs = 8): MemState {
  const faces = layout(seed, pairs);
  return { faces, matched: faces.map(() => false), open: [], flips: 0, pairs: 0 };
}

export type FlipResult = { ok: false; error: string } | { ok: true; state: MemState; face: number; result: "first" | "match" | "miss" };

/**
 * Flip a card. A third flip first turns the two unmatched open cards back
 * over, so play never has to wait for a timer.
 */
export function flip(s: MemState, i: number): FlipResult {
  if (!Number.isInteger(i) || i < 0 || i >= s.faces.length) return { ok: false, error: "no such card" };
  if (s.matched[i] || (s.open.length < 2 && s.open.includes(i))) return { ok: false, error: "already face up" };
  const n: MemState = { ...s, matched: [...s.matched], open: s.open.length >= 2 ? [] : [...s.open], flips: s.flips + 1 };
  n.open.push(i);
  if (n.open.length === 1) return { ok: true, state: n, face: s.faces[i], result: "first" };
  const [a, b] = n.open;
  if (s.faces[a] === s.faces[b]) {
    n.matched[a] = n.matched[b] = true;
    n.pairs += 1;
    n.open = [];
    return { ok: true, state: n, face: s.faces[i], result: "match" };
  }
  return { ok: true, state: n, face: s.faces[i], result: "miss" };
}

export const memDone = (s: MemState) => s.matched.every(Boolean);

/** A computer that remembers each card it has seen with a chance that depends on level. Returns its flip count. */
export function botMemory(seed: number, pairs: number, level: "easy" | "medium" | "hard", rand = Math.random): number {
  let s = createMemory(seed, pairs);
  const recall = { easy: 0.45, medium: 0.7, hard: 0.92 }[level];
  const known = new Map<number, number>(); // card -> face
  let guard = 0;
  while (!memDone(s) && guard++ < 1000) {
    const unknown = s.faces.map((_, i) => i).filter((i) => !s.matched[i] && !known.has(i));
    // A known pair?
    let pair: [number, number] | null = null;
    const byFace = new Map<number, number>();
    for (const [i, f] of known) {
      if (s.matched[i]) continue;
      if (byFace.has(f)) pair = [byFace.get(f)!, i];
      else byFace.set(f, i);
    }
    let a: number, b: number;
    if (pair) [a, b] = pair;
    else {
      a = unknown.length ? unknown[Math.floor(rand() * unknown.length)] : s.faces.findIndex((_, i) => !s.matched[i]);
      const fa = s.faces[a];
      const match = [...known].find(([i, f]) => f === fa && i !== a && !s.matched[i]);
      const rest = unknown.filter((x) => x !== a);
      b = match ? match[0] : rest.length ? rest[Math.floor(rand() * rest.length)] : s.faces.findIndex((_, i) => !s.matched[i] && i !== a);
    }
    for (const c of [a, b]) {
      const r = flip(s, c);
      if (!r.ok) break;
      s = r.state;
      if (rand() < recall) known.set(c, r.face);
    }
  }
  return s.flips;
}
