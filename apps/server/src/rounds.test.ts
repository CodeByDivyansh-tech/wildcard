import { describe, expect, it } from "vitest";
import { Imposter, Quiz, Race, Tiles, type ChallengeMatch, type ClashMatch, type GameId, type ImposterMatch, type RaceMatch, type SnakesMatch } from "@toli/shared";
import { ChallengeGameController } from "./games/challenge";
import { ClashGame } from "./games/clash";
import { ImposterGame } from "./games/imposter";
import { QuizGame } from "./games/quiz";
import { RaceGame } from "./games/race";
import { SnakesGame } from "./games/snakes";
import type { GameContext, GameController, RoomData } from "./types";

/** A room that only remembers; nothing is timed. */
function room(settings: Record<string, unknown> = {}) {
  const players = ["a", "b", "c", "d"].map((id, i) => ({ id, name: id, isBot: false, connection: "online", left: false, joinedAt: i, isHost: !i }));
  const data = { players, settings: { raceLaps: 1, raceTrack: "random", quizCategories: [], quizRounds: 8, imposters: 1, ...settings }, seen: new Set(), resting: [], match: null, achievements: {} } as unknown as RoomData;
  const ctx = { data, now: () => 1000, later: () => () => {}, every: () => () => {}, dirty: () => {}, event: () => {}, broadcast: () => {}, finish: () => {}, fast: false } as unknown as GameContext;
  const play = <T>(make: (c: GameContext) => GameController): T => {
    make(ctx).start();
    return structuredClone(data.match) as T;
  };
  return { data, play };
}

describe("a room that plays the same game again", () => {
  it("Kerb Rush: never the same place twice in a row, and a picked map is for one race", () => {
    const { data, play } = room({ raceTrack: "harbour" });
    const race = () => play<RaceMatch>((c) => new RaceGame(c)).track;
    expect(race()).toBe("harbour");
    expect(data.settings.raceTrack).toBe("random");
    let last: Race.TrackId = "harbour";
    const seen = new Set<string>([last]);
    for (let k = 0; k < 17; k++) {
      const t = race();
      expect(Race.placeOf(t)).not.toBe(Race.placeOf(last));
      seen.add(t);
      last = t;
    }
    expect(seen.size).toBe(18); // all nine places, both ways round, before one comes back
    data.settings.raceTrack = "dunes"; // the host may always pick again
    expect(race()).toBe("dunes");
  });
  it("Tile Trio: a different board every time; FreeCell: fewer cells; Memory Match: more pairs, and the layout is still never sent", () => {
    const { play } = room();
    const go = (g: "tiles" | "freecell" | "memory" | "golf") => play<ChallengeMatch>((c) => new ChallengeGameController(c, g)).spec;
    const names = Array.from({ length: 6 }, () => Tiles.tileLevel(go("tiles").level!).name);
    expect(new Set(names).size).toBe(6);
    expect([go("freecell").cells, go("freecell").cells, go("freecell").cells]).toEqual([4, 3, 2]);
    const mem = [go("memory"), go("memory"), go("memory")];
    expect(mem.map((s) => s.pairs)).toEqual([10, 12, 15]);
    expect(mem.every((s) => s.seed === 0)).toBe(true);
    const holes = Array.from({ length: 6 }, () => go("golf").holes!).flat();
    expect(new Set(holes).size).toBe(18);
  });
  it("Snakes & Ladders: the three boards in turn", () => {
    const { play } = room();
    expect(Array.from({ length: 4 }, () => play<SnakesMatch>((c) => new SnakesGame(c)).state.board)).toEqual([0, 1, 2, 0]);
  });
  it("Quick Clash: three new challenges each time, one level up", () => {
    const { play } = room();
    const m = [0, 1, 2].map(() => play<ClashMatch>((c) => new ClashGame(c)));
    expect(m.map((x) => x.level)).toEqual([1, 2, 3]);
    expect(new Set(m.flatMap((x) => x.modes)).size).toBe(9);
  });
  it("Imposter: another category each time, and no role or word in what everyone gets", () => {
    const { play } = room();
    const m = Array.from({ length: 8 }, () => play<ImposterMatch>((c) => new ImposterGame(c)));
    expect(new Set(m.map((x) => x.category)).size).toBe(8);
    expect(m[0].category).not.toBe("Hard ones");
    for (const x of m) {
      // Every value that is sent, whatever it is called.
      const values = (v: unknown): string[] => (v && typeof v === "object" ? Object.values(v).flatMap(values) : [String(v).toLowerCase()]);
      const sent = values({ ...x, category: "" });
      for (const w of Imposter.IMPOSTER_WORDS[x.category]) expect(sent.filter((v) => v.includes(w.word.toLowerCase()))).toEqual([]);
    }
  });
  it("Quiz Battle: six quizzes of eight without one question twice, and with more hard ones after the first", () => {
    const { data, play } = room();
    const counts: number[] = [];
    let before = 0;
    for (let k = 0; k < 6; k++) {
      play((c) => new QuizGame(c));
      const ids = [...data.seen].filter((x) => Quiz.QUESTIONS.concat(Quiz.HARD).some((q) => q.id === x));
      expect(ids.length).toBe(before + 8);
      const hard = ids.filter((x) => x.includes("-h")).length;
      counts.push(hard - counts.reduce((a, b) => a + b, 0));
      before = ids.length;
    }
    expect(counts).toEqual([3, 4, 5, 5, 5, 5]);
  });
  it("counts every game by itself", () => {
    const { data, play } = room();
    play((c) => new SnakesGame(c));
    play((c) => new ClashGame(c));
    play((c) => new ClashGame(c));
    expect(data.plays as Partial<Record<GameId, number>>).toEqual({ snakes: 1, clash: 2 });
  });
});
