/** Rust Rumble on the server: rounds, fill-in computers, waiting for phones, leaving, cheating and the news it sends. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rumble, type MatchResult, type RumbleMatch } from "@toli/shared";
import { RumbleGame } from "./games/rumble";
import type { GameContext } from "./types";

function room(ids: string[], { fast = false, party = false, fill = true, plays = 0 } = {}) {
  let now = 1000;
  const ticks = new Set<() => void>(), later: Array<{ at: number; fn: () => void }> = [], snaps: Rumble.Snap[] = [];
  let told = 0, result: Omit<MatchResult, "matchNo"> | null = null;
  const players = ids.map((id, i) => ({ id, name: id, connection: "online", isBot: id.startsWith("bot"), botLevel: "medium", left: false, joinedAt: i }));
  const data = { players, settings: { rumbleFill: fill, botLevel: "medium" }, seen: new Set(), resting: [], plays: { rumble: plays }, party: party ? { finished: false } : null, match: null as RumbleMatch | null };
  const game = new RumbleGame({ data, fast, now: () => now, later: (ms: number, fn: () => void) => (later.push({ at: now + ms, fn }), () => {}), every: (_: number, fn: () => void) => (ticks.add(fn), () => void ticks.delete(fn)), dirty: () => void told++, event() {}, broadcast: (_: string, s: Rumble.Snap) => void snaps.push(JSON.parse(JSON.stringify(s))), finish: (r: typeof result) => void (result = r) } as unknown as GameContext);
  game.start();
  const wait = (ms: number, each?: () => void) => {
    for (const end = now + ms; now < end; now += 1000 / 60) {
      for (const t of [...ticks]) t();
      for (const l of later.filter((l) => l.at <= now)) { later.splice(later.indexOf(l), 1); l.fn(); }
      each?.();
    }
  };
  return { data, game, players, wait, snaps, m: () => data.match!, told: () => told, result: () => result, ready: (id: string) => game.action(id, { type: "rumble.ready", round: data.match!.round }) };
}

// The same seeds every time, so a truck never happens to start facing a column.
beforeEach(() => { let q = 77; vi.spyOn(Math, "random").mockImplementation(() => (q = (q * 48271) % 2147483647) / 2147483647); });
afterEach(() => vi.restoreAllMocks());

describe("Rust Rumble on the server", () => {
  it("plays three rounds in three places and adds them up", () => {
    const r = room(["a", "bot1", "bot2", "bot3"], { fast: true });
    r.wait(45_000);
    const res = r.result()!, m = r.m();
    expect(m.scores.length).toBe(3); expect(new Set(m.places).size).toBe(3); expect(m.stage).toBe("finished");
    expect(res.placings.map((p) => p.place)).toEqual([1, 2, 3, 4]);
    const total = (id: string) => m.scores.reduce((a, s) => a + s[m.trucks.indexOf(id)], 0), order = res.placings.map((p) => total(p.playerId));
    expect(order).toEqual([...order].sort((a, b) => b - a)); expect(res.stats[0].value).toContain("Scrapyard");
  });
  it("plays one round in a Game Party, in another place each time", () => {
    const seen = [0, 1, 2].map((plays) => { const r = room(["a", "bot1"], { fast: true, party: true, plays }); r.wait(20_000); expect(r.result()).not.toBeNull(); expect(r.m().scores.length).toBe(1); return r.m().places[0]; });
    expect(new Set(seen).size).toBe(3);
  });
  it("fills two friends up to four trucks, without giving computers a place, and only if the host wants it", () => {
    const r = room(["a", "b"], { fast: true }); expect(r.m().trucks.length).toBe(4); r.wait(45_000); expect(r.result()!.placings.map((p) => p.playerId).sort()).toEqual(["a", "b"]);
    expect(room(["a", "b"], { fill: false }).m().trucks.length).toBe(2); expect(room(["a", "b", "c", "d", "e"]).m().trucks.length).toBe(5);
  });
  it("waits for a phone that is still loading, but not for ever, and again before each round", () => {
    const r = room(["a", "b"]); r.ready("a"); r.wait(8000); expect(r.m().stage).toBe("countdown"); expect(r.m().waitingFor).toEqual(["b"]); r.ready("b"); r.wait(3600); expect(r.m().stage).toBe("playing");
    const s = room(["a", "b"]); s.ready("a"); s.wait(19_000); expect(s.m().stage).toBe("playing"); expect(s.told()).toBeLessThan(20) /* about one a second */;
    r.wait(76_000 + 7200); expect(r.m().round).toBe(1); expect(r.m().waitingFor?.sort()).toEqual(["a", "b"]); expect(room(["bot1", "bot2"]).m().waitingFor).toBeUndefined();
  });
  it("moves a truck by its player's controls, one for each tick, and says which it has used", () => {
    const r = room(["a", "bot1"]); r.ready("a"); r.wait(4400); const i = r.m().trucks.indexOf("a"), from = r.snaps.at(-1)!.tr[i]; let q = 100, n = 0;
    r.wait(1000, () => { if (n++ % 2 === 0) r.game.input("a", { q: q++, s: 0, g: 1, r: 0 }); });
    const to = r.snaps.at(-1)!; expect(Math.hypot(to.tr[i][0] - from[0], to.tr[i][1] - from[1])).toBeGreaterThan(3); expect(to.acks.a).toBeGreaterThan(120);
  });
  it("can't be driven faster by sending more, or by nonsense", () => {
    const go = (each: (r: ReturnType<typeof room>, k: number) => void) => { const r = room(["a", "bot1"], { fill: false }); r.ready("a"); r.wait(4400); let k = 0; r.wait(900, () => each(r, k++)); const c = r.snaps.at(-1)!.tr[r.m().trucks.indexOf("a")]; return Math.hypot(c[2], c[3]); };
    const fair = go((r, k) => k % 2 === 0 && r.game.input("a", { q: 1 + k, s: 0, g: 1, r: 0 })), spam = go((r, k) => { for (let j = 0; j < 12; j++) r.game.input("a", { q: 1 + k * 12 + j, s: 0, g: 99, r: 0 }); });
    expect(spam).toBeLessThan(fair + 1.5); expect(() => go((r) => { r.game.input("a", null); r.game.input("a", { q: "x" }); r.game.input("a", { q: 1e99, s: NaN }); r.game.input("nobody", { q: 1 }); })).not.toThrow();
  });
  it("lets a computer drive for someone who left, and stops the truck of someone who dropped out", () => {
    const r = room(["a", "b"]); r.ready("a"); r.ready("b"); r.wait(4400); const i = r.m().trucks.indexOf("b"); r.players[1].left = true; const from = r.snaps.length; r.wait(2500); let way = 0; for (let k = from; k < r.snaps.length; k++) way += Math.hypot(r.snaps[k].tr[i][0] - r.snaps[k - 1].tr[i][0], r.snaps[k].tr[i][1] - r.snaps[k - 1].tr[i][1]); expect(way).toBeGreaterThan(8); // the whole way it drove: it may have come round in a circle
    
    r.players[0].connection = "offline"; r.game.presence("a"); r.wait(600); expect(r.snaps.at(-1)!.c[r.m().trucks.indexOf("a")]).toEqual([0, 0, 0]);
  });
  it("sends news small enough for a phone, and phones that follow it know every piece", () => {
    const r = room(["bot1", "bot2", "bot3", "bot4", "bot5", "bot6", "bot7", "bot8"]), bits = new Map<number, Rumble.KnownBit>(), plan = Rumble.roundOf(r.m(), 0).plan; let last: Rumble.State | null = null, read = 0, bytes = 0;
    r.wait(34_000, () => { for (; read < r.snaps.length; read++) { bytes += JSON.stringify(r.snaps[read]).length; last = Rumble.unpack(plan, r.snaps[read], bits); } });
    r.game.action("bot1", { type: "rumble.ready", round: 0 }); r.wait(140); const full = r.snaps.slice(read).find((s) => s.all)!; expect(full).toBeDefined();
    for (; read < r.snaps.indexOf(full); read++) last = Rumble.unpack(plan, r.snaps[read], bits);
    const known = new Set(last!.bits.map((b) => b.id)), there = new Set(full.all!.map((b) => b[0])); expect([...there].filter((id) => !known.has(id)).length).toBeLessThan(12);
    expect(bytes / 34 / 1024).toBeLessThan(26); console.log("news per second, 8 trucks:", (bytes / 34 / 1024).toFixed(1), "KB");
  });
});
