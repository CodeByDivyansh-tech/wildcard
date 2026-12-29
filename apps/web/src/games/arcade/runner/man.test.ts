import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BONES, readMan } from "./man";

const open = (name: string) => { const b = readFileSync(new URL(`../../../../public/runner/${name}.bin`, import.meta.url)); return { bytes: b.byteLength, ...readMan(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) }; };

describe.each(["man", "man-s"])("the runner's body: %s", (name) => {
  const man = open(name);
  it("is a man of ordinary height, standing on the ground", () => {
    const g = man.body;
    g.computeBoundingBox();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(1.7);
    expect(size.y).toBeLessThan(1.85);
    expect(Math.abs(g.boundingBox!.min.y)).toBeLessThan(0.01);
  });
  it("hangs on a whole skeleton: every point is held, by bones that exist", () => {
    expect(man.joints).toHaveLength(BONES.length);
    man.joints.forEach((j, i) => expect(j.parent).toBeLessThan(i));
    for (const g of [man.body, man.hair]) {
      const w = g.attributes.skinWeight.array, k = g.attributes.skinIndex.array;
      for (let i = 0; i < w.length; i += 4) expect(w[i] + w[i + 1] + w[i + 2] + w[i + 3]).toBe(255);
      expect(Math.max(...k)).toBeLessThan(BONES.length);
    }
  });
});
it("a phone gets a lighter body in a much smaller file", () => {
  const big = open("man"), small = open("man-s"), tris = (m: typeof big) => (m.body.index!.count + m.hair.index!.count) / 3;
  expect(tris(small)).toBeLessThan(11000);
  expect(tris(small)).toBeLessThan(tris(big) / 2);
  expect(small.bytes).toBeLessThan(350_000);
});
