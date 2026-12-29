import * as Carrom from "@toli/shared/games/carrom";

/*
 * Carrom board and pieces (Canvas 2D). Drawing only: positions come from the
 * shared physics. The bare board (hardwood frame, lacquered plywood, netted
 * pockets) and the four kinds of piece are pictures we modelled and lit
 * beforehand; the markings are printed on here, from the numbers the rules
 * use, so they are sharp at every size. Until the pictures arrive, or if they
 * can't, a plain board is drawn instead.
 */

const S = Carrom.SIZE;
const C = Carrom.C;
export const FRAME = 34;

const pictures = new Map<string, HTMLImageElement>();
/** A finished picture, once it is here. */
function picture(name: string) {
  let im = pictures.get(name);
  if (!im) {
    im = new Image();
    im.decoding = "async";
    im.src = `/carrom/${name}.webp`;
    pictures.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

let cache: { key: string; c: HTMLCanvasElement } | null = null;

/** The whole board in board units (−FRAME … S+FRAME), at `k` device px per unit. */
export function boardImage(k: number): HTMLCanvasElement {
  const px = Math.round((S + 2 * FRAME) * k);
  const photo = picture("board");
  const key = `${px}:${!!photo}`;
  if (cache?.key === key) return cache.c;
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d")!;
  g.setTransform(k, 0, 0, k, FRAME * k, FRAME * k);
  if (photo) {
    g.imageSmoothingQuality = "high";
    g.drawImage(photo, -FRAME, -FRAME, S + 2 * FRAME, S + 2 * FRAME);
    markings(g);
    cache = { key, c };
    return c;
  }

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

/** The printed design. Ink darkens the wood instead of covering it, so the grain shows through. */
function markings(g: CanvasRenderingContext2D) {
  const ink = "#2b1a10", red = "#c03a2a", r0 = Carrom.STRIKER_R;
  const ring = (x: number, y: number, r: number, w: number, colour = ink) => { g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); };
  const disc = (x: number, y: number, r: number, colour: string) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  g.save();
  g.globalCompositeOperation = "multiply";
  g.lineCap = "round";
  g.lineJoin = "round";
  // Two red circles share each corner: painted as one shape, so the ink isn't doubled where they meet.
  g.fillStyle = red;
  g.beginPath();
  for (let side = 0; side < 4; side++)
    for (const end of [-1, 1]) {
      const e = Carrom.strikerSpot(side, end);
      g.moveTo(e.x + r0 * 0.74, e.y);
      g.arc(e.x, e.y, r0 * 0.74, 0, Math.PI * 2);
    }
  g.fill();
  for (let side = 0; side < 4; side++) {
    const a = Carrom.strikerSpot(side, -1), b = Carrom.strikerSpot(side, 1);
    g.strokeStyle = ink;
    // The outer line is the heavy one, as on a tournament board.
    for (const [d, w] of [[-r0, 3], [r0, 1.4]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(a.x + a.fx * d, a.y + a.fy * d);
      g.lineTo(b.x + b.fx * d, b.y + b.fy * d);
      g.stroke();
    }
    for (const e of [a, b]) {
      ring(e.x, e.y, r0, 1.5);
      ring(e.x, e.y, r0 * 0.74, 1.1);
      ring(e.x, e.y, r0 * 0.4, 0.8, "#8c2318");
    }
  }
  // From each pocket towards the centre: a long arrow that ends in a loop.
  for (const [px, py] of Carrom.POCKETS) {
    const dx = Math.sign(C - px), dy = Math.sign(C - py), at = (d: number) => [px + dx * d, py + dy * d] as const;
    const [x0, y0] = at(40), [x1, y1] = at(172);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.beginPath();
    g.moveTo(x0 - dx * 3, y0 - dy * 3);
    g.lineTo(x0 + dx * 13, y0 + dy * 3);
    g.lineTo(x0 + dx * 8, y0 + dy * 8);
    g.lineTo(x0 + dx * 3, y0 + dy * 13);
    g.closePath();
    g.fill();
    const mid = Math.atan2(dy, dx), cx = x1 + dx * 16, cy = y1 + dy * 16;
    g.beginPath();
    g.arc(cx, cy, 22, mid + Math.PI + 0.32, mid + Math.PI * 3 - 0.32);
    g.stroke();
    for (const e of [mid + Math.PI + 0.32, mid + Math.PI - 0.32]) disc(cx + Math.cos(e) * 22, cy + Math.sin(e) * 22, 2.6, ink);
  }
  // The centre: two rings, a star of eight points with one half of each point filled, and the queen's circle.
  ring(C, C, 88, 2.4);
  ring(C, C, 81, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, long = i % 2 ? 58 : 78, p = (t: number, r: number) => [C + Math.cos(t) * r, C + Math.sin(t) * r] as const;
    const [tx, ty] = p(a, long), [lx, ly] = p(a - Math.PI / 8, 27), [rx, ry] = p(a + Math.PI / 8, 27), [bx, by] = p(a, 18);
    for (const [ex, ey, fill] of [[lx, ly, i % 2 ? ink : red], [rx, ry, ""]] as const) {
      g.beginPath();
      g.moveTo(tx, ty);
      g.lineTo(ex, ey);
      g.lineTo(bx, by);
      g.closePath();
      if (fill) { g.fillStyle = fill; g.fill(); }
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.stroke();
    }
    disc(...p(a + Math.PI / 8, 66), 3, i % 2 ? red : ink);
  }
  disc(C, C, 17, red);
  ring(C, C, 17, 1.6);
  ring(C, C, 12.5, 0.8, "#7c1d13");
  g.restore();
}

/** Where each kind stands in the picture of the pieces, and how much wider its square is than the piece. */
const ORDER = "wbqs", SQUARE = 256, ROOM = 1.12;
const cut = new Map<string, HTMLCanvasElement>();
/** One piece at the size it is needed, made smaller in steps so that its fine rings don't break up. */
function sprite(kind: string, px: number) {
  const key = `${kind}${px}`, hit = cut.get(key);
  if (hit) return hit;
  const all = picture("pieces");
  if (!all) return null;
  let from: CanvasImageSource = all, sx = ORDER.indexOf(kind) * SQUARE, size = SQUARE, c: HTMLCanvasElement;
  do {
    const next = size > px * 2 ? size / 2 : px;
    c = document.createElement("canvas");
    c.width = c.height = next;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(from, sx, 0, size, size, 0, 0, next, next);
    from = c;
    sx = 0;
    size = next;
  } while (size > px);
  if (cut.size > 40) cut.clear();
  cut.set(key, c);
  return c;
}
let shade: HTMLCanvasElement | null = null;
function shadow() {
  if (shade) return shade;
  const c = document.createElement("canvas"), g = c.getContext("2d")!, f = g.createRadialGradient(48, 48, 26, 48, 48, 48);
  c.width = c.height = 96;
  f.addColorStop(0, "rgba(38,18,4,.8)");
  f.addColorStop(0.45, "rgba(38,18,4,.42)");
  f.addColorStop(1, "rgba(38,18,4,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 96, 96);
  return (shade = c);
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
  const t = g.getTransform(), k = Math.hypot(t.a, t.b), im = sprite(kind, Math.max(8, Math.round(r * 2 * ROOM * k)));
  if (im) {
    // The board may be turned towards you, but the lamp stays where it is.
    const turn = Math.atan2(t.b, t.a);
    g.save();
    g.translate(x, y);
    g.rotate(-turn);
    g.globalAlpha = alpha;
    g.drawImage(shadow(), r * (0.13 - 1.34), r * (0.19 - 1.34), r * 2.68, r * 2.68);
    g.drawImage(im, -r * ROOM, -r * ROOM, r * 2 * ROOM, r * 2 * ROOM);
    if (striker) {
      // The coloured band let into the striker; it turns red where you may not place it.
      g.strokeStyle = ring ?? "#2f6b4f";
      g.lineWidth = r * 0.17;
      g.beginPath();
      g.arc(0, 0, r * 0.6, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,.28)";
      g.lineWidth = r * 0.04;
      g.beginPath();
      g.arc(0, 0, r * 0.6, Math.PI * 1.05, Math.PI * 1.55);
      g.stroke();
    }
    g.restore();
    return;
  }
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
