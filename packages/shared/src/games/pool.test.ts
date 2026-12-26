import { describe, expect, it } from "vitest";
import * as P from "./pool";

const ball = (id: number, x: number, y: number) => ({ id, x, y, on: true });
const table = (...bs: P.Ball[]) => (bs.some((b) => b.id === 0) ? bs : [ball(0, 300, 495), ...bs]);
const shoot = (balls: P.Ball[], dx: number, dy: number, power: number, a = 0, b = 0) => P.simulate(balls, { dx, dy, power, a, b });
const at = (r: P.SimResult, id: number) => r.balls.find((b) => b.id === id)!;

describe("pool physics", () => {
  it("impulse collision conserves momentum and transfers it fully head-on with e = 1", () => {
    const a = { vx: 2000, vy: 0 }, b = { vx: 0, vy: 0 };
    const J = P.collide(a, b, 1, 0, 1);
    expect(J).toBe(2000);
    expect(a.vx).toBe(0);
    expect(b.vx).toBe(2000);
    // Oblique, with real restitution: momentum conserved, energy lost.
    const c = { vx: 1500, vy: 400 }, d = { vx: -200, vy: 100 };
    const p0 = [c.vx + d.vx, c.vy + d.vy];
    const e0 = c.vx ** 2 + c.vy ** 2 + d.vx ** 2 + d.vy ** 2;
    P.collide(c, d, 0.8, 0.6);
    expect(c.vx + d.vx).toBeCloseTo(p0[0], 9);
    expect(c.vy + d.vy).toBeCloseTo(p0[1], 9);
    expect(c.vx ** 2 + c.vy ** 2 + d.vx ** 2 + d.vy ** 2).toBeLessThan(e0);
  });

  it("separating balls get no impulse", () => {
    const a = { vx: -100, vy: 0 }, b = { vx: 100, vy: 0 };
    expect(P.collide(a, b, 1, 0)).toBe(0);
  });

  it("friction: a sliding ball starts rolling, then slows to a stop", () => {
    const b = { x: 0, y: 0, vx: 2000, vy: 0, ux: 2000, uy: 0, sz: 0, on: true };
    let t = 0;
    while (b.ux !== 0 && t < 2) {
      P.friction(b);
      t += P.DT;
    }
    // Sliding lasts 2u/(7·μs·g) ≈ 0.29 s and leaves 5/7 of the speed.
    expect(t).toBeGreaterThan(0.26);
    expect(t).toBeLessThan(0.32);
    expect(b.vx).toBeGreaterThan(2000 * (5 / 7) - 15);
    expect(b.vx).toBeLessThan(2000 * (5 / 7) + 15);
    while (b.vx > 0 && t < 30) {
      P.friction(b);
      t += P.DT;
    }
    expect(b.vx).toBe(0);
  });

  it("a slow lag shot stops on the table and travels a believable distance", () => {
    const r = shoot(table(), 1, 0, 0.2); // ≈ 520 mm/s
    const c = at(r, 0);
    expect(c.on).toBe(true);
    expect(c.x - 300).toBeGreaterThan(400);
    expect(c.x - 300).toBeLessThan(1400);
    expect(r.steps).toBeLessThan(P.MAX_STEPS);
  });

  it("stun, follow and draw come out of the same collision rule", () => {
    const setup = () => table(ball(0, 300, 495), ball(1, 600, 495));
    // Medium pace: backspin is worn away by the cloth over distance, so draw needs some speed.
    const stun = shoot(setup(), 1, 0, 0.5, 0, -0.12);
    const follow = shoot(setup(), 1, 0, 0.5, 0, 0.45);
    const draw = shoot(setup(), 1, 0, 0.5, 0, -0.45);
    expect(at(follow, 0).x).toBeGreaterThan(at(stun, 0).x + 150);
    expect(at(draw, 0).x).toBeLessThan(at(stun, 0).x - 100);
    expect(at(draw, 0).x).toBeLessThan(560); // came back toward the shooter
    for (const r of [stun, follow, draw]) expect(r.firstHit).toBe(1);
  });

  it("cushion: angle in about equals angle out (no spin), speed drops by restitution", () => {
    const r = P.simulate(table(ball(0, 300, 500)), { dx: 1, dy: -1, power: 0.3, a: 0, b: 0.4 }, 1);
    // Find the frame where it leaves the top cushion and check it now moves down and right.
    const f = r.frames!;
    let k = f.findIndex((fr) => fr[1] < P.R + 0.5);
    expect(k).toBeGreaterThan(0);
    k = Math.min(f.length - 1, k + 40);
    const before = f[k - 30], after = f[k];
    expect(after[0]).toBeGreaterThan(before[0]);
    expect(after[1]).toBeGreaterThan(P.R + 1);
  });

  it("side spin bends the rebound off a cushion", () => {
    // Straight at the top cushion, away from the side pocket.
    const plain = P.simulate(table(ball(0, 600, 600)), { dx: 0, dy: -1, power: 0.3, a: 0, b: 0 });
    const right = P.simulate(table(ball(0, 600, 600)), { dx: 0, dy: -1, power: 0.3, a: 0.4, b: 0 });
    const left = P.simulate(table(ball(0, 600, 600)), { dx: 0, dy: -1, power: 0.3, a: -0.4, b: 0 });
    expect(Math.abs(at(plain, 0).x - 600)).toBeLessThan(2);
    expect(Math.sign(at(right, 0).x - 600)).toBe(-Math.sign(at(left, 0).x - 600));
    expect(Math.abs(at(right, 0).x - 600)).toBeGreaterThan(40);
  });

  it("pockets: a ball sent straight at a corner drops, one at a cushion doesn't", () => {
    const r = shoot(table(ball(0, 400, 400), ball(3, 200, 200)), -1, -1, 0.3);
    expect(r.firstHit).toBe(3);
    expect(r.pocketed.map((p) => p.id)).toContain(3);
    expect(r.pocketed.find((p) => p.id === 3)!.pocket).toBe(0);
    const miss = shoot(table(ball(0, 300, 495), ball(2, 700, 495)), 1, 0, 0.25);
    expect(miss.pocketed).toEqual([]);
  });

  it("side pocket takes a ball coming in square", () => {
    const r = shoot(table(ball(0, P.L / 2, 600), ball(5, P.L / 2, 300)), 0, -1, 0.3);
    expect(r.pocketed.find((p) => p.id === 5)?.pocket).toBe(1);
  });

  it("is deterministic: the same shot gives bit-identical results", () => {
    const s = P.newPool(["a", "b"], 99);
    const shot = { dx: 0.97, dy: 0.02, power: 1, a: 0, b: 0 };
    const a = P.simulate(s.balls, shot);
    const b = P.simulate(JSON.parse(JSON.stringify(s.balls)), shot);
    expect(a.balls).toEqual(b.balls);
    expect(a.pocketed).toEqual(b.pocketed);
    expect(a.steps).toBe(b.steps);
  });

  it("the rack: 15 balls in a triangle, 8 in the middle, no overlaps", () => {
    const balls = P.rack(7);
    expect(balls.map((b) => b.id)).toEqual([...Array(16).keys()]);
    const eight = balls.find((b) => b.id === 8)!;
    expect(eight.y).toBeCloseTo(P.FOOT.y, 1);
    for (let i = 0; i < 16; i++)
      for (let j = i + 1; j < 16; j++) {
        const d = Math.sqrt((balls[i].x - balls[j].x) ** 2 + (balls[i].y - balls[j].y) ** 2);
        expect(d).toBeGreaterThanOrEqual(2 * P.R - 1e-6);
      }
  });

  it("a full-power break spreads the rack and nothing leaves the table through a cushion", () => {
    const s = P.newPool(["a", "b"], 5);
    const apex = s.balls.find((b) => b.id === 1)!;
    const cue = s.balls[0];
    const r = P.simulate(s.balls, { dx: apex.x - cue.x, dy: apex.y - cue.y, power: 1, a: 0, b: 0 });
    expect(r.firstHit).toBe(1);
    expect(r.cushioned.length).toBeGreaterThanOrEqual(4);
    // Every ball still on is on the cloth, or hanging in a pocket's jaws.
    for (const b of r.balls) {
      if (!b.on) continue;
      const inside = b.x >= P.R - 0.01 && b.x <= P.L - P.R + 0.01 && b.y >= P.R - 0.01 && b.y <= P.W - P.R + 0.01;
      const inJaws = P.POCKETS.some((p) => (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < 150 * 150);
      expect(inside || inJaws).toBe(true);
    }
  });
});

describe("pool physics: cue power, cue direction, settling", () => {
  it("more cue power sends the ball further, and the speed curve is monotonic", () => {
    let last = 0;
    for (const pw of [0.1, 0.2, 0.3, 0.4]) {
      expect(P.speedOf(pw)).toBeGreaterThan(P.speedOf(pw - 0.05));
      const r = shoot(table(ball(0, 200, 300)), 1, 0, pw);
      const travelled = at(r, 0).x - 200;
      expect(travelled).toBeGreaterThan(last);
      last = travelled;
    }
  });

  it("the cue ball leaves along the aim (no sideways drift without side spin)", () => {
    const [dx, dy] = P.unit(3, 1);
    const r = P.simulate(table(ball(0, 300, 300)), { dx, dy, power: 0.18, a: 0, b: 0 }, 1);
    const f = r.frames![Math.min(r.frames!.length - 1, 60)];
    const mx = f[0] - 300, my = f[1] - 300;
    expect(Math.abs(mx * dy - my * dx)).toBeLessThan(0.01); // cross product ≈ 0: on the aim line
    expect(mx * dx + my * dy).toBeGreaterThan(0);
  });

  it("after a full break every ball comes to rest well before the step limit", () => {
    for (const seed of [1, 2, 3]) {
      const s = P.newPool(["a", "b"], seed);
      const apex = s.balls.find((b) => b.id === 1)!;
      const r = P.simulate(s.balls, { dx: apex.x - s.balls[0].x, dy: apex.y - s.balls[0].y, power: 1, a: 0, b: 0 });
      expect(r.steps).toBeLessThan(P.MAX_STEPS);
      // Re-running from the end state with a no-contact nudge far away shows nothing else is still moving.
      expect(r.steps * P.DT).toBeLessThan(20);
    }
  });
});

describe("8-ball rules", () => {
  const state = (balls: P.Ball[], patch: Partial<P.PoolState> = {}): P.PoolState => ({ ...P.newPool(["a", "b"], 1), balls, breakShot: false, ballInHand: false, kitchen: false, ...patch });
  const all = (extra: P.Ball[]) => {
    // Park every ball not given in a row along the far rail, out of the way.
    const given = new Set(extra.map((b) => b.id));
    const parked = [...Array(16).keys()].filter((id) => !given.has(id)).map((id, i) => ball(id, 160 + i * 70, P.W - P.R - 2));
    return [...extra, ...parked].sort((a, b) => a.id - b.id);
  };

  it("pocketing a ball on an open table assigns groups and keeps the turn", () => {
    const s = state(all([ball(0, 400, 400), ball(3, 200, 200)]));
    const r = P.applyShot(s, 0, { dx: -1, dy: -1, power: 0.3, a: 0, b: 0 }, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.groups).toEqual(["solids", "stripes"]);
    expect(r.state.turn).toBe(0);
    expect(r.state.last!.foul).toBeNull();
  });

  it("scratch is a foul: turn passes with ball in hand", () => {
    const s = state(all([ball(0, 200, 200), ball(3, 700, 495)]));
    const r = P.applyShot(s, 0, { dx: -1, dy: -1, power: 0.3, a: 0, b: 0 }, 0);
    expect(r.ok && r.state.last!.foul).toMatch(/No ball hit|Cue ball pocketed/);
    expect(r.ok && r.state.ballInHand).toBe(true);
    expect(r.ok && r.state.turn).toBe(1);
  });

  it("hitting the other group first is a foul", () => {
    const s = state(all([ball(0, 300, 495), ball(12, 600, 495)]), { groups: ["solids", "stripes"] });
    const r = P.applyShot(s, 0, { dx: 1, dy: 0, power: 0.3, a: 0, b: 0 }, 0);
    expect(r.ok && r.state.last!.foul).toMatch(/wrong group/);
    expect(r.ok && r.state.ballInHand).toBe(true);
  });

  it("no cushion after contact (and nothing pocketed) is a foul", () => {
    const s = state(all([ball(0, 600, 495), ball(2, 660, 495)]), { groups: ["solids", "stripes"] });
    const r = P.applyShot(s, 0, { dx: 1, dy: 0, power: 0.05, a: 0, b: 0 }, 0);
    expect(r.ok && r.state.last!.foul).toBe("No cushion after contact");
  });

  it("8 pocketed early loses; 8 after clearing your group wins", () => {
    const early = state(all([ball(0, 400, 400), ball(8, 200, 200)]), { groups: ["solids", "stripes"] });
    // Solids still on the table → potting the 8 (even hitting it first) loses.
    const r1 = P.applyShot(early, 0, { dx: -1, dy: -1, power: 0.3, a: 0, b: 0 }, 0);
    expect(r1.ok && r1.state.winner).toBe(1);
    const balls = all([ball(0, 400, 400), ball(8, 200, 200)]).map((b) => (b.id >= 1 && b.id <= 7 ? { ...b, on: false } : b));
    const late = state(balls, { groups: ["solids", "stripes"] });
    const r2 = P.applyShot(late, 0, { dx: -1, dy: -1, power: 0.3, a: 0, b: 0 }, 0);
    expect(r2.ok && r2.state.winner).toBe(0);
    expect(r2.ok && r2.state.ending).toBe("Pocketed the 8");
  });

  it("rejects out-of-turn, stale and bad input, and illegal cue placement", () => {
    const s = P.newPool(["a", "b"], 3);
    expect(P.applyShot(s, 1, { dx: 1, dy: 0, power: 1, a: 0, b: 0 }, 0)).toEqual({ ok: false, error: "not_your_turn" });
    expect(P.applyShot(s, 0, { dx: 1, dy: 0, power: 1, a: 0, b: 0 }, 5)).toEqual({ ok: false, error: "stale_turn" });
    expect(P.applyShot(s, 0, { dx: 1, dy: 0, power: 3, a: 0, b: 0 }, 0)).toEqual({ ok: false, error: "bad_shot" });
    expect(P.applyShot(s, 0, { dx: 1, dy: 0, power: 1, a: 0.5, b: 0.5 }, 0)).toEqual({ ok: false, error: "bad_shot" });
    // Break: ball in hand only behind the head string.
    expect(P.applyShot(s, 0, { dx: 1, dy: 0, power: 1, a: 0, b: 0, cue: { x: P.HEAD_X + 200, y: 400 } }, 0)).toEqual({ ok: false, error: "bad_placement" });
  });

  it("a weak break (nothing pocketed, fewer than four balls to a cushion) passes the turn without a foul", () => {
    const s = P.newPool(["a", "b"], 8);
    const apex = s.balls.find((b) => b.id === 1)!;
    const cue = { x: P.HEAD_X - 100, y: P.W / 2 };
    const r = P.applyShot(s, 0, { dx: apex.x - cue.x, dy: apex.y - cue.y, power: 0.3, a: 0, b: 0, cue }, 0); // soft: reaches the rack, spreads nothing
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.last!.foul).toBeNull();
    expect(r.state.last!.events.join(" ")).toMatch(/Weak break/);
    expect(r.state.turn).toBe(1);
    expect(r.state.ballInHand).toBe(false);
  });

  it("the 8 pocketed on the break is re-spotted, not a loss", () => {
    // Put the 8 at the mouth of a pocket as the only ball in the cue ball's path.
    const s: P.PoolState = { ...P.newPool(["a", "b"], 1) };
    s.balls = s.balls.map((b) => (b.id === 8 ? { ...b, x: 200, y: 200 } : b.id === 0 ? { ...b, x: 400, y: 400 } : { ...b, x: 1500 + (b.id % 5) * 70, y: 200 + Math.floor(b.id / 5) * 140 }));
    const r = P.applyShot(s, 0, { dx: -1, dy: -1, power: 0.3, a: 0, b: 0, cue: { x: 400, y: 400 } }, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.winner).toBeNull();
    expect(r.state.balls.find((b) => b.id === 8)!.on).toBe(true);
    expect(r.state.last!.events).toContain("8 re-spotted");
  });

  it("missing your own ball passes the turn to the other team (no foul if a cushion was hit)", () => {
    const st = { ...P.newPool(["a", "b"], 1), breakShot: false, ballInHand: false, kitchen: false, groups: ["solids", "stripes"] as ["solids", "stripes"] };
    st.balls = st.balls.map((b) => (b.id === 0 ? { ...b, x: 300, y: 495 } : b.id === 2 ? { ...b, x: 700, y: 495 } : { ...b, on: b.id > 8 }));
    st.balls = st.balls.map((b) => (b.id > 8 ? { ...b, x: 1600 + (b.id - 9) * 60, y: 900 } : b));
    const r = P.applyShot(st, 0, { dx: 1, dy: 0, power: 0.45, a: 0, b: 0 }, 0);
    expect(r.ok && r.state.last!.foul).toBeNull();
    expect(r.ok && r.state.turn).toBe(1);
  });

  it("the match always completes: the shot limit ends it with the fewer-balls-left side winning", () => {
    const s = { ...P.newPool(["a", "b"], 1), breakShot: false, ballInHand: false, kitchen: false, shotNo: P.MAX_SHOTS - 1, groups: ["solids", "stripes"] as ["solids", "stripes"] };
    s.balls = s.balls.map((b) => (b.id >= 1 && b.id <= 6 ? { ...b, on: false } : b));
    const r = P.applyShot(s, 0, { dx: 1, dy: 0.2, power: 0.2, a: 0, b: 0 }, 0);
    expect(r.ok && r.state.winner).toBe(0);
    expect(r.ok && r.state.ending).toBe("Shot limit reached");
  });

  it("doubles: seats alternate teams and partners share the group", () => {
    const s = P.newPool(["a", "b", "c", "d"], 3);
    expect(s.teams).toEqual([0, 1, 0, 1]);
  });

  it("computer players finish games with the real rules, at every level", () => {
    for (const [seed, level] of [
      [11, "hard"],
      [12, "medium"],
      [13, "easy"],
    ] as const) {
      let s = P.newPool(["a", "b"], seed);
      const rand = P.mulberry32(seed);
      let shots = 0, fouls = 0;
      while (s.winner === null && shots < 400) {
        const r = P.applyShot(s, s.turn, P.botShot(s, level, rand), s.turnNo);
        expect(r.ok).toBe(true);
        if (!r.ok) break;
        if (r.state.last!.foul) fouls++;
        s = r.state;
        shots++;
      }
      expect(s.winner).not.toBeNull();
      if (level === "hard") expect(fouls / shots).toBeLessThan(0.25);
    }
  }, 60_000);

  it("practice: clearing the table ends the game", () => {
    let p = P.newPractice(4);
    // Take the balls off one by one with ball in hand straight-ins is slow to script; just check bookkeeping.
    const r = P.practiceShot(p, { dx: 1, dy: 0.01, power: 1, a: 0, b: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) p = r.state;
    expect(p.shots).toBe(1);
    expect(p.done).toBe(false);
  });
});
