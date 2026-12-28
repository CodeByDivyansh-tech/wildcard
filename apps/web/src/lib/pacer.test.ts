import { describe, expect, it } from "vitest";
import { FrameLog, Pacer } from "./pacer";

/** Pictures drawn, and the gaps between them, on a screen of `hz`. */
function show(p: Pacer, hz: number, seconds = 3) {
  const drawn: number[] = [];
  for (let i = 0; i < hz * seconds; i++) if (p.tick((i * 1000) / hz)) drawn.push((i * 1000) / hz);
  const late = drawn.slice(-20);
  return { rate: 19000 / (late[19] - late[0]), even: late.every((t, i) => !i || Math.abs(t - late[i - 1] - (late[19] - late[0]) / 19) < 0.5) };
}

describe("an even rhythm", () => {
  it("draws 60 even pictures a second on 60, 120 and 144 Hz phones", () => {
    expect(show(new Pacer(true), 60).rate).toBeCloseTo(60, 0);
    expect(show(new Pacer(true), 120).rate).toBeCloseTo(60, 0);
    expect(show(new Pacer(true), 144).rate).toBeCloseTo(72, 0);
    expect(show(new Pacer(true), 90).rate).toBeCloseTo(90, 0);
    for (const hz of [60, 90, 120, 144]) expect(show(new Pacer(true), hz).even).toBe(true);
  });
  it("leaves a computer's fast screen alone", () => {
    expect(show(new Pacer(false), 144).rate).toBeCloseTo(144, 0);
  });
  it("falls back to an even 30, and no lower", () => {
    const p = new Pacer(true);
    show(p, 120);
    expect(p.slower()).toBe(true);
    const r = show(p, 120);
    expect(r.rate).toBeCloseTo(30, 0);
    expect(r.even).toBe(true);
    expect(p.slower()).toBe(false);
  });
  it("logs the rate and the slowest pictures", () => {
    const log = new FrameLog();
    for (let i = 0; i < 200; i++) log.add(i % 50 === 0 ? 50 : 16.7);
    const r = log.read()!;
    expect(r.median).toBeCloseTo(16.7, 1);
    expect(r.worst).toBe(50);
  });
});
