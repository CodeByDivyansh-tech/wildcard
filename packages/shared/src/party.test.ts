import { describe, expect, it } from "vitest";
import { awards, recommend, scoreRound, standings, validatePlaylist, type PartyRound } from "./party";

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
    expect(validatePlaylist(["race", "carrom"], 3).join()).toMatch(/Carrom needs exactly 2 or 4/);
    expect(validatePlaylist(["race", "draw"], 4).join()).toMatch(/coming soon/);
  });
});

describe("Party Points and standings", () => {
  it("awards 10/7/5/2 and shares points on ties", () => {
    expect(scoreRound([{ playerId: "a", place: 1 }, { playerId: "b", place: 2 }, { playerId: "c", place: 3 }, { playerId: "d", place: 4 }, { playerId: "e", place: 5 }]).map((p) => p.points)).toEqual([10, 7, 5, 2, 2]);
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
    const aw = awards([done("race", { a: 1, b: 2 }), done("ludo", { a: 2, b: 1 })], t, { a: "A", b: "B" });
    expect(aw.find((x) => x.id === "champion")).toMatchObject({ title: "Joint Party Champions", playerIds: expect.arrayContaining(["a", "b"]) });
  });

  it("a player who joined late or left early keeps what they earned", () => {
    const t = standings([done("race", { a: 1, b: 2 }), done("quiz", { a: 2, b: 3, late: 1 })], ["a", "b"]);
    expect(t.find((s) => s.playerId === "late")).toMatchObject({ points: 10, played: 1 });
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
    const aw = awards(rounds, t, {});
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
    const aw = awards(rounds, standings(rounds, ["a", "b"]), {});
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
  it("6 players, 60 minutes, fun: only games that seat 6", () => {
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
