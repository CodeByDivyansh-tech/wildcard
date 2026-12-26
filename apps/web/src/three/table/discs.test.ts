import { describe, expect, it } from "vitest";
import { advance, carromSpots, disc, moving, rackSpots, type Tray } from "./discs";

const tray: Tray = { hw: 2, hh: 2, pockets: [[1.9, 1.9]], pocketR: 0.25, friction: 3, bounce: 0.7 };
const settle = (ds: ReturnType<typeof disc>[], t = tray) => {
  let s = 0;
  for (; s < 20 && moving(ds); s += 1 / 60) advance(ds, t, 1 / 60);
  return s;
};

describe("coins and balls on the homepage table", () => {
  it("a head-on hit passes the speed on, and nothing gains energy", () => {
    const a = disc(-1, 0, 0.15), b = disc(0, 0, 0.15);
    a.vx = 5;
    const r = { hit: 0 };
    for (let i = 0; i < 20 && !r.hit; i++) r.hit = advance([a, b], tray, 1 / 60).hit;
    expect(r.hit).toBeGreaterThan(3);
    expect(b.vx).toBeGreaterThan(a.vx * 5);
    expect(a.vx ** 2 + b.vx ** 2).toBeLessThan(25);
  });

  it("everything stays inside the frame and comes to rest", () => {
    for (let n = 0; n < 40; n++) {
      const ds = [...carromSpots(0.15).map(([x, z]) => disc(x, z, 0.15)), disc(0.55, 1.49, 0.21, 2.6)];
      const s = ds[19];
      s.vx = -5 + Math.random() * 2;
      s.vz = -16;
      expect(settle(ds)).toBeLessThan(6);
      for (const d of ds) if (!d.down) expect(Math.max(Math.abs(d.x), Math.abs(d.z))).toBeLessThanOrEqual(2);
      expect(ds.filter((d) => Math.hypot(d.x, d.z) > 0.8).length).toBeGreaterThan(5); // it really breaks the cluster
    }
  });

  it("a coin that reaches a pocket goes down and stops", () => {
    const d = disc(1, 1, 0.1);
    d.vx = d.vz = 4;
    expect(advance([d], tray, 0.5).pocketed).toBe(1);
    expect(d.down && !moving([d])).toBe(true);
  });

  it("the opening layouts have the right pieces, and none overlap", () => {
    for (const [spots, n, r] of [[carromSpots(0.15), 19, 0.15], [rackSpots(0.135, 1), 15, 0.135]] as const) {
      expect(spots.length).toBe(n);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1])).toBeGreaterThanOrEqual(2 * r);
    }
  });
});
