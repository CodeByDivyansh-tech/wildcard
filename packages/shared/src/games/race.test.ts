import { describe, expect, it } from "vitest";
import { BOT_PACE, PHYS, PLACE_IDS, TRACK, TRACKS, TRACK_IDS, botInput, gridSlot, isLong, isReversed, passingLine, placeOf, sanitizeInput, snap, standings, stepCar, unsnap, updateTows, type Car } from "./race";

const DT = 1 / 30;
/** Open ground: a road this wide everywhere, metres each side. */
const wide = (m: number) => ({ halfWidth: m, half: TRACK.half.map(() => m), wall: TRACK.wall.map(() => m + 11) });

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

  it("has three short circuits, each in both directions, that never cross or touch themselves, each with three boost pads on the straights", () => {
    const short = TRACK_IDS.filter((id) => !isLong(id));
    expect(short).toHaveLength(6);
    expect(new Set(short.map(placeOf)).size).toBe(3);
    for (const id of short) {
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
    const flat = { ...TRACK, ...wide(900) }; // open ground, so only the drift matters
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
    const flat = { ...TRACK, ...wide(9000), pads: [] };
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
    const flat = { ...TRACK, ...wide(9000), pads: [] };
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
        const car = gridSlot(0, track), laps = isLong(id) ? 1 : 2;
        let t = 0;
        while (car.lap < laps && t < 240) {
          stepCar(car, botInput(car, level, track), DT, track, 40 * BOT_PACE[level]);
          t += DT;
        }
        expect(car.lap).toBe(laps);
        times[level] = t;
      }
      console.log(id, "times (s):", Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v.toFixed(1)])));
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

  it("reversed circuits are the same road driven the other way", () => {
    for (const p of PLACE_IDS) {
      const a = TRACKS[p], b = TRACKS[`${p}-r`];
      expect(isReversed(`${p}-r`)).toBe(true);
      expect(Math.abs(a.length - b.length)).toBeLessThan(6);
      const s = b.pts[b.start], t = b.tan[b.start];
      const near = a.pts.reduce((k, q, i) => (Math.hypot(q.x - s.x, q.z - s.z) < Math.hypot(a.pts[k].x - s.x, a.pts[k].z - s.z) ? i : k), 0);
      expect(Math.hypot(a.pts[near].x - s.x, a.pts[near].z - s.z)).toBeLessThan(2);
      expect(a.tan[near].x * t.x + a.tan[near].z * t.z).toBeLessThan(-0.95);
    }
  });

  it("a slipstream pulls after a second close behind, not from the side, and stops soon after", () => {
    const flat = { ...TRACK, ...wide(9000), pads: [] };
    const drive = (gap: number, side: number, seconds: number) => {
      const front: Car = { ...gridSlot(0), h: 0, x: 0, z: gap, v: 36 }, back: Car = { ...gridSlot(0), h: 0, x: side, z: 0, v: 36 };
      for (let i = 0; i < seconds * 30; i++) {
        updateTows([front, back], DT);
        front.z += 36 * DT;
        back.z += 36 * DT;
      }
      return { front, back };
    };
    expect(drive(8, 0, 0.9).back.tow).toBeLessThan(PHYS.towTime);
    const { front, back } = drive(8, 0, 1.2);
    expect(back.tow).toBeGreaterThanOrEqual(PHYS.towTime);
    expect(front.tow).toBe(0);
    expect(drive(8, 4, 2).back.tow).toBe(0);
    expect(drive(30, 0, 2).back.tow).toBe(0);
    const alone = { ...back, tow: 0 }, pulled = { ...back };
    for (let i = 0; i < 30; i++) for (const c of [alone, pulled]) stepCar(c, { t: 1, b: 0, s: 0 }, DT, flat);
    expect(pulled.v).toBeGreaterThan(alone.v + 0.8);
    for (let i = 0; i < 60; i++) updateTows([back], DT);
    expect(back.tow).toBe(0);
    expect(unsnap(snap(pulled)).tow).toBeCloseTo(pulled.tow, 2);
  });

  it("a computer behind a slower car steers round it", () => {
    const t = TRACK.tan[TRACK.start], p = TRACK.pts[TRACK.start];
    const h = Math.atan2(t.x, t.z), slow: Car = { ...gridSlot(0), x: p.x + t.x * 7, z: p.z + t.z * 7, h, v: 20 }, fast: Car = { ...gridSlot(0), x: p.x, z: p.z, h, v: 34 };
    expect(Math.abs(passingLine(fast, [fast, slow]))).toBeGreaterThan(3);
    expect(passingLine(slow, [fast, slow])).toBe(0);
  });

  it("slipstreams make equal races change hands, and the leader still often wins", () => {
    const race = (slip: boolean, seed: number) => {
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const cars = Array.from({ length: 6 }, (_, i) => gridSlot(i)), by = new Map(cars.map((c, i) => [String(i), c])), wobble = cars.map(() => 0);
      let order = standings(by, []), changes = 0, leader = "", winner = "";
      for (let n = 0; !winner && n < 6000; n++) {
        if (n % 45 === 0) cars.forEach((_, i) => (wobble[i] = (rnd() - 0.5) * 0.25));
        if (slip) updateTows(cars, DT);
        cars.forEach((c, i) => {
          stepCar(c, botInput(c, "medium", TRACK, wobble[i], slip ? passingLine(c, cars) : 0), DT, TRACK, 40 * BOT_PACE.medium);
          if (c.lap >= 2 && !winner) winner = String(i);
        });
        for (let i = 0; i < 6; i++)
          for (let j = i + 1; j < 6; j++) {
            const a = cars[i], b = cars[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
            if (!d || d >= 3.4) continue;
            const k = (3.4 - d) / 2 / d;
            a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
          }
        if (n > 150 && n % 6 === 0) {
          const now = standings(by, []);
          if (now.join() !== order.join()) changes += 1;
          order = now;
        }
        if (n === 750) leader = order[0];
      }
      return { changes, held: leader === winner };
    };
    const runs = Array.from({ length: 24 }, (_, i) => ({ with: race(true, 11 + i * 97), without: race(false, 11 + i * 97) }));
    const sum = (k: "with" | "without") => runs.reduce((n, r) => n + r[k].changes, 0);
    expect(sum("with")).toBeGreaterThan(sum("without") * 2);
    expect(runs.filter((r) => r.with.held).length).toBeGreaterThanOrEqual(8); // a third
  });
});
