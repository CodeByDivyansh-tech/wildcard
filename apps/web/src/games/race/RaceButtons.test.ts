import { describe, expect, it } from "vitest";
import { NO_KEYS, pressed, type Control } from "./RaceButtons";

describe("the four race buttons", () => {
  const on = (...c: Control[]) => Object.entries(pressed(c)).filter(([, v]) => v).map(([k]) => k).sort().join(" ");
  it("every button alone and every steering-and-pedal pair does exactly what it says", () => {
    expect(on()).toBe("");
    for (const c of ["left", "right", "gas", "brake"] as const) expect(on(c)).toBe(c);
    for (const a of ["left", "right"] as const) for (const b of ["gas", "brake"] as const) expect(on(a, b)).toBe([a, b].sort().join(" "));
  });
  it("gas and brake together drift, and never press both pedals", () => {
    expect(on("gas", "brake")).toBe("drift");
    expect(on("gas", "brake", "left")).toBe("drift left");
  });
  it("two fingers on one button: lifting one keeps it pressed", () => {
    const fingers = new Map<number, Control>([[1, "gas"], [2, "gas"], [3, "left"]]);
    fingers.delete(1);
    expect(pressed(fingers.values())).toEqual({ ...NO_KEYS, gas: true, left: true });
  });
  it("with automatic gas the gas button drifts", () => {
    expect(pressed(["gas"], true)).toEqual({ ...NO_KEYS, drift: true });
    expect(pressed(["brake"], true)).toEqual({ ...NO_KEYS, brake: true });
  });
});
