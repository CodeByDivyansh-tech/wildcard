import { describe, expect, it } from "vitest";
import { BOT_PACE, TRACK, botInput, gridSlot, sanitizeInput, standings, stepCar, type Car } from "./race";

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

  it("cleans up hostile input", () => {
    expect(sanitizeInput({ t: 1, b: 0, s: 99 })).toEqual({ t: 1, b: 0, s: 1 });
    expect(sanitizeInput({ s: NaN })).toEqual({ t: 0, b: 0, s: 0 });
    expect(sanitizeInput("nonsense")).toEqual({ t: 0, b: 0, s: 0 });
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

  it("a computer driver completes laps at every difficulty, and harder is faster", () => {
    const times: Record<string, number> = {};
    for (const level of ["easy", "medium", "hard"] as const) {
      const car = gridSlot(0);
      let t = 0;
      while (car.lap < 2 && t < 240) {
        stepCar(car, botInput(car, level), DT, TRACK, 40 * BOT_PACE[level]);
        t += DT;
      }
      expect(car.lap).toBe(2);
      times[level] = t;
    }
    console.log("two-lap times (s):", Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.toFixed(1)])));
    expect(times.hard).toBeLessThan(times.medium);
    expect(times.medium).toBeLessThan(times.easy);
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
