/**
 * Coins and balls on the homepage table. A small, honest simulation (friction,
 * bounces, pockets), not a recording: every strike comes out a little
 * different. The real games have their own, far stricter rules in
 * packages/shared; nothing here decides a match.
 */
export interface Disc {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  m: number;
  /** Fell into a pocket, and where. */
  down: boolean;
}

export interface Tray {
  /** Half the playing area. */
  hw: number;
  hh: number;
  pockets: Array<[number, number]>;
  pocketR: number;
  /** Slowing down, in units per second per second. */
  friction: number;
  /** Speed kept after hitting the edge. */
  bounce: number;
}

const STEP = 1 / 240;

export const disc = (x: number, z: number, r: number, m = 1): Disc => ({ x, z, vx: 0, vz: 0, r, m, down: false });
export const moving = (ds: Disc[]) => ds.some((d) => !d.down && (d.vx !== 0 || d.vz !== 0));

/** Move everything on by `dt` seconds. Returns the hardest hit, for the sound. */
export function advance(ds: Disc[], tray: Tray, dt: number): { hit: number; pocketed: number } {
  let hit = 0;
  let pocketed = 0;
  for (let n = Math.max(1, Math.round(dt / STEP)); n > 0; n--) {
    for (const d of ds) {
      if (d.down || (d.vx === 0 && d.vz === 0)) continue;
      d.x += d.vx * STEP;
      d.z += d.vz * STEP;
      const v = Math.hypot(d.vx, d.vz);
      const k = Math.max(0, v - tray.friction * STEP) / v;
      d.vx = v * k < 0.02 ? 0 : d.vx * k;
      d.vz = v * k < 0.02 ? 0 : d.vz * k;
      if (tray.pockets.some(([px, pz]) => Math.hypot(d.x - px, d.z - pz) < tray.pocketR)) {
        d.down = true;
        d.vx = d.vz = 0;
        pocketed++;
        continue;
      }
      const lx = tray.hw - d.r, lz = tray.hh - d.r;
      if (Math.abs(d.x) > lx) {
        d.x = Math.sign(d.x) * lx;
        d.vx *= -tray.bounce;
      }
      if (Math.abs(d.z) > lz) {
        d.z = Math.sign(d.z) * lz;
        d.vz *= -tray.bounce;
      }
    }
    for (let i = 0; i < ds.length; i++) {
      const a = ds[i];
      if (a.down) continue;
      for (let j = i + 1; j < ds.length; j++) {
        const b = ds[j];
        if (b.down) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const gap = Math.hypot(dx, dz), touch = a.r + b.r;
        if (gap >= touch || gap === 0) continue;
        const nx = dx / gap, nz = dz / gap, w = a.m + b.m, over = touch - gap;
        a.x -= (nx * over * b.m) / w;
        a.z -= (nz * over * b.m) / w;
        b.x += (nx * over * a.m) / w;
        b.z += (nz * over * a.m) / w;
        const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (closing <= 0) continue;
        const push = (1.94 * closing) / w;
        a.vx -= push * b.m * nx;
        a.vz -= push * b.m * nz;
        b.vx += push * a.m * nx;
        b.vz += push * a.m * nz;
        hit = Math.max(hit, closing);
      }
    }
  }
  return { hit, pocketed };
}

/** Carrom's opening: the queen in the middle, six round her, twelve round those. */
export function carromSpots(r: number): Array<[number, number]> {
  const d = r * 2.02;
  const out: Array<[number, number]> = [[0, 0]];
  for (let i = 0; i < 6; i++) out.push([Math.cos((i * Math.PI) / 3) * d, Math.sin((i * Math.PI) / 3) * d]);
  for (let i = 0; i < 12; i++) {
    const far = i % 2 === 0 ? d * 2 : d * Math.sqrt(3);
    out.push([Math.cos((i * Math.PI) / 6) * far, Math.sin((i * Math.PI) / 6) * far]);
  }
  return out;
}

/** Pool's triangle, pointing at -x. */
export function rackSpots(r: number, x: number): Array<[number, number]> {
  const d = r * 2.02;
  const out: Array<[number, number]> = [];
  for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) out.push([x + row * d * 0.866, (i - row / 2) * d]);
  return out;
}
