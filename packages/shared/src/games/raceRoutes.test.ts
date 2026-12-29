import { describe, expect, it } from "vitest";
import { CAR_MODELS } from "../protocol";
import * as Race from "./race";

const drive = (id: Race.TrackId, model: (typeof CAR_MODELS)[number] = "sprinter", level: "easy" | "medium" | "hard" = "hard", laps = 1) => {
  const track = Race.TRACKS[id], spec = Race.SPECS[model], car = Race.gridSlot(0, track);
  let steps = 0, hits = 0, off = 0;
  while (car.lap < laps && steps < 30 * 300) {
    const before = car.v;
    Race.stepCar(car, Race.botInput(car, level, track, 0, 0, spec), Race.DT, track, 40 * Race.BOT_PACE[level], spec);
    if (before - car.v > 6) hits += 1;
    if (car.off) off += 1;
    steps += 1;
  }
  return { seconds: steps / 30, hits, off: off / 30, laps: car.lap };
};

describe("Kerb Rush long routes", () => {
  it("there are six, each at least two and a half times as long as a short circuit, under names of their own", () => {
    expect(Race.LONG_PLACES).toHaveLength(6);
    expect(new Set(Race.PLACE_IDS.map((p) => Race.TRACK_NAMES[p])).size).toBe(Race.PLACE_IDS.length);
    const shortest = Math.min(...Race.LONG_PLACES.map((p) => Race.TRACKS[p].length)), average = Race.SHORT_PLACES.reduce((a, p) => a + Race.TRACKS[p].length, 0) / Race.SHORT_PLACES.length;
    expect(shortest).toBeGreaterThan(average * 2.5);
  });

  it("each is closed and even, with checkpoints in order, and climbs no steeper than one in ten", () => {
    for (const p of Race.LONG_PLACES) {
      const t = Race.TRACKS[p], N = t.pts.length;
      for (const list of [t.half, t.wall, t.y, t.climb, t.surface]) expect(list).toHaveLength(N);
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, step = Math.hypot(t.pts[j].x - t.pts[i].x, t.pts[j].z - t.pts[i].z);
        expect(step, `${p} at ${i}`).toBeGreaterThan(1.2); // the last gap closes the loop and may be short
        expect(step, `${p} at ${i}`).toBeLessThan(3.5);
        expect(Math.abs(t.climb[i]), `${p} at ${i}`).toBeLessThan(0.1);
        expect(t.wall[i]).toBeGreaterThan(t.half[i]);
      }
      expect(t.checkpoints.length).toBeGreaterThanOrEqual(6);
    }
  });

  it("two stretches of one route never run into each other", () => {
    for (const p of Race.LONG_PLACES) {
      const t = Race.TRACKS[p], N = t.pts.length, step = t.length / N;
      for (let i = 0; i < N; i += 3) for (let j = i + 3; j < N; j += 3) {
        const along = Math.min(j - i, N - j + i) * step, apart = Math.hypot(t.pts[i].x - t.pts[j].x, t.pts[i].z - t.pts[j].z);
        if (along > 90) expect(apart, `${p}: ${i} and ${j}`).toBeGreaterThan(t.wall[i] + t.wall[j]);
      }
    }
  });

  it("nothing stands where it can't be passed: a car's width and more is free beside every obstacle", () => {
    for (const p of Race.LONG_PLACES) {
      const t = Race.TRACKS[p];
      expect(t.hazards.length, p).toBeGreaterThan(0);
      for (const h of t.hazards) {
        const free = Math.max(t.half[h.idx] - h.side, t.half[h.idx] + h.side) - h.r;
        expect(free, `${p}: ${h.kind} at ${h.idx}`).toBeGreaterThan(4.5);
        // And never right after the start, or on a pad that throws you at it.
        const after = (h.idx - t.start + t.pts.length) % t.pts.length;
        if (h.kind !== "island") expect(Math.min(after, t.pts.length - after) * (t.length / t.pts.length), `${p}: ${h.kind}`).toBeGreaterThan(60);
      }
    }
  });

  it("every one can be driven to the flag, both ways round, without leaving the road or running into things all the time", () => {
    for (const p of Race.LONG_PLACES) for (const id of [p, `${p}-r`] as Race.TrackId[]) {
      const run = drive(id);
      expect(run.laps, id).toBe(1);
      expect(run.seconds, id).toBeGreaterThan(65);
      expect(run.seconds, id).toBeLessThan(120);
      expect(run.off, `${id}: seconds off the road`).toBeLessThan(1.5);
      expect(run.hits, `${id}: hard hits`).toBeLessThan(4);
    }
  });

  it("on a hill a car left standing stays put, and gas always gets it going, even when it was rolling back", () => {
    const t = Race.TRACKS.pass, steepest = t.climb.indexOf(Math.max(...t.climb)), p = t.pts[steepest], d = t.tan[steepest];
    const at = (v: number) => ({ ...Race.gridSlot(0, t), x: p.x, z: p.z, h: Math.atan2(d.x, d.z), idx: steepest, v });
    const parked = at(0), rolling = at(-3), away = at(0);
    for (let i = 0; i < 60; i++) Race.stepCar(parked, Race.NO_INPUT, Race.DT, t);
    expect(Math.abs(parked.v)).toBeLessThan(0.05);
    Race.stepCar(away, Race.NO_INPUT, Race.DT, t);
    for (let i = 0; i < 45; i++) for (const c of [rolling, away]) Race.stepCar(c, { t: 1, b: 0, s: 0, d: 0 }, Race.DT, t);
    expect(rolling.v).toBeGreaterThan(8);
    expect(away.v).toBeGreaterThan(8);
  });

  it("a car driven into the rail slides along it and never sticks to one spot", () => {
    for (const id of ["pass", "canyon", "meadow"] as const) {
      const t = Race.TRACKS[id], car = Race.gridSlot(0, t);
      car.h -= 0.5; // straight at the rail, gas down, no steering
      for (let i = 0; i < 90; i++) Race.stepCar(car, { t: 1, b: 0, s: 0, d: 0 }, Race.DT, t);
      const from = { x: car.x, z: car.z };
      for (let i = 0; i < 90; i++) Race.stepCar(car, { t: 1, b: 0, s: 0, d: 0 }, Race.DT, t);
      expect(Math.hypot(car.x - from.x, car.z - from.z), id).toBeGreaterThan(t.long ? 8 : 1);
    }
  });

  it("a race takes about as long everywhere: long routes run fewer laps", () => {
    expect([1, 2, 3].map((n) => Race.lapsOn("coast", n))).toEqual([1, 1, 2]);
    expect([1, 2, 3].map((n) => Race.lapsOn("meadow", n))).toEqual([1, 2, 3]);
  });

  it("loose and wet ground holds less than dry road, and rally cars mind it less", () => {
    const t = Race.TRACKS.canyon, at = t.surface.indexOf("sand");
    expect(at).toBeGreaterThan(0);
    expect(Race.SURFACES.sand.grip).toBeLessThan(Race.SURFACES.wet.grip);
    expect(Race.SURFACES.wet.grip).toBeLessThan(Race.SURFACES.tar.grip);
    expect(Race.SPECS.gravel.hold).toBeGreaterThan(Race.SPECS.blade.hold);
  });
});

describe("Kerb Rush cars", () => {
  const reach = (model: (typeof CAR_MODELS)[number], seconds: number) => {
    const t = Race.TRACKS.meadow, car = Race.gridSlot(0, t);
    for (let i = 0; i < seconds * 30; i++) Race.stepCar(car, { t: 1, b: 0, s: 0, d: 0 }, Race.DT, t, undefined, Race.SPECS[model]);
    return car.v;
  };

  it("there are eight, no two alike, and the sprinter is the measure of the rest", () => {
    expect(CAR_MODELS).toHaveLength(8);
    expect(new Set(CAR_MODELS.map((m) => JSON.stringify(Race.SPECS[m]))).size).toBe(8);
    expect(Race.SPECS.sprinter).toEqual(Race.STOCK);
  });

  it("the numbers are felt on the road: the hammer jumps away from the blade", () => {
    expect(reach("hammer", 0.8)).toBeGreaterThan(reach("blade", 0.8) * 1.1);
  });

  it("no car wins by itself: over every place, both ways, each is within one percent of the sprinter", () => {
    const total = (m: (typeof CAR_MODELS)[number]) => Race.TRACK_IDS.reduce((sum, id) => sum + drive(id, m, "hard").seconds / drive(id, "sprinter", "hard").seconds, 0) / Race.TRACK_IDS.length;
    for (const m of CAR_MODELS) expect(Math.abs(total(m) - 1), m).toBeLessThan(0.01);
  }, 60_000);
});
