import { describe, expect, it } from "vitest";
import { DEAD, leanRight, TiltSteering } from "./tilt";

/** The sensor's angles for a phone in a given pose, worked out from a turning matrix (Z, then X, then Y), as browsers do. */
function angles(up: [number, number, number]) {
  // up = where the sky is, seen from the phone: [to its right side, to its top, out of its screen]
  const beta = Math.asin(Math.max(-1, Math.min(1, up[1])));
  const gamma = Math.atan2(-up[0], up[2]);
  return [(beta * 180) / Math.PI, (gamma * 180) / Math.PI] as const;
}
const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v)) as [number, number, number];
const s = Math.sin(Math.PI / 9), c = Math.cos(Math.PI / 9); // 20 degrees

describe("steering by tilting", () => {
  it("leaning right is positive, leaning left negative, however the phone is held", () => {
    for (const back of [0.05, 0.6, 3, 40]) {
      // Upright: from nearly flat to straight up and down.
      for (const [side, want] of [[s, 1], [-s, -1]] as const) {
        const [b, g] = angles(unit([-side, c * Math.cos(Math.atan(back)), c * Math.sin(Math.atan(back))]));
        expect(leanRight(b, g, 0) * want, `upright ${back}`).toBeCloseTo(20, 0);
      }
      // Sideways, top of the phone to the left: the sky is at its right side, and the player's right is its bottom.
      for (const [side, want] of [[s, 1], [-s, -1]] as const) {
        const [b, g] = angles(unit([c * Math.cos(Math.atan(back)), side, c * Math.sin(Math.atan(back))]));
        expect(leanRight(b, g, 90) * want, `sideways ${back}`).toBeCloseTo(20, 0);
        const [b2, g2] = angles(unit([-c * Math.cos(Math.atan(back)), -side, c * Math.sin(Math.atan(back))]));
        expect(leanRight(b2, g2, 270) * want, `other way ${back}`).toBeCloseTo(20, 0);
      }
    }
  });

  it("a shaking hand never steers", () => {
    const t = new TiltSteering();
    for (let i = 0; i < 60; i++) t.feed(4 + Math.sin(i * 1.7) * 0.8, 1 / 60);
    t.center();
    for (let i = 0; i < 600; i++) expect(t.feed(4 + Math.sin(i * 1.7) * 1.2 + Math.sin(i * 0.31) * 0.7, 1 / 60)).toBe(0);
  });

  it("the middle is wherever you hold it, and coming back to it goes straight", () => {
    const t = new TiltSteering();
    for (let i = 0; i < 30; i++) t.feed(9, 1 / 60);
    t.center();
    expect(t.value()).toBe(0);
    for (let i = 0; i < 30; i++) t.feed(9 + 15, 1 / 60);
    expect(t.value()).toBeGreaterThan(0.35);
    for (let i = 0; i < 40; i++) t.feed(9, 1 / 60);
    expect(t.value()).toBe(0);
    for (let i = 0; i < 40; i++) t.feed(9 - 15, 1 / 60);
    expect(t.value()).toBeLessThan(-0.35);
  });

  it("a quick turn gets through within a tenth of a second, and never past full lock", () => {
    const t = new TiltSteering("medium");
    for (let i = 0; i < 30; i++) t.feed(0, 1 / 60);
    let n = 0;
    while (t.value() < 0.8 && n < 60) {
      t.feed(26, 1 / 60);
      n++;
    }
    expect(n / 60).toBeLessThan(0.1);
    for (let i = 0; i < 60; i++) expect(t.feed(80, 1 / 60)).toBeLessThanOrEqual(1);
  });

  it("higher sensitivity needs less leaning", () => {
    const at = (x: "low" | "medium" | "high") => {
      const t = new TiltSteering(x);
      for (let i = 0; i < 60; i++) t.feed(12, 1 / 60);
      return t.value();
    };
    expect(at("low")).toBeLessThan(at("medium"));
    expect(at("medium")).toBeLessThan(at("high"));
  });

  it("nonsense from the sensor changes nothing", () => {
    const t = new TiltSteering();
    for (let i = 0; i < 30; i++) t.feed(DEAD + 10, 1 / 60);
    const was = t.value();
    expect(t.feed(NaN, 1 / 60)).toBe(was);
    expect(t.feed(Infinity, 1 / 60)).toBe(was);
  });
});
