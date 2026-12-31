import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Sky as R } from "@toli/shared";
import { SkyStore } from "./store";

beforeAll(() => { const raw = gunzipSync(readFileSync("../server/data/sky-land.bin.gz")), n = Math.sqrt(raw.length / 2), h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = raw.readUInt16LE(i * 2) / 100 - 60; R.setLand(n, h, R.makeRiver(0)); });
/** A server and a phone with a line between them that delays every message, unevenly. */
function fly(delay: number, jitter: number, seconds: number, armed: boolean) {
  const make = () => R.newRace(R.makeCourse(0, 11, 0), 4, armed), server = make(), minds = server.flyers.map((_, i) => R.newMind(0.6, i + 3)), store = new SkyStore(make(), 0, "me"), own = R.newMind(0.7, 99);
  let clock = 0; vi.spyOn(performance, "now").mockImplementation(() => clock);
  const line: Array<{ at: number; f: () => void }> = [], post = (f: () => void, busy: { at: number }) => { busy.at = Math.max(busy.at, clock + delay / 2 + Math.random() * jitter); line.push({ at: busy.at, f }); }, up = { at: 0 }, down = { at: 0 }, queue: Array<{ q: number; c: R.Controls }> = [];
  let held = R.readControls([]), ack = -1, used = server.flyers.map(() => held), news: R.Event[] = [], tick = 0, worst = 0, was = store.at()[0], fell = true, kinds = new Set<string>();
  store.controls = () => { const c = R.fly(store.s, 0, own); return R.readControls(R.packControls(c)); }; store.onStep = (c, q) => post(() => queue.push({ q, c }), up); store.onEvent = (e) => kinds.add(e.k); const gaps: number[] = [];
  for (let f = 0; f < seconds * 60; f++) {
    clock += 1000 / 60; for (const x of line.filter((x) => x.at <= clock)) x.f(); line.splice(0, line.length, ...line.filter((x) => x.at > clock));
    if (f % 2 === 0) { tick++; while (queue.length > 5) ack = queue.shift()!.q; const n = queue.shift(); if (n) { held = n.c; ack = n.q; } for (let k = 0; k < 2; k++) { used = server.flyers.map((_, i) => (i ? R.fly(server, i, minds[i]) : held)); news.push(...R.step(server, used)); } if (tick % 3 === 0) { const snap: R.Snap = JSON.parse(JSON.stringify({ n: tick, ...R.packState(server), acks: ack >= 0 ? { me: ack } : {}, c: used.map(R.packControls), ev: news.splice(0) })); post(() => store.onSnap(snap), down); } }
    store.frame(clock, true); const a = store.at()[0], top = 110 / 60, now = store.s.flyers[0].down > 0 || store.s.flyers[0].safe > 1.5; if (f > 60 && !now && !fell) worst = Math.max(worst, Math.hypot(a.x - was.x, a.y - was.y, a.z - was.z) - top); was = a; fell = now; if (f > 120 && !now && server.flyers[0].down <= 0) { const b = server.flyers[0]; gaps.push(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)); }
  }
  gaps.sort((a, b) => a - b); return { worst, kinds, store, server, gap: gaps[gaps.length >> 1] };
}
beforeEach(() => { let q = 5; vi.spyOn(Math, "random").mockImplementation(() => (q = (q * 48271) % 2147483647) / 2147483647); });
afterEach(() => vi.restoreAllMocks());

describe("Sky Rush on a phone", () => {
  for (const armed of [false, true]) it(`flies smoothly with 150 ms of delay (${armed ? "armed" : "speed"})`, () => { const { worst, gap, kinds } = fly(150, 40, 60, armed); console.log(armed ? "armed" : "speed", "largest jump", worst.toFixed(2), "m, usual distance to the server's plane", gap.toFixed(1), "m"); expect(worst).toBeLessThan(2.5); expect(gap).toBeLessThan(20); expect(kinds.has("gate")).toBe(true); });
  it("agrees with the server once everything has arrived", () => { const { store, server, gap } = fly(10, 0, 40, false); expect(gap).toBeLessThan(6); expect(Math.abs(store.s.flyers[0].gate - server.flyers[0].gate)).toBeLessThanOrEqual(1); expect(store.delay).toBeLessThan(180); });
  it("ignores old news", () => { const s = R.newRace(R.makeCourse(0, 4, 0), 2), st = new SkyStore(s, 0, "me"), n = { n: 5, ...R.packState(s), t: 3, acks: {}, c: [[0, 0, 0], [0, 0, 0]] } as R.Snap; st.onSnap(n); expect(st.s.t).toBe(3); st.onSnap({ ...n, n: 4, t: 9 }); expect(st.s.t).toBe(3); });
});
