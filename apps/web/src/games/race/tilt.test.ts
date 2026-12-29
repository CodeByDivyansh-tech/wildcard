import { describe, expect, it } from "vitest";
import * as Race from "@toli/shared/games/race";
import { curve, DEAD, leanRight, TILT, TiltSteering } from "./tilt";

const rad = Math.PI / 180;
/** The sensor's angles for a phone in a given pose. `up` is where the sky is, seen from the phone: [its right side, its top, out of its screen]. */
function angles(up: [number, number, number]) {
  const n = Math.hypot(...up);
  return [Math.asin(Math.max(-1, Math.min(1, up[1] / n))) / rad, Math.atan2(-up[0], up[2]) / rad] as const;
}
/** Leaning `back` degrees from upright and turned like a wheel by `turn` degrees to the player's right. */
function held(back: number, turn: number, screen = 0) {
  const c = Math.cos(back * rad), right = -Math.sin(turn * rad) * c, top = Math.cos(turn * rad) * c, a = screen * rad;
  // From the picture's sides to the phone's own.
  return angles([right * Math.cos(a) + top * Math.sin(a), -right * Math.sin(a) + top * Math.cos(a), Math.sin(back * rad)]);
}
const read = (back: number, turn: number, screen = 0) => leanRight(...held(back, turn, screen), screen);

/** A phone in a hand, heard the way Chrome tells it: 60 times a second, but only when an angle changed by a tenth of a degree. */
class Phone {
  t = new TiltSteering();
  private told: readonly [number, number] | null = null;
  private seed = 3;
  time = 0;
  heard = 0;
  constructor(public back = 45, public shake = 0.2) {}
  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647 - 0.5;
  }
  /** One picture with the hand at `turn`. */
  frame(turn: number, fps = 60) {
    this.time += 1 / fps;
    const now = held(this.back, turn + (Math.sin(this.time * 52) * 0.6 + this.rnd()) * this.shake);
    if (!this.told || now.some((v, i) => Math.abs(v - this.told![i]) >= 0.1)) {
      this.told = now;
      this.heard += 1;
      this.t.hear(leanRight(...now, 0));
    }
    return this.t.step(1 / fps);
  }
  hold(turn: number, secs: number, fps = 60) {
    const out: number[] = [];
    for (let i = 0; i < secs * fps; i++) out.push(this.frame(turn, fps));
    return out;
  }
  ready(turn = 0) {
    this.hold(turn, 1);
    this.t.center();
    return this;
  }
}
const last = (x: number[]) => x[x.length - 1];

describe("reading the phone", () => {
  it("a turn of the wheel reads the same upright or leaning back, and whichever way the screen is turned", () => {
    for (const screen of [0, 90, 270])
      for (const back of [0, 25, 45, 55])
        for (const turn of [-20, -5, 5, 20]) expect(read(back, turn, screen), `${screen} ${back} ${turn}`).toBeCloseTo(turn, 0);
  });
  it("nearly flat it still points the right way, and never grows wild", () => {
    for (const screen of [0, 90, 270]) {
      expect(read(80, 20, screen)).toBeGreaterThan(4);
      expect(read(80, -20, screen)).toBeLessThan(-4);
    }
    // Flat, and leaning over to the right by 10 degrees.
    expect(leanRight(...angles([-Math.sin(10 * rad), 0, Math.cos(10 * rad)]), 0)).toBeGreaterThan(8);
    expect(leanRight(...angles([-Math.sin(10 * rad), 0, Math.cos(10 * rad)]), 0)).toBeLessThan(22);
  });
});

describe("steering by tilting", () => {
  it("small, medium and large tilts give small, medium and large steering, the same both ways", () => {
    const at = (deg: number) => last(new Phone().ready().hold(deg, 1));
    const small = at(5), medium = at(11), large = at(17);
    expect(small).toBeGreaterThan(0.08);
    expect(small).toBeLessThan(0.22);
    expect(medium).toBeGreaterThan(0.3);
    expect(medium).toBeLessThan(0.5);
    expect(large).toBeGreaterThan(0.65);
    expect(large).toBeLessThan(0.9);
    for (const deg of [5, 11, 17]) expect(at(-deg)).toBeCloseTo(-at(deg), 1);
  });

  it("full steering comes only at the end, and never more", () => {
    expect(curve(0.9)).toBeLessThan(0.9);
    expect(curve(1)).toBeCloseTo(1);
    const p = new Phone().ready();
    expect(last(p.hold(TILT.start * 0.85, 1))).toBeLessThan(0.9);
    expect(last(p.hold(TILT.start + 1, 1))).toBeGreaterThan(0.98);
    for (const v of p.hold(70, 1)) expect(v).toBeLessThanOrEqual(1);
  });

  it("a turn held perfectly still is kept, though the phone goes silent", () => {
    const p = new Phone(45, 0).ready();
    p.hold(12, 1);
    const heard = p.heard, now = p.hold(12, 5);
    expect(p.heard).toBe(heard); // not one reading in five seconds
    expect(Math.min(...now)).toBeGreaterThan(0.35);
    expect(Math.max(...now) - Math.min(...now)).toBeLessThan(0.001);
  });

  it("back in the middle the car goes straight, even if the phone then says nothing more", () => {
    const p = new Phone(45, 0).ready();
    p.hold(14, 1);
    const out = p.hold(0, 0.6);
    expect(last(out)).toBe(0);
    // All the way down without swinging past or stepping back up.
    for (let i = 1; i < out.length; i++) expect(out[i]).toBeLessThanOrEqual(out[i - 1] + 1e-9);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
  });

  it("a shaking hand neither steers in the middle nor makes a held turn tremble", () => {
    const p = new Phone(45, 0.35).ready();
    for (const v of p.hold(0, 10)) expect(v).toBe(0);
    p.hold(11, 1);
    const held = p.hold(11, 5);
    expect(Math.max(...held) - Math.min(...held)).toBeLessThan(0.03);
  });

  it("even a phone thrown over at once turns the wheel without a jump, and within a tenth of a second or so", () => {
    for (const fps of [30, 60]) {
      const p = new Phone().ready();
      let was = p.hold(0, 0.2, fps).at(-1)!, step = 0;
      const out = p.hold(15, 0.6, fps);
      for (const v of out) {
        step = Math.max(step, Math.abs(v - was));
        was = v;
      }
      // Per thirtieth of a second, which is how often the race takes the wheel.
      expect(step * (fps / 30)).toBeLessThan(0.62);
      expect(out.findIndex((v) => v > last(out) * 0.8) / fps, `${fps}`).toBeLessThan(0.12);
    }
  });

  it("the middle is wherever you hold it", () => {
    const p = new Phone().ready(9);
    expect(last(p.hold(9, 0.5))).toBe(0);
    expect(last(p.hold(9 + 11, 1))).toBeGreaterThan(0.3);
    expect(last(p.hold(9 - 11, 1))).toBeLessThan(-0.3);
  });

  it("a lower setting needs less tilting, and the smallest useful tilt is about a degree on all of them", () => {
    const at = (full: number, deg: number) => {
      const p = new Phone();
      p.t.full = full;
      return last(p.ready().hold(deg, 1));
    };
    expect(at(TILT.min, 8)).toBeGreaterThan(at(TILT.start, 8));
    expect(at(TILT.start, 8)).toBeGreaterThan(at(TILT.max, 8));
    for (const full of [TILT.min, TILT.start, TILT.max]) expect(at(full, DEAD + 1.2)).toBeGreaterThan(0);
  });

  it("nonsense from the sensor changes nothing", () => {
    const p = new Phone(45, 0).ready();
    const was = last(p.hold(10, 1));
    p.t.hear(NaN);
    p.t.hear(Infinity);
    expect(p.t.step(1 / 60)).toBeCloseTo(was);
  });
});

describe("a lap by tilting", () => {
  /** Looks up the road, sees it 0.15 s late, turns tired wrists, and shakes. */
  function lap(id: Race.TrackId, back: number) {
    const track = Race.TRACKS[id], car = Race.gridSlot(0, track), N = track.pts.length, p = new Phone(back, 0.25).ready();
    const late: number[] = [];
    let hand = 0, off = 0, turned = 0, s = 0, i = 0;
    for (; i < 60 * (track.long ? 150 : 60) && car.lap < 1; i++) {
      const ahead = track.pts[(car.idx + Math.round((Math.max(8, car.v) * 0.55 + 5) / 2.2)) % N];
      const e = car.h - Math.atan2(ahead.x - car.x, ahead.z - car.z), err = Math.atan2(Math.sin(e), Math.cos(e));
      late.push(err);
      const seen = late.length > 9 ? late[late.length - 10] : 0;
      hand += (Math.max(-32, Math.min(32, (seen / rad) * 0.9)) - hand) * (1 - Math.exp(-1 / 60 / 0.09));
      turned += Math.abs(hand);
      s = p.frame(hand);
      if (i % 2) continue;
      const tight = Math.abs(err) > 0.42 && car.v > 22;
      Race.stepCar(car, { t: tight ? 0 : 1, b: tight ? 1 : 0, s: Math.round(s * 100) / 100, d: 0 }, Race.DT, track);
      if (car.off) off += Race.DT;
    }
    return { done: car.lap >= 1, off, turned: turned / i };
  }
  it("stays on the road on every circuit with an easy turn of the hands, however far back the phone leans", () => {
    for (const id of Race.TRACK_IDS)
      for (const back of [15, 45, 60]) {
        const r = lap(id, back);
        expect(r.done, `${id} ${back}`).toBe(true);
        expect(r.off, `${id} ${back}`).toBeLessThan(1);
        expect(r.turned, `${id} ${back}`).toBeLessThan(14);
      }
  });
});
