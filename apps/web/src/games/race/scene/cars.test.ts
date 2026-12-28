import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CAR_MODELS } from "@toli/shared";
import { makeCar, PAINT } from "./cars";

// The number plates are drawn on a canvas, which a test has no need for.
vi.mock("./surfaces", () => ({ roundel: () => new THREE.Texture() }));

describe("race cars", () => {
  it.each(CAR_MODELS)("%s fits its place on the track, stands on four wheels and stays light", (model) => {
    const car = makeCar({ model, color: 3, number: 7, night: false, lacquer: false, shadows: true });
    const box = new THREE.Box3().setFromObject(car.body), size = box.getSize(new THREE.Vector3());
    // The game treats a car as a circle of 1.7: nothing may stick out far beyond it.
    expect(size.x).toBeGreaterThan(1.4);
    expect(size.x).toBeLessThan(2.3);
    expect(size.z).toBeGreaterThan(2.8);
    expect(size.z).toBeLessThan(4.4);
    expect(box.min.y).toBeGreaterThan(0.05); // the road is at 0
    expect(car.wheels).toHaveLength(4);
    expect(car.wheels[0][1]).toBeGreaterThan(0); // the first pair is at the front and steers
    expect(car.wheels[2][1]).toBeLessThan(0);
    let triangles = 0, draws = 0;
    car.body.traverse((x) => {
      const g = (x as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!g) return;
      draws += 1;
      triangles += (g.index?.count ?? g.attributes.position.count) / 3;
      expect(Array.from(g.attributes.position.array).every(Number.isFinite)).toBe(true);
    });
    expect(draws).toBeLessThanOrEqual(8);
    expect(triangles).toBeLessThan(5000);
  });

  it("every player colour has its own paint", () => {
    expect(new Set(Object.values(PAINT)).size).toBe(8);
  });
});
