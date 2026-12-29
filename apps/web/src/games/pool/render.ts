import * as Pool from "@toli/shared/games/pool";

/*
 * Pool table renderer (Canvas 2D). Physics never lives here: this only draws
 * positions the shared simulation produced.
 *
 * - The table is a picture we modelled and lit beforehand from the same
 *   measurements; it is fitted once per size and copied every frame.
 * - Balls are real spheres: each pixel of a small sprite is lit by the three
 *   lamps over the table, mirrors them (and the cloth), and is coloured from the ball's own surface pattern, turned by an orientation matrix that
 *   rolls with the ball. A sprite is only redrawn while its ball moves.
 * - Portrait screens get the table turned 90°, so it fills a phone.
 */

export const RAIL = 62; // cushion rubber, mm
export const WOOD = 92; // wooden frame, mm
const FRAME = RAIL + WOOD;

export const BALL_COLORS: Record<number, [number, number, number]> = {
  0: [246, 243, 234],
  1: [236, 186, 38],
  2: [32, 76, 160],
  3: [204, 52, 46],
  4: [92, 52, 140],
  5: [232, 116, 34],
  6: [10, 82, 50],
  7: [128, 36, 40],
  8: [26, 26, 28],
};
/** Light is added up on plain amounts and turned back for the screen at the end. */
const PLAIN = Array.from({ length: 9 }, (_, i) => BALL_COLORS[i].map((c) => (c / 255) ** 2.2));
const SCREEN = Uint8Array.from({ length: 1024 }, (_, i) => Math.round(255 * (i / 1023) ** (1 / 2.2)));
const DOT = [0.55, 0.03, 0.025], WARM = [1.0, 0.95, 0.85], ROOM = [0.9, 0.95, 1.0], CLOTH = [0.02, 0.115, 0.055];
/** Three lamps hang in a row over the table, this high above the cloth (mm). The table's picture was lit by the same three. */
const LAMPS = [0.2, 0.5, 0.8].map((f) => Pool.L * f);
const LAMP_Z = 760;
/** 0 below the edge, 1 above it, softened over `h` on each side. */
const step = (x: number, edge: number, h: number) => Math.min(1, Math.max(0, (x - edge) / (2 * h) + 0.5));
function sample(d: Uint8ClampedArray, u: number, w: number) {
  const x = Math.max(0, Math.min(46, Math.floor(u))), y = Math.max(0, Math.min(46, Math.floor(w))), a = Math.min(1, Math.max(0, u - x)), b = Math.min(1, Math.max(0, w - y)), o = y * 48 + x;
  return ((d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + 48] * (1 - a) + d[o + 49] * a) * b) / 255;
}

let photo: HTMLImageElement | null = null;
/** The picture of the empty table, once it is here. */
function tablePicture() {
  if (!photo) {
    photo = new Image();
    photo.decoding = "async";
    photo.src = "/pool/table.webp";
  }
  return photo.complete && photo.naturalWidth ? photo : null;
}
let softly: HTMLCanvasElement | null = null;
/** A round shadow with a soft edge. */
function softSpot() {
  if (softly) return softly;
  const c = document.createElement("canvas"), g = c.getContext("2d")!, f = g.createRadialGradient(48, 48, 12, 48, 48, 48);
  c.width = c.height = 96;
  f.addColorStop(0, "rgba(3,14,8,1)");
  f.addColorStop(0.45, "rgba(3,14,8,.72)");
  f.addColorStop(0.75, "rgba(3,14,8,.24)");
  f.addColorStop(1, "rgba(3,14,8,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 96, 96);
  return (softly = c);
}

type Mat = number[]; // 3×3 row-major, body → world

export interface View {
  w: number; // css px
  h: number;
  dpr: number;
  portrait: boolean;
  scale: number; // px per mm
  ox: number; // css px of table origin (playing surface 0,0)
  oy: number;
}

export function fitView(w: number, h: number, dpr: number): View {
  const portrait = h > w * 1.08;
  const tw = Pool.L + 2 * FRAME, th = Pool.W + 2 * FRAME;
  const [sw, sh] = portrait ? [th, tw] : [tw, th];
  const scale = Math.min(w / sw, h / sh);
  return { w, h, dpr, portrait, scale, ox: (w - sw * scale) / 2, oy: (h - sh * scale) / 2 };
}

/** Table mm → canvas css px. */
export function toScreen(v: View, x: number, y: number): [number, number] {
  if (!v.portrait) return [v.ox + (x + FRAME) * v.scale, v.oy + (y + FRAME) * v.scale];
  // Turned 90° clockwise: the head rail (x = 0) at the bottom, so you break "up" the table.
  return [v.ox + (y + FRAME) * v.scale, v.oy + (Pool.L - x + FRAME) * v.scale];
}

/** Canvas css px → table mm. */
export function toTable(v: View, px: number, py: number): [number, number] {
  const u = (px - v.ox) / v.scale - FRAME, w = (py - v.oy) / v.scale - FRAME;
  if (!v.portrait) return [u, w];
  return [Pool.L - w, u];
}

export class PoolRenderer {
  private ctx: CanvasRenderingContext2D;
  private bg: HTMLCanvasElement | null = null;
  private bgKey = "";
  private sprites = new Map<number, { c: HTMLCanvasElement; key: string }>();
  private orient = new Map<number, Mat>();
  private lastPos = new Map<number, [number, number]>();
  private digits: Map<number, Uint8ClampedArray> = new Map();
  private drops: Array<{ id: number; x: number; y: number; px: number; py: number; t0: number }> = [];
  view!: View;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    // Start each ball turned a little differently so numbers aren't all identical.
    for (let id = 0; id < 16; id++) this.orient.set(id, rot([0, 0, 1], id * 0.7, rot([1, 0, 0], 0.5 + id * 0.37, [1, 0, 0, 0, 1, 0, 0, 0, 1])));
  }

  resize(w: number, h: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.view = fitView(w, h, dpr);
  }

  /** Roll the cosmetic orientation of each ball by how far it moved. */
  advance(balls: Array<{ id: number; x: number; y: number; on: boolean }>) {
    for (const b of balls) {
      if (!b.on) {
        this.lastPos.delete(b.id);
        continue;
      }
      const p = this.lastPos.get(b.id);
      this.lastPos.set(b.id, [b.x, b.y]);
      if (!p) continue;
      const dx = b.x - p[0], dy = b.y - p[1];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.01 || d > 400) continue;
      this.orient.set(b.id, rot([-dy / d, dx / d, 0], d / Pool.R, this.orient.get(b.id)!));
    }
  }

  /** A ball dropped: animate it sliding into the pocket. */
  drop(id: number, x: number, y: number, pocket: number) {
    const p = Pool.POCKETS[pocket];
    this.drops.push({ id, x, y, px: p.x, py: p.y, t0: performance.now() });
  }

  draw(balls: Array<{ id: number; x: number; y: number; on: boolean }>, overlay?: (ctx: CanvasRenderingContext2D, v: View) => void, underlay?: (ctx: CanvasRenderingContext2D, v: View) => void) {
    const { ctx, view: v } = this;
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    ctx.clearRect(0, 0, v.w, v.h);
    this.ensureTable();
    ctx.drawImage(this.bg!, 0, 0, v.w, v.h);
    underlay?.(ctx, v);
    const r = Pool.R * v.scale;
    // Shadows first: one from each of the three lamps over the table, and a dark spot where the ball touches the cloth.
    const soft = softSpot();
    const spot = (x: number, y: number, size: number, a: number) => {
      const [sx, sy] = toScreen(v, x, y), d = size * v.scale;
      ctx.globalAlpha = a;
      ctx.drawImage(soft, sx - d, sy - d, d * 2, d * 2);
    };
    for (const b of balls) {
      if (!b.on) continue;
      for (const lx of LAMPS) spot(b.x + ((b.x - lx) * Pool.R * 0.75) / LAMP_Z, b.y + ((b.y - Pool.W / 2) * Pool.R * 0.9) / LAMP_Z, Pool.R * 1.5, 0.34);
      spot(b.x, b.y, Pool.R * 1.42, 0.75);
    }
    ctx.globalAlpha = 1;
    for (const b of balls) {
      if (!b.on) continue;
      const [x, y] = toScreen(v, b.x, b.y);
      const s = this.sprite(b.id, r, b.x, b.y);
      ctx.drawImage(s, x - s.width / v.dpr / 2, y - s.height / v.dpr / 2, s.width / v.dpr, s.height / v.dpr);
    }
    // Pocket drops.
    const now = performance.now();
    this.drops = this.drops.filter((d) => now - d.t0 < 260);
    for (const d of this.drops) {
      const t = (now - d.t0) / 260;
      const x = d.x + (d.px - d.x) * t, y = d.y + (d.py - d.y) * t;
      const [sx, sy] = toScreen(v, x, y);
      const s = this.sprite(d.id, r, d.x, d.y);
      const k = 1 - t * 0.45;
      ctx.globalAlpha = 1 - t * 0.7;
      ctx.drawImage(s, sx - (s.width / v.dpr / 2) * k, sy - (s.height / v.dpr / 2) * k, (s.width / v.dpr) * k, (s.height / v.dpr) * k);
      ctx.globalAlpha = 1;
    }
    overlay?.(ctx, v);
  }

  /* ----------------------------------------------------------- the table */

  private ensureTable() {
    const v = this.view;
    const photo = tablePicture();
    const key = `${v.w}x${v.h}@${v.dpr}:${v.portrait}:${!!photo}`;
    if (this.bgKey === key && this.bg) return;
    this.bgKey = key;
    const c = document.createElement("canvas");
    c.width = Math.round(v.w * v.dpr);
    c.height = Math.round(v.h * v.dpr);
    const g = c.getContext("2d")!;
    g.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    const P = (x: number, y: number) => toScreen(v, x, y);
    const rect = (x0: number, y0: number, x1: number, y1: number) => {
      const [a, b] = P(x0, y0), [c2, d] = P(x1, y1);
      return [Math.min(a, c2), Math.min(b, d), Math.abs(c2 - a), Math.abs(d - b)] as const;
    };
    const s = v.scale;
    if (photo) {
      // The finished table: modelled and lit by us beforehand, from this same set of measurements.
      const tw = (Pool.L + 2 * FRAME) * s, th = (Pool.W + 2 * FRAME) * s;
      g.imageSmoothingQuality = "high";
      if (v.portrait) {
        g.translate(v.ox, v.oy + tw);
        g.rotate(-Math.PI / 2);
      } else g.translate(v.ox, v.oy);
      roundRect(g, 0.5, 0.5, tw - 1, th - 1, 53 * s);
      g.clip();
      g.drawImage(photo, 0, 0, tw, th);
      this.bg = c;
      return;
    }

    // Until it has arrived (or if it can't): a plain table drawn here.
    // Wood frame with a soft bevel and grain.
    const [fx, fy, fw, fh] = rect(-FRAME, -FRAME, Pool.L + FRAME, Pool.W + FRAME);
    g.fillStyle = "#5b3420";
    roundRect(g, fx, fy, fw, fh, 46 * s);
    g.fill();
    const wood = g.createLinearGradient(fx, fy, fx, fy + fh);
    wood.addColorStop(0, "#7a4a2c");
    wood.addColorStop(0.5, "#5e3621");
    wood.addColorStop(1, "#4a2a18");
    g.fillStyle = wood;
    roundRect(g, fx + 3 * s, fy + 3 * s, fw - 6 * s, fh - 6 * s, 42 * s);
    g.fill();
    g.save();
    roundRect(g, fx, fy, fw, fh, 46 * s);
    g.clip();
    g.globalAlpha = 0.09;
    g.strokeStyle = "#2a160b";
    for (let i = 0; i < 70; i++) {
      const t = (i * 0.618) % 1;
      g.lineWidth = 0.6 + (i % 3) * 0.4;
      g.beginPath();
      if (v.portrait) {
        const xx = fx + t * fw;
        g.moveTo(xx, fy);
        g.bezierCurveTo(xx + 6, fy + fh * 0.3, xx - 6, fy + fh * 0.7, xx + 3, fy + fh);
      } else {
        const yy = fy + t * fh;
        g.moveTo(fx, yy);
        g.bezierCurveTo(fx + fw * 0.3, yy + 6, fx + fw * 0.7, yy - 6, fx + fw, yy + 3);
      }
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;

    // Cushions: dark cloth strips with the pocket cut-outs.
    const [cx, cy, cw, ch] = rect(-RAIL, -RAIL, Pool.L + RAIL, Pool.W + RAIL);
    g.fillStyle = "#1d5a3c";
    roundRect(g, cx, cy, cw, ch, 18 * s);
    g.fill();

    // Cloth with the lamp's pool of light.
    const [px, py, pw, ph] = rect(0, 0, Pool.L, Pool.W);
    const light = g.createRadialGradient(px + pw / 2, py + ph / 2, 0, px + pw / 2, py + ph / 2, Math.max(pw, ph) * 0.62);
    light.addColorStop(0, "#3c8c5f");
    light.addColorStop(0.7, "#2f7a51");
    light.addColorStop(1, "#286b46");
    g.fillStyle = light;
    g.fillRect(px, py, pw, ph);
    // Faint cloth nap.
    g.globalAlpha = 0.045;
    g.fillStyle = "#000";
    for (let i = 0; i < 900; i++) {
      const a = (i * 0.7548776662) % 1, b = (i * 0.5698402910) % 1;
      g.fillRect(px + a * pw, py + b * ph, 1, 1);
    }
    g.globalAlpha = 1;
    // Cushion noses: a lighter line where rubber meets cloth.
    g.strokeStyle = "rgba(255,255,255,0.10)";
    g.lineWidth = Math.max(1, 3 * s);
    for (const r of Pool.RAIL_SEGMENTS) {
      const [a1, b1] = r.axis === "y" ? P(r.from, r.at) : P(r.at, r.from);
      const [a2, b2] = r.axis === "y" ? P(r.to, r.at) : P(r.at, r.to);
      g.beginPath();
      g.moveTo(a1, b1);
      g.lineTo(a2, b2);
      g.stroke();
    }

    // Pockets: the hole sits back in the rail, with a leather liner; only the mouth opens onto the cloth.
    for (const p of Pool.POCKETS) {
      const cxp = p.corner ? (p.x < 0 ? -30 : Pool.L + 30) : p.x;
      const cyp = p.corner ? (p.y < 0 ? -30 : Pool.W + 30) : p.y < 0 ? -40 : Pool.W + 40;
      const [x, y] = P(cxp, cyp);
      const rr = (p.corner ? 54 : 50) * s;
      g.fillStyle = "#2a1c12";
      g.beginPath();
      g.arc(x, y, rr + 9 * s, 0, Math.PI * 2);
      g.fill();
      const hole = g.createRadialGradient(x, y, rr * 0.1, x, y, rr);
      hole.addColorStop(0, "#050505");
      hole.addColorStop(0.85, "#0d0a08");
      hole.addColorStop(1, "#24190f");
      g.fillStyle = hole;
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
      g.fill();
    }
    // Cloth back over the hole edges, so the mouth is cut by the cushion jaws.
    g.save();
    g.beginPath();
    g.rect(px, py, pw, ph);
    g.clip();
    g.fillStyle = light;
    for (const p of Pool.POCKETS) {
      const cxp = p.corner ? (p.x < 0 ? -30 : Pool.L + 30) : p.x;
      const cyp = p.corner ? (p.y < 0 ? -30 : Pool.W + 30) : p.y < 0 ? -40 : Pool.W + 40;
      const [x, y] = P(cxp, cyp);
      g.beginPath();
      g.arc(x, y, (p.corner ? 63 : 59) * s, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // Dark mouths: the shadowed opening a ball rolls into.
    for (const p of Pool.POCKETS) {
      const [x, y] = P(p.x, p.y);
      const mouth = g.createRadialGradient(x, y, 0, x, y, (p.corner ? 58 : 54) * s);
      mouth.addColorStop(0, "rgba(0,0,0,0.85)");
      mouth.addColorStop(0.75, "rgba(0,0,0,0.55)");
      mouth.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = mouth;
      g.beginPath();
      g.arc(x, y, (p.corner ? 58 : 54) * s, 0, Math.PI * 2);
      g.fill();
    }
    // Diamonds on the wood.
    g.fillStyle = "#e9dfc6";
    const dia = (x: number, y: number) => {
      const [a, b] = P(x, y);
      const d = 9 * s;
      g.beginPath();
      g.moveTo(a, b - d);
      g.lineTo(a + d * 0.6, b);
      g.lineTo(a, b + d);
      g.lineTo(a - d * 0.6, b);
      g.closePath();
      g.fill();
    };
    for (let i = 1; i < 8; i++) if (i !== 4) {
      dia((Pool.L * i) / 8, -RAIL - WOOD * 0.5);
      dia((Pool.L * i) / 8, Pool.W + RAIL + WOOD * 0.5);
    }
    for (let i = 1; i < 4; i++) {
      dia(-RAIL - WOOD * 0.5, (Pool.W * i) / 4);
      dia(Pool.L + RAIL + WOOD * 0.5, (Pool.W * i) / 4);
    }
    // Head string and foot spot, faint like chalk.
    g.strokeStyle = "rgba(255,255,255,0.12)";
    g.lineWidth = 1;
    const [h1x, h1y] = P(Pool.HEAD_X, 0), [h2x, h2y] = P(Pool.HEAD_X, Pool.W);
    g.beginPath();
    g.moveTo(h1x, h1y);
    g.lineTo(h2x, h2y);
    g.stroke();
    const [fsx, fsy] = P(Pool.FOOT.x, Pool.FOOT.y);
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.beginPath();
    g.arc(fsx, fsy, Math.max(1.5, 7 * s), 0, Math.PI * 2);
    g.fill();
    this.bg = c;
  }

  /* -------------------------------------------------------- ball sprites */

  private sprite(id: number, rCss: number, atX: number, atY: number): HTMLCanvasElement {
    const v = this.view;
    const m = this.orient.get(id)!;
    const r = rCss * v.dpr;
    // The lamps show in a different spot on the ball as it crosses the table.
    const X = Math.round(atX / 45) * 45, Y = Math.round(atY / 45) * 45;
    const key = `${r.toFixed(2)}:${X},${Y}:${m.map((x) => x.toFixed(3)).join(",")}`;
    const hit = this.sprites.get(id);
    if (hit && hit.key === key) return hit.c;
    const size = Math.ceil(r * 2) + 2;
    const c = hit?.c && hit.c.width === size ? hit.c : document.createElement("canvas");
    if (c.width !== size) c.width = c.height = size;
    const g = c.getContext("2d")!;
    const img = g.createImageData(size, size);
    const data = img.data;
    const base = PLAIN[id > 8 ? id - 8 : id], ivory = PLAIN[0];
    const stripe = id > 8;
    const digit = id === 0 ? null : this.digit(id);
    const cx = size / 2, cy = size / 2, fine = 0.8 / r;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const nx = (px + 0.5 - cx) / r, ny = (py + 0.5 - cy) / r;
        const rr = nx * nx + ny * ny;
        if (rr > 1.1) continue;
        const nz = Math.sqrt(Math.max(0.0004, 1 - rr));
        const half = fine / Math.max(0.22, nz); // towards the rim a pixel covers more of the ball
        // Portrait: screen x is table y, screen y is −table x.
        const wx = v.portrait ? -ny : nx, wy = v.portrait ? nx : ny;
        // Surface normal in world → body coordinates (transpose of body→world).
        const bx = m[0] * wx + m[3] * wy + m[6] * nz;
        const by = m[1] * wx + m[4] * wy + m[7] * nz;
        const bz = m[2] * wx + m[5] * wy + m[8] * nz;
        // The pattern, with edges softened over a pixel.
        let white = 0, ink = 0, dot = 0;
        if (id === 0) {
          // A few small dots so you can see the cue ball's spin.
          dot = step(Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz)), 0.965, half * 0.5);
        } else {
          if (stripe) white = step(Math.abs(bz), 0.56, half);
          const ax = Math.abs(bx);
          if (ax > 0.76) {
            white = Math.max(white, step(ax, 0.8, half * 0.8));
            const sg = bx > 0 ? -1 : 1, u = ((by * sg) / 0.6) * 0.5 + 0.5, w2 = (-bz / 0.6) * 0.5 + 0.5;
            if (digit && u > 0.02 && u < 0.97 && w2 > 0.02 && w2 < 0.97) ink = sample(digit, u * 48 - 0.5, w2 * 48 - 0.5);
          }
        }
        // Light from the three lamps, from the room above, and thrown back by the cloth below.
        let lit = 0;
        for (const lx of LAMPS) {
          const dx = lx - X, dy = Pool.W / 2 - Y, d = Math.sqrt(dx * dx + dy * dy + LAMP_Z * LAMP_Z), q = (wx * dx + wy * dy + nz * LAMP_Z) / d;
          if (q > 0) lit += (q * LAMP_Z * LAMP_Z * LAMP_Z) / (d * d * d);
        }
        const up = 0.5 + 0.5 * nz, edge1 = 1 - nz, e2 = edge1 * edge1;
        // What the polish mirrors: a lamp, the dark room, or the cloth.
        const rz = 2 * nz * nz - 1, mirror = 0.045 + 0.955 * e2 * e2 * edge1;
        let glare = 0;
        if (rz > 0.02) {
          const kx = X + (2 * nz * wx * LAMP_Z) / rz, ky = Math.abs(Y + (2 * nz * wy * LAMP_Z) / rz - Pool.W / 2), blur = 60 + (half * 1900) / rz;
          for (const lx of LAMPS) glare = Math.max(glare, Math.min(1, Math.max(0, (175 - Math.abs(kx - lx)) / blur + 0.5)) * Math.min(1, Math.max(0, (125 - ky) / blur + 0.5)));
        }
        const i = (py * size + px) * 4, ground = rz < 0 ? Math.min(1, -rz * 4) : 0;
        for (let k = 0; k < 3; k++) {
          let a = base[k] * (1 - white) + ivory[k] * white;
          a = a * (1 - ink) + 0.012 * ink;
          if (id === 0) a = a * (1 - dot) + DOT[k] * dot;
          const light = lit * WARM[k] * 0.44 + 0.17 * up * ROOM[k] + (1 - up) * CLOTH[k] * 0.8;
          const seen = a * light * (1 - mirror) + mirror * (CLOTH[k] * 0.3 * ground + 0.015) + glare * WARM[k] * 0.8;
          data[i + k] = SCREEN[Math.min(1023, Math.max(0, (seen * 1023) | 0))];
        }
        // Anti-aliased edge.
        data[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (1 - Math.sqrt(rr)) * r + 0.5)));
      }
    }
    g.putImageData(img, 0, 0);
    this.sprites.set(id, { c, key });
    return c;
  }

  private digit(n: number): Uint8ClampedArray {
    const hit = this.digits.get(n);
    if (hit) return hit;
    const c = document.createElement("canvas");
    c.width = c.height = 48;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `800 ${n > 9 ? 26 : 31}px Manrope Variable, system-ui, sans-serif`;
    g.fillText(String(n), 24, 25.5);
    const d = g.getImageData(0, 0, 48, 48).data;
    const a = new Uint8ClampedArray(48 * 48);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    this.digits.set(n, a);
    return a;
  }
}

/** Rotate matrix m (body→world) by angle about a world axis. Cosmetic only. */
function rot(axis: [number, number, number], ang: number, m: Mat): Mat {
  const [x, y, z] = axis;
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
  const r = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
  // Re-orthonormalise now and then so rounding never skews the ball.
  return ortho(o);
}

function ortho(m: Mat): Mat {
  const a = [m[0], m[3], m[6]], b = [m[1], m[4], m[7]];
  const la = Math.sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2);
  a[0] /= la;
  a[1] /= la;
  a[2] /= la;
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  b[0] -= d * a[0];
  b[1] -= d * a[1];
  b[2] -= d * a[2];
  const lb = Math.sqrt(b[0] ** 2 + b[1] ** 2 + b[2] ** 2);
  b[0] /= lb;
  b[1] /= lb;
  b[2] /= lb;
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
