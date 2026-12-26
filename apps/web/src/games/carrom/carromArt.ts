import * as Carrom from "@toli/shared/games/carrom";

/*
 * Carrom board and pieces (Canvas 2D). Drawing only: positions come from the
 * shared physics. The board (frame, plywood, markings, pockets) is drawn once
 * per size into an offscreen canvas; coins are shaded wooden discs with turned
 * grooves and a soft shadow.
 */

const S = Carrom.SIZE;
const C = Carrom.C;
export const FRAME = 34;

let cache: { key: string; c: HTMLCanvasElement } | null = null;

/** The whole board in board units (−FRAME … S+FRAME), at `k` device px per unit. */
export function boardImage(k: number): HTMLCanvasElement {
  const px = Math.round((S + 2 * FRAME) * k);
  const key = `${px}`;
  if (cache?.key === key) return cache.c;
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d")!;
  g.setTransform(k, 0, 0, k, FRAME * k, FRAME * k);

  // Frame: dark hardwood with a lighter bevel on the inside edge.
  const frame = g.createLinearGradient(-FRAME, -FRAME, S + FRAME, S + FRAME);
  frame.addColorStop(0, "#4a2817");
  frame.addColorStop(0.5, "#5d3420");
  frame.addColorStop(1, "#3c2012");
  g.fillStyle = frame;
  round(g, -FRAME, -FRAME, S + 2 * FRAME, S + 2 * FRAME, 30);
  g.fill();
  g.save();
  round(g, -FRAME, -FRAME, S + 2 * FRAME, S + 2 * FRAME, 30);
  g.clip();
  g.globalAlpha = 0.12;
  g.strokeStyle = "#1c0d05";
  for (let i = 0; i < 60; i++) {
    const t = (i * 0.618034) % 1;
    g.lineWidth = 0.6 + (i % 3) * 0.5;
    g.beginPath();
    const y = -FRAME + t * (S + 2 * FRAME);
    g.moveTo(-FRAME, y);
    g.bezierCurveTo(S * 0.3, y + 5, S * 0.7, y - 5, S + FRAME, y + 2);
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1;
  g.strokeStyle = "rgba(255,226,180,0.18)";
  g.lineWidth = 3;
  g.strokeRect(-1.5, -1.5, S + 3, S + 3);

  // Playing surface: pale plywood under one lamp, with a fine grain.
  const light = g.createRadialGradient(C, C * 0.92, 40, C, C, S * 0.72);
  light.addColorStop(0, "#f3dcab");
  light.addColorStop(0.65, "#e9cc93");
  light.addColorStop(1, "#d9b77a");
  g.fillStyle = light;
  g.fillRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.rect(0, 0, S, S);
  g.clip();
  g.globalAlpha = 0.07;
  g.strokeStyle = "#7a5326";
  for (let i = 0; i < 140; i++) {
    const t = (i * 0.7548776) % 1;
    g.lineWidth = 0.4 + (i % 4) * 0.25;
    g.beginPath();
    const x = t * S;
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 4, S * 0.33, x - 4, S * 0.66, x + 2, S);
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1;

  // Markings in dark ink, red discs at the baseline ends.
  const ink = "#3a2616";
  const red = "#b8352b";
  g.strokeStyle = ink;
  for (let side = 0; side < 4; side++) {
    const a = Carrom.strikerSpot(side, -1), b = Carrom.strikerSpot(side, 1);
    g.lineWidth = 1.6;
    for (const d of [-Carrom.STRIKER_R, Carrom.STRIKER_R]) {
      g.beginPath();
      g.moveTo(a.x + a.fx * d, a.y + a.fy * d);
      g.lineTo(b.x + b.fx * d, b.y + b.fy * d);
      g.stroke();
    }
    for (const e of [a, b]) {
      g.beginPath();
      g.arc(e.x, e.y, Carrom.STRIKER_R, 0, Math.PI * 2);
      g.fillStyle = red;
      g.fill();
      g.lineWidth = 1.6;
      g.stroke();
      g.beginPath();
      g.arc(e.x, e.y, Carrom.STRIKER_R * 0.55, 0, Math.PI * 2);
      g.strokeStyle = "rgba(255,230,200,0.6)";
      g.lineWidth = 1;
      g.stroke();
      g.strokeStyle = ink;
    }
  }
  // Corner arrows: from near each pocket toward the centre, ending in an arc.
  for (const [px, py] of Carrom.POCKETS) {
    const dx = Math.sign(C - px), dy = Math.sign(C - py);
    const x0 = px + dx * 48, y0 = py + dy * 48, x1 = px + dx * 172, y1 = py + dy * 172;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + dx * 12, y0);
    g.moveTo(x0, y0);
    g.lineTo(x0, y0 + dy * 12);
    g.stroke();
    g.beginPath();
    g.arc(x1 + dx * 14, y1 + dy * 14, 20, 0, Math.PI * 2);
    g.stroke();
  }
  // Centre: double ring, red bull, and an eight-point design.
  g.lineWidth = 1.6;
  for (const r of [86, 80]) {
    g.beginPath();
    g.arc(C, C, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8, r = i % 2 ? 26 : 72;
    const x = C + Math.cos(a) * r, y = C + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.lineWidth = 1.1;
  g.stroke();
  g.beginPath();
  g.arc(C, C, 18, 0, Math.PI * 2);
  g.fillStyle = red;
  g.fill();
  g.stroke();

  // Pockets: dark holes with a shadowed lip.
  for (const [x, y] of Carrom.POCKETS) {
    g.beginPath();
    g.arc(x, y, Carrom.POCKET_R + 3, 0, Math.PI * 2);
    g.fillStyle = "rgba(60,30,10,0.45)";
    g.fill();
    const hole = g.createRadialGradient(x - 3, y - 3, 2, x, y, Carrom.POCKET_R);
    hole.addColorStop(0, "#050302");
    hole.addColorStop(0.8, "#140b06");
    hole.addColorStop(1, "#2e1a0e");
    g.fillStyle = hole;
    g.beginPath();
    g.arc(x, y, Carrom.POCKET_R, 0, Math.PI * 2);
    g.fill();
  }
  cache = { key, c };
  return c;
}

const COIN: Record<string, { base: string; hi: string; lo: string; groove: string }> = {
  w: { base: "#f1e6cc", hi: "#fffaf0", lo: "#cdbb94", groove: "rgba(120,90,40,0.35)" },
  b: { base: "#2e2622", hi: "#5a4c44", lo: "#120e0c", groove: "rgba(255,240,220,0.18)" },
  q: { base: "#b8302a", hi: "#e3625a", lo: "#7a1914", groove: "rgba(255,220,200,0.3)" },
};

/** A shaded coin or striker. `ring` colours the striker's band (or flags an illegal spot). */
export function piece(g: CanvasRenderingContext2D, x: number, y: number, kind: string, ring?: string, alpha = 1) {
  const striker = kind === "s";
  const r = striker ? Carrom.STRIKER_R : Carrom.COIN_R;
  g.globalAlpha = alpha * 0.32;
  g.fillStyle = "#2a1707";
  g.beginPath();
  g.ellipse(x + r * 0.16, y + r * 0.24, r * 1.02, r * 0.98, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = alpha;
  const c = striker ? { base: "#f4f0e6", hi: "#ffffff", lo: "#c9c2b2", groove: "rgba(0,0,0,0.12)" } : COIN[kind];
  const body = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  body.addColorStop(0, c.hi);
  body.addColorStop(0.55, c.base);
  body.addColorStop(1, c.lo);
  g.fillStyle = body;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  // Turned grooves.
  g.strokeStyle = c.groove;
  g.lineWidth = 1;
  for (const f of striker ? [0.82, 0.3] : [0.72, 0.42]) {
    g.beginPath();
    g.arc(x, y, r * f, 0, Math.PI * 2);
    g.stroke();
  }
  if (striker) {
    g.strokeStyle = ring ?? "#315c45";
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(x, y, r * 0.6, 0, Math.PI * 2);
    g.stroke();
  }
  // Edge and lacquer highlight.
  g.strokeStyle = "rgba(0,0,0,0.35)";
  g.lineWidth = 0.8;
  g.beginPath();
  g.arc(x, y, r - 0.4, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.28)";
  g.beginPath();
  g.ellipse(x - r * 0.32, y - r * 0.38, r * 0.32, r * 0.16, -0.6, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
