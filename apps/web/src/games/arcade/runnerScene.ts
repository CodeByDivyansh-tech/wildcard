import { DECK_H, floorAt, RAMP, type Cell, type Deck, type Power, type RunState } from "@toli/shared/games/runner";
import { mulberry32 } from "@toli/shared/games/rng";

/*
 * Terrace Dash's renderer. Plain Canvas 2D with a real perspective camera
 * behind and above the runner, so the roof, the obstacles and the city below
 * share one consistent depth. Everything is drawn from the simulation state;
 * nothing here changes the rules.
 *
 * Cheap on purpose: the skyline is painted once per resize into an offscreen
 * tile, gradients are cached, and the per-frame work is a few hundred fills.
 */

const LANE_W = 2.6; // metres between lane centres (matches the rules' three lanes)
const ROOF_HALF = 3.9; // the roof's running surface: three lanes wide
const PARAPET = 0.5; // low wall at the roof edge
const FAR = 125; // metres drawn ahead
const CAM_BACK = 3.2; // camera distance behind the runner
const VIEW_W = 9.4; // metres of width that fill the screen at the runner

const C = {
  roof: "#4d5f7c",
  roofBand: "rgba(24,34,52,0.13)",
  roofFar: "#8da3c4",
  parapet: "#6f84a6",
  parapetTop: "#a7b8d3",
  laneLine: "rgba(248,247,242,0.65)",
  below: "#22304a",
  belowDeep: "#141c2b",
  ink: "#1c2738",
  block: ["#ef6a5e", "#ff958a", "#b8473e"],
  low: ["#f6c445", "#ffe08a", "#c3951f"],
  high: ["#9a8afb", "#c3b8ff", "#6f5fd6"],
  post: ["#3a4a63", "#55688a", "#2a3749"],
  coin: "#f8c94a",
  coinRim: "#c98a14",
};

export type Fx = {
  shake: number; // px, decays
  flash: number; // 0..1 red flash
  parts: Particle[];
  pops: Pop[];
  camX: number;
  lastT: number;
};
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string };
type Pop = { text: string; x: number; y: number; life: number; big?: boolean };

export function newFx(): Fx {
  return { shake: 0, flash: 0, parts: [], pops: [], camX: 0, lastT: 0 };
}

type View = {
  w: number;
  h: number;
  dpr: number;
  cx: number;
  horizon: number;
  f: number;
  camH: number;
  sky: CanvasGradient;
  below: CanvasGradient;
  roofGrad: CanvasGradient;
  haze: CanvasGradient;
  sunGlow: CanvasGradient;
  far: HTMLCanvasElement | null;
  mid: HTMLCanvasElement | null;
};

export class RunnerScene {
  private ctx: CanvasRenderingContext2D;
  private v: View | null = null;
  constructor(private canvas: HTMLCanvasElement, private calm: () => boolean) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  /** Call when the stage changes size or orientation. */
  resize(w: number, h: number) {
    if (w < 10 || h < 10) return;
    const dpr = Math.min(this.calm() ? 1.25 : 2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const ctx = this.ctx;
    const landscape = w > h * 1.15;
    const horizon = h * (landscape ? 0.4 : 0.35);
    const feet = h * (landscape ? 0.86 : 0.79);
    // Tall phones zoom in a little so the runner and obstacles stay big
    const tall = landscape ? 1.25 : Math.min(1, Math.max(0.84, 1.45 / (h / w)));
    const f = (w * CAM_BACK) / (VIEW_W * tall);
    const camH = ((feet - horizon) * CAM_BACK) / f;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#5fa9e6");
    sky.addColorStop(0.55, "#a8d4f4");
    sky.addColorStop(1, "#ffd7a6");
    const below = ctx.createLinearGradient(0, horizon, 0, h);
    below.addColorStop(0, "#5d6f8f");
    below.addColorStop(0.25, C.below);
    below.addColorStop(1, C.belowDeep);
    const roofGrad = ctx.createLinearGradient(0, horizon, 0, h);
    roofGrad.addColorStop(0, C.roofFar);
    roofGrad.addColorStop(0.18, "#6a7d9c");
    roofGrad.addColorStop(0.5, C.roof);
    roofGrad.addColorStop(1, "#43536d");
    const haze = ctx.createLinearGradient(0, horizon - h * 0.08, 0, horizon + h * 0.05);
    haze.addColorStop(0, "rgba(255,226,190,0)");
    haze.addColorStop(0.6, "rgba(255,226,190,0.55)");
    haze.addColorStop(1, "rgba(255,226,190,0)");
    const sunR = Math.min(w, h) * 0.075;
    const sx = w * 0.76, sy = horizon * 0.6;
    const sunGlow = ctx.createRadialGradient(sx, sy, sunR * 0.6, sx, sy, sunR * 3.4);
    sunGlow.addColorStop(0, "rgba(255,236,170,0.75)");
    sunGlow.addColorStop(1, "rgba(255,236,170,0)");
    this.v = { w, h, dpr, cx: w / 2, horizon, f, camH, sky, below, roofGrad, haze, sunGlow, far: null, mid: null };
    this.v.far = skyline(w, horizon, dpr, 0.55, 1, false);
    this.v.mid = skyline(w, horizon, dpr, 0.85, 2, !this.calm());
  }

  /** Screen position of a point on the roof (X across, Y up, z ahead of the runner), in CSS px. */
  private p(X: number, Y: number, z: number, camX: number) {
    const v = this.v!;
    const d = z + CAM_BACK;
    const k = v.f / Math.max(0.3, d);
    return { x: v.cx + (X - camX) * k, y: v.horizon + (v.camH - Y) * k, k };
  }

  draw(s: RunState, fx: Fx, now: number, running: boolean) {
    const v = this.v;
    if (!v) return;
    const ctx = this.ctx;
    const calm = this.calm();
    const dt = fx.lastT ? Math.min(0.05, (now - fx.lastT) / 1000) : 0.016;
    fx.lastT = now;

    // Lane position with an eased slide between lanes
    const t = Math.min(1, s.laneT / 7);
    const ease = calm ? 1 : 1 - (1 - t) * (1 - t);
    const lanePos = s.fromLane + (s.lane - s.fromLane) * ease;
    const runnerX = (lanePos - 1) * LANE_W;
    // Camera follows the runner part of the way, smoothly
    const targetCam = runnerX * 0.55;
    fx.camX += (targetCam - fx.camX) * Math.min(1, dt * 9);
    const camX = fx.camX;

    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    if (fx.shake > 0.3 && !calm) {
      ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
      fx.shake *= Math.pow(0.0015, dt);
    } else fx.shake = 0;

    // ---- sky, sun, city
    ctx.fillStyle = v.sky;
    ctx.fillRect(-20, -20, v.w + 40, v.horizon + 22);
    ctx.fillStyle = v.sunGlow;
    ctx.fillRect(0, 0, v.w, v.horizon);
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath();
    ctx.arc(v.w * 0.76, v.horizon * 0.6, Math.min(v.w, v.h) * 0.075, 0, Math.PI * 2);
    ctx.fill();
    blitTile(ctx, v.far, v, (s.dist * 0.6 + camX * 4) % 1e6);
    blitTile(ctx, v.mid, v, (s.dist * 1.6 + camX * 9) % 1e6);
    ctx.fillStyle = v.haze;
    ctx.fillRect(0, v.horizon - v.h * 0.08, v.w, v.h * 0.13);

    // ---- the drop: streets far below and neighbouring roofs
    ctx.fillStyle = v.below;
    ctx.fillRect(-20, v.horizon, v.w + 40, v.h - v.horizon + 20);
    this.neighbours(s, camX, calm);

    // ---- our roof
    const nearZ = -CAM_BACK + 0.35;
    this.quad(-ROOF_HALF, 0, nearZ, ROOF_HALF, 0, FAR, camX, v.roofGrad);
    // Roof tiles go by underfoot: the strongest sense of speed
    const band = 3;
    const startBand = Math.floor((s.dist + nearZ) / band);
    for (let i = startBand; (i * band - s.dist) < 70; i++) {
      if (i % 2) continue;
      const z0 = Math.max(nearZ, i * band - s.dist), z1 = i * band + band - s.dist;
      if (z1 <= nearZ) continue;
      this.quad(-ROOF_HALF, 0, z0, ROOF_HALF, 0, z1, camX, C.roofBand);
    }
    // Lane lines
    for (const lx of [-LANE_W / 2, LANE_W / 2]) {
      for (let i = Math.floor((s.dist + nearZ) / 5); i * 5 - s.dist < 95; i++) {
        const z0 = Math.max(nearZ, i * 5 - s.dist), z1 = i * 5 + 2.2 - s.dist;
        if (z1 <= nearZ) continue;
        this.quad(lx - 0.07, 0, z0, lx + 0.07, 0, z1, camX, C.laneLine);
      }
    }
    // Parapet walls along both edges
    for (const side of [-1, 1]) {
      const xi = side * ROOF_HALF, xo = side * (ROOF_HALF + 0.45);
      this.wallFace(xi, nearZ, FAR, camX);
      this.quadXY(xi, xo, PARAPET, nearZ, FAR, camX, C.parapetTop);
      ctx.strokeStyle = "rgba(28,39,56,0.25)";
      ctx.lineWidth = 1;
      for (let i = Math.ceil((s.dist + nearZ) / 4); i * 4 - s.dist < 60; i++) {
        const z = i * 4 - s.dist;
        const a = this.p(xi, 0, z, camX), b = this.p(xi, PARAPET, z, camX);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // ---- the streets between buildings
    for (const g of s.gaps) {
      const z0 = g.z - s.dist, z1 = z0 + g.len;
      if (z1 < nearZ + 0.1 || z0 > FAR) continue;
      const w = ROOF_HALF + 0.5, a = this.p(-w, 0, z1, camX), b = this.p(w, 0, z1, camX), deep = this.p(0, -14, z1, camX).y;
      this.quad(-w, 0, Math.max(nearZ, z0), w, 0, z1, camX, C.belowDeep);
      const n = this.p(0, 0, Math.max(nearZ, z0), camX).y;
      ctx.fillStyle = "#33445f"; // the front of the next building
      ctx.fillRect(a.x, a.y, b.x - a.x, Math.min(n, deep) - a.y);
      this.quad(-ROOF_HALF, 0, z1, ROOF_HALF, 0, z1 + 0.5, camX, "#f5f3ed");
      if (z0 > nearZ + 0.6) this.quad(-ROOF_HALF, 0, z0 - 0.5, ROOF_HALF, 0, z0, camX, C.low[0]);
    }

    // ---- obstacles, coins and the runner, far to near
    type Item = { z: number; fn: () => void };
    const items: Item[] = [];
    for (const row of s.rows) {
      const z = row.z - s.dist;
      if (z < nearZ + 0.4 || z > FAR) continue;
      row.cells.forEach((c, lane) => {
        if (c !== "none") items.push({ z, fn: () => this.obstacle(c, (lane - 1) * LANE_W, z, camX) });
      });
    }
    for (const coin of s.coinList) {
      const z = coin.z - s.dist;
      if (coin.taken || z < nearZ + 0.4 || z > 95) continue;
      items.push({ z, fn: () => this.coin((coin.lane - 1) * LANE_W, z, camX, s.tick + coin.z * 9, calm, coin.y) });
    }
    for (const d of s.decks) if (d.z1 - s.dist > nearZ + 0.4 && d.z0 - s.dist < FAR) items.push({ z: d.z1 - s.dist, fn: () => this.deck(d, s.dist, nearZ + 0.4, camX) });
    for (const g of s.pickups) {
      const z = g.z - s.dist;
      if (!g.taken && z > nearZ + 0.4 && z < 95) items.push({ z, fn: () => this.gift(g.kind, (g.lane - 1) * LANE_W, g.y + 0.2, z, camX) });
    }
    items.push({ z: 0.01, fn: () => this.runner(s, runnerX, lanePos, camX, running, calm, now) });
    items.sort((a, b) => b.z - a.z).forEach((it) => it.fn());

    // ---- speed lines once you're really moving
    if (!calm && running && !s.crashed && s.speed > 15) {
      const a = Math.min(0.5, (s.speed - 15) / 18);
      ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      const r0 = Math.max(v.w, v.h) * 0.42;
      for (let i = 0; i < 16; i++) {
        const ang = ((i * 137.5 + (s.tick % 7) * 23) % 360) * (Math.PI / 180);
        const r1 = r0 + ((i * 53 + s.tick * 11) % 120);
        const ex = Math.cos(ang), ey = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(v.cx + ex * r1, v.horizon + ey * r1);
        ctx.lineTo(v.cx + ex * (r1 + 60), v.horizon + ey * (r1 + 60));
        ctx.stroke();
      }
    }

    // ---- particles and pop-up text
    for (const pt of fx.parts) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 520 * dt;
      if (pt.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
    fx.parts = fx.parts.filter((p) => p.life > 0);
    ctx.textAlign = "center";
    for (const pop of fx.pops) {
      pop.life -= dt;
      const a = Math.max(0, Math.min(1, pop.life / 0.4));
      ctx.globalAlpha = a;
      ctx.font = `800 ${pop.big ? Math.round(Math.min(v.w, v.h) * 0.11) : 18}px Outfit, system-ui, sans-serif`;
      ctx.lineWidth = pop.big ? 6 : 4;
      ctx.strokeStyle = "rgba(28,39,56,0.85)";
      const y = pop.y - (pop.big ? 0 : (1.1 - pop.life) * 40);
      ctx.strokeText(pop.text, pop.x, y);
      ctx.fillStyle = pop.big ? "#ffffff" : "#ffe08a";
      ctx.fillText(pop.text, pop.x, y);
    }
    ctx.globalAlpha = 1;
    fx.pops = fx.pops.filter((p) => p.life > 0);

    if (fx.flash > 0.01) {
      ctx.fillStyle = `rgba(239,90,80,${(fx.flash * 0.45).toFixed(3)})`;
      ctx.fillRect(-20, -20, v.w + 40, v.h + 40);
      fx.flash *= Math.pow(0.02, dt);
    }
  }

  /** Where the runner's head is on screen, for effects. */
  runnerScreen(s: RunState, fx: Fx) {
    const lanePos = s.lane;
    const p = this.p((lanePos - 1) * LANE_W, 1.6, 0, fx.camX);
    return p;
  }
  coinScreen(lane: number, z: number, fx: Fx) {
    return this.p((lane - 1) * LANE_W, 0.95, z, fx.camX);
  }
  center() {
    const v = this.v;
    return v ? { x: v.cx, y: v.horizon * 0.55 } : { x: 0, y: 0 };
  }

  /* ---------------- pieces ---------------- */

  private quad(x0: number, y: number, z0: number, x1: number, _y: number, z1: number, camX: number, fill: string | CanvasGradient) {
    const a = this.p(x0, y, z0, camX), b = this.p(x1, y, z0, camX), c = this.p(x1, y, z1, camX), d = this.p(x0, y, z1, camX);
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }
  /** A horizontal strip at height Y between x0 and x1. */
  private quadXY(x0: number, x1: number, Y: number, z0: number, z1: number, camX: number, fill: string) {
    const a = this.p(x0, Y, z0, camX), b = this.p(x1, Y, z0, camX), c = this.p(x1, Y, z1, camX), d = this.p(x0, Y, z1, camX);
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }
  private wallFace(x: number, z0: number, z1: number, camX: number) {
    const a = this.p(x, 0, z0, camX), b = this.p(x, 0, z1, camX), c = this.p(x, PARAPET, z1, camX), d = this.p(x, PARAPET, z0, camX);
    const ctx = this.ctx;
    ctx.fillStyle = C.parapet;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }

  /** Lower roofs next door, sliding past: they give the drop its depth. */
  private neighbours(s: RunState, camX: number, calm: boolean) {
    const ctx = this.ctx;
    const seg = 24;
    for (const side of [-1, 1]) {
      const first = Math.floor((s.dist - 4) / seg);
      for (let i = first + 6; i >= first; i--) {
        const r = hash(i * 2 + (side > 0 ? 1 : 0));
        if (r < 0.18) continue; // a gap: a street
        const z0 = i * seg - s.dist + r * 4, z1 = z0 + seg * (0.55 + r * 0.35);
        if (z1 < -CAM_BACK + 0.4 || z0 > FAR) continue;
        const y = -6 - Math.floor(r * 6) * 1.8;
        const xi = side * (ROOF_HALF + 2.4 + r * 2), xo = side * (ROOF_HALF + 15 + r * 6);
        const zA = Math.max(-CAM_BACK + 0.4, z0);
        const fog = Math.min(1, Math.max(0, z0 / FAR));
        const top = mix([66, 84, 116], [160, 178, 206], fog * 0.9);
        const face = mix([38, 52, 78], [140, 160, 192], fog * 0.9);
        // Front face (towards us), from the roof down off screen
        const a = this.p(xi, y, zA, camX), b = this.p(xo, y, zA, camX);
        ctx.fillStyle = face;
        ctx.fillRect(Math.min(a.x, b.x), a.y, Math.abs(b.x - a.x), this.v!.h - a.y + 20);
        // Inner wall facing the street
        const c = this.p(xi, y, z1, camX);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(c.x, this.v!.h + 20);
        ctx.lineTo(a.x, this.v!.h + 20);
        ctx.closePath();
        ctx.fillStyle = mix([28, 40, 62], [120, 140, 172], fog * 0.9);
        ctx.fill();
        this.quadXY(xi, xo, y, zA, z1, camX, top);
        // Lit windows on the near faces make them read as buildings
        if (!calm && zA < 55 && zA > 4) {
          const wl = Math.min(xi, xo), wr = Math.max(xi, xo);
          for (let row = 0; row < 3; row++) {
            const wy = y - 1.6 - row * 2.6;
            for (let wx = wl + 1; wx < wr - 1; wx += 2.3) {
              const lit = hash(i * 97 + row * 13 + Math.round(wx * 3)) < 0.45;
              const q0 = this.p(wx, wy, zA, camX), q1 = this.p(wx + 1, wy - 1.2, zA, camX);
              if (q0.y > this.v!.h || q1.x < 0 || q0.x > this.v!.w) continue;
              ctx.fillStyle = lit ? "rgba(255,214,140,0.75)" : "rgba(14,20,32,0.45)";
              ctx.fillRect(q0.x, q0.y, q1.x - q0.x, q1.y - q0.y);
            }
          }
        }
        // Something on that roof now and then
        if (!calm && r > 0.55) {
          const bx = side * (ROOF_HALF + 5 + r * 3), bz = zA + 4 + r * 6;
          if (bz < z1 - 1) this.boxAt(bx - 0.9, bx + 0.9, y, y + 1.6 + r, bz, bz + 1.6, camX, [face, top, mix([30, 42, 64], [120, 140, 172], fog)]);
        }
      }
    }
  }

  private boxAt(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, camX: number, col: string[]) {
    const ctx = this.ctx;
    const f0 = this.p(x0, y0, z0, camX), f1 = this.p(x1, y1, z0, camX);
    const b0 = this.p(x0, y1, z1, camX), b1 = this.p(x1, y1, z1, camX);
    // Side face that the camera can see
    if (x1 < camX) {
      const a = this.p(x1, y0, z0, camX), b = this.p(x1, y0, z1, camX), c = this.p(x1, y1, z1, camX), d = this.p(x1, y1, z0, camX);
      ctx.fillStyle = col[2];
      poly(ctx, [a, b, c, d]);
    } else if (x0 > camX) {
      const a = this.p(x0, y0, z0, camX), b = this.p(x0, y0, z1, camX), c = this.p(x0, y1, z1, camX), d = this.p(x0, y1, z0, camX);
      ctx.fillStyle = col[2];
      poly(ctx, [a, b, c, d]);
    }
    // Top
    if (this.v!.camH > y1) {
      ctx.fillStyle = col[1];
      poly(ctx, [{ x: f0.x, y: f1.y }, { x: f1.x, y: f1.y }, b1, b0]);
    }
    // Front
    ctx.fillStyle = col[0];
    ctx.fillRect(f0.x, f1.y, f1.x - f0.x, f0.y - f1.y);
    return { x0: f0.x, x1: f1.x, top: f1.y, bottom: f0.y };
  }

  private obstacle(c: Cell, X: number, z: number, camX: number) {
    const ctx = this.ctx;
    const half = LANE_W / 2 - 0.16;
    const sh = this.p(X - half, 0, z - 0.2, camX), sh2 = this.p(X + half + 0.25, 0, z + 1.4, camX);
    ctx.fillStyle = "rgba(20,28,43,0.28)";
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.lineTo(this.p(X + half + 0.25, 0, z - 0.2, camX).x, sh.y);
    ctx.lineTo(sh2.x, sh2.y);
    ctx.lineTo(this.p(X - half, 0, z + 1.4, camX).x, sh2.y);
    ctx.fill();
    const k = this.p(X, 0, z, camX).k;
    const line = Math.max(1, k * 0.05);
    if (c === "block") {
      const r = this.boxAt(X - half, X + half, 0, 2.15, z, z + 1.1, camX, C.block);
      // Bricks
      ctx.strokeStyle = "rgba(120,30,26,0.45)";
      ctx.lineWidth = line;
      const rows = 5;
      for (let i = 1; i < rows; i++) {
        const y = r.top + ((r.bottom - r.top) * i) / rows;
        ctx.beginPath();
        ctx.moveTo(r.x0, y);
        ctx.lineTo(r.x1, y);
        ctx.stroke();
      }
      for (let i = 0; i < rows; i++) {
        const y0 = r.top + ((r.bottom - r.top) * i) / rows, y1 = y0 + (r.bottom - r.top) / rows;
        for (let j = 1; j < 3; j++) {
          const x = r.x0 + ((r.x1 - r.x0) * (j - (i % 2) * 0.5)) / 2.5;
          if (x <= r.x0 || x >= r.x1) continue;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x, y1);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = line * 1.4;
      ctx.strokeRect(r.x0, r.top, r.x1 - r.x0, r.bottom - r.top);
    } else if (c === "low") {
      const r = this.boxAt(X - half, X + half, 0, 0.8, z, z + 0.35, camX, C.low);
      // Hazard stripes: jump this one
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x0, r.top, r.x1 - r.x0, r.bottom - r.top);
      ctx.clip();
      ctx.fillStyle = C.ink;
      const hgt = r.bottom - r.top, wdt = r.x1 - r.x0, step = Math.max(6, wdt / 5);
      for (let x = r.x0 - hgt; x < r.x1; x += step * 2) {
        ctx.beginPath();
        ctx.moveTo(x, r.bottom);
        ctx.lineTo(x + step, r.bottom);
        ctx.lineTo(x + step + hgt, r.top);
        ctx.lineTo(x + hgt, r.top);
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = line * 1.4;
      ctx.strokeRect(r.x0, r.top, wdt, hgt);
    } else {
      // A bar on two posts: slide under it
      this.boxAt(X - half, X - half + 0.16, 0, 1.6, z, z + 0.16, camX, C.post);
      this.boxAt(X + half - 0.16, X + half, 0, 1.6, z, z + 0.16, camX, C.post);
      const r = this.boxAt(X - half, X + half, 1.12, 1.6, z, z + 0.25, camX, C.high);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = line * 1.4;
      ctx.strokeRect(r.x0, r.top, r.x1 - r.x0, r.bottom - r.top);
      // Down-arrows on the bar
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(1.2, line * 1.6);
      const hh = (r.bottom - r.top) * 0.28, mid = (r.top + r.bottom) / 2;
      for (const fx of [0.3, 0.5, 0.7]) {
        const x = r.x0 + (r.x1 - r.x0) * fx;
        ctx.beginPath();
        ctx.moveTo(x - hh, mid - hh * 0.6);
        ctx.lineTo(x, mid + hh * 0.6);
        ctx.lineTo(x + hh, mid - hh * 0.6);
        ctx.stroke();
      }
    }
  }

  /** A raised roof, with its ramp. */
  private deck(d: Deck, dist: number, near: number, camX: number) {
    const X = (d.lane - 1) * LANE_W, half = LANE_W / 2 - 0.1, top = d.z0 - dist + (d.ramp ? RAMP : 0), z0 = Math.max(near, top), z1 = Math.max(z0 + 0.1, d.z1 - dist);
    if (d.z1 - dist > near) this.boxAt(X - half, X + half, 0, DECK_H, z0, z1, camX, d.ramp || top < near ? ["#5b7ba0", "#9db7cf", "#4a6484"] : [C.block[0], "#9db7cf", "#4a6484"]);
    if (d.ramp && top > near) {
      const from = Math.max(near, d.z0 - dist), h = (DECK_H * (from - (d.z0 - dist))) / RAMP;
      const a = this.p(X - half, h, from, camX), b = this.p(X + half, h, from, camX), c = this.p(X + half, DECK_H, top, camX), e = this.p(X - half, DECK_H, top, camX);
      this.ctx.fillStyle = "#39b8ad";
      poly(this.ctx, [a, b, c, e]);
    }
  }
  private gift(kind: Power, X: number, y: number, z: number, camX: number) {
    const ctx = this.ctx, p = this.p(X, y, z, camX), r = 0.52 * p.k;
    if (r < 2) return;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.strokeStyle = { kite: "#e5533d", magnet: "#b8302a", umbrella: "#1f9e8f", double: "#3a9d55" }[kind];
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = `800 ${Math.round(r * 1.05)}px Outfit, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText({ kite: "K", magnet: "M", umbrella: "U", double: "×2" }[kind], p.x, p.y + r * 0.06);
    ctx.textBaseline = "alphabetic";
  }

  private coin(X: number, z: number, camX: number, phase: number, calm: boolean, y = 0.95) {
    const ctx = this.ctx;
    const p = this.p(X, y, z, camX);
    const g = this.p(X, 0, z, camX);
    const r = 0.34 * p.k;
    if (r < 0.8) return;
    ctx.fillStyle = "rgba(20,28,43,0.22)";
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, r * 0.8, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    const spin = calm ? 1 : Math.max(0.18, Math.abs(Math.cos(phase / 11)));
    if (!calm && z < 40) {
      ctx.fillStyle = "rgba(255,214,90,0.22)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = C.coinRim;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * spin, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.coin;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * spin * 0.78, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    if (spin > 0.45) {
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.ellipse(p.x - r * spin * 0.28, p.y - r * 0.3, r * spin * 0.16, r * 0.26, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private runner(s: RunState, X: number, lanePos: number, camX: number, running: boolean, calm: boolean, now: number) {
    const ctx = this.ctx;
    const ground = this.p(X, 0, 0, camX);
    const u = ground.k; // px per metre at the runner
    const jumpY = s.y, floor = floorAt(s, s.lane, s.dist), standing = this.p(X, floor ?? 0, 0, camX); // metres
    const sliding = s.slide > 0;
    const crashed = s.crashed;
    const moving = running && !crashed;
    const cadence = 4.2 - Math.min(1.6, (s.speed - 11) / 10);
    const ph = moving ? s.tick / cadence : 0;
    const swing = Math.sin(ph);
    const bob = moving && !calm && !sliding && !s.air ? Math.abs(Math.cos(ph)) * 0.06 : 0;
    const lean = (s.lane - s.fromLane) * (1 - Math.min(1, s.laneT / 7)) * 0.22 * (calm ? 0 : 1);

    // Shadow shrinks while you're in the air
    const shrink = floor === null ? 0 : 1 - Math.min(0.6, Math.max(0, jumpY - floor) / 2.4);
    ctx.fillStyle = "rgba(15,22,34,0.35)";
    ctx.beginPath();
    ctx.ellipse(standing.x, standing.y, 0.5 * u * shrink, 0.16 * u * shrink, 0, 0, Math.PI * 2);
    ctx.fill();

    if (s.power.umbrella) {
      ctx.strokeStyle = "rgba(110,240,220,0.75)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(ground.x, ground.y - (jumpY + 0.95) * u, 1.0 * u, 1.25 * u, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (s.safe > 0 && s.safe % 10 < 4 && !s.power.kite) return;
    const S = u * 1.18; // a touch larger than life so it reads on phones
    const hipY = ground.y - (sliding ? 0.42 : 0.92 + bob + jumpY) * S;
    ctx.save();
    ctx.translate(ground.x, hipY);
    if (crashed) {
      const age = Math.min(1, (now - (this.crashAt || now)) / 450);
      if (!this.crashAt) this.crashAt = now;
      ctx.translate(0, age * 0.4 * S);
      ctx.rotate(-age * 1.25);
    } else {
      this.crashAt = 0;
      ctx.rotate(lean + (sliding ? -0.85 : 0));
    }
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const navy = "#22314a", skin = "#e9b98f", hoodie = "#ff6f61", hoodieDark = "#d9534a", pants = "#2f4466", shoe = "#f5f3ed", sole = "#39b8ad";

    // Legs
    const leg = (dir: number) => {
      const kneeF = sliding ? 0.15 : s.air ? 0.55 : swing * dir * 0.45;
      const footF = sliding ? 0.05 : s.air ? 0.25 : -swing * dir * 0.3;
      const hx = dir * 0.13 * S;
      const kx = hx + dir * 0.03 * S, ky = (sliding ? 0.38 : 0.42 - Math.max(0, kneeF) * 0.18) * S;
      const fy = (sliding ? 0.72 : 0.86 - Math.max(0, kneeF) * 0.4 + footF * 0.1) * S;
      const fx = kx + (sliding ? dir * 0.05 * S : 0);
      ctx.strokeStyle = pants;
      ctx.lineWidth = 0.2 * S;
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(kx, ky * (sliding ? 1 : 1));
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.fillStyle = shoe;
      roundRect(ctx, fx - 0.11 * S, fy - 0.04 * S, 0.22 * S, 0.13 * S, 0.05 * S);
      ctx.fill();
      ctx.fillStyle = sole;
      ctx.fillRect(fx - 0.11 * S, fy + 0.06 * S, 0.22 * S, 0.035 * S);
    };
    leg(-1);
    leg(1);

    // Arms swing opposite the legs
    const arm = (dir: number) => {
      const a = s.air ? -1.0 : sliding ? 0.6 : -swing * dir * 0.7;
      ctx.strokeStyle = hoodieDark;
      ctx.lineWidth = 0.15 * S;
      const sx = dir * 0.27 * S, sy = -0.62 * S;
      const ex = sx + dir * 0.12 * S, ey = sy + 0.28 * S + a * 0.12 * S;
      const hx = ex + dir * 0.04 * S, hy = ey + 0.24 * S + a * 0.12 * S;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(hx, hy, 0.065 * S, 0, Math.PI * 2);
      ctx.fill();
    };
    arm(-1);
    arm(1);

    // Hoodie and backpack (we see the runner from behind)
    ctx.fillStyle = hoodie;
    roundRect(ctx, -0.29 * S, -0.78 * S, 0.58 * S, 0.84 * S, 0.14 * S);
    ctx.fill();
    ctx.fillStyle = navy;
    roundRect(ctx, -0.2 * S, -0.7 * S, 0.4 * S, 0.5 * S, 0.1 * S);
    ctx.fill();
    ctx.fillStyle = "#39b8ad";
    ctx.fillRect(-0.12 * S, -0.5 * S, 0.24 * S, 0.06 * S);
    ctx.fillStyle = hoodieDark;
    ctx.fillRect(-0.29 * S, -0.02 * S, 0.58 * S, 0.08 * S);

    // Head with a backwards cap
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(-0.2 * S, -0.92 * S, 0.06 * S, 0, Math.PI * 2);
    ctx.arc(0.2 * S, -0.92 * S, 0.06 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2a2730";
    ctx.beginPath();
    ctx.arc(0, -0.95 * S, 0.21 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#39b8ad";
    ctx.beginPath();
    ctx.arc(0, -1.0 * S, 0.215 * S, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#2a9d93";
    roundRect(ctx, -0.13 * S, -0.88 * S, 0.26 * S, 0.06 * S, 0.03 * S);
    ctx.fill();
    ctx.restore();

    // Crash stars
    if (crashed && !calm) {
      ctx.fillStyle = "#ffe08a";
      for (let i = 0; i < 3; i++) {
        const a = now / 220 + (i * Math.PI * 2) / 3;
        star(ctx, ground.x + Math.cos(a) * 0.45 * S, hipY - 1.25 * S + Math.sin(a) * 0.12 * S, 0.09 * S);
      }
    }
    // Dust when sliding
    if (sliding && moving && !calm && s.tick % 3 === 0) {
      this.dust.push({ x: ground.x + (Math.random() - 0.5) * 0.6 * u, y: ground.y, r: 0.08 * u, life: 0.35 });
    }
    this.dust = this.dust.filter((d) => (d.life -= 0.016) > 0);
    for (const d of this.dust) {
      ctx.fillStyle = `rgba(230,235,245,${(d.life * 1.4).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y - (0.35 - d.life) * 30, d.r * (1.6 - d.life * 2), 0, Math.PI * 2);
      ctx.fill();
    }
    void lanePos;
  }
  private crashAt = 0;
  private dust: { x: number; y: number; r: number; life: number }[] = [];
}

/* ---------------- helpers ---------------- */

function poly(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}
function hash(i: number) {
  let x = (i * 374761393) ^ 0x5bd1e995;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function mix(a: number[], b: number[], t: number) {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** A strip of city skyline painted once, then slid sideways as you run. */
function skyline(w: number, horizon: number, dpr: number, depth: number, seed: number, windows: boolean): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const tw = Math.max(640, Math.round(w * 1.6));
  const cv = document.createElement("canvas");
  cv.width = Math.round(tw * dpr);
  cv.height = Math.round(horizon * dpr);
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  const r = mulberry32(seed * 7919);
  const far = depth < 0.7;
  const base = far ? [150, 176, 214] : [86, 114, 162];
  let x = -10;
  while (x < tw) {
    const bw = (far ? 26 : 34) + r() * (far ? 40 : 52);
    const bh = horizon * (far ? 0.18 + r() * 0.3 : 0.12 + r() * 0.42);
    const shade = (r() - 0.5) * 16;
    ctx.fillStyle = `rgb(${base.map((v) => Math.round(v + shade)).join(",")})`;
    ctx.fillRect(x, horizon - bh, bw, bh + 1);
    // Roof details
    if (r() < 0.35) ctx.fillRect(x + bw * 0.3, horizon - bh - 8, 3, 8);
    if (!far && r() < 0.3) ctx.fillRect(x + bw * 0.15, horizon - bh - 5, bw * 0.35, 5);
    if (windows) {
      ctx.fillStyle = "rgba(255,228,160,0.55)";
      for (let wy = horizon - bh + 8; wy < horizon - 6; wy += 9) {
        for (let wx = x + 5; wx < x + bw - 6; wx += 8) if (r() < 0.32) ctx.fillRect(wx, wy, 3.5, 4);
      }
    }
    x += bw + (far ? 2 : 4) + r() * 6;
  }
  // Seamless wrap: copy the left edge onto the right
  return cv;
}

function blitTile(ctx: CanvasRenderingContext2D, tile: HTMLCanvasElement | null, v: View, offset: number) {
  if (!tile) return;
  const tw = tile.width / v.dpr;
  const o = ((offset % tw) + tw) % tw;
  ctx.drawImage(tile, -o, 0, tw, v.horizon);
  if (tw - o < v.w) ctx.drawImage(tile, tw - o, 0, tw, v.horizon);
}
