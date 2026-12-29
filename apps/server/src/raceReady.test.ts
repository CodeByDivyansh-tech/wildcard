/** The lights wait for phones that are still loading or held upright, but never for long. */
import { describe, expect, it } from "vitest";
import type { RaceMatch } from "@toli/shared";
import { RaceGame } from "./games/race";
import type { GameContext } from "./types";

function room(ids: string[], fast = false) {
  let now = 1000, told = 0;
  const ticks: Array<() => void> = [];
  const players = ids.map((id) => ({ id, name: id, connection: "online", isBot: id.startsWith("bot"), left: false }));
  const data = { players, settings: { raceLaps: 1, raceTrack: "meadow" }, seen: new Set(), resting: [], match: null as RaceMatch | null };
  const game = new RaceGame({ data, fast, now: () => now, later: () => () => {}, every: (_: number, fn: () => void) => (ticks.push(fn), () => {}), dirty: () => void told++, event() {}, broadcast() {}, finish() {} } as unknown as GameContext);
  game.start();
  const wait = (ms: number) => {
    for (const end = now + ms; now < end; now += 1000 / 60) for (const t of ticks) t();
  };
  return { data, game, players, wait, m: () => data.match!, told: () => told, ready: (id: string) => game.action(id, { type: "race.ready" }) };
}

describe("waiting for phones before a race", () => {
  it("starts on time when everyone is ready at once", () => {
    const r = room(["a", "b"]);
    r.ready("a");
    r.ready("b");
    r.wait(3700);
    expect(r.m().stage).toBe("countdown");
    r.wait(200);
    expect(r.m().stage).toBe("racing");
    expect(r.m().waitingFor).toBeUndefined();
  });
  it("waits for a phone that is still upright, says whose, and then still counts three", () => {
    const r = room(["a", "b"]);
    r.ready("a");
    r.wait(6000);
    expect(r.m().stage).toBe("countdown");
    expect(r.m().waitingFor).toEqual(["b"]);
    r.ready("b");
    r.wait(100);
    expect(r.m().waitingFor).toBeUndefined();
    r.wait(2700);
    expect(r.m().stage).toBe("countdown");
    r.wait(1600);
    expect(r.m().stage).toBe("racing");
  });
  it("goes without someone who never gets ready, and without someone who dropped out", () => {
    const r = room(["a", "b"]);
    r.ready("a");
    r.wait(14_000);
    expect(r.m().stage).toBe("racing");
    const d = room(["a", "b"]);
    d.ready("a");
    d.players[1].connection = "offline";
    d.wait(4200);
    expect(d.m().stage).toBe("racing");
  });
  it("never waits for computers, and waiting doesn't flood the phones with messages", () => {
    const c = room(["bot1", "bot2"]);
    c.wait(3900);
    expect(c.m().stage).toBe("racing");
    const w = room(["a", "bot1"]);
    w.wait(9000);
    expect(w.told()).toBeLessThan(12);
  });
});
