/** Sky Rush on the server: a whole race, computers that fill in, waiting for phones, leaving, cheating, and the news it sends. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sky, type MatchResult, type SkyMatch } from "@toli/shared";
import { SkyGame } from "./games/sky";
import type { GameContext } from "./types";

function room(ids: string[], { fast = false, fill = true, plays = 0, armed = false } = {}) {
  let now = 1000;
  const ticks = new Set<() => void>(), later: Array<{ at: number; fn: () => void }> = [], snaps: Sky.Snap[] = [];
  let told = 0, result: Omit<MatchResult, "matchNo"> | null = null;
  const players = ids.map((id, i) => ({ id, name: id, connection: "online", isBot: id.startsWith("bot"), botLevel: "medium", left: false, joinedAt: i }));
  const data = { players, settings: { skyFill: fill, skyMode: armed ? "armed" : "speed", botLevel: "medium" }, seen: new Set(), resting: [], plays: { sky: plays }, party: null, match: null as SkyMatch | null };
  const game = new SkyGame({ data, fast, now: () => now, later: (ms: number, fn: () => void) => (later.push({ at: now + ms, fn }), () => {}), every: (_: number, fn: () => void) => (ticks.add(fn), () => void ticks.delete(fn)), dirty: () => void told++, event() {}, broadcast: (_: string, s: Sky.Snap) => void snaps.push(JSON.parse(JSON.stringify(s))), finish: (r: typeof result) => void (result = r) } as unknown as GameContext);
  game.start();
  const wait = (ms: number, each?: () => void) => { for (const end = now + ms; now < end && !result; now += 1000 / 60) { for (const t of [...ticks]) t(); for (const l of later.filter((l) => l.at <= now)) { later.splice(later.indexOf(l), 1); l.fn(); } each?.(); } };
  return { data, game, players, wait, snaps, m: () => data.match!, told: () => told, result: () => result, ready: (id: string) => game.action(id, { type: "sky.ready" }), at: (id: string) => snaps.at(-1)!.f[data.match!.planes.indexOf(id)] };
}
beforeEach(() => { let q = 77; vi.spyOn(Math, "random").mockImplementation(() => (q = (q * 48271) % 2147483647) / 2147483647); });
afterEach(() => vi.restoreAllMocks());

describe("Sky Rush on the server", () => {
  it("flies a whole race and places everyone by the time they come home", () => {
    const r = room(["bot1", "bot2", "bot3", "bot4"]); r.wait(300_000); const res = r.result()!;
    expect(res.placings.map((p) => p.place)).toEqual([1, 2, 3, 4]); expect(res.placings.every((p) => /^\d:\d\d\.\d$/.test(p.detail!))).toBe(true);
    const t = res.placings.map((p) => { const [m, s] = p.detail!.split(":"); return +m * 60 + +s; }); expect(t).toEqual([...t].sort((a, b) => a - b)); expect(t[0]).toBeGreaterThan(140); expect(t[3]).toBeLessThan(230);
  });
  it("fills two friends up to four planes without giving computers a place, and only if the host wants it", () => {
    const r = room(["a", "b"], { fast: true }); expect(r.m().planes.length).toBe(4); r.wait(20_000); expect(r.result()!.placings.map((p) => p.playerId).sort()).toEqual(["a", "b"]);
    expect(room(["a", "b"], { fill: false }).m().planes.length).toBe(2); expect(room(["a", "b", "c", "d", "e"]).m().planes.length).toBe(5);
  });
  it("is a pure race or an armed one, and gets harder when the room plays again", () => {
    expect(room(["a", "b"]).m()).toMatchObject({ armed: false, level: 0 }); expect(room(["a", "b"], { armed: true, plays: 1 }).m()).toMatchObject({ armed: true, level: 1 }); expect(room(["a", "b"], { plays: 9 }).m().level).toBe(2);
  });
  it("waits for a phone that is still loading, but not for ever", () => {
    const r = room(["a", "b"]); r.ready("a"); r.wait(9000); expect(r.m().stage).toBe("countdown"); expect(r.m().waitingFor).toEqual(["b"]); r.ready("b"); r.wait(4800); expect(r.m().stage).toBe("playing");
    const s = room(["a", "b"]); s.ready("a"); s.wait(25_000); expect(s.m().stage).toBe("playing"); expect(s.told()).toBeLessThan(30); expect(room(["bot1", "bot2"]).m().waitingFor).toBeUndefined();
  });
  it("turns a plane the way its player steers, one control for each tick, and says which it has used", () => {
    const go = (x: number) => { const r = room(["a", "bot1"]); r.ready("a"); r.wait(5400); const h = r.at("a")[3]; let q = 100, n = 0; r.wait(900, () => { if (n++ % 2 === 0) r.game.input("a", { q: q++, c: [x, 0, 0] }); }); expect(r.snaps.at(-1)!.acks.a).toBeGreaterThan(118); return r.at("a")[3] - h; };
    expect(go(1)).toBeLessThan(-0.3); expect(go(-1)).toBeGreaterThan(0.3);
  });
  it("can't be made faster by sending more, or upset by nonsense", () => {
    const fly = (each: (r: ReturnType<typeof room>, k: number) => void) => { const r = room(["a", "bot1"], { fill: false }); r.ready("a"); r.wait(5400); let k = 0; r.wait(1500, () => each(r, k++)); return r.at("a")[14]; };
    const fair = fly((r, k) => k % 2 === 0 && r.game.input("a", { q: 1 + k, c: [0, 0.1, 0] })), spam = fly((r, k) => { for (let j = 0; j < 12; j++) r.game.input("a", { q: 1 + k * 12 + j, c: [0, 0.1, 0] }); }); expect(spam).toBeLessThan(fair + 6);
    expect(() => fly((r) => { r.game.input("a", null); r.game.input("a", { q: "x" }); r.game.input("a", { q: 1e99, c: [NaN] }); r.game.input("a", { q: 5, c: "zzz" }); r.game.input("a", { q: 6, c: [99, -99, 1e9] }); r.game.input("nobody", { q: 1 }); })).not.toThrow();
  });
  it("lets a computer fly on for someone who left or lost the connection", () => {
    const r = room(["a", "b"]); r.ready("a"); r.ready("b"); r.wait(5400); r.players[1].left = true; r.players[0].connection = "offline"; r.game.presence("a"); r.wait(60_000); expect(r.at("a")[14]).toBeGreaterThan(3000); expect(r.at("b")[14]).toBeGreaterThan(3000);
  });
  it("sends news small enough for a phone, and a phone that knows only the news has the same race", () => {
    const r = room(["bot1", "bot2", "bot3", "bot4", "bot5", "bot6", "bot7", "bot8"], { armed: true }); r.wait(65_000); const bytes = r.snaps.reduce((a, s) => a + JSON.stringify(s).length, 0) / 65 / 1024;
    const m = r.m(), s = Sky.unpackState(Sky.newRace(Sky.makeCourse(0, m.seed, m.level), 8, true), r.snaps.at(-1)!), f = r.snaps.at(-1)!.f; s.flyers.forEach((p, i) => { expect(p.x).toBe(f[i][0]); expect(p.d).toBe(f[i][14]); expect(typeof p.boosting).toBe("boolean"); }); expect(Sky.packState(s)).toEqual({ ...Sky.packState(s), f: f, o: r.snaps.at(-1)!.o });
    console.log("news per second, 8 planes armed:", bytes.toFixed(1), "KB"); expect(bytes).toBeLessThan(26);
  });
  it("is light enough for a small server", () => {
    const r = room(["bot1", "bot2", "bot3", "bot4", "bot5", "bot6", "bot7", "bot8"], { armed: true }), t = performance.now(); r.wait(65_000); const share = (performance.now() - t) / 65_000; console.log("share of one processor, 8 planes armed:", (share * 100).toFixed(2), "%"); expect(share).toBeLessThan(0.08);
  });
});
