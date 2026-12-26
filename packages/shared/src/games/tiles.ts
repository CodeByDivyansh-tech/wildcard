import { mulberry32, seededShuffle } from "./rng";

/**
 * Tile Trio: tiles are stacked in layers. Tap a tile that nothing covers to
 * move it to your tray (7 slots). Three of the same in the tray clear. Fill
 * the tray with no three alike and the round is over. Every board comes from
 * a seed; a finished game is the list of tiles you tapped, which the server
 * replays.
 */
export const TILE_ICONS = ["🥭", "🌶️", "🍋", "🪁", "🎲", "🏏", "🪔", "🥥", "🍌", "🛺", "🌸", "⭐", "🐘", "🦚", "☕"];
export const TRAY = 7;

export interface Tile {
  id: number;
  x: number; // half-tile units
  y: number;
  z: number; // layer
  t: number; // icon
  gone: boolean; // picked
}
export interface TileState {
  tiles: Tile[];
  tray: number[]; // icons in the tray, grouped
  cleared: number; // tiles cleared by triples
  picks: number;
  lost: boolean;
}

/** Positions for each layer: a 6×4 base, then offset layers on top. */
function slots(rand: () => number, total: number) {
  const out: Array<[number, number, number]> = [];
  for (let y = 0; y <= 6; y += 2) for (let x = 0; x <= 10; x += 2) out.push([x, y, 0]);
  const l1: Array<[number, number, number]> = [];
  for (let y = 1; y <= 5; y += 2) for (let x = 1; x <= 9; x += 2) l1.push([x, y, 1]);
  const l2: Array<[number, number, number]> = [];
  for (let y = 2; y <= 4; y += 2) for (let x = 2; x <= 8; x += 2) l2.push([x, y, 2]);
  const extra = seededShuffle(l1, rand).concat(seededShuffle(l2, rand));
  // Lower layers must exist under higher ones, so fill layer 1 before 2.
  const l1n = Math.min(l1.length, total - out.length);
  const pick1 = extra.slice(0, l1n);
  const pick2 = extra.slice(l1.length, l1.length + Math.max(0, total - out.length - l1n));
  return [...out, ...pick1, ...pick2].slice(0, total);
}

export function createTiles(seed: number, kinds = 12): TileState {
  const rand = mulberry32(seed);
  const total = kinds * 3;
  const pos = slots(rand, total);
  const icons = seededShuffle(
    Array.from({ length: total }, (_, i) => i % kinds),
    rand,
  );
  return {
    tiles: pos.map(([x, y, z], id) => ({ id, x, y, z, t: icons[id], gone: false })),
    tray: [],
    cleared: 0,
    picks: 0,
    lost: false,
  };
}

/** A tile is free when no tile on a higher layer overlaps it. */
export function isFree(s: TileState, tile: Tile) {
  if (tile.gone) return false;
  return !s.tiles.some((o) => !o.gone && o.z > tile.z && Math.abs(o.x - tile.x) < 2 && Math.abs(o.y - tile.y) < 2);
}

export type PickResult = { ok: false; error: string } | { ok: true; state: TileState; cleared: boolean };

export function pick(s: TileState, id: number): PickResult {
  if (s.lost || tilesDone(s)) return { ok: false, error: "the round is over" };
  const tile = s.tiles.find((t) => t.id === id);
  if (!tile || tile.gone) return { ok: false, error: "no such tile" };
  if (!isFree(s, tile)) return { ok: false, error: "that tile is covered" };
  const n: TileState = { ...s, tiles: s.tiles.map((t) => (t.id === id ? { ...t, gone: true } : t)), tray: [...s.tray], picks: s.picks + 1 };
  // Insert next to the same icon, so the tray reads in groups.
  const at = n.tray.lastIndexOf(tile.t);
  if (at >= 0) n.tray.splice(at + 1, 0, tile.t);
  else n.tray.push(tile.t);
  let cleared = false;
  if (n.tray.filter((x) => x === tile.t).length === 3) {
    n.tray = n.tray.filter((x) => x !== tile.t);
    n.cleared += 3;
    cleared = true;
  }
  if (n.tray.length >= TRAY) n.lost = true;
  return { ok: true, state: n, cleared };
}

export const tilesDone = (s: TileState) => s.cleared === s.tiles.length;
export const tilesLeft = (s: TileState) => s.tiles.filter((t) => !t.gone).length + s.tray.length;

export function replayTiles(seed: number, kinds: number, picks: number[]): { ok: boolean; state: TileState; error?: string } {
  let s = createTiles(seed, kinds);
  for (const id of picks) {
    const r = pick(s, id);
    if (!r.ok) return { ok: false, state: s, error: r.error };
    s = r.state;
  }
  return { ok: true, state: s };
}

/** Computer player: completes a triple when it can, else picks the free tile that best matches the tray. */
export function botTiles(seed: number, kinds: number, level: "easy" | "medium" | "hard", rand = Math.random): number[] {
  let s = createTiles(seed, kinds);
  const picks: number[] = [];
  const care = { easy: 0.55, medium: 0.8, hard: 0.97 }[level];
  while (!s.lost && !tilesDone(s)) {
    const free = s.tiles.filter((t) => isFree(s, t));
    if (!free.length) break;
    const inTray = (t: number) => s.tray.filter((x) => x === t).length;
    const freeOf = (t: number) => free.filter((x) => x.t === t).length;
    let choice = free[Math.floor(rand() * free.length)];
    if (rand() < care) {
      choice = [...free].sort((a, b) => {
        const sa = inTray(a.t) * 10 + freeOf(a.t) * 3 + (s.tray.length >= 5 && inTray(a.t) === 0 ? -20 : 0);
        const sb = inTray(b.t) * 10 + freeOf(b.t) * 3 + (s.tray.length >= 5 && inTray(b.t) === 0 ? -20 : 0);
        return sb - sa;
      })[0];
    }
    const r = pick(s, choice.id);
    if (!r.ok) break;
    s = r.state;
    picks.push(choice.id);
  }
  return picks;
}
