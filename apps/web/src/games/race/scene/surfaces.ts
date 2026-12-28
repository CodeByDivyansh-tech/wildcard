import * as THREE from "three";

/**
 * Every surface in the race is made here in code: road grain, grass, sand,
 * leaves, smoke, signs and the sky. Nothing to download, nothing to license.
 */

type RGB = [number, number, number];

/** The same "random" numbers every time, so everyone sees the same place. */
export function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const noiseCache = new Map<string, Float32Array>();
/** Cloudy noise from 0 to 1 that repeats without a seam. `bumps` = how many across one tile. */
function noise(size: number, bumps: number, layers: number, seed: number, fade = 0.5): Float32Array {
  const key = [size, bumps, layers, seed, fade].join();
  const known = noiseCache.get(key);
  if (known) return known;
  const out = new Float32Array(size * size);
  let amp = 1, total = 0, p = bumps;
  for (let o = 0; o < layers && p <= size; o++, p *= 2, amp *= fade) {
    const rnd = seeded(seed + o * 131);
    const g = new Float32Array(p * p);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    const k = p / size;
    // Where each column falls between two bumps, worked out once per layer.
    const x0 = new Int32Array(size), x1 = new Int32Array(size), sx = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const f = x * k, i = f | 0, t = f - i;
      x0[x] = i;
      x1[x] = (i + 1) % p;
      sx[x] = t * t * (3 - 2 * t);
    }
    for (let y = 0, n = 0; y < size; y++) {
      const ra = x0[y] * p, rb = x1[y] * p, ty = sx[y];
      for (let x = 0; x < size; x++, n++) {
        const a = g[ra + x0[x]], b = g[ra + x1[x]], c = g[rb + x0[x]], d = g[rb + x1[x]], t = sx[x];
        const top = a + (b - a) * t;
        out[n] += amp * (top + (c + (d - c) * t - top) * ty);
      }
    }
    total += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  noiseCache.set(key, out);
  return out;
}

/** How sharp surfaces stay when seen at a low angle. Costs a lot on weak devices. */
let sharpness = 8;
export function setSharpness(n: 1 | 2 | 8) {
  sharpness = n;
}

function board(w: number, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
}
function texture(c: HTMLCanvasElement, colour: boolean, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = sharpness;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
/** Fill a picture pixel by pixel. `paint` writes into `px` at `at`. */
function pixels(w: number, h: number, paint: (px: Uint8ClampedArray, at: number, i: number, x: number, y: number) => void) {
  const { c, g } = board(w, h);
  const im = g.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    im.data[i * 4 + 3] = 255;
    paint(im.data, i * 4, i, x, y);
  }
  g.putImageData(im, 0, 0);
  return c;
}
/** Turn heights into a bump map. */
function bumps(h: Float32Array, size: number, strength: number) {
  const m = size - 1;
  return pixels(size, size, (px, at, _, x, y) => {
    const nx = (h[y * size + ((x - 1) & m)] - h[y * size + ((x + 1) & m)]) * strength;
    const ny = (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x]) * strength;
    const l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
    px[at] = 127.5 + nx * l;
    px[at + 1] = 127.5 + ny * l;
    px[at + 2] = 127.5 + l;
  });
}
const rgb = (s: string): RGB => {
  const c = parseInt(s.slice(1), 16);
  return [c >> 16, (c >> 8) & 255, c & 255];
};

export type Ground = "asphalt" | "grass" | "sand" | "concrete";
/** A colour map and a bump map for one kind of ground. `tones`: dark, light, and the colour of single grains. */
export function surface(kind: Ground, tones: [string, string, string], size: 256 | 512) {
  const big = noise(size, 5, 4, 11), mid = noise(size, size / 16, 3, 9), fine = noise(size, size / 4, 2, 5);
  const [a, b, c] = tones.map(rgb);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) {
    if (kind === "asphalt") h[i] = fine[i] * 0.8 + mid[i] * 0.2;
    else if (kind === "sand") h[i] = (Math.sin(((((i / size) | 0) + (big[i] * 0.18 + mid[i] * 0.028) * size) / size) * Math.PI * 44) * 0.5 + 0.5) * 0.55 + fine[i] * 0.3; // wind ripples
    else if (kind === "concrete") {
      const x = i % size, y = (i / size) | 0, half = size / 2; // slabs with a joint between them
      h[i] = mid[i] * 0.3 + fine[i] * 0.4 - (x % half < 2 || y % half < 2 ? 0.9 : 0);
    } else h[i] = fine[i] * 0.6 + mid[i] * 0.4;
  }
  const grain = kind === "asphalt" ? 0.72 : 0.55, much = kind === "asphalt" ? 1.5 : kind === "grass" ? 1.3 : 0.7;
  const map = pixels(size, size, (px, at, i) => {
    const t = Math.min(1, Math.max(0, (big[i] * 0.9 + (mid[i] - 0.5) * 0.7 - 0.25) * 1.7));
    const s = Math.min(1, Math.max(0, (fine[i] - grain) * much)), d = 0.79 + h[i] * 0.38;
    for (let k = 0; k < 3; k++) {
      const m = a[k] + (b[k] - a[k]) * t;
      px[at + k] = (m + (c[k] - m) * s) * d;
    }
  });
  return { map: texture(map, true), normalMap: texture(bumps(h, size, kind === "asphalt" ? 1.5 : kind === "sand" ? 3.2 : 1.8), false) };
}

/** A bunch of leaves with gaps between them: light ones on top, dark ones below. */
export function leaves(cols: string[], thin = false) {
  const S = 256, { c, g } = board(S), r = seeded(thin ? 77 : 21);
  const n = thin ? 460 : 620;
  for (let k = 0; k < n; k++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * S * 0.44;
    const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const [cr, cg, cb] = rgb(cols[(r() * cols.length) | 0]);
    const lit = 0.58 + (k / n) * 0.5 + (0.5 - y / S) * 0.25; // later leaves lie on top and catch the light
    g.save();
    g.translate(x, y);
    g.rotate(thin ? 1.57 + (r() - 0.5) * 1.6 : r() * 6.283);
    g.fillStyle = `rgb(${cr * lit},${cg * lit},${cb * lit})`;
    const l = thin ? 15 : 7 + r() * 5, w = thin ? 2 : l * 0.46;
    g.beginPath();
    g.moveTo(-l, 0);
    g.quadraticCurveTo(0, -w * 2, l, 0);
    g.quadraticCurveTo(0, w * 2, -l, 0);
    g.fill();
    g.restore();
  }
  return texture(c, true, false);
}
/** Blades of grass, dark at the root. */
export function blades(cols: string[]) {
  const S = 128, { c, g } = board(S), r = seeded(3);
  for (let k = 0; k < 46; k++) {
    const x = 10 + r() * 108, h = 50 + r() * 70, bend = (r() - 0.5) * 40;
    const [cr, cg, cb] = rgb(cols[(r() * cols.length) | 0]);
    const f = g.createLinearGradient(0, S, 0, S - h);
    f.addColorStop(0, `rgb(${cr * 0.62},${cg * 0.62},${cb * 0.62})`);
    f.addColorStop(1, `rgb(${cr},${cg},${cb})`);
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(x - 3.2, S);
    g.quadraticCurveTo(x - 1, S - h * 0.6, x + bend, S - h);
    g.quadraticCurveTo(x + 2.5, S - h * 0.5, x + 3.2, S);
    g.fill();
  }
  return texture(c, true, false);
}
/** A soft round light. */
export function glow(core = 0.05, power = 2) {
  const S = 128;
  return texture(
    pixels(S, S, (px, at, _, x, y) => {
      const d = Math.hypot(x - 63.5, y - 63.5) / 63.5;
      px[at] = px[at + 1] = px[at + 2] = 255;
      px[at + 3] = Math.pow(Math.max(0, 1 - Math.max(0, d - core) / (1 - core)), power) * 255;
    }),
    true,
    false,
  );
}
/** One ragged puff of smoke or dust. */
export function puff() {
  const S = 128, n = noise(S, 4, 4, 31);
  return texture(
    pixels(S, S, (px, at, i, x, y) => {
      const d = Math.hypot(x - 63.5, y - 63.5) / 63.5;
      px[at] = px[at + 1] = px[at + 2] = 255;
      px[at + 3] = Math.max(0, Math.min(1, (1 - d) * 1.5 * (0.35 + n[i]))) * 220;
    }),
    false,
    false,
  );
}
const face = () => getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "system-ui, sans-serif";
/** A painted board. */
export function sign(text: string, back: string, ink: string, w = 1024, h = 128, stripe?: string) {
  const { c, g } = board(w, h);
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  if (stripe) {
    g.fillStyle = stripe;
    g.fillRect(0, h * 0.86, w, h * 0.14);
  }
  g.fillStyle = ink;
  g.font = `800 ${h * 0.62}px ${face()}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, h * (stripe ? 0.46 : 0.55), w * 0.94);
  return texture(c, true, false);
}
/** A race number in a white circle. */
export function roundel(n: number) {
  const { c, g } = board(128);
  g.fillStyle = "#f4f1e8";
  g.beginPath();
  g.arc(64, 64, 58, 0, 7);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = g.fillStyle = "#16181b";
  g.stroke();
  g.font = `800 74px ${face()}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 64, 69);
  return texture(c, true, false);
}
/** Ribbed steel with a little rust, for containers and sheds. */
export function ribbedSteel() {
  const S = 256, h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) {
    const v = (((i % S) / S) * 22) % 1;
    h[i] = v < 0.35 ? 1 : v < 0.5 ? 1 - (v - 0.35) / 0.15 : v < 0.85 ? 0 : (v - 0.85) / 0.15;
  }
  const n = noise(S, 16, 4, 41), st = noise(S, 16, 3, 8);
  const map = pixels(S, S, (px, at, i, _, y) => {
    const rust = Math.min(1, Math.max(0, n[i] - 0.66) * 4) * 0.75, v = 200 + st[i] * 55 - (y > S * 0.95 || y < S * 0.04 ? 60 : 0);
    px[at] = v + (122 - v) * rust;
    px[at + 1] = v + (74 - v) * rust;
    px[at + 2] = v + (46 - v) * rust;
  });
  return { map: texture(map, true), normalMap: texture(bumps(h, S, 2.2), false) };
}
/**
 * Random spots in three sizes, one in each colour: 32, 110 and 76 across. The
 * shaders read this instead of working noise out for every pixel, and get
 * three sizes from one look.
 */
export function speckle() {
  const [r, g, b] = [noise(512, 32, 1, 61), noise(512, 110, 1, 29), noise(512, 76, 1, 83)];
  return texture(
    pixels(512, 512, (px, at, i) => {
      px[at] = r[i] * 255;
      px[at + 1] = g[i] * 255;
      px[at + 2] = b[i] * 255;
    }),
    false,
  );
}
/** Small waves. */
export function ripples() {
  return texture(bumps(noise(256, 10, 4, 88), 256, 3.4), false);
}

export interface SkyLook {
  top: string;
  middle: string;
  low: string;
  sun: string;
  cloud: string;
  /** The shaded side of a cloud. */
  under: string;
  /** How much of the sky is cloud, 0 to 1. */
  cover: number;
  ground: string;
}
/** The whole sky as one picture. It also lights the scene and shows in paint and glass. */
export function sky(o: SkyLook, sun: THREE.Vector3, W: 128 | 256 | 512 | 1024) {
  const H = W / 2, n = noise(512, 6, 6, 17, 0.55), n2 = noise(512, 12, 4, 4);
  const [t, m, l, s, cl, un, gr] = [o.top, o.middle, o.low, o.sun, o.cloud, o.under, o.ground].map(rgb);
  const c = pixels(W, H, (px, at, _, x, y) => {
    const el = (0.5 - y / H) * Math.PI, az = (x / W - 0.5) * Math.PI * 2, flat = Math.cos(el);
    const dx = flat * Math.cos(az), dy = Math.sin(el), dz = flat * Math.sin(az);
    const e = Math.max(0, dy), dot = Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z);
    const near = e < 0.18, q = near ? Math.pow(e / 0.18, 0.8) : Math.pow((e - 0.18) / 0.82, 0.7);
    const shine = dot > 0.5 ? Math.min(1, Math.pow(dot, 14) * 0.55 + Math.pow(dot, 180) * 0.6) : 0;
    let den = 0, lit = 0;
    if (dy > 0.02) {
      const k = ((((dz / (dy + 0.22)) * 90 + 256) & 511) << 9) + (((dx / (dy + 0.22)) * 90 + 256) & 511), over = n[k] - (1 - o.cover);
      den = Math.min(1, Math.max(0, (n[k] * 0.8 + n2[k] * 0.2 - (1 - o.cover)) * 5)) * Math.min(1, dy * 9) * 0.92;
      lit = Math.min(1, Math.max(0, 1.25 - over * 3.4 + dot * 0.25));
    }
    const under = dy < -0.01 ? Math.min(1, -dy * 6) : 0;
    for (let k = 0; k < 3; k++) {
      let v = near ? l[k] + (m[k] - l[k]) * q : m[k] + (t[k] - m[k]) * q;
      v += (s[k] - v) * shine;
      if (den) v += (un[k] + (cl[k] - un[k]) * lit - v) * den;
      if (under) v += (gr[k] - v) * under;
      px[at + k] = v;
    }
  });
  const T = texture(c, true, false);
  T.mapping = THREE.EquirectangularReflectionMapping;
  T.wrapS = THREE.RepeatWrapping;
  return T;
}
