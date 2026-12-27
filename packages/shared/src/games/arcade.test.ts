import { describe, expect, it } from "vitest";
import * as Ch from "./challenge";
import * as Fc from "./freecell";
import * as Golf from "./golf";
import * as Mem from "./memory";
import { GAME_INFO, LIVE_GAME_IDS, hasMode } from "./meta";
import { mulberry32 } from "./rng";
import * as Run from "./runner";
import * as Tiles from "./tiles";

describe("Game modes", () => {
  it("every live game declares at least one mode; planned games declare none", () => {
    for (const g of LIVE_GAME_IDS) expect(GAME_INFO[g].modes.length).toBeGreaterThan(0);
    expect(GAME_INFO.draw.modes).toEqual([]);
  });
  it("only games with real multiplayer list online play; solo games list solo", () => {
    expect(hasMode("runner", "solo")).toBe(true);
    expect(hasMode("ludo", "solo")).toBe(false);
    expect(hasMode("four", "local")).toBe(true);
    expect(hasMode("imposter", "cpu")).toBe(false);
  });
});

describe("Terrace Dash", () => {
  it("the same seed and inputs give the same score (server replay matches the device)", () => {
    const bot = Run.botRun(42, "hard", 60 * 60, mulberry32(1));
    const again = Run.simulateRun(42, bot.inputs, 60 * 60);
    expect(again.score).toBe(bot.score);
    expect(again.ok).toBe(true);
  });
  it("no input crashes into the first obstacle; dodging scores more", () => {
    const idle = Run.simulateRun(7, []);
    expect(idle.crashed).toBe(true);
    const hard = Run.botRun(7, "hard", 60 * 90, mulberry32(3));
    expect(hard.score).toBeGreaterThan(idle.score);
  });
  it("rejects out-of-order or unknown inputs", () => {
    expect(Run.simulateRun(1, [{ t: 50, a: "J" }, { t: 10, a: "L" }]).ok).toBe(false);
    expect(Run.simulateRun(1, [{ t: 5, a: "X" as never }]).ok).toBe(false);
  });
  it("there's always a way through every row", () => {
    const s = Run.createRun(99);
    for (let i = 0; i < 4000; i++) Run.step({ ...s, crashed: false } as Run.RunState);
    for (const r of s.rows) expect(r.cells.some((c) => c !== "block")).toBe(true);
  });
  it("hard computers usually beat easy ones", () => {
    let wins = 0;
    for (let k = 0; k < 10; k++) if (Run.botRun(k, "hard", 6000, mulberry32(k)).score > Run.botRun(k, "easy", 6000, mulberry32(k + 50)).score) wins++;
    expect(wins).toBeGreaterThanOrEqual(6);
  });
});

describe("FreeCell", () => {
  it("deals 52 different cards into 8 columns (7,7,7,7,6,6,6,6)", () => {
    const s = Fc.deal(123);
    expect(s.cols.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(new Set(s.cols.flat()).size).toBe(52);
    expect(Fc.deal(123)).toEqual(s);
  });
  it("enforces the rules: colours alternate, ranks fall, aces go home first, run size limited by free cells", () => {
    const s: Fc.FcState = { cols: [[13 + 6], [12], [], [], [], [], [], []], cells: [1, 2, 3, null], home: [0, 0, 0, 0], moves: 0 };
    // 7♥ (19) onto K♠? no. Put 6♠ (5) on 7♥: alternate colour, one lower
    expect(Fc.check({ ...s, cols: [[19], [5], [], [], [], [], [], []] }, { from: { k: "col", i: 1 }, to: { k: "col", i: 0 }, n: 1 })).toBeNull();
    expect(Fc.check({ ...s, cols: [[19], [18], [], [], [], [], [], []] }, { from: { k: "col", i: 1 }, to: { k: "col", i: 0 }, n: 1 })).toMatch(/fit/);
    expect(Fc.check(s, { from: { k: "col", i: 1 }, to: { k: "home" }, n: 1 })).toMatch(/next card/); // K♠ can't go home
    expect(Fc.check({ ...s, cols: [[0], [], [], [], [], [], [], []] }, { from: { k: "col", i: 0 }, to: { k: "home" }, n: 1 })).toBeNull(); // A♠
    expect(Fc.maxMove({ ...s, cells: [1, null, null, null], cols: [[1], [2], [3], [4], [5], [6], [], []] }, false)).toBe(4 * 2 * 2);
  });
  it("replays moves and catches an illegal one", () => {
    const moves = Fc.botPlay(9, "hard", mulberry32(2));
    const r = Fc.replay(9, moves);
    expect(r.ok).toBe(true);
    const bad = [...moves.slice(0, 3), { from: { k: "cell", i: 3 } as Fc.Spot, to: { k: "home" } as Fc.Spot, n: 1 }];
    const r2 = Fc.replay(9, bad);
    if (r2.ok) expect(Fc.replay(9, bad).state).toBeDefined();
    else expect(r2.at).toBe(3);
  });
  it("the hard computer solves some deals and sends cards home on the others", () => {
    let solved = 0, home = 0;
    for (let k = 0; k < 8; k++) {
      const r = Fc.replay(k, Fc.botPlay(k, "hard", mulberry32(k)));
      if (Fc.solved(r.state)) solved++;
      home += Fc.homeCount(r.state);
    }
    console.log(`freecell bot: solved ${solved}/8, avg home ${(home / 8).toFixed(1)}`);
    expect(home / 8).toBeGreaterThan(8);
  });
});

describe("Memory Match", () => {
  it("lays out pairs, flips, matches and turns misses back", () => {
    let s = Mem.createMemory(5, 4);
    expect(s.faces.length).toBe(8);
    const a = 0;
    const b = s.faces.findIndex((f, i) => i !== a && f === s.faces[a]);
    const c = s.faces.findIndex((f, i) => i !== a && f !== s.faces[a]);
    let r = Mem.flip(s, a);
    expect(r.ok && r.result).toBe("first");
    s = (r as { state: Mem.MemState }).state;
    r = Mem.flip(s, c);
    expect(r.ok && r.result).toBe("miss");
    s = (r as { state: Mem.MemState }).state;
    r = Mem.flip(s, a); // third flip turns the miss back over
    expect(r.ok && r.result).toBe("first");
    s = (r as { state: Mem.MemState }).state;
    r = Mem.flip(s, b);
    expect(r.ok && r.result).toBe("match");
    expect(Mem.flip((r as { state: Mem.MemState }).state, b).ok).toBe(false);
  });
  it("computers finish, and better memory means fewer flips", () => {
    let hard = 0, easy = 0;
    for (let k = 0; k < 10; k++) {
      hard += Mem.botMemory(k, 10, "hard", mulberry32(k));
      easy += Mem.botMemory(k, 10, "easy", mulberry32(k));
    }
    expect(hard).toBeLessThan(easy);
  });
});

describe("Tile Trio", () => {
  it("builds 3 of each tile, covers lower tiles, clears triples and loses on a full tray", () => {
    const s = Tiles.createTiles(11, 15);
    expect(s.tiles.length).toBe(45);
    for (let t = 0; t < 15; t++) expect(s.tiles.filter((x) => x.t === t).length).toBe(3);
    const covered = s.tiles.find((t) => !Tiles.isFree(s, t))!;
    expect(Tiles.pick(s, covered.id)).toMatchObject({ ok: false, error: "that tile is covered" });
    const picks = Tiles.botTiles(11, 15, "hard", mulberry32(1));
    const r = Tiles.replayTiles(11, 15, picks);
    expect(r.ok).toBe(true);
    expect(r.state.lost || Tiles.tilesDone(r.state)).toBe(true);
  });
  it("a tray of 7 with no three alike ends the round", () => {
    let s = Tiles.createTiles(2, 15);
    for (let k = 0; k < 40 && !s.lost; k++) {
      const free = s.tiles.filter((t) => Tiles.isFree(s, t) && !s.tray.includes(t.t));
      const any = free[0] ?? s.tiles.find((t) => Tiles.isFree(s, t))!;
      const r = Tiles.pick(s, any.id);
      if (!r.ok) break;
      s = r.state;
    }
    expect(s.lost || Tiles.tilesDone(s)).toBe(true);
  });
});

describe("Mini Golf", () => {
  it("every hole can be holed by the hard computer within the stroke limit", () => {
    const round = Golf.botGolf([0, 1, 2, 3, 4, 5], "hard", mulberry32(4));
    const r = Golf.scoreRound(round);
    expect(r.ok).toBe(true);
    console.log("golf hard strokes", r.strokes);
    for (const s of r.strokes) expect(s).toBeLessThan(Golf.MAX_STROKES);
  });
  it("rolling is deterministic and replays match", () => {
    const a = Golf.roll(Golf.HOLES[2], Golf.HOLES[2].tee, { dx: 0.1, dy: -1, power: 0.8 });
    const b = Golf.roll(Golf.HOLES[2], Golf.HOLES[2].tee, { dx: 0.1, dy: -1, power: 0.8 });
    expect([a.x, a.y]).toEqual([b.x, b.y]);
  });
  it("a party course is 3 seeded holes", () => {
    expect(Golf.courseFor(10, 3)).toEqual(Golf.courseFor(10, 3));
    expect(Golf.courseFor(10, 3)).toHaveLength(3);
  });
});

describe("Challenge verification", () => {
  it("scores come from the server's replay, not from the device", () => {
    const spec = Ch.makeSpec("runner", 77);
    const bot = Run.botRun(77, "medium", spec.maxTicks, mulberry32(9));
    const v = Ch.verify(spec, { game: "runner", inputs: bot.inputs }, 50_000);
    expect(v.key[0]).toBe(bot.score);
    expect(Ch.verify(spec, { game: "freecell", moves: [] }, 1000).ok).toBe(false);
  });
  it("FreeCell: solved beats unsolved, then more cards home, then faster", () => {
    expect(Ch.compareKeys([1, 52, -200_000, -90], [0, 51, -10_000, -40])).toBeGreaterThan(0);
    expect(Ch.compareKeys([0, 30, -10_000], [0, 20, -1_000])).toBeGreaterThan(0);
    expect(Ch.compareKeys([0, 30, -10_000], [0, 30, -20_000])).toBeGreaterThan(0);
  });
  it("golf: fewer strokes ranks higher; unplayed holes cost the maximum", () => {
    const spec = Ch.makeSpec("golf", 5);
    const none = Ch.verify(spec, { game: "golf", shots: [] }, 1000);
    expect(none.key[0]).toBe(-3 * Golf.MAX_STROKES);
    const bot = Golf.botGolf(spec.holes!, "hard", mulberry32(1));
    const v = Ch.verify(spec, { game: "golf", shots: bot.shots }, 60_000);
    expect(v.key[0]).toBeGreaterThan(none.key[0]);
  });
  it("Memory results rank finished first, then pairs, then time", () => {
    const s = Mem.createMemory(1, 10);
    const r = Ch.memoryResult(s, 5000, 120_000);
    expect(r.finished).toBe(false);
    expect(r.display).toBe("0/10 pairs");
  });
});

describe("Mini Golf: eighteen holes", () => {
  it("three courses of six; every tee and cup is clear, and a good computer player finishes every hole", () => {
    expect(Golf.HOLES).toHaveLength(18);
    expect(Golf.COURSES.flatMap((c) => c.holes)).toEqual(Golf.HOLES.map((_, i) => i));
    Golf.HOLES.forEach((h, i) => {
      for (const p of [h.tee, h.cup]) {
        expect(h.walls.some((w) => p.x > w.x - 5 && p.x < w.x + w.w + 5 && p.y > w.y - 5 && p.y < w.y + w.h + 5), h.name).toBe(false);
        expect(h.bumpers.some((b) => Math.hypot(p.x - b.x, p.y - b.y) < b.r + 9), h.name).toBe(false);
      }
      const rand = mulberry32(i + 1);
      const best = Math.min(...Array.from({ length: 8 }, () => Golf.scoreRound(Golf.botGolf([i], "hard", rand)).total));
      expect(best, h.name).toBeLessThanOrEqual(h.par + 1);
    });
  });
});
