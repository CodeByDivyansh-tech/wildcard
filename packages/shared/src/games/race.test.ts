import { describe, expect, it } from "vitest";
import { BOT_PACE, PHYS, TRACK, TRACKS, TRACK_IDS, botInput, gridSlot, sanitizeInput, standings, stepCar, type Car } from "./race";

const DT = 1 / 30;

describe("Kerb Rush track and physics", () => {
  it("builds a closed track with evenly spaced samples and ordered checkpoints", () => {
    const N = TRACK.pts.length;
    expect(N).toBeGreaterThan(200);
    for (let i = 0; i < N; i++) {
      const a = TRACK.pts[i], b = TRACK.pts[(i + 1) % N];
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(3.2);
    }
    expect(TRACK.checkpoints).toHaveLength(5);
  });

  it("has three circuits that never cross or touch themselves, each with three boost pads on the straights", () => {
    expect(TRACK_IDS).toHaveLength(3);
    for (const id of TRACK_IDS) {
      const { pts, pads, checkpoints } = TRACKS[id];
      const N = pts.length;
      expect(checkpoints).toHaveLength(5);
      expect(pads).toHaveLength(3);
      for (let i = 0; i < N; i++)
        for (let j = i + 45; j < N && N - (j - i) >= 45; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z), `${id} ${i} ${j}`).toBeGreaterThan(38); // two roads and both verges
    }
  });

  it("a drift charges in a corner and pays out as a boost; a short one gives nothing", () => {
    const car = { ...gridSlot(0), v: 36 };
    const flat = { ...TRACK, halfWidth: 900 }; // open ground, so only the drift matters
    for (let i = 0; i < 12; i++) stepCar(car, { t: 1, b: 0, s: 1, d: 1 }, DT, flat);
    expect(Math.abs(car.charge)).toBeGreaterThan(PHYS.chargeMin);
    stepCar(car, { t: 1, b: 0, s: 0, d: 0 }, DT, flat);
    expect(car.charge).toBe(0);
    expect(car.boost).toBeGreaterThan(0.4);
    for (let i = 0; i < 12; i++) stepCar(car, { t: 1, b: 0, s: 0, d: 0 }, DT, flat);
    const plain = { ...gridSlot(0), v: 36 };
    for (let i = 0; i < 25; i++) stepCar(plain, { t: 1, b: 0, s: 0, d: 0 }, DT, flat);
    expect(car.v).toBeGreaterThan(plain.v + 3);
    const short = { ...gridSlot(0), v: 36 };
    for (let i = 0; i < 3; i++) stepCar(short, { t: 1, b: 0, s: 1, d: 1 }, DT, flat);
    stepCar(short, { t: 1, b: 0, s: 0, d: 0 }, DT, flat);
    expect(short.boost).toBe(0);
  });

  it("steering right goes to the driver's right, and left to the left, at any heading", () => {
    const flat = { ...TRACK, halfWidth: 9000, pads: [] };
    for (const h of [0, 1, 2, 3, -1, -2])
      for (const [s, d] of [[1, 0], [-1, 0], [1, 1], [-1, 1]] as const) {
        const car = { ...gridSlot(0), h, v: 25 };
        const [x, z] = [car.x, car.z];
        for (let i = 0; i < 15; i++) stepCar(car, { t: 1, b: 0, s, d }, DT, flat);
        // Up is +y, so the driver's right is forward x up = (-cos h, sin h) on the ground.
        const toRight = (car.x - x) * -Math.cos(h) + (car.z - z) * Math.sin(h);
        expect(Math.sign(toRight), `heading ${h}, steer ${s}, drift ${d}`).toBe(s);
        expect(Math.abs(toRight)).toBeGreaterThan(1);
      }
  });

  it("weaving down a straight to farm boosts is no faster than just driving", () => {
    const flat = { ...TRACK, halfWidth: 9000, pads: [] };
    const run = (weave: boolean) => {
      const car = { ...gridSlot(0), v: 28 };
      const [x, z, h] = [car.x, car.z, car.h];
      for (let i = 0; i < 900; i++) {
        const phase = i % 40;
        stepCar(car, weave ? { t: 1, b: 0, s: phase < 20 ? 1 : -1, d: phase % 20 < 11 ? 1 : 0 } : { t: 1, b: 0, s: 0, d: 0 }, DT, flat);
      }
      return (car.x - x) * Math.sin(h) + (car.z - z) * Math.cos(h); // progress along the straight
    };
    expect(run(true)).toBeLessThan(run(false));
  });

  it("cleans up hostile input", () => {
    expect(sanitizeInput({ t: 1, b: 0, s: 99 })).toEqual({ t: 1, b: 0, s: 1, d: 0 });
    expect(sanitizeInput({ s: NaN })).toEqual({ t: 0, b: 0, s: 0, d: 0 });
    expect(sanitizeInput("nonsense")).toEqual({ t: 0, b: 0, s: 0, d: 0 });
  });

  it("is deterministic: same inputs, same car (server and client agree)", () => {
    const a = gridSlot(0), b = gridSlot(0);
    for (let i = 0; i < 300; i++) {
      const inp = { t: 1 as const, b: 0 as const, s: Math.sin(i / 20) };
      stepCar(a, inp, DT);
      stepCar(b, inp, DT);
    }
    expect(a).toEqual(b);
  });

  it("a computer driver completes laps on every circuit at every difficulty, and harder is faster", () => {
    for (const id of TRACK_IDS) {
      const track = TRACKS[id];
      const times: Record<string, number> = {};
      for (const level of ["easy", "medium", "hard"] as const) {
        const car = gridSlot(0, track);
        let t = 0;
        while (car.lap < 2 && t < 240) {
          stepCar(car, botInput(car, level, track), DT, track, 40 * BOT_PACE[level]);
          t += DT;
        }
        expect(car.lap).toBe(2);
        times[level] = t;
      }
      console.log(id, "two-lap times (s):", Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.toFixed(1)])));
      expect(times.hard).toBeLessThan(times.medium);
      expect(times.medium).toBeLessThan(times.easy);
    }
  });

  it("cutting the course doesn't count: driving backwards over the line is not a lap", () => {
    const car = gridSlot(0);
    car.h += Math.PI; // face the wrong way
    for (let i = 0; i < 30 * 30; i++) stepCar(car, { t: 1, b: 0, s: 0 }, DT);
    expect(car.lap).toBe(0);
  });

  it("ranks finished cars first, then by lap, checkpoint and distance", () => {
    const cars = new Map<string, Car>([
      ["a", { ...gridSlot(0), lap: 1, next: 2 }],
      ["b", { ...gridSlot(1), lap: 1, next: 3 }],
      ["c", { ...gridSlot(2), lap: 0, next: 5 }],
      ["d", { ...gridSlot(3), lap: 2, next: 1 }],
    ]);
    expect(standings(cars, ["d"])).toEqual(["d", "b", "a", "c"]);
  });
});
