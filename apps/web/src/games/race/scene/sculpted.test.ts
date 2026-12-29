import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAR_MODELS } from "@toli/shared";
import { readCar } from "./sculpted";

const at = (name: string) => new URL(`../../../../public/cars/${name}`, import.meta.url);
const open = (name: string) => { const b = readFileSync(at(name)); return readCar(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const box = (p: ArrayLike<number>) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < p.length; i += 4) for (let a = 0; a < 3; a++) { const v = (p[i + a] / 32767) * 2.5; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); } return { lo, hi }; };

describe("sculpted cars", () => {
  it.each(CAR_MODELS)("%s is whole, fits its place on the track and is light enough for a phone", (model) => {
    const { head, part } = open(`${model}.car`), body = part("body")!, { lo, hi } = box(body.p);
    // Half a car, cut down the middle. The game treats a car as a circle of 1.7, so little may stick out of it.
    expect(lo[0]).toBeGreaterThanOrEqual(-0.001);
    expect(hi[0]).toBeGreaterThan(0.85);
    expect(hi[0]).toBeLessThan(1.12);
    expect(hi[2] - lo[2]).toBeGreaterThan(3);
    expect(hi[2] - lo[2]).toBeLessThan(4.5);
    expect(lo[1]).toBeGreaterThan(0.04); // the road is at 0
    expect(head.wheels[0][1]).toBeGreaterThan(0.9); // the first pair steers
    expect(head.wheels[1][1]).toBeLessThan(-0.9);
    expect(head.exhaust.length).toBeGreaterThan(0);
    for (const name of Object.keys(head.parts)) {
      const r = part(name)!, points = r.p.length / 4;
      expect(r.n.length / 4).toBe(points);
      for (const k of ["i", "f"] as const) if (r[k]) { expect(r[k].length % 3).toBe(0); expect(Math.max(...r[k])).toBeLessThan(points); }
    }
    expect((body.i.length / 3) * 2).toBeLessThan(12000); // yours, with every edge
    expect((body.f.length / 3) * 2).toBeLessThan(3600); // everyone else's, on a phone
    expect(statSync(at(`${model}.car`)).size + statSync(at(`${model}-s.webp`)).size).toBeLessThan(260_000);
  });
  it("wheels and driver are there, three kinds of rim among them", () => {
    const { part } = open("wheels.car");
    for (const k of ["tyre", "tyreLight", "rim0", "rim1", "rim2", "driver"]) expect(part(k)!.i.length, k).toBeGreaterThan(300);
    expect(part("nothing")).toBeNull();
  });
  it("refuses something that is not a car", () => expect(() => readCar(new ArrayBuffer(64))).toThrow());
});
