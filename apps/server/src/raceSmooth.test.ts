/**
 * How a race feels on a phone: the real server game and the real phone code,
 * joined by a pretend mobile connection (late, uneven, sometimes stuck), on a
 * pretend clock. Checks what a person would notice: does the car reach its
 * speed, does it glide, does the server pull it back?
 */
import { describe, expect, it } from "vitest";
import { Race, type RaceMatch } from "@toli/shared";
import { RaceStore } from "../../web/src/games/race/raceStore";
import { RaceGame } from "./games/race";
import type { GameContext } from "./types";

type Net = { delay: number; jitter: number; stuckAt?: number; stuckFor?: number };

function race(net: Net, opts: { fps?: number; seconds?: number; serverPause?: number; bots?: number; drive?: (car: Race.Car) => Race.CarInput } = {}) {
  let now = 0, seed = 5, order = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const events: Array<{ at: number; n: number; fn: () => void }> = [];
  const at = (t: number, fn: () => void) => void events.push({ at: t, n: order++, fn });
  // One connection each way, and like the real thing it never delivers out of order.
  const wire = () => {
    let last = 0;
    return (fn: () => void) => {
      const stuck = net.stuckAt && now > net.stuckAt && now < net.stuckAt + net.stuckFor! ? net.stuckAt + net.stuckFor! - now : 0;
      last = Math.max(last, now + net.delay + rnd() * net.jitter + stuck);
      at(last, fn);
    };
  };
  const up = wire(), down = wire();
  const bots = opts.bots ?? 0;
  const players = [{ id: "me", name: "Me", connection: "online", isBot: false }, ...Array.from({ length: bots }, (_, i) => ({ id: `b${i}`, name: `B${i}`, connection: "online", isBot: true, botLevel: "medium" }))];
  const data = { players, settings: { raceLaps: 9, raceTrack: "meadow" }, seen: new Set(), resting: [], match: null as RaceMatch | null };
  const store = new RaceStore("me", Race.TRACKS.meadow);
  let live = false, pulled = 0;
  const bumps: Array<{ a: string; b: string; v: number; late: number }> = [];
  const game = new RaceGame({
    data, fast: false, now: () => now,
    later: (ms: number, fn: () => void) => (at(now + ms, fn), () => {}),
    every: (ms: number, fn: () => void) => {
      let on = true;
      const go = () => {
        if (!on) return;
        fn();
        const pause = opts.serverPause && Math.floor(now / 2000) !== Math.floor((now + ms) / 2000) ? opts.serverPause : 0;
        at(now + ms + pause + rnd() * 4, go);
      };
      at(now + ms, go);
      return () => (on = false);
    },
    dirty: () => { const stage = data.match?.stage; down(() => (live = stage === "racing")); },
    event: () => {},
    broadcast: (_t: string, s: Race.RaceSnapshot) => {
      const sent = now;
      down(() => {
        store.onSnapshot(s, now);
        for (const [a, b, v] of s.bumps ?? []) bumps.push({ a, b, v, late: now - sent + 2 * (1000 / Race.TICK_HZ) }); // touched up to two steps before it was sent
      });
    },
    finish: () => {},
  } as unknown as GameContext);
  game.start();
  up(() => game.action("me", { type: "race.ready" }));
  let input: Race.CarInput = Race.NO_INPUT;
  store.controls = () => (live ? input : null);
  store.onStep = (used, q) => {
    up(() => game.input("me", { ...used, q }));
    if (store.pred) input = opts.drive ? opts.drive(store.pred) : { ...Race.botInput(store.pred, "easy", store.track), d: 0 };
  };
  const cars = (game as unknown as { cars: Map<string, Race.Car> }).cars;
  // What the eye sees: how far each car moved in each frame, against how far its speed says it should.
  const fps = opts.fps ?? 60;
  const jerk: number[] = [], jerkOthers: number[] = [];
  let top = 0, topServer = 0, started = 0, dist = 0;
  const prev = new Map<string, { x: number; z: number }>();
  const frame = () => {
    store.frame(now);
    if (live && !started) started = now;
    for (const { id } of players) {
      const p = store.pose(id);
      if (!p) continue;
      const was = prev.get(id);
      if (was && started && now > started + 1500) {
        const moved = (p.x - was.x) * Math.sin(p.h) + (p.z - was.z) * Math.cos(p.h);
        (id === "me" ? jerk : jerkOthers).push(Math.abs(moved - p.v / fps));
        if (id === "me") {
          dist += moved;
          top = Math.max(top, p.v);
          topServer = Math.max(topServer, cars.get("me")!.v);
          if (p.tow >= Race.PHYS.towTime) pulled++;
        }
      }
      prev.set(id, { x: p.x, z: p.z });
    }
    at(now + 1000 / fps, frame);
  };
  at(0, frame);
  const end = 3800 + (opts.seconds ?? 20) * 1000;
  while (now < end) {
    events.sort((a, b) => a.at - b.at || a.n - b.n);
    const e = events.shift()!;
    now = Math.max(now, e.at);
    e.fn();
  }
  game.dispose();
  const pc = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)] ?? 0;
  return { bumps, pulled, top, topServer, dist, jerk: { p95: pc(jerk, 0.95), max: Math.max(...jerk) }, others: { p95: pc(jerkOthers, 0.95), max: Math.max(0, ...jerkOthers) } };
}

/** The same drive with no network at all: the speed this car should reach. */
function ideal(seconds = 20) {
  const car = Race.gridSlot(0, Race.TRACKS.meadow);
  let top = 0, input: Race.CarInput = Race.NO_INPUT;
  for (let i = 0; i < seconds * Race.TICK_HZ; i++) {
    Race.stepCar(car, input, Race.DT, Race.TRACKS.meadow);
    input = { ...Race.botInput(car, "easy", Race.TRACKS.meadow), d: 0 };
    top = Math.max(top, car.v);
  }
  return top;
}

describe("a race feels smooth", () => {
  it("on a mobile connection your car reaches full speed and the server never pulls it back", () => {
    const r = race({ delay: 60, jitter: 40 });
    console.log("mobile", r);
    expect(r.top).toBeGreaterThan(ideal() * 0.99);
    expect(Math.abs(r.top - r.topServer)).toBeLessThan(0.5);
    expect(r.jerk.max).toBeLessThan(0.06); // of about 0.46 a frame
  });

  it("other cars glide too", () => {
    const r = race({ delay: 60, jitter: 40 }, { bots: 3 });
    console.log("others", r);
    expect(r.others.p95).toBeLessThan(0.15);
  });

  it("the server tells both phones about a bump, and how hard, within a fifth of a second", () => {
    // Drive flat out into the queue at the first corner.
    const r = race({ delay: 60, jitter: 40 }, { bots: 5, seconds: 60, drive: (c) => ({ ...Race.botInput(c, "easy", Race.TRACKS.meadow), t: 1, b: 0 }) });
    const mine = r.bumps.filter((b) => b.a === "me" || b.b === "me");
    console.log("bumps", r.bumps.length, "mine", mine.length, "latest ms", Math.max(...r.bumps.map((b) => b.late)));
    expect(mine.length).toBeGreaterThan(0);
    for (const b of r.bumps) {
      expect(b.v).toBeGreaterThan(2);
      expect(b.v).toBeLessThan(110);
      expect(b.late).toBeLessThan(200);
    }
  });

  it("the slipstream's pull reaches the phone without the car jumping", () => {
    const r = race({ delay: 60, jitter: 40 }, { bots: 4, seconds: 40, drive: (c) => Race.botInput(c, "medium", Race.TRACKS.meadow) });
    console.log("slipstream frames", r.pulled, r.jerk);
    expect(r.pulled).toBeGreaterThan(20);
    expect(r.jerk.p95).toBeLessThan(0.15);
  });

  it("a server that stops for a moment every two seconds doesn't slow the race", () => {
    const calm = race({ delay: 60, jitter: 20 });
    const busy = race({ delay: 60, jitter: 20 }, { serverPause: 220 });
    console.log("busy server", busy);
    expect(busy.dist).toBeGreaterThan(calm.dist * 0.98);
    expect(busy.jerk.p95).toBeLessThan(0.06);
  });

  it("a slow phone (20 pictures a second) drives as far as a fast one", () => {
    const fast = race({ delay: 40, jitter: 20 }), slow = race({ delay: 40, jitter: 20 }, { fps: 20 });
    expect(slow.dist).toBeGreaterThan(fast.dist * 0.97);
  });

  it("after a stuck connection the car is smoothly put right", () => {
    const r = race({ delay: 60, jitter: 20, stuckAt: 12000, stuckFor: 1300 });
    console.log("stuck 1.3 s", r);
    expect(r.top).toBeGreaterThan(ideal() * 0.99);
    expect(r.jerk.p95).toBeLessThan(0.06);
  });

  it("nobody can go faster by sending more controls", () => {
    let now = 0;
    const timers: Array<() => void> = [];
    const data = { players: [{ id: "me", name: "Me", connection: "online" }], settings: { raceLaps: 9, raceTrack: "meadow" }, seen: new Set(), resting: [], match: null as RaceMatch | null };
    const later: Array<{ t: number; fn: () => void }> = [];
    const game = new RaceGame({ data, fast: false, now: () => now, later: (ms: number, fn: () => void) => (later.push({ t: now + ms, fn }), () => {}), every: (_: number, fn: () => void) => (timers.push(fn), () => {}), dirty() {}, event() {}, broadcast() {}, finish() {} } as unknown as GameContext);
    game.start();
    game.action("me", { type: "race.ready" }); // as a phone does once it shows the race
    const steps = () => (game as unknown as { acks: Map<string, number> }).acks.get("me") ?? 0;
    let q = 0;
    for (; now < 13800; now += 1000 / 60) {
      for (const l of later.splice(0)) if (l.t <= now) l.fn(); else later.push(l);
      if (data.match!.stage === "racing") for (let k = 0; k < 4; k++) game.input("me", { t: 1, b: 0, s: 0, q: ++q }); // eight times too many
      for (const t of timers) t();
    }
    const taken = (game as unknown as { drivers: Map<string, { budget: number }> }).drivers.get("me")!;
    expect(taken.budget).toBeLessThanOrEqual(1);
    expect(steps()).toBeGreaterThan(0);
    game.dispose();
  });
});
