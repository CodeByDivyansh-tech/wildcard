import { describe, expect, it } from "vitest";
import { LIVE_GAME_IDS } from "./games/meta";
import { awards, partyFit, partyPointsFor, partySeats, planBench, pointsTable, recommend, scoreRound, standings, validatePlaylist, type PartyRound } from "./party";

const done = (game: PartyRound["game"], places: Record<string, number>): PartyRound => ({
  game,
  status: "done",
  placings: scoreRound(Object.entries(places).map(([playerId, place]) => ({ playerId, place }))),
});

describe("Game Party playlist rules", () => {
  it("validates length, duplicates, live games and player counts", () => {
    expect(validatePlaylist(["race", "ludo"], 4)).toEqual([]);
    expect(validatePlaylist(["race"], 4)).toContain("Pick at least 2 games");
    expect(validatePlaylist(["race", "ludo", "quiz", "clash", "snakes", "imposter", "carrom"], 4)).toContain("Pick at most 6 games");
    expect(validatePlaylist(["race", "race"], 4)).toContain("Each game can only be in the playlist once");
    expect(validatePlaylist(["race", "carrom"], 3)).toEqual([]); // two play Carrom, one rests
    expect(validatePlaylist(["race", "four"], 5).join()).toMatch(/Four in a Row seats only 2, less than half of your 5/);
    expect(validatePlaylist(["race", "imposter"], 2).join()).toMatch(/needs at least 3/);
    expect(validatePlaylist(["race", "draw"], 4).join()).toMatch(/coming soon/);
  });
});

describe("Party Points and standings", () => {
  it("awards 10/7/5/2 up to four players, spreads further in bigger games, and shares points on ties", () => {
    const places = (n: number) => scoreRound(Array.from({ length: n }, (_, i) => ({ playerId: `p${i}`, place: i + 1 }))).map((p) => p.points);
    expect(places(4)).toEqual([10, 7, 5, 2]);
    expect(places(5)).toEqual([10, 7, 5, 3, 1]);
    expect(places(6)).toEqual([10, 7, 5, 3, 2, 1]);
    expect(places(9)).toEqual([10, 8, 6, 5, 4, 3, 2, 1, 1]);
    expect(scoreRound([{ playerId: "a", place: 1 }, { playerId: "b", place: 1 }]).map((p) => p.points)).toEqual([10, 10]);
  });

  it("adds points across games and ignores skipped/abandoned rounds", () => {
    const rounds: PartyRound[] = [
      done("race", { a: 1, b: 2, c: 3, d: 4 }),
      { game: "carrom", status: "skipped", reason: "needs 2 or 4" },
      done("ludo", { a: 4, b: 1, c: 2, d: 3 }),
      { game: "quiz", status: "abandoned" },
    ];
    const t = standings(rounds, ["a", "b", "c", "d"]);
    expect(t.map((s) => [s.playerId, s.points, s.rank])).toEqual([
      ["b", 17, 1],
      ["a", 12, 2], // level with c on points, but a has a win
      ["c", 12, 3],
      ["d", 7, 4],
    ]);
  });

  it("breaks ties by most wins, then most second places, and shares the title when still tied", () => {
    // a: 10+2 = 12 (1 win). c: 5+7 = 12 (0 wins) → a ahead.
    let t = standings([done("race", { a: 1, b: 2, c: 3, d: 4 }), done("ludo", { a: 4, b: 1, c: 2, d: 3 })], ["a", "b", "c", "d"]);
    const a = t.find((s) => s.playerId === "a")!, c = t.find((s) => s.playerId === "c")!;
    expect(a.points).toBe(c.points);
    expect(a.rank).toBeLessThan(c.rank);
    // Fully tied: both 10+7 with one win and one second each → shared first place.
    t = standings([done("race", { a: 1, b: 2 }), done("ludo", { a: 2, b: 1 })], ["a", "b"]);
    expect(t.map((s) => s.rank)).toEqual([1, 1]);
    const aw = awards([done("race", { a: 1, b: 2 }), done("ludo", { a: 2, b: 1 })], t);
    expect(aw.find((x) => x.id === "champion")).toMatchObject({ title: "Joint Party Champions", playerIds: expect.arrayContaining(["a", "b"]) });
  });

  it("a player who joined late or left early keeps what they earned", () => {
    const t = standings([done("race", { a: 1, b: 2 }), done("quiz", { a: 2, b: 3, late: 1 })], ["a", "b"]);
    expect(t.find((s) => s.playerId === "late")).toMatchObject({ points: 10, played: 1 });
  });
});

describe("The bench: five friends can play games for four", () => {
  const five = ["asha", "bilal", "chitra", "dev", "esha"].map((id) => ({ id, isBot: false }));

  it("Race, Carrom and Ludo for five: everyone races, then a different friend rests each time", () => {
    expect(validatePlaylist(["race", "carrom", "ludo"], 5)).toEqual([]);
    const bench = planBench(["race", "carrom", "ludo"], five);
    expect(bench[0]).toEqual([]);
    expect(bench[1]).toHaveLength(1);
    expect(bench[2]).toHaveLength(1);
    expect(bench[1][0]).not.toBe(bench[2][0]);
  });

  it("for every group of 2 to 12 and every game: seats are legal, at least half play, and rests stay level", () => {
    for (let n = 2; n <= 12; n++) {
      const people = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, isBot: false }));
      const fits = LIVE_GAME_IDS.filter((g) => !partyFit(g, n));
      expect(fits.length, `${n} players`).toBeGreaterThanOrEqual(2);
      for (const g of LIVE_GAME_IDS) expect(partySeats(g, n) > 0).toBe(partyFit(g, n) === null);
      const queue = [...fits, ...fits, ...fits];
      const bench = planBench(queue, people);
      const count: Record<string, number> = Object.fromEntries(people.map((p) => [p.id, 0]));
      queue.forEach((g, i) => {
        const playing = n - bench[i].length;
        expect(playing).toBe(partySeats(g, n));
        expect(playing * 2).toBeGreaterThanOrEqual(n);
        expect(new Set(bench[i]).size).toBe(bench[i].length);
        for (const id of bench[i]) count[id]++;
        const c = Object.values(count);
        expect(Math.max(...c) - Math.min(...c), `${n} players after ${i + 1} games`).toBeLessThanOrEqual(1);
      });
    }
  });

  it("computers rest before any friend does, and past rests are remembered", () => {
    const mixed = [...five.slice(0, 4), { id: "cpu", isBot: true }];
    expect(planBench(["carrom", "ludo"], mixed)).toEqual([["cpu"], ["cpu"]]);
    const [next] = planBench(["ludo"], five, { asha: 1, bilal: 1, chitra: 0, dev: 1, esha: 1 });
    expect(next).toEqual(["chitra"]);
  });

  it("a rematch starts the resting with someone else", () => {
    expect(planBench(["ludo"], five, {}, 0)[0]).not.toEqual(planBench(["ludo"], five, {}, 1)[0]);
  });

  it("whoever rests gets their own average, so sitting out never costs them", () => {
    const rounds: PartyRound[] = [
      { ...done("race", { a: 1, b: 2, c: 3, d: 4, e: 5 }) },
      { ...done("carrom", { b: 1, c: 1, d: 3, e: 3 }), resting: ["a"] },
    ];
    const t = standings(rounds, ["a", "b", "c", "d", "e"]);
    const a = t.find((s) => s.playerId === "a")!;
    expect(a).toMatchObject({ points: 20, restPoints: 10, played: 1, rested: 1 });
    expect(a.rank).toBe(1); // 10 + 10, ahead of b's 7 + 10
    // Resting before playing anything is worth nothing yet, and fills in later.
    const early: PartyRound[] = [{ ...done("ludo", { b: 1, c: 2, d: 3, e: 4 }), resting: ["a"] }];
    expect(standings(early, ["a", "b", "c", "d", "e"]).find((s) => s.playerId === "a")!.points).toBe(0);
    expect(standings([...early, done("race", { a: 2, b: 1, c: 3, d: 4, e: 5 })], ["a", "b", "c", "d", "e"]).find((s) => s.playerId === "a")!.points).toBe(14);
  });

  it("the last game counts double, for places and for resting", () => {
    const last: PartyRound = { game: "ludo", status: "done", weight: 2, resting: ["a"], placings: scoreRound([{ playerId: "b", place: 1 }, { playerId: "c", place: 2 }], 2) };
    const t = standings([done("race", { a: 2, b: 3, c: 1 }), last], ["a", "b", "c"]);
    expect(Object.fromEntries(t.map((s) => [s.playerId, s.points]))).toEqual({ b: 25, c: 24, a: 21 });
  });

  it("computers score but can't be champion while two friends play; against one person they can", () => {
    const rounds = [done("race", { cpu: 1, a: 2, b: 3 }), done("quiz", { cpu: 1, a: 3, b: 2 })];
    const t = standings(rounds, ["a", "b", "cpu"], ["cpu"]);
    expect(t[0]).toMatchObject({ playerId: "cpu", rank: 0 });
    expect(t.filter((s) => s.rank === 1).map((s) => s.playerId).sort()).toEqual(["a", "b"]);
    const aw = awards(rounds, t);
    expect(aw.find((x) => x.id === "champion")!.playerIds).not.toContain("cpu");
    expect(aw.find((x) => x.id === "racer")).toBeUndefined(); // only the computer won it
    expect(standings(rounds.map((r) => ({ ...r, placings: r.placings!.filter((p) => p.playerId !== "b") })), ["a", "cpu"], ["cpu"])[0]).toMatchObject({ playerId: "cpu", rank: 1 });
  });

  it("points never go up as places go down, for any group size", () => {
    for (let n = 2; n <= 12; n++) for (let p = 1; p < n; p++) expect(partyPointsFor(p, n)).toBeGreaterThanOrEqual(partyPointsFor(p + 1, n));
    expect(pointsTable(2)).toEqual([10, 7, 5, 2]);
  });

  it("gives Closest finish when the title came down to 3 points", () => {
    const close = [done("race", { a: 1, b: 2 }), done("ludo", { a: 1, b: 1 })];
    expect(awards(close, standings(close, ["a", "b"])).find((x) => x.id === "closest")).toMatchObject({ playerIds: ["a", "b"], detail: "3 points apart" });
  });
});

describe("Awards are only given when the data supports them", () => {
  it("gives comeback, consistency, best performer and game awards from real placings", () => {
    const rounds = [
      done("race", { a: 4, b: 1, c: 2, d: 3 }),
      done("ludo", { a: 1, b: 4, c: 2, d: 3 }),
      done("quiz", { a: 1, b: 3, c: 2, d: 4 }),
      done("carrom", { a: 1, b: 2, c: 2, d: 4 }),
    ];
    const t = standings(rounds, ["a", "b", "c", "d"]);
    const aw = awards(rounds, t);
    const by = (id: string) => aw.find((x) => x.id === id);
    expect(by("champion")?.playerIds).toEqual(["a"]);
    expect(by("best")).toMatchObject({ playerIds: ["a"], detail: "3 game wins" });
    expect(by("comeback")).toMatchObject({ playerIds: ["a"] }); // last after game 1 → champion
    expect(by("consistent")?.playerIds).toEqual(["c"]); // always 2nd
    expect(by("racer")?.playerIds).toEqual(["b"]);
    expect(by("quiz")?.playerIds).toEqual(["a"]);
  });
  it("gives no comeback or consistency award after only two games", () => {
    const rounds = [done("race", { a: 2, b: 1 }), done("ludo", { a: 1, b: 2 })];
    const aw = awards(rounds, standings(rounds, ["a", "b"]));
    expect(aw.map((x) => x.id)).not.toContain("comeback");
    expect(aw.map((x) => x.id)).not.toContain("consistent");
  });
});

describe("Recommendations", () => {
  it("4 players, 30 minutes, competitive: compatible competitive games near 30 minutes", () => {
    const r = recommend(4, 30, "competitive");
    expect(validatePlaylist(r.games, 4)).toEqual([]);
    expect(r.games).toContain("race");
    expect(r.minutes).toBeLessThanOrEqual(36);
    expect(r.reasons.every((x) => x.why.length > 0)).toBe(true);
  });
  it("6 players, 60 minutes, fun: games that seat all 6 come first", () => {
    const r = recommend(6, 60, "fun");
    expect(validatePlaylist(r.games, 6)).toEqual([]);
    expect(r.games).not.toContain("ludo");
    expect(r.games).not.toContain("carrom");
    expect(r.games.length).toBeGreaterThanOrEqual(3);
  });
  it("3 players can't play Carrom or Four in a Row", () => {
    const r = recommend(3, 40, "mixed");
    expect(r.games).not.toContain("carrom");
    expect(r.games).not.toContain("four");
  });
});
