import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import * as R from "./sky";

const REST: R.Controls = { x: 0, y: 0, boost: false };
beforeAll(() => { const raw = gunzipSync(readFileSync(new URL("../../../../apps/server/data/sky-land.bin.gz", import.meta.url))), n = Math.sqrt(raw.length / 2), h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = raw.readUInt16LE(i * 2) / 100 - 60; R.setLand(n, h, R.makeRiver(0)); });
/** One plane over a straight stretch of the estuary, with nothing in its way. */
function alone(armed = false, n = 1) { const c = R.makeCourse(0, 3, 0); c.rocks.length = 0; const s = R.newRace(c, n, armed); s.sharks = []; const a = R.spot(c.river.main, 10500); s.flyers.forEach((f, i) => Object.assign(f, { ...R.beside(a, 0, i * 80), y: a.y + 20, h: a.h, d: 10500 + i * 80, safe: 0, peace: 0, gate: c.gates.length - 1 })); return s; }
const run = (s: R.State, sec: number, u: R.Controls | ((i: number) => R.Controls)) => { const ev: R.Event[] = []; for (let k = 0; k < sec * 60; k++) ev.push(...R.step(s, s.flyers.map((_, i) => (typeof u === "function" ? u(i) : u)))); return ev; };

describe("Sky Rush", () => {
  it("gives the same river for the same number, and another one for another number", () => {
    const a = R.makeCourse(0, 5, 1), b = R.makeCourse(0, 5, 1), c = R.makeCourse(0, 6, 1); expect(a.gates).toEqual(b.gates); expect(a.rocks).toEqual(b.rocks); expect(a.gates[4]).not.toEqual(c.gates[4]); expect(a.gates.length).toBe(24);
  });
  it("tells water from everything else", () => {
    const kinds = (y: number, p: number, sec = 0.6) => { const s = alone(), f = s.flyers[0]; f.y = y; f.p = f.rise = p; return run(s, sec, { x: 0, y: p < 0 ? -1 : 0, boost: false }).filter((e) => ["splash", "touch", "crash"].includes(e.k)); };
    const gentle = kinds(2, -0.03, 0.8); expect(gentle.length).toBe(1); expect(gentle[0]).toMatchObject({ k: "splash", hard: 0 }); const hard = kinds(16, -0.62, 1.2)[0] as Extract<R.Event, { k: "splash" }>; expect(hard.k).toBe("splash"); expect(hard.hard).toBeGreaterThan(0.25); expect(kinds(34, -0.66, 1.4)[0]).toMatchObject({ k: "crash", of: "water" });
  });
  it("lets go of a shark only when it is shaken, or after a while", () => {
    const bite = () => { const s = alone(); s.sharks = [{ ...R.newRace(R.makeCourse(0, 3, 0), 1).sharks[0], mode: "hold", hit: [0] }]; Object.assign(s.flyers[0], { held: R.HOLD, holder: 0 }); return s; }, time = (u: (t: number) => R.Controls) => { const s = bite(); let t = 0; while (s.flyers[0].held > 0 && t < 5) { R.step(s, [u(t)]); t += R.DT; } return t; };
    expect(time(() => REST)).toBeCloseTo(R.HOLD, 1); expect(time((t) => ({ ...REST, x: t % 0.4 < 0.2 ? 1 : -1 }))).toBeLessThan(1.2); expect(time(() => ({ ...REST, x: 1 }))).toBeGreaterThan(2.5);
  });
  it("hits what is inside the sight and nothing else, and never destroys", () => {
    const shoot = (side: number) => { const s = alone(true, 2), [a, b] = s.flyers; b.x += Math.cos(a.h) * side; b.z -= Math.sin(a.h) * side; const aim = Math.atan2(side, 80), ev = run(s, 1.6, (i) => ({ ...REST, x: i ? 0 : -8 * (R.turn(a.h, Math.atan2(b.x - a.x, b.z - a.z)) - aim), fire: i === 0 })); // the shooter keeps its nose on the other plane, or 24 m beside it
      return { ev, a, b }; };
    const on = shoot(0); expect(on.ev.filter((e) => e.k === "downed").length).toBe(1); expect(on.b.down).toBe(0); expect(on.b.v).toBeLessThan(62); expect(on.b.peace).toBeGreaterThan(0); expect(shoot(24).ev.some((e) => e.k === "downed")).toBe(false);
  });
  it("makes the guns too hot when the trigger is held", () => { const s = alone(true); run(s, 1.4, { ...REST, fire: true }); expect(s.flyers[0].hot).toBe(false); run(s, 0.6, { ...REST, fire: true }); expect(s.flyers[0].hot).toBe(true); expect(s.flyers[0].firing).toBe(false); run(s, 2, REST); expect(s.flyers[0].hot).toBe(false); });
  it("has no weapons in a speed race", () => { const s = alone(false, 2), ev = run(s, 2, { ...REST, fire: true, rocket: true }); expect(ev.some((e) => ["downed", "shot", "struck", "pop", "blast"].includes(e.k))).toBe(false); expect(s.flyers[0].firing).toBe(false); });
  it("sharks swim on smoothly, never leave the river, and always show themselves for two and a half seconds before they jump", () => {
    let leaps = 0, fins = 0, deep = 0;
    for (let g = 0; g < 3; g++) {
      const c = R.makeCourse(0, 300 + g, g), s = R.newRace(c, 6), minds = s.flyers.map((f, i) => { f.engine = R.engineOf(0.5, i); return R.newMind(0.5, g * 7 + i * 13 + 1); }), since = s.sharks.map(() => 0);
      expect(s.sharks.length).toBeGreaterThan(10);
      while (!s.over) {
        const was = s.sharks.map((q) => ({ ...q })), ev = R.step(s, s.flyers.map((_, i) => R.fly(s, i, minds[i])));
        s.sharks.forEach((q, i) => {
          since[i] += R.DT; const o = was[i]; if (q.mode === "hold" || !s.flyers.some((f) => Math.abs(f.d - q.d) < 600)) return;
          expect(Math.hypot(q.x - o.x, q.z - o.z), `${o.mode} to ${q.mode}`).toBeLessThan(70 * R.DT);
          const at = R.nearest(c.river.main, q.x, q.z), up = q.y - R.water(q.x, q.z); expect(at.far).toBeLessThan(R.spot(c.river.main, at.d).half - 1); if (q.mode === "patrol") { if (up > -1.7) fins++; else deep++; }
        });
        for (const e of ev) if (e.k === "warn") since[e.shark] = 0; else if (e.k === "leap") { leaps++; expect(since[e.shark]).toBeGreaterThan(R.WARN - 0.1); }
      }
    }
    expect(leaps).toBeGreaterThan(5); expect(fins / (fins + deep)).toBeGreaterThan(0.2); expect(deep / (fins + deep)).toBeGreaterThan(0.2);
  }, 30_000);
  it("follows the river with hands off, and obeys at once when steered", () => { const s = R.newRace(R.makeCourse(0, 101, 0), 1), ev = run(s, 40, REST); expect(ev.some((e) => e.k === "crash")).toBe(false); expect(s.flyers[0].d).toBeGreaterThan(2500); const q = alone(), h = q.flyers[0].h; run(q, 0.8, { ...REST, x: 1 }); expect(q.flyers[0].h).toBeLessThan(h - 0.4); });
  it("reads controls from outside safely", () => { expect(R.readControls(R.packControls({ x: -0.5, y: 1, boost: true, fire: false, rocket: true }))).toEqual({ x: -0.5, y: 1, boost: true, fire: false, rocket: true }); for (const bad of [null, "x", [NaN, 1e9, 1.5], [{}, [], "7"]]) { const c = R.readControls(bad); expect(Math.abs(c.x) <= 1 && Math.abs(c.y) <= 1 && !c.boost).toBe(true); } });
});
