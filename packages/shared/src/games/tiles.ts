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

/**
 * The boards you climb through. Every shape is drawn as layers from the bottom
 * up. A layer of six-wide rows sits on the grid; a layer of five-wide rows is
 * moved half a tile, so each of its tiles covers four below it.
 */
type Shape = { name: string; layers: string[][] };
export const SHAPES: Shape[] = [
  { name: "The Block", layers: [["######", "######", "######", "######"], ["##.##", "##.##", "##.##"]] },
  { name: "Two Towers", layers: [["###.##", "###.##", "##.###", "##.###"], ["##.##", "##.##", "##.##"], ["##..##", "##..##", "##..##", "##..##"]] },
  { name: "The Ring", layers: [["######", "##..##", "##..##", "######"], ["#####", "#...#", "#####"], [".####.", "#....#", "#....#", ".####."], ["#...#", ".....", "#...#"]] },
  { name: "Butterfly", layers: [["##..##", "######", "######", "##..##"], ["##.##", "#####", "##.##"], ["#....#", ".####.", ".####.", "#....#"], [".....", "#.#.#", "....."]] },
  { name: "Stairs", layers: [["######", "######", "######", "######"], ["####.", "####.", "####."], ["###...", "###...", "###...", "###..."], ["##...", "##...", "##..."]] },
  { name: "The Diamond", layers: [["######", "######", "######", "######"], [".###.", "#####", ".###."], ["..##..", ".####.", ".####.", "..##.."], ["..#..", ".###.", "..#.."], ["......", "..##..", "......", "......"]] },
  { name: "The Cross", layers: [["######", "######", "######", "######"], ["#####", "#####", "#####"], ["..##..", ".####.", ".####.", "..##.."], [".....", ".#.#.", "....."], ["......", "..#...", "......", "......"]] },
  { name: "Castle", layers: [["######", "######", "######", "######"], ["#####", "#####", "#####"], ["##..##", "#....#", "#....#", "##..##"], ["#...#", ".....", "#...#"], ["#....#", "......", "......", "......"]] },
  { name: "Pyramid", layers: [["######", "######", "######", "######"], ["#####", "#####", "#####"], [".####.", ".####.", ".####.", "......"], [".###.", ".###.", "....."]] },
  { name: "The Fortress", layers: [["######", "######", "######", "######"], ["#####", "#####", "#####"], ["######", "#....#", "#....#", "######"], ["#...#", "#...#", "#...#"], ["......", ".#..#.", "......", "......"]] },
];

const at = (layers: string[][]): Array<[number, number, number]> =>
  layers.flatMap((rows, z) => rows.flatMap((row, r) => [...row].flatMap((c, k): Array<[number, number, number]> => (c === "#" ? [[k * 2 + (row.length === 5 ? 1 : 0), r * 2 + (row.length === 5 ? 1 : 0), z]] : []))));

export interface TileLevel {
  level: number;
  name: string;
  shape: number;
  kinds: number;
  /** How many tiles a perfect player still needs to hold at once: more is harder. */
  hold: number;
  /** One tile in this many keeps its face hidden until nothing covers it. 0 = none. */
  hidden: number;
}

/** What level `n` (1, 2, 3 …) is like. After the last shape they come round again, at their hardest. */
export function tileLevel(n: number): TileLevel {
  const level = Math.max(1, Math.floor(n) || 1), i = level - 1, shape = i % SHAPES.length;
  return {
    level,
    name: SHAPES[shape].name,
    shape,
    kinds: Math.min(TILE_ICONS.length, 11 + i),
    hold: i < 2 ? 3 : i < 6 ? 4 : 5,
    hidden: i < 3 ? 0 : i < 6 ? 3 : 2,
  };
}

/**
 * A board for a level, and always one that can be cleared: the tiles are given
 * their pictures while an imaginary player takes the board apart, never holding
 * more than `hold` tiles.
 */
function levelTiles(seed: number, n: number): TileState {
  const L = tileLevel(n), rand = mulberry32((seed ^ (n * 0x9e3779b1)) >>> 0), pos = at(SHAPES[L.shape].layers);
  for (;;) {
    const face: number[] = pos.map(() => -1), left = new Set(pos.keys());
    const open = new Map<number, number>(); // picture → how many the imaginary player holds
    // Every picture gets a turn before one comes back.
    let bag: number[] = [];
    let groups = pos.length / 3;
    const next = () => {
      for (let k = 0; k < bag.length; k++) if (!open.has(bag[k])) return bag.splice(k, 1)[0];
      bag = bag.concat(seededShuffle(Array.from({ length: L.kinds }, (_, i) => i), rand));
      for (let k = 0; k < bag.length; k++) if (!open.has(bag[k])) return bag.splice(k, 1)[0];
      return -1;
    };
    let stuck = false;
    while (left.size) {
      const free = [...left].filter((i) => ![...left].some((o) => pos[o][2] > pos[i][2] && Math.abs(pos[o][0] - pos[i][0]) < 2 && Math.abs(pos[o][1] - pos[i][1]) < 2));
      const held = [...open.values()].reduce((a, b) => a + b, 0);
      // Start a new picture while there is room in the hand, otherwise finish one.
      const canStart = groups > 0 && held < L.hold && open.size < L.kinds;
      const start = canStart && (!open.size || rand() < 0.62);
      let t: number;
      if (start) {
        t = next();
        groups--;
      } else {
        const list = [...open.keys()];
        t = list[Math.floor(rand() * list.length)];
      }
      if (t === undefined || t < 0) {
        stuck = true;
        break;
      }
      const i = free[Math.floor(rand() * free.length)];
      face[i] = t;
      left.delete(i);
      const c = (open.get(t) ?? 0) + 1;
      if (c === 3) open.delete(t);
      else open.set(t, c);
    }
    if (!stuck) return { tiles: pos.map(([x, y, z], id) => ({ id, x, y, z, t: face[id], gone: false })), tray: [], cleared: 0, picks: 0, lost: false };
  }
}

/** `level` left out: the plain block of the first version, still used by a server that hasn't been updated yet. */
export function createTiles(seed: number, kinds = 12, level?: number): TileState {
  if (level) return levelTiles(seed, level);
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

/** On harder boards some tiles don't show their picture until they are free. */
export const isHidden = (s: TileState, tile: Tile, level?: number) => {
  const h = level ? tileLevel(level).hidden : 0;
  return h > 0 && (tile.id * 7 + tile.z) % h === 0 && !isFree(s, tile);
};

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

export function replayTiles(seed: number, kinds: number, picks: number[], level?: number): { ok: boolean; state: TileState; error?: string } {
  let s = createTiles(seed, kinds, level);
  for (const id of picks) {
    const r = pick(s, id);
    if (!r.ok) return { ok: false, state: s, error: r.error };
    s = r.state;
  }
  return { ok: true, state: s };
}

/** Computer player: completes a triple when it can, else picks the free tile that best matches the tray. */
export function botTiles(seed: number, kinds: number, level: "easy" | "medium" | "hard", rand = Math.random, board?: number): number[] {
  let s = createTiles(seed, kinds, board);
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
