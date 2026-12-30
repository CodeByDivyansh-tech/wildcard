import { describe, expect, it } from "vitest";
import * as Ch from "./challenge";
import * as Clash from "./clash";
import * as Fc from "./freecell";
import * as Golf from "./golf";
import * as Imposter from "./imposter";
import * as Mem from "./memory";
import * as Quiz from "./quiz";
import { mulberry32 } from "./rng";
import * as Tiles from "./tiles";

describe("Tile Trio levels", () => {
  it("has ten shapes: threes only, nothing floating, no two tiles in one place", () => {
    expect(new Set(Tiles.SHAPES.map((s) => s.name)).size).toBe(10);
    for (let n = 1; n <= 10; n++) {
      const s = Tiles.createTiles(n, 12, n), name = Tiles.tileLevel(n).name;
      expect(s.tiles.length % 3, name).toBe(0);
      expect(new Set(s.tiles.map((t) => `${t.x},${t.y},${t.z}`)).size, name).toBe(s.tiles.length);
      for (const t of s.tiles) {
        expect(t.x >= 0 && t.x <= 10 && t.y >= 0 && t.y <= 6, name).toBe(true);
        if (t.z) expect(s.tiles.some((o) => o.z === t.z - 1 && Math.abs(o.x - t.x) < 2 && Math.abs(o.y - t.y) < 2), `${name} ${t.id}`).toBe(true);
      }
      const count = new Map<number, number>();
      for (const t of s.tiles) count.set(t.t, (count.get(t.t) ?? 0) + 1);
      for (const c of count.values()) expect(c % 3, name).toBe(0);
    }
  });
  it("every board can be cleared", () => {
    // A search that always looks at the whole board: finds a way through each of these.
    const solve = (seed: number, n: number) => {
      const start = Tiles.createTiles(seed, 12, n);
      for (let t = 0; t < 1500; t++) {
        const rand = mulberry32(t + 1);
        let s = start;
        while (!s.lost && !Tiles.tilesDone(s)) {
          const free = s.tiles.filter((x) => Tiles.isFree(s, x)), have = (k: number) => s.tray.filter((x) => x === k).length, open = (k: number) => free.filter((x) => x.t === k).length;
          const worth = (x: Tiles.Tile) => (have(x.t) + open(x.t) >= 3 ? 20 : 0) + have(x.t) * 6 + open(x.t) * 2 - (s.tray.length > 4 && !have(x.t) ? 12 : 0) + rand() * 9;
          const best = free.map((x) => [worth(x), x] as const).sort((a, b) => b[0] - a[0])[0][1];
          const r = Tiles.pick(s, best.id);
          if (!r.ok) break;
          s = r.state;
        }
        if (Tiles.tilesDone(s)) return true;
      }
      return false;
    };
    for (let n = 1; n <= 12; n++) expect(solve(100 + n, n), Tiles.tileLevel(n).name).toBe(true);
  }, 60_000);
  it("the same seed and level give the same board, another level another one; without a level it is the first version's board", () => {
    const key = (s: Tiles.TileState) => s.tiles.map((t) => `${t.x}${t.y}${t.z}${t.t}`).join();
    expect(key(Tiles.createTiles(9, 12, 3))).toBe(key(Tiles.createTiles(9, 12, 3)));
    expect(key(Tiles.createTiles(9, 12, 3))).not.toBe(key(Tiles.createTiles(9, 12, 13)));
    expect(Tiles.createTiles(9, 15).tiles).toHaveLength(45);
  });
  it("hides faces only on harder levels, and never on a tile you can take", () => {
    const easy = Tiles.createTiles(4, 12, 2), hard = Tiles.createTiles(4, 12, 8);
    expect(easy.tiles.some((t) => Tiles.isHidden(easy, t, 2))).toBe(false);
    expect(hard.tiles.some((t) => Tiles.isHidden(hard, t, 8))).toBe(true);
    for (const t of hard.tiles) if (Tiles.isFree(hard, t)) expect(Tiles.isHidden(hard, t, 8)).toBe(false);
  });
});

describe("Memory Match levels", () => {
  it("cards change places after every few misses, only closed ones, and the pairs stay complete", () => {
    let s = Mem.createMemory(3, 12, 2), swaps = 0;
    const before = [...s.faces].sort((a, b) => a - b);
    for (let k = 0; k < 40; k++) {
      const shut = s.faces.map((_, i) => i).filter((i) => !s.matched[i]);
      const a = shut[k % shut.length], b = shut.find((i) => s.faces[i] !== s.faces[a])!;
      const old = s.faces;
      for (const i of [a, b]) {
        const r = Mem.flip(s, i);
        if (r.ok) s = r.state;
      }
      if (s.swap) {
        swaps++;
        const [p, q] = s.swap;
        expect([a, b]).not.toContain(p);
        expect([a, b]).not.toContain(q);
        expect([s.faces[p], s.faces[q]]).toEqual([old[q], old[p]]);
      }
    }
    expect(swaps).toBe(20);
    expect([...s.faces].sort((a, b) => a - b)).toEqual(before);
  });
  it("levels only get harder, and a player who remembers everything still finishes in the flips given", () => {
    for (let n = 2; n <= 12; n++) {
      const L = Mem.memoryLevel(n);
      expect(L.pairs).toBeGreaterThanOrEqual(Mem.memoryLevel(n - 1).pairs);
      let done = 0;
      for (let k = 0; k < 40; k++) {
        const flips = Mem.botMemory(k + 1, L.pairs, "hard", mulberry32(k + 5), L.swapEvery);
        if (flips <= L.flips) done++;
      }
      expect(done, `level ${n}`).toBeGreaterThan(20);
    }
  });
});

describe("FreeCell with fewer cells", () => {
  it("three and two cells: the listed deals are solved by the solver and pass the server's replay", () => {
    for (const cells of [3, 2])
      for (const seed of Fc.SOLVABLE[cells].slice(0, 6)) {
        const moves = Fc.botPlay(seed, "hard", () => 0.5, cells), r = Fc.replay(seed, moves, cells);
        expect(r.ok && Fc.solved(r.state), `deal ${seed}, ${cells} cells`).toBe(true);
      }
  }, 60_000);
  it("a cell that isn't there can't be used", () => {
    const s = Fc.deal(4, 2);
    expect(s.cells).toHaveLength(2);
    expect(Fc.check(s, { from: { k: "col", i: 0 }, to: { k: "cell", i: 2 }, n: 1 })).toBe("bad move");
    expect(Fc.check(s, { from: { k: "col", i: 0 }, to: { k: "cell", i: 1 }, n: 1 })).toBeNull();
  });
});

describe("A room's next round is different and harder", () => {
  it("Tile Trio, Memory Match and FreeCell change every time; the server checks results by the same board", () => {
    const tiles = [1, 2, 3, 4, 5, 6].map((r) => Ch.makeSpec("tiles", 5, false, r));
    expect(new Set(tiles.map((s) => s.level)).size).toBe(6);
    for (const spec of tiles.slice(0, 3)) {
      const picks = Tiles.botTiles(spec.seed, spec.kinds!, "hard", mulberry32(2), spec.level);
      expect(Ch.verify(spec, { game: "tiles", picks, level: spec.level }, 60_000).ok).toBe(true);
      expect(Ch.verify(spec, { game: "tiles", picks }, 60_000).error).toMatch(/Refresh/); // a page from before the update
    }
    expect([1, 2, 3, 9].map((r) => Ch.makeSpec("freecell", 5, false, r).cells)).toEqual([4, 3, 2, 2]);
    const three = Ch.makeSpec("freecell", 777, false, 2), moves = Fc.botPlay(three.seed, "hard", () => 0.5, 3);
    expect(Ch.verify(three, { game: "freecell", moves, cells: 3 }, 60_000).finished).toBe(true);
    const mem = [1, 2, 3, 4, 5].map((r) => Ch.makeSpec("memory", 5, false, r));
    expect(mem.map((s) => [s.pairs, s.swapEvery])).toEqual([[10, 0], [12, 4], [15, 0], [15, 4], [15, 2]]);
  });
  it("Mini Golf: six rounds play all eighteen holes before one comes back", () => {
    const had = new Set<number>();
    for (let r = 1; r <= 6; r++) for (const h of Ch.makeSpec("golf", 40 + r, false, r, had).holes!) had.add(h);
    expect(had.size).toBe(Golf.HOLES.length);
  });
  it("without a round number it is the first version's challenge", () => {
    expect(Ch.makeSpec("tiles", 5)).toEqual({ game: "tiles", seed: 5, limitMs: 180_000, kinds: 15 });
    expect(Ch.makeSpec("memory", 5)).toEqual({ game: "memory", seed: 5, limitMs: 120_000, pairs: 10 });
  });
});

describe("Quiz: harder questions", () => {
  it("has 20 hard ones in each category, none asked twice in the bank, short enough for a phone", () => {
    for (const c of Object.keys(Quiz.QUIZ_CATEGORIES)) expect(Quiz.HARD.filter((q) => q.cat === c)).toHaveLength(20);
    const all = [...Quiz.QUESTIONS, ...Quiz.HARD];
    expect(new Set(all.map((q) => q.q.toLowerCase())).size).toBe(all.length);
    expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
    for (const q of Quiz.HARD) {
      expect(q.q.length, q.q).toBeLessThanOrEqual(85);
      expect(new Set(q.a.map((x) => x.toLowerCase())).size, q.q).toBe(4);
    }
  });
  it("starts easy and ends hard, with more hard ones each time a room plays", () => {
    const cats = Object.keys(Quiz.QUIZ_CATEGORIES) as Quiz.QuizCategory[], seen = new Set<string>(), share: number[] = [];
    for (let r = 1; r <= 5; r++) {
      const qs = Quiz.pickQuestions(cats, 10, mulberry32(r), seen, r);
      expect(qs).toHaveLength(10);
      expect(qs.some((q) => seen.has(q.id))).toBe(false);
      for (const q of qs) seen.add(q.id);
      const first = qs.findIndex((q) => q.hard);
      expect(qs.slice(first).every((q) => q.hard)).toBe(true);
      share.push(qs.filter((q) => q.hard).length);
    }
    expect(share).toEqual([4, 5, 7, 7, 7]);
  });
});

describe("Quick Clash: ten challenges, three levels", () => {
  it("every puzzle has exactly one right answer, at every level", () => {
    const rand = mulberry32(8);
    for (let k = 0; k < 400; k++)
      for (const level of [1, 2, 3])
        for (const mode of ["ink", "sum", "odd", "count", "next", "gone", "flip", "word"] as const) {
          const { puzzle, answer } = Clash.makePuzzle(mode, rand, level), p = puzzle!, choices = p.options ?? p.cells!;
          expect(answer, mode).toBeGreaterThanOrEqual(0);
          expect(answer).toBeLessThan(choices.length);
          if (p.options) expect(new Set(p.options).size, `${mode} ${p.options}`).toBe(4);
          if (mode === "gone") {
            const left = p.options![answer];
            expect(p.cells).toContain(left);
            expect(p.after).not.toContain(left);
            expect(p.options!.filter((o) => p.cells!.includes(o))).toEqual([left]);
          }
          if (mode === "word") {
            const sort = (w: string) => [...w].sort().join("");
            expect(p.options!.filter((o) => sort(o) === sort(p.text!))).toEqual([p.options![answer]]);
          }
          if (mode === "sum") {
            const [a, b, c] = p.text!.match(/\d+/g)!.map(Number);
            const v = p.text!.includes("×") ? (p.text!.includes("+") ? a * b + c : p.text!.includes("−") ? a * b - c : a * b) : p.text!.includes("+") ? a + b : a - b;
            expect(Number(p.options![answer]), p.text).toBe(v);
          }
          if (mode === "odd") expect(p.cells!.filter((c) => c === p.cells![answer])).toHaveLength(1);
        }
  });
  it("the time to feel grows: 5, 7, 10 seconds, and there is time to reach it", () => {
    for (const [level, s] of [[1, 5], [2, 7], [3, 10], [7, 10]]) {
      expect(Clash.makePuzzle("clock", Math.random, level).puzzle!.targetMs).toBe(s * 1000);
      expect(Clash.modeInfo("clock", level).ms).toBeGreaterThan(s * 1000 + 2000);
      expect(Clash.modeInfo("clock", level).how).toContain(`${s} seconds`);
    }
  });
  it("a room gets nine different ones in three matches", () => {
    const seen = new Set<string>(), rand = mulberry32(3);
    for (let k = 0; k < 3; k++) for (const m of Clash.pickModes(rand, seen)) seen.add(m);
    expect(seen.size).toBe(9);
  });
});

describe("Imposter: categories take turns", () => {
  it("all of them come once before one comes back, and the hard ones never come first", () => {
    const seen = new Set<string>(), rand = mulberry32(5), order: string[] = [];
    for (let r = 1; r <= Object.keys(Imposter.IMPOSTER_WORDS).length; r++) {
      const c = Imposter.nextCategory(seen, r, rand);
      order.push(c);
      seen.add(`cat:${c}`);
    }
    expect(new Set(order).size).toBe(8);
    for (let k = 0; k < 200; k++) expect(Imposter.nextCategory(new Set(), 1, rand)).not.toBe("Hard ones");
  });
});
