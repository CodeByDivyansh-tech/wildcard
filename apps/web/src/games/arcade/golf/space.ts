import * as G from "@toli/shared/games/golf";

/**
 * Where things are. The physics works on a flat 200 × 320 sheet; the picture
 * shows that sheet as a green two units wide. Nothing here changes a shot.
 */
export const UNIT = 100;
export const BALL = G.BALL_R / UNIT;
export const CUP = G.CUP_R / UNIT;
export const toWorld = (x: number, y: number): [x: number, z: number] => [(x - G.W / 2) / UNIT, (y - G.H / 2) / UNIT];
export const toCourse = (x: number, z: number) => ({ x: x * UNIT + G.W / 2, y: z * UNIT + G.H / 2 });

/** How deep the middle of a bunker lies. It only looks deep: sand slows the ball by the same rule as before. */
export const DEEP = 0.048;
/** Sand level in a bunker, below the turf. `x, y` on the course sheet. */
export function sandLevel(s: G.Rect, x: number, y: number) {
  const d = Math.min(x - s.x, s.x + s.w - x, y - s.y, s.y + s.h - y) / 13;
  if (d <= 0) return -0.012;
  const t = Math.min(1, d);
  return -0.012 - (DEEP - 0.012) * t * t * (3 - 2 * t);
}
/** What the ball rests on at this spot. */
export function level(hole: G.Hole, x: number, y: number) {
  let low = 0;
  for (const s of hole.sand) if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) low = Math.min(low, sandLevel(s, x, y));
  return low;
}

/** How much open sky a spot on the green sees: darker beside walls, borders and bumpers. 0–1. */
export function openness(hole: G.Hole, x: number, y: number) {
  const seen = (d: number, high: number) => 0.5 + 0.5 * Math.min(1, d / Math.sqrt(d * d + high * high));
  let a = seen(x, 9) * seen(G.W - x, 9) * seen(y, 9) * seen(G.H - y, 9);
  for (const r of hole.walls) {
    const dx = Math.max(r.x - x, 0, x - r.x - r.w), dy = Math.max(r.y - y, 0, y - r.y - r.h);
    a *= seen(Math.sqrt(dx * dx + dy * dy), 8);
  }
  for (const b of hole.bumpers) a *= 0.25 + 0.75 * seen(Math.max(0, Math.sqrt((x - b.x) ** 2 + (y - b.y) ** 2) - b.r * 0.9), 9);
  return a;
}

export interface Shot { pitch: number; far: number; aim: number; fov: number }
/** Where to stand so that the whole green, its frame and the flag are in the picture, whatever its shape. */
export function stand(aspect: number, high: number): Shot {
  // A tall picture looks down more steeply, so that the green fills it.
  const t = Math.min(1, Math.max(0, (aspect - 0.6) / 0.7)), pitch = 0.92 - 0.2 * t, fov = 0.5;
  const tanV = Math.tan(fov / 2), tanH = tanV * aspect, sin = Math.sin(pitch), cos = Math.cos(pitch);
  const must = [[1.16, 0.05, 1.75], [1.16, 0.05, -1.75], [0.95, high, -1.35]];
  const fits = (far: number, aim: number) => {
    let left = 0, up = -9, down = 9;
    for (const [x, y, z] of must) {
      const dy = y, dz = z - aim, along = far - (dy * sin + dz * cos), over = dy * cos - dz * sin;
      left = Math.max(left, x / (along * tanH));
      up = Math.max(up, over / (along * tanV));
      down = Math.min(down, over / (along * tanV));
    }
    return { left, up, down };
  };
  let far = 4, aim = 0;
  for (let i = 0; i < 60; i++) {
    const f = fits(far, aim);
    // The near edge sits just inside the bottom of the picture; what is left over shows the place behind.
    aim += (-0.965 - f.down) * 0.8;
    const worst = Math.max(f.left / 0.985, f.up / (0.93 - 0.27 * t));
    far *= 1 + (worst - 1) * 0.5;
  }
  return { pitch, far, aim, fov };
}
