import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rumble as R } from "@toli/shared";
import { RumbleStore } from "./store";
import { paintsFor } from "./paints";

/** A server and a phone with a line between them that delays every message, unevenly. */
function drive(delay: number, jitter: number, place: number, seconds: number, rivals = 3) {
  const m = { seed: 11, level: 1, trucks: ["me", ...Array.from({ length: rivals }, (_, i) => `b${i}`)], places: [place], seconds: 75 }, server = R.roundOf(m, 0), minds = m.trucks.map((_, i) => R.newMind(0.6, i + 3)), store = Object.assign(new RumbleStore(0), { id: "me" });
  store.begin(R.roundOf(m, 0));
  let clock = 0; vi.spyOn(performance, "now").mockImplementation(() => clock);
  const line: Array<{ at: number; f: () => void }> = [], post = (f: () => void, busy: { at: number }) => { busy.at = Math.max(busy.at, clock + delay / 2 + Math.random() * jitter); line.push({ at: busy.at, f }); }, up = { at: 0 }, down = { at: 0 };
  const queue: Array<{ q: number; c: R.Controls }> = []; let held: R.Controls = { steer: 0, go: 0, ram: false }, ack = -1, used: R.Controls[] = m.trucks.map(() => held), news: R.Event[] = [], tick = 0;
  const own = R.newMind(0.8, 99); store.controls = () => (store.s!.over ? null : R.drive(store.s!, 0, own)); store.onStep = (c, q) => post(() => queue.push({ q, c }), up);
  const jumps: number[] = []; let told = 0, before = { x: store.s!.trucks[0].x, z: store.s!.trucks[0].z }, fell = false; store.onEvent = () => told++;
  for (let f = 0; f < seconds * 60; f++) {
    clock += 1000 / 60;
    for (const x of line.filter((x) => x.at <= clock)) x.f(); line.splice(0, line.length, ...line.filter((x) => x.at > clock));
    if (f % 2 === 0) {
      tick++; while (queue.length > 5) ack = queue.shift()!.q; const n = queue.shift(); if (n) { held = n.c; ack = n.q; }
      for (let k = 0; k < 2; k++) { used = m.trucks.map((_, i) => (i ? R.drive(server, i, minds[i]) : held)); const ev = R.step(server, used); news.push(...ev); }
      if (tick % 2 === 0) { const snap: R.Snap = JSON.parse(JSON.stringify({ round: 0, n: tick, t: server.t, tr: server.trucks.map(R.packTruck), all: server.bits.map(R.packBit), marks: server.marks.map((k) => [k.x, k.z, k.at]), s: [server.leader, server.rng, server.next, server.drops, server.took], acks: ack >= 0 ? { me: ack } : {}, c: used.map((c) => [c.steer, c.go, c.ram ? 1 : 0]), ev: news.splice(0) })); post(() => store.onSnap(snap, 0), down); }
    }
    store.frame(clock, true);
    const a = store.at()[0], top = 37 / 60;
    if (f > 60) { const d = Math.hypot(a.x - before.x, a.z - before.z) - top; if (d > 0 && !fell) jumps.push(d); } before = a; fell = store.s!.trucks[0].down > 0; // the crane puts a fallen truck back somewhere else
  }
  return { store, server, worst: Math.max(0, ...jumps), told };
}
beforeEach(() => { let q = 5; vi.spyOn(Math, "random").mockImplementation(() => (q = (q * 48271) % 2147483647) / 2147483647); });
afterEach(() => vi.restoreAllMocks());

describe("Rust Rumble on a phone", () => {
  for (const place of [0, 1, 2]) it(`never jumps more than a metre with 150 ms of delay (${R.PLACES[place].name})`, () => {
    const { worst, told, store, server } = drive(150, 40, place, 40); expect(worst).toBeLessThan(1); expect(told).toBeGreaterThan(20);
    // Together, give or take the way the news still has to go.
    const a = store.s!.trucks[0], b = server.trucks[0]; expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(9);
  });
  it("agrees with the server once everything has arrived", () => { const { store, server } = drive(10, 0, 1, 20); expect(Math.abs(store.s!.trucks[0].scrap - server.trucks[0].scrap)).toBeLessThanOrEqual(3); expect(store.delay).toBeLessThan(140); });
  it("waits for the first full news, and ignores news of another round", () => {
    const m = { seed: 4, level: 1, trucks: ["me", "b"], places: [0], seconds: 75 }, s = new RumbleStore(0), a = R.roundOf(m, 0); s.begin(a);
    const n = { round: 1, n: 5, t: 3, tr: a.trucks.map(R.packTruck), all: [], marks: [], s: [-1, 1, 1, 0, 0], acks: {}, c: [[0, 0, 0], [0, 0, 0]] } as R.Snap; s.onSnap(n, 0); expect(s.s!.t).toBe(0); s.onSnap({ ...n, round: 0, all: undefined }, 0); expect(s.s!.t).toBe(0); s.onSnap({ ...n, round: 0, n: 6 }, 0); expect(s.s!.t).toBe(3);
  });
  it("gives every truck its own paint", () => { expect(new Set(paintsFor([1, 1, 1, 2, 2, 8, 8, 8])).size).toBe(8); expect(paintsFor([3, 5])).toEqual([2, 4]); });
});
