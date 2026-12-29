import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Race } from "@toli/shared";
import type { Place } from "./places";
import type { Level } from "./quality";
import { leaves, ripples, sign } from "./surfaces";
import type { Item } from "./world";

/**
 * The six long routes of Kerb Rush: their land, and everything on it. The road
 * itself, its rules and its obstacles come from the shared track; this only
 * shows them. Things are grouped by area, so only what is near is ever drawn.
 */

const { sin, cos, abs, min, max, hypot, floor, PI, sign: sgn, sqrt } = Math;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
/** A piece in one colour, for things made of several. */
const dye = (g: THREE.BufferGeometry, color: string) => {
  const p = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = p.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  p.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return p;
};
/** A rounded lump of rock, without the hard edges of the shape it is made from. */
const lump0 = (r: number, detail: number) => {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const m = mergeVertices(g, 0.001);
  m.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(m.attributes.position.count * 2).map((_, i) => m.attributes.position.array[((i / 2) | 0) * 3 + (i % 2 ? 1 : 0)] * 0.3), 2));
  return m;
};
/** The same, with its own normals worked out first and its points no longer shared, so it can be joined to others. */
const loose = (g: THREE.BufferGeometry) => {
  g.computeVertexNormals();
  return g.toNonIndexed();
};
const step = (a: number, b: number, v: number) => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (a: number, b: number) => {
  const v = sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - floor(v);
};
/** Soft bumps, about one every `size` metres, 0 to 1. */
const bumps = (x: number, z: number, size: number) => {
  const u = x / size, v = z / size, a = floor(u), b = floor(v), s = step(0, 1, u - a), t = step(0, 1, v - b);
  return (hash(a, b) * (1 - s) + hash(a + 1, b) * s) * (1 - t) + (hash(a, b + 1) * (1 - s) + hash(a + 1, b + 1) * s) * t;
};
/**
 * Worn mountains: sharp ridges with gullies running down from them. Each finer
 * layer is weaker where the one above it is already low, which is how water
 * leaves smooth valleys below rough tops.
 */
const eroded = (x: number, z: number, size: number) => {
  let h = 0, keep = 1, much = 0.55;
  for (let k = 0; k < 4; k++) {
    const r = 1 - abs(bumps(x + k * 71, z - k * 37, size) * 2 - 1);
    h += r * r * much * keep;
    keep = min(1, r * 1.5);
    much *= 0.5;
    size *= 0.47;
  }
  return h;
};

export interface Land {
  height(x: number, z: number): number;
  /** Sample `i` has something else than a rail at its side (a bridge's own, a wall, bare rock). */
  bare(i: number, side: number): boolean;
  /** Does grass grow at this spot? Not at all if missing. */
  grass?: (x: number, z: number, i: number) => boolean;
  /** Metres inland from the water's edge; negative in the water. */
  shore?: (x: number, z: number) => number;
  /** Height of the water. */
  water?: number;
  /** Height of the plain beyond everything. */
  plain: number;
}

/** Where the sea begins, for each x along the coast. */
const COASTLINE: Array<[number, number]> = [[-1400, -420], [-700, -300], [-470, -236], [-330, -214], [-250, -228], [-160, -236], [-70, -228], [10, -240], [55, -262], [82, -262], [100, -190], [124, -160], [225, -160], [296, -176], [318, -200], [330, -254], [360, -262], [400, -232], [440, -160], [468, -20], [500, 240], [620, 900], [1400, 1400]];
const alongCoast = (x: number) => {
  let i = 1;
  while (i < COASTLINE.length - 1 && COASTLINE[i][0] < x) i++;
  const [a, p] = COASTLINE[i - 1], [b, q] = COASTLINE[i], t = min(1, max(0, (x - a) / (b - a)));
  return { z: p + (q - p) * t, slope: (q - p) / (b - a) };
};
/** The middle of the lake in the woods, and the stream that leaves it under the bridge. */
const LAKE: [number, number, number] = [-20, -28, 92];
const STREAM: Array<[number, number]> = [[-20, -20], [90, -34], [150, -28], [193, -23], [250, -40], [330, -70], [520, -140]];
const toLine = (x: number, z: number, line: Array<[number, number]>) => {
  let m = 1e9;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, t = min(1, max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    m = min(m, hypot(x - ax - dx * t, z - az - dz * t));
  }
  return m;
};

export function landscape(place: Race.LongPlaceId, track: Race.Track, nearest: (x: number, z: number, reach?: number) => [number, number]): Land {
  const { pts, y, half, wall } = track, N = pts.length;
  const inside = (list: Array<{ from: number; to: number }>, i: number, more = 0) => list.some((s) => i >= s.from - more && i <= s.to + more);
  /** Rock that rises beside the road: how high, for each sample. */
  const cliff = pts.map((_, i) => (place === "canyon" && wall[i] - half[i] < 5 ? 27 : place === "pass" && track.tunnels.some((t) => i >= t.from - 14 && i <= t.to + 14) ? 20 : 0));
  // A few samples each way are enough, and a bridge doesn't hold up the land under it.
  const use: number[] = [];
  for (let i = 0; i < N; i += 2) if (!inside(track.bridges, i, 1)) use.push(i);
  const plain = place === "coast" ? -5 : place === "city" ? min(...y) - 5 : 0;
  /** Under a bridge the land stays well below the deck, more so towards its middle. */
  const under = (x: number, z: number, v: number) => {
    for (const b of track.bridges) for (let i = b.from; i <= b.to; i += 2) {
      const p = pts[i];
      if (hypot(p.x - x, p.z - z) < wall[i] + 5) v = min(v, y[i] - 0.45 - min(2.6, min(i - b.from, b.to - i) * 0.7));
    }
    return v;
  };
  function height(x: number, z: number) {
    let sum = 0, ys = 0, cs = 0, near = 1e9, at = 0;
    for (const i of use) {
      const p = pts[i], d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z), w = 1 / ((d + 3) * (d + 3));
      if (d < near) [near, at] = [d, i];
      sum += w;
      ys += w * y[i];
      cs += w * cliff[i];
    }
    const base = ys / sum, d = sqrt(near), h = half[at], wl = wall[at], out = d - wl;
    if (place === "city") return d < wl + 14 && base < -0.05 ? base * (1 - step(wl + 1, wl + 11, d)) - 0.3 : -0.3;
    // The road lies on the land, so the land dips under it.
    const dip = d < h + 3 ? 0.36 - 0.3 * step(h + 0.4, h + 3, d) : 0.06;
    let v = base;
    if (cs / sum > 0.5) v += (cs / sum) * (place === "canyon" ? step(1.5, 9, out) : step(9, 24, out)) * (0.72 + 0.4 * bumps(x, z, 17)) * (place === "canyon" ? 1 - 0.15 * step(20, 60, out) : 1);
    const far = step(6, 110, out);
    if (place === "coast") {
      v += far * (bumps(x, z, 120) * 16 + bumps(x, z, 43) * 5 - 5);
      const { z: edge, slope } = alongCoast(x), s = (z - edge) / sqrt(1 + slope * slope);
      return under(x, z, -5 + (v + 5) * step(-9, 15, s + (bumps(x, z, 19) - 0.5) * 7) - dip);
    }
    if (place === "pass") v += far * eroded(x + 300, z, 210) * 120 + step(4, 40, out) * (bumps(x, z, 26) - 0.35) * 7;
    if (place === "canyon") v += step(14, 90, out) * (bumps(x, z, 70) * 6 - 1) + far * max(0, eroded(x, z - 90, 260) - 0.42) * 70;
    if (place === "forest") {
      v += far * (bumps(x, z, 95) * 20 - 5) + step(2, 30, out) * (bumps(x, z, 24) - 0.4) * 3;
      const [lx, lz, lr] = LAKE, lake = hypot(x - lx, (z - lz) * 1.35) - lr + (bumps(x, z, 30) - 0.5) * 24;
      v += (-3.2 - v) * (1 - step(-6, 16, lake));
      v += (-1.8 - v) * (1 - step(4, 15, toLine(x, z, STREAM) + (bumps(x, z, 14) - 0.5) * 4));
    }
    if (place === "works") v += far * bumps(x, z, 130) * 3;
    return track.bridges.length ? under(x, z, v - dip) : v - dip;
  }
  const walled = (i: number) => inside(track.bridges, i) || inside(track.tunnels, i);
  return {
    height, plain,
    bare: (i, s) => walled(i) || cliff[i] > 0 || (place === "pass" && track.tunnels.some((t) => i >= t.from && i <= t.to)) || (place === "city" && s !== 0 && wall[i] - half[i] < 2),
    ...(place === "coast" || place === "pass" || place === "forest"
      ? {
          grass: (x: number, z: number, i: number) => {
            if (inside(track.bridges, i, 2) || inside(track.tunnels, i, 2)) return false;
            const [k, d] = nearest(x, z, 60);
            if (k < 0 || d < half[k] + 1.7) return false;
            if (place === "coast") return z - alongCoast(x).z > 20;
            return place !== "pass" || y[i] < 38;
          },
        }
      : {}),
    ...(place === "coast" ? { shore: (x: number, z: number) => (z - alongCoast(x).z) / sqrt(1 + alongCoast(x).slope ** 2), water: 0 } : place === "forest" ? { shore: (x: number, z: number) => min(hypot(x - LAKE[0], (z - LAKE[1]) * 1.35) - LAKE[2], toLine(x, z, STREAM) - 9), water: -0.9 } : {}),
  };
}

/** Hanging needles for the skirts of a conifer: ragged below. Repeats sideways. */
function needles(snowy: boolean) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, W = 256, H = 128;
  c.width = W;
  c.height = H;
  const tones = snowy ? ["#3c5a43", "#58745c", "#b9c8ca", "#e4edf0", "#8fa79b"] : ["#26421f", "#33552a", "#416a34", "#4f7a3d", "#5d8646"];
  g.lineCap = "round";
  for (let k = 0; k < 760; k++) {
    const t = k / 760, x = hash(k, 1) * W, y = (1 - t) * H * 0.86 * (0.4 + 0.6 * hash(k, 2)), l = 16 + hash(k, 3) * 26, lean = (hash(k, 4) - 0.5) * 26;
    g.strokeStyle = tones[floor(hash(k, 5) * tones.length)];
    g.lineWidth = 2.2 + hash(k, 6) * 2.4;
    for (const o of [-W, 0, W]) {
      g.beginPath();
      g.moveTo(x + o, y);
      g.quadraticCurveTo(x + o + lean * 0.2, y + l * 0.6, x + o + lean, min(H - 1, y + l));
      g.stroke();
    }
  }
  const m = new THREE.CanvasTexture(c);
  m.colorSpace = THREE.SRGBColorSpace;
  m.wrapS = THREE.RepeatWrapping;
  return m;
}
/** A group of trees seen from the side. */
function grove(kind: "pine" | "mixed" | "broad", snowy: boolean) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, W = 512, H = 320;
  c.width = W;
  c.height = H;
  const seed = kind === "pine" ? 3 : kind === "mixed" ? 5 : 9;
  for (let k = 0; k < 11; k++) {
    const pine = kind === "pine" || (kind === "mixed" && hash(k, seed) < 0.5), x = 50 + ((k * 0.618) % 1) * (W - 100), tall = (pine ? 190 : 150) + hash(k, seed + 1) * 110, lit = 0.7 + (k / 11) * 0.45;
    g.fillStyle = "#3b2e22";
    g.fillRect(x - 4, H - tall * 0.5, 8, tall * 0.5);
    for (let i = 0; i < (pine ? 300 : 420); i++) {
      const t = hash(i, k * 7 + 1), side = hash(i, k * 7 + 2) * 2 - 1, up = pine ? t : 0.32 + 0.68 * t, w = pine ? (1 - t) * 44 + 4 : 52 * sqrt(max(0, 1 - ((up - 0.66) / 0.36) ** 2)), px = x + side * w, py = H - 8 - up * (tall - 12), light = lit * (0.55 + 0.35 * up + 0.22 * hash(i, 9) + (side > 0 ? 0.08 : 0));
      const [cr, cg, cb] = snowy && hash(i, 4) < 0.45 ? [205, 218, 224] : pine ? [58, 92, 46] : hash(k, 31) < 0.2 && kind === "mixed" ? [150, 122, 50] : [84, 118, 50];
      g.fillStyle = `rgb(${cr * light},${cg * light},${cb * light})`;
      g.beginPath();
      if (pine) g.ellipse(px, py, 9, 3.4, side * 0.55, 0, 6.29);
      else g.ellipse(px, py, 7, 5, i, 0, 6.29);
      g.fill();
    }
  }
  const m = new THREE.CanvasTexture(c);
  m.colorSpace = THREE.SRGBColorSpace;
  return m;
}

type Copies = (g: THREE.BufferGeometry, m: THREE.Material, items: Item[], opt?: { cast?: boolean; receive?: boolean; area?: number; to?: THREE.Object3D; far?: THREE.BufferGeometry; view?: number }) => void;
type Spot = { x: number; y: number; z: number; h: number; pitch: number };
export interface Kit {
  scene: THREE.Scene;
  place: Race.LongPlaceId;
  P: Place;
  track: Race.Track;
  level: Level;
  lay: Land;
  rnd: () => number;
  every: Array<(time: number, dt: number) => void>;
  copies: Copies;
  beside: (i: number, side: number) => Spot;
  clear: (x: number, z: number) => number;
  nearest: (x: number, z: number, reach?: number) => [number, number];
  strip: (sides: Array<number | ((i: number) => number)>, heights: Array<number | ((i: number) => number)>, on?: (i: number) => boolean) => THREE.BufferGeometry;
  wallAt: (i: number) => number;
  corner: boolean[];
  bend: number[];
  std: (p: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  matt: (p: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  /** Adds the light of the sky to a simple material. */
  lit?: (s: { fragmentShader: string }) => void;
  painted: (name: string, m: THREE.MeshStandardMaterial, into: Record<string, string>) => THREE.MeshStandardMaterial;
  leafy: (map: THREE.Texture, name: string) => THREE.Material;
  crown: (n: number, seed: number, shape: (k: number, r: () => number) => [number, number, number, number]) => THREE.BufferGeometry;
  steel: THREE.Material;
  soil: { map: THREE.Texture; normalMap: THREE.Texture };
  spot: THREE.Texture;
  shared: Record<string, { value: unknown }>;
  sunDir: THREE.Vector3;
  calm: boolean;
  S0: Spot;
  road: { map: THREE.Texture; normalMap: THREE.Texture };
  mattSky: (k?: number) => string;
  VIEW: number;
  /** The mirror of the wet street, for a road whose standing water is `wet`. Empty when there is none. */
  reflect: string;
}

const AREA = 90;

export function dress(given: Kit): THREE.Object3D[] {
  const flats: THREE.Object3D[] = [];
  // Nothing here is polished, so on Medium it is all lit the simple way, with the same light from the sky added.
  // The wet road, the water and the cars keep their reflections.
  const lit = (s: { fragmentShader: string }) => void (s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>\n${given.mattSky(0.75)}`));
  const plainly = (p: THREE.MeshStandardMaterialParameters) => {
    const m = given.matt(p);
    if (given.level !== "medium") return m;
    m.onBeforeCompile = lit;
    m.customProgramCacheKey = () => `lit-${given.place}`;
    return m;
  };
  const kit: Kit = { ...given, std: plainly, lit };
  const { scene, place, P, track, level, lay, rnd, every, copies, beside, clear, nearest, strip, wallAt, bend, std, matt, painted, steel, soil, spot, shared, mattSky } = kit;
  const { pts, half: H, wall, surface } = track, N = pts.length, low = level === "low", high = level === "high";
  const inside = (list: Array<{ from: number; to: number }>, i: number, more = 0) => list.some((s) => i >= s.from - more && i <= s.to + more);
  const color = std({ vertexColors: true, roughness: 0.75 }), both = std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order = 1, cast = false) => {
    const x = new THREE.Mesh(g, m);
    x.receiveShadow = true;
    x.castShadow = cast && !low;
    x.renderOrder = order;
    scene.add(x);
    if (!cast && (order === 1 || order === 2)) flats.push(x);
    return x;
  };

  /* ================================================================== */
  /* The land                                                            */
  /* ================================================================== */
  {
    const reach = low ? 190 : 270, cell = high ? 6 : low ? 11 : 7.5, per = low ? 12 : 18, X0 = min(...pts.map((p) => p.x)) - reach, X1 = max(...pts.map((p) => p.x)) + reach, Z0 = min(...pts.map((p) => p.z)) - reach, Z1 = max(...pts.map((p) => p.z)) + reach;
    const nx = Math.ceil((X1 - X0) / cell / per) * per, nz = Math.ceil((Z1 - Z0) / cell / per) * per, W = nx + 1, h = new Float32Array(W * (nz + 1)), away = new Float32Array(h.length);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = X0 + i * cell, z = Z0 + j * cell, rim = min(i, nx - i, j, nz - j) * cell, k = j * W + i;
      // Towards the edge of the map the land runs out into the plain.
      h[k] = lay.plain - 0.4 + (lay.height(x, z) - lay.plain + 0.4) * step(0, 90, rim);
      const [q, d] = nearest(x, z, 60);
      away[k] = q < 0 ? 60 : max(0, d - H[q]);
    }
    const at = (i: number, j: number) => h[min(nz, max(0, j)) * W + min(nx, max(0, i))];
    const m = painted(`land-${place}`, matt({ map: soil.map, normalMap: low ? null : soil.normalMap, roughness: 0.95, envMapIntensity: P.night ? 0.45 : 0.7 }), {
      map_fragment: `
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv * .137).rgb, .45);
        vec3 spots = texture2D(uNoise, vW.xz * .00066).rgb, fine = texture2D(uNoise, vW.xz * .012).rgb;
        diffuseColor.rgb *= .72 + .56 * (spots.r * .6 + spots.g * .4);
        float steep = 1. - vR.y, roadside = vR.x;
        ${
          place === "pass"
            ? `// Grass, then stone where it is steep, then snow high up where it can lie.
              float stoneK = smoothstep(.10, .26, steep + (fine.r - .5) * .22);
              vec3 stone = mix(vec3(.19, .18, .17), vec3(.40, .385, .36), fine.g * .8 + .35 * fract(vW.y * .11 + fine.b * .6));
              diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.), vec3(1.12, .98, .72), smoothstep(26., 46., vW.y)), stone, stoneK);
              float snow = smoothstep(44., 60., vW.y + (spots.b - .5) * 22. + (fine.g - .5) * 12.) * (1. - smoothstep(.34, .56, steep));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .90, .95), snow);`
            : place === "canyon"
              ? `// Layers of red and pale stone, laid down flat and worn uneven.
              float cut = smoothstep(.12, .3, steep), layer = vW.y * .55 + fine.r * 1.1 + spots.g * 2.;
              vec3 strata = mix(vec3(.36, .165, .10), vec3(.56, .31, .19), .5 + .5 * sin(layer * 2.1));
              strata = mix(strata, vec3(.60, .40, .27), smoothstep(.55, 1., sin(layer * 4.7 + 1.) * .5 + .5) * (.25 + .6 * fine.g)); strata *= 1. - .3 * smoothstep(.9, 1., sin(layer * 9.3 + spots.r * 6.));
              strata *= .72 + .5 * fine.b;
              diffuseColor.rgb = mix(diffuseColor.rgb, strata, cut);`
              : place === "coast"
                ? `float beach = 1. - smoothstep(2.2, 4.6, vW.y + (fine.r - .5) * 2.4), cut = smoothstep(.2, .42, steep) * (1. - beach * .6);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.40, .36, .30), vec3(.62, .57, .48), fine.g), cut);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.62, .52, .36), vec3(.80, .71, .54), fine.b), beach);
              diffuseColor.rgb *= 1. - .34 * (1. - smoothstep(.1, .7, vW.y));`
                : place === "forest"
                  ? `// Needles and moss under the trees, mud by the water.
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .115, .065) * (.7 + .8 * fine.b), smoothstep(5., 16., roadside) * smoothstep(.38, .62, fine.r + (spots.r - .5) * .6) * .8);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .10, .07), 1. - smoothstep(-.8, .5, vW.y));`
                  : place === "works"
                    ? `float grit = smoothstep(.4, .7, fine.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .235, .19), grit * .55); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.25, .27, .15), smoothstep(.62, .8, spots.b) * smoothstep(20., 40., roadside) * .8);`
                    : ""
        }
        // Worn earth where the road ends.
        float worn = 1. - smoothstep(.6, 6., roadside + (fine.g - .5) * 5.);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${place === "canyon" ? "diffuseColor.rgb * .82" : place === "city" || place === "works" ? "diffuseColor.rgb * .8" : "vec3(.215, .17, .11)"}, worn * .6);`,
      lights_fragment_begin: mattSky(0.7),
    });
    for (let cz = 0; cz < nz; cz += per) for (let cx = 0; cx < nx; cx += per) {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], aR: number[] = [], idx: number[] = [], w = per + 1;
      let top = -1e9;
      for (let j = 0; j <= per; j++) for (let i = 0; i <= per; i++) {
        const a = cx + i, b = cz + j, x = X0 + a * cell, z = Z0 + b * cell, y = at(a, b);
        const dx = at(a - 1, b) - at(a + 1, b), dz = at(a, b - 1) - at(a, b + 1), l = hypot(dx, 2 * cell, dz);
        top = max(top, y);
        pos.push(x, y, z);
        nor.push(dx / l, (2 * cell) / l, dz / l);
        uv.push(x / P.groundTile, z / P.groundTile);
        aR.push(away[b * W + a], (2 * cell) / l, 0, 0);
        if (i < per && j < per) {
          const k = j * w + i;
          // Split each square along its flatter diagonal, so ridges stay ridges.
          if (abs(at(a, b) - at(a + 1, b + 1)) < abs(at(a + 1, b) - at(a, b + 1))) idx.push(k, k + w, k + w + 1, k, k + w + 1, k + 1);
          else idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
        }
      }
      // Land that is all under water is never seen.
      if (lay.water !== undefined && top < lay.water - 0.8) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 4));
      g.setIndex(idx);
      mesh(g, m, 2).matrixAutoUpdate = false;
    }
    if (place !== "coast") {
      const rest = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-PI / 2), std({ color: P.groundTones[1], roughness: 1 }));
      rest.position.y = lay.plain - 0.6;
      rest.renderOrder = 5;
      scene.add(rest);
      flats.push(rest);
    }
  }
  /** Mountains on the horizon, each row paler. */
  function horizon(rows: Array<[radius: number, height: number, color: string]>, sharp: number, from = -40) {
    rows.forEach(([rad, h, c], j) => {
      const n = low ? 100 : 200, g = new THREE.CylinderGeometry(rad, rad * 0.86, 1, n, 6, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), t = p.getY(i) + 0.5, r = 2.6 + j;
        const ridge = eroded(cos(a) * r * 100 + j * 300, sin(a) * r * 100, 90) * sharp + bumps(cos(a) * r * 100, sin(a) * r * 100, 120) * (1 - sharp), k = 1 - (1 - t) * 0.3 * (0.6 + hash(i % (n + 1), j) * 0.5);
        p.setXYZ(i, x * (1.25 - 0.25 * k), from + t ** 0.85 * (h * (0.25 + ridge) - from), z * (1.25 - 0.25 * k));
      }
      g.computeVertexNormals();
      mesh(g, std({ color: c, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.8 }), 6 + j);
    });
  }

  /* ================================================================== */
  /* The road's other surfaces, and what holds it up or closes it in      */
  /* ================================================================== */
  const across = [(i: number) => -H[i], (i: number) => -H[i] / 2, 0, (i: number) => H[i] / 2, (i: number) => H[i]];
  const RUTS = "float lane = abs(vR.x - vR.z), ruts = exp(-pow((lane - 1.05) / .5, 2.));";
  const kinds: Partial<Record<Race.Surface, () => THREE.Material>> = {
    wet: () => painted("wet", given.std({ map: kit.road.map, normalMap: low ? null : kit.road.normalMap, roughness: 0.4, normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: 1.1 }), {
      map_fragment: `vec3 spots = texture2D(uNoise, vW.xz * .006).rgb; float side = abs(vR.x), pool = smoothstep(.45, .62, spots.r * .7 + spots.g * .3 + .08 * smoothstep(4., 9., side));
        diffuseColor.rgb *= .62 - .22 * pool; float fw = fwidth(vR.x) + .01, white = smoothstep(vR.w - .85 - fw, vR.w - .85 + fw, side) * (1. - smoothstep(vR.w - .55 - fw, vR.w - .55 + fw, side));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.7), white * .8);${low ? " diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.14, .18, .24), pool * .6);" : ""}`,
      roughnessmap_fragment: "roughnessFactor = mix(.34, .045, pool);",
      ...(kit.reflect ? { opaque_fragment: `float wet = pool; ${kit.reflect}` } : {}),
      normal_fragment_maps: low ? "" : "normal = normalize(mix(normal, nonPerturbedNormal, pool * .95));",
    }),
    dirt: () => painted("dirt", matt({ map: soil.map, normalMap: low ? null : soil.normalMap, roughness: 1 }), {
      map_fragment: `${RUTS} vec3 d = texture2D(uNoise, vW.xz * .03).rgb; vec3 earth = ${place === "canyon" ? "mix(vec3(.46, .24, .125), vec3(.63, .37, .20), d.r)" : "mix(vec3(.17, .12, .075), vec3(.32, .24, .155), d.r)"};
        float stones = smoothstep(.66, .74, texture2D(uNoise, vW.xz * .21).g); earth = mix(earth, earth * 1.5, stones * .5);
        diffuseColor.rgb = earth * (.8 + .4 * d.g) * (1. - .3 * ruts) * (.84 + .16 * smoothstep(0., 2.5, vR.w - abs(vR.x)));`,
      lights_fragment_begin: mattSky(0.75),
    }),
    sand: () => painted("sand", matt({ map: soil.map, normalMap: low ? null : soil.normalMap, roughness: 1 }), {
      map_fragment: `${RUTS} vec3 d = texture2D(uNoise, vW.xz * vec2(.02, .05)).rgb; float thin = smoothstep(.52, .7, d.g); diffuseColor.rgb = mix(vec3(.60, .40, .24), vec3(.76, .55, .35), d.r) * (1. - .22 * ruts); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .21, .19), thin * .8);`,
      lights_fragment_begin: mattSky(0.75),
    }),
    planks: () => painted("planks", matt({ roughness: 0.9 }), {
      map_fragment: `float b = vR.y / .42, n = floor(b), g = fract(b), pick = fract(sin(n * 91.7) * 437.5); vec3 grain = texture2D(uNoise, vec2(vR.x * .02 + pick, n * .13)).rgb;
        diffuseColor.rgb = mix(vec3(.23, .155, .095), vec3(.42, .31, .20), pick * .6 + grain.r * .4) * (.75 + .5 * grain.g) * (1. - .75 * (1. - smoothstep(.0, .07 + fwidth(b), min(g, 1. - g))));
        float nail = step(abs(abs(vR.x) - vR.w * .8), .05) * step(abs(g - .5), .12); diffuseColor.rgb *= 1. - .6 * nail;`,
      lights_fragment_begin: mattSky(0.8),
    }),
    stone: () => painted("stone", matt({ roughness: 0.8 }), {
      map_fragment: `float row = floor(vR.y / .55); vec2 q = vec2(vR.x / .8 + .5 * mod(row, 2.), vR.y / .55), c = floor(q), f = abs(fract(q) - .5); float pick = fract(sin(dot(c, vec2(12.99, 78.23))) * 437.58), fw = max(fwidth(q.x), fwidth(q.y)), seen = 1. - smoothstep(.3, .9, fw);
        ${RUTS} diffuseColor.rgb = mix(vec3(.26, .25, .235), vec3(.45, .43, .40), mix(.5, pick, seen)) * (.8 + .4 * texture2D(uNoise, vW.xz * .02).r) * (1. - .2 * ruts); diffuseColor.rgb *= 1. - .6 * seen * smoothstep(.40, .5, max(f.x, f.y));`,
      lights_fragment_begin: mattSky(0.8),
    }),
  };
  for (const k of new Set(surface)) if (k !== "tar") mesh(strip(across, [0.02, 0.02, 0.02, 0.02, 0.02], (i) => surface[i] === k), kinds[k]!());
  // The road's edge, running down into the land beside it.
  if (place !== "city") {
    const edge = painted("shoulder", matt({ map: soil.map, roughness: 1 }), { map_fragment: `diffuseColor.rgb *= .62; ${place === "works" ? "" : place === "canyon" ? "" : "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.215, .17, .11), .55);"}`, lights_fragment_begin: mattSky(0.7) });
    for (const s of [1, -1]) mesh(strip([(i) => s * H[i], (i) => s * (H[i] + 1.4), (i) => s * (H[i] + 3.4)], [0.015, -0.03, -0.42], (i) => !inside(track.bridges, i)), edge, 1);
  }

  const concrete = painted("concrete", matt({ roughness: 0.85, side: THREE.DoubleSide }), {
    map_fragment: `vec3 g = texture2D(uNoise, vec2(vR.y * .02, vW.y * .09)).rgb; diffuseColor.rgb = vec3(.44, .43, .41) * (.72 + .5 * g.r) * (1. - .3 * smoothstep(.55, .75, g.g)); diffuseColor.rgb *= 1. - .35 * (1. - smoothstep(0., .02, abs(fract(vR.y / 7.5) - .5) ));`,
    lights_fragment_begin: mattSky(0.8),
  });

  /* ---- bridges ---- */
  for (const b of track.bridges) {
    const on = (i: number) => i >= b.from && i < b.to, wood = place === "forest";
    const beams = wood ? painted("beams", matt({ roughness: 0.9, side: THREE.DoubleSide }), { map_fragment: "vec3 g = texture2D(uNoise, vec2(vR.y * .05, vW.y * .3)).rgb; diffuseColor.rgb = mix(vec3(.19, .125, .075), vec3(.36, .25, .155), g.r) * (.8 + .4 * g.g);", lights_fragment_begin: mattSky(0.8) }) : concrete;
    for (const s of [1, -1]) {
      const e = (d: number) => (i: number) => s * (wall[i] + d);
      mesh(strip([(i) => s * H[i], e(1.35), e(1.35), e(-0.6), 0], [0.02, 0.06, -1.1, -1.5, -1.5], on), beams, 1, true);
      if (!wood) mesh(strip([e(0.95), e(0.95), e(1.3), e(1.3)], [0, 0.78, 0.78, 0], on), beams, 1, true);
    }
    const posts: Item[] = [], piers: Item[] = [];
    for (let i = b.from; i <= b.to; i++) for (const s of [1, -1]) {
      const a = beside(i, s * (wall[i] + 1.15));
      if (!wood || i % 2 === 0) posts.push({ x: a.x, y: a.y, z: a.z, turn: a.h, tilt: a.pitch });
      if (wood && i % 4 === 0) for (const d of [0.75]) {
        const p = beside(i, s * wall[i] * d), y = lay.height(p.x, p.z);
        if (p.y - y > 1) piers.push({ x: p.x, y, z: p.z, turn: p.h, size: [0.5, p.y - y - 0.9, 0.5] });
      }
    }
    if (wood) {
      copies(join([put(box(0.22, 1.25, 0.22), 0, 0.62), put(box(0.12, 0.16, 5.1), 0, 1.12, 0), put(box(0.09, 0.12, 5.1), 0, 0.62, 0)]), std({ color: "#5d432c", roughness: 0.95 }), posts, { cast: true, area: AREA });
      copies(box(1, 1, 1).translate(0, 0.5, 0), std({ color: "#4a3524", roughness: 0.95 }), piers, { cast: high });
    } else {
      copies(join([put(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), 0, 1.2), put(new THREE.CylinderGeometry(0.045, 0.045, 2.55, 6), 0, 1.62, 0, PI / 2)]), std({ color: "#d8dde0", metalness: 0.6, roughness: 0.4 }), posts, { area: AREA });
      // Two towers, with cables down to the deck, and piers standing in the bay.
      const tall = 27, len = b.to - b.from, towers = [b.from + Math.round(len * 0.27), b.from + Math.round(len * 0.73)], ropes: Item[] = [], frames: THREE.BufferGeometry[] = [];
      for (const t of towers) {
        const c = beside(t, 0), w = wall[t] + 1.9, M = new THREE.Matrix4().makeRotationY(c.h).setPosition(c.x, c.y, c.z);
        for (const s of [1, -1]) frames.push(put(box(1.7, tall + c.y + 6, 2.4), s * w, (tall - c.y - 6) / 2, 0).applyMatrix4(M));
        for (const y of [-2.6, 10.5, tall - 1.4]) frames.push(put(box(w * 2, 1.5, 1.6), 0, y, 0).applyMatrix4(M));
        for (const s of [1, -1]) for (let k = 3; k <= 21; k += 2) for (const dir of [1, -1]) {
          const i = t + k * dir;
          if (i < b.from || i > b.to) continue;
          const a = beside(t, s * w), q = beside(i, s * (wall[i] + 1.2)), y0 = a.y + tall - 2 - (21 - k) * 0.42, dx = q.x - a.x, dy = q.y + 0.8 - y0, dz = q.z - a.z, l = hypot(dx, dy, dz);
          ropes.push({ x: (a.x + q.x) / 2, y: (y0 + q.y + 0.8) / 2, z: (a.z + q.z) / 2, turn: Math.atan2(dx, dz), tilt: PI / 2 - Math.asin(dy / l), size: [1, l, 1] });
        }
      }
      mesh(join(frames), std({ color: "#e9e4d8", roughness: 0.7 }), 1, true);
      copies(new THREE.CylinderGeometry(0.07, 0.07, 1, 5), std({ color: "#eceae2", roughness: 0.5 }), ropes, { receive: false, view: 900 });
      for (let i = b.from + 6; i < b.to; i += 14) {
        const p = beside(i, 0), y = lay.height(p.x, p.z);
        if (towers.some((t) => abs(t - i) < 7) || p.y - y < 3) continue;
        for (const s of [1, -1]) {
          const q = beside(i, s * wall[i] * 0.6);
          piers.push({ x: q.x, y: y - 1, z: q.z, turn: p.h, size: [1.8, p.y - y - 0.4, 2.6] });
        }
      }
      copies(box(1, 1, 1).translate(0, 0.5, 0), std({ color: "#b9b4a8", roughness: 0.85 }), piers, { cast: high, view: 900 });
    }
  }

  /* ---- tunnels: lit inside, rock or concrete outside ---- */
  for (const t of track.tunnels) {
    const on = (i: number) => i >= t.from && i < t.to, w = (k: number, d = 0) => (i: number) => k * (wall[i] + 0.5) + d, top = place === "city" ? 6.2 : 7.6;
    if (t.kind === "arch") {
      // One great stone arch over the road.
      const m = (t.from + t.to) >> 1, c = beside(m, 0), W = wall[m] + 6, parts: THREE.BufferGeometry[] = [];
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * PI, x = cos(a) * W, y = sin(a) * 15 - 2, r = 4.8 + hash(k, 3) * 1.8 + (k < 3 || k > 9 ? 2.4 : 0), g = lump0(r, 3), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const n = 0.82 + bumps(p.getX(i) * 9 + k * 40, p.getY(i) * 9 + p.getZ(i) * 5, 14) * 0.36;
          p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.9, p.getZ(i) * n * 1.15);
        }
        parts.push(put(loose(g), x, y, 0));
      }
      const g = join(parts), p = g.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color("#8f4527"), b = new THREE.Color("#c98a5c"), q = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        q.copy(a).lerp(b, 0.5 + 0.5 * sin(p.getY(i) * 1.3 + bumps(p.getX(i) * 8, p.getZ(i) * 8, 20) * 4));
        col.set([q.r, q.g, q.b], i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const x = mesh(g, both, 0, true);
      x.position.set(c.x, c.y, c.z);
      x.rotation.y = c.h;
      continue;
    }
    const open = t.kind === "gallery", lining = painted(`lining-${t.kind}`, given.matt({ roughness: 0.7, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0 }), {
      map_fragment: `vec3 g = texture2D(uNoise, vec2(vR.y * .02, vW.y * .1)).rgb; diffuseColor.rgb = ${place === "city" ? "vec3(.52, .53, .52)" : "vec3(.36, .35, .34)"} * (.7 + .5 * g.r); float joint = 1. - smoothstep(0., .015, abs(fract(vR.y / 10.) - .5)); diffuseColor.rgb *= 1. - .4 * joint;`,
      lights_fragment_begin: mattSky(open ? 0.6 : 0.2),
      // The lamps are only pictures of light, so the walls near them are lit by hand.
      emissivemap_fragment: open ? "" : `float lampAt = abs(fract(vR.y / 12.5) - .5) * 2.; totalEmissiveRadiance = diffuseColor.rgb * vec3(1., .82, .58) * (.34 + .5 * pow(lampAt, 3.));`,
    });
    if (surface[t.from] === "tar") mesh(strip(across, [0.02, 0.02, 0.02, 0.02, 0.02], (i) => i >= t.from && i < t.to), painted(`inside-${t.kind}`, given.matt({ map: kit.road.map, normalMap: low ? null : kit.road.normalMap, roughness: 0.9, envMapIntensity: open ? 0.35 : 0.06, emissive: "#ffffff" }), {
      map_fragment: "diffuseColor.rgb *= .8 + .3 * texture2D(uNoise, vW.xz * .01).r; float side = abs(vR.x), fw = fwidth(vR.x) + .01, white = smoothstep(vR.w - .85 - fw, vR.w - .85 + fw, side) * (1. - smoothstep(vR.w - .55 - fw, vR.w - .55 + fw, side)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72), white * .9) * (1. - .28 * exp(-pow((abs(vR.x - vR.z) - 1.05) / .6, 2.)));",
      lights_fragment_begin: mattSky(open ? 0.6 : 0.15),
      emissivemap_fragment: `float lampAt = abs(fract(vR.y / 12.5) - .5) * 2.; totalEmissiveRadiance = diffuseColor.rgb * vec3(1., .84, .62) * ${open ? "(.12 + .12 * lampAt)" : "(.3 + .55 * pow(lampAt, 2.) * exp(-side * side * .02))"};`,
    }), 1);
    const arch: Array<[number, number]> = open ? [[-1, 0], [-1, top * 0.8], [-0.7, top], [1, top]] : [[-1, 0], [-1, top * 0.55], [-0.86, top * 0.82], [-0.5, top], [0, top * 1.05], [0.5, top], [0.86, top * 0.82], [1, top * 0.55], [1, 0]];
    mesh(strip(arch.map(([k]) => w(k)), arch.map(([, y]) => y), on), lining, 1);
    const lamps: Item[] = [], pillars: Item[] = [];
    for (let i = t.from + 2; i < t.to; i += 5) {
      const c = beside(i, 0);
      lamps.push({ x: c.x, y: c.y + top * (open ? 0.97 : 1.02) - 0.12, z: c.z, turn: c.h, tilt: c.pitch });
      if (open) {
        const q = beside(i, wall[i] + 0.7);
        pillars.push({ x: q.x, y: q.y - 1, z: q.z, turn: q.h, size: [0.8, top + 1, 0.8] });
      }
    }
    copies(box(0.5, 0.1, 2.6), std({ color: "#000000", emissive: place === "city" ? "#ffe3b0" : "#ffc987", emissiveIntensity: 5 }), lamps, { receive: false });
    if (!open) copies(put(new THREE.PlaneGeometry(17, 13), 0, 0.05 - top, 0, -PI / 2), new THREE.MeshBasicMaterial({ map: spot, color: "#ffb870", transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false }), lamps, { receive: false });
    if (open) copies(box(1, 1, 1).translate(0, 0.5, 0), concrete, pillars, { cast: true });
    // Outside: a back of rock or a slab, and a frame round each mouth.
    if (place === "pass") {
      const rock = painted("back", matt({ roughness: 1, side: THREE.DoubleSide }), { map_fragment: "vec3 g = texture2D(uNoise, vW.xz * .02 + vW.y * .013).rgb; diffuseColor.rgb = mix(vec3(.20, .19, .18), vec3(.42, .40, .38), g.g) * (.75 + .5 * g.b); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .90, .95), smoothstep(.4, .75, normalize(vNormal).y * .3 + g.r) * smoothstep(3., 9., vW.y - 50.));", lights_fragment_begin: mattSky(0.8) });
      const lump = (i: number, k: number) => bumps(i * 9, k * 50, 33) * 5;
      if (open) mesh(strip([w(-1, -16), w(-1, -4), w(0), w(1, 0.8), w(1, 0.8)], [top * 1.4, (i) => top + 2.2 + lump(i, 1), top + 1.2, top + 0.9, top], on), rock, 1, true);
      else mesh(strip([w(-1, -22), w(-1, -13), w(-1, -4), w(0), w(1, 4), w(1, 13), w(1, 22)], [0, (i) => 9 + lump(i, 1), (i) => 13 + lump(i, 2), (i) => 14 + lump(i, 3), (i) => 13 + lump(i, 4), (i) => 9 + lump(i, 5), 0], on), rock, 1, true);
    }
    for (const [i, dir] of open ? [] : ([[t.from, -1], [t.to - 1, 1]] as const)) {
      const c = beside(i, 0), W = wall[i] + 0.5, s = new THREE.Shape(), hole = new THREE.Path(), far = W + (place === "city" ? 3.2 : 16), up = place === "city" ? top + 1.6 : top + 8;
      s.moveTo(-far, -3).lineTo(far, -3).lineTo(far * 0.96, up * 0.6).lineTo(far * (place === "city" ? 0.96 : 0.62), up).lineTo(-far * (place === "city" ? 0.96 : 0.62), up).lineTo(-far * 0.96, up * 0.6);
      hole.moveTo(W * arch[0][0], -2.95);
      for (const [k, y] of arch) hole.lineTo(k * W, y);
      hole.lineTo(W, -2.95);
      s.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: false }).translate(0, 0, dir > 0 ? 0 : -1.2), masonry = std({ color: place === "city" ? "#8d9094" : "#7f7a71", roughness: 0.95 });
      masonry.customProgramCacheKey = () => "masonry";
      masonry.onBeforeCompile = (q) => {
      kit.lit!(q);
        q.vertexShader = q.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO = position;");
        // Cut stones in courses, each a little different.
        q.fragmentShader = q.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <map_fragment>", "float row = floor(vO.y / .75); vec2 q = vec2(vO.x / 1.5 + .5 * mod(row, 2.), vO.y / .75), f = abs(fract(q) - .5); float pick = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 437.5), seen = 1. - smoothstep(.3, .9, fwidth(q.y)); diffuseColor.rgb *= mix(.95, .72 + .5 * pick, seen) * (1. - .45 * seen * smoothstep(.44, .5, max(f.x, f.y))) * mix(.7, 1., smoothstep(-1., 4., vO.y));");
      };
      const x = new THREE.Mesh(g, masonry);
      const uv = g.attributes.uv;
      for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) / 9, uv.getY(q) / 9);
      x.position.set(c.x, c.y, c.z);
      x.rotation.y = c.h;
      x.castShadow = !low;
      x.receiveShadow = true;
      x.renderOrder = 1;
      scene.add(x);
    }
  }

  /* ================================================================== */
  /* What stands on the road, and the signs that warn of it              */
  /* ================================================================== */
  {
    const by: Partial<Record<string, Item[]>> = {}, arrows: Item[] = [], posts: Item[] = [];
    for (const o of track.hazards) {
      const c = beside(o.idx, o.side);
      (by[o.kind] ??= []).push({ x: o.x, y: c.y, z: o.z, turn: c.h + (o.kind === "island" ? 0 : (hash(o.idx, 1) - 0.5) * 0.4), tilt: c.pitch });
      if (o.kind === "island") continue;
      // Two arrows on the road before it point to the free side, and a striped board stands beside them.
      for (const back of [16, 11]) {
        const i = (o.idx - back + N) % N, a = beside(i, o.side * 0.35);
        arrows.push({ x: a.x, y: a.y + 0.05, z: a.z, turn: a.h + sgn(o.side) * 0.55, tilt: a.pitch });
      }
      const i = (o.idx - 13 + N) % N, b = beside(i, sgn(o.side) * (H[i] + min(1.3, wall[i] - H[i])));
      posts.push({ x: b.x, y: b.y, z: b.z, turn: b.h + PI });
    }
    const Y = "#f2a916", W = "#efe9dc", R = "#c8321f", D = "#23262a";
    const drum = (x: number, z: number) => [dye(put(new THREE.CylinderGeometry(0.36, 0.36, 1.0, 14), x, 0.5, z), R), dye(put(new THREE.CylinderGeometry(0.368, 0.368, 0.2, 14, 1, true), x, 0.68, z), W), dye(put(new THREE.CylinderGeometry(0.368, 0.368, 0.16, 14, 1, true), x, 0.3, z), W), dye(put(new THREE.TorusGeometry(0.34, 0.03, 5, 14), x, 1.0, z, PI / 2), D)];
    const cone = (x: number, z: number) => [dye(put(box(0.5, 0.05, 0.5), x, 0.03, z), D), dye(put(new THREE.CylinderGeometry(0.05, 0.2, 0.72, 10), x, 0.4, z), "#e2571e"), dye(put(new THREE.CylinderGeometry(0.105, 0.142, 0.16, 10), x, 0.46, z), W)];
    const tyre = (x: number, y: number, z: number) => dye(put(new THREE.TorusGeometry(0.3, 0.15, 7, 14), x, y, z, PI / 2), y > 0.5 ? W : D);
    const shapes: Record<string, () => THREE.BufferGeometry> = {
      barrels: () => join([...drum(-0.62, -0.2), ...drum(0.62, -0.1), ...drum(0, 0.7), ...drum(0, -0.95)]),
      crate: () => join([[-0.55, 0.62, 0.1, 1.24], [0.72, 0.5, 0.35, 1.0], [-0.35, 1.68, 0.05, 0.9], [0.55, 0.42, -0.8, 0.84]].flatMap(([x, y, z, s], k) => [dye(put(box(s, s, s), x, y, z, 0, k * 0.35), k % 2 ? "#a97a45" : "#8f6336"), ...[-1, 1].map((e) => dye(put(box(s * 1.03, s * 0.13, s * 1.03), x, y + e * s * 0.42, z, 0, k * 0.35), "#6d4a28"))])),
      log: () => join([dye(put(new THREE.CylinderGeometry(0.52, 0.6, 3.1, 12), 0, 0.55, 0, 0, 0, PI / 2), "#5a4029"), ...[-1, 1].map((s) => dye(put(new THREE.CylinderGeometry(0.49, 0.49, 0.04, 12), s * 1.56, 0.55, 0, 0, 0, PI / 2), "#c49a63")), dye(put(new THREE.CylinderGeometry(0.1, 0.14, 1.1, 7), 0.5, 1.15, 0.1, 0.3, 0, -0.5), "#5a4029"), ...[-1.1, 0.2, 1].map((x) => dye(put(new THREE.IcosahedronGeometry(0.3, 1).scale(1.5, 0.4, 1), x, 1.02, -0.05), "#5f7d38"))]),
      roadworks: () => join([...[0.62, 1.02].flatMap((y) => Array.from({ length: 6 }, (_, k) => dye(put(box(0.5, 0.26, 0.07), -1.25 + k * 0.5, y, 0), k % 2 ? R : W))), ...[-1.1, 1.1].flatMap((x) => [dye(put(box(0.08, 1.25, 0.08), x, 0.62), D), dye(put(box(0.1, 0.08, 1.1), x, 0.05), D)]), ...[-0.9, 0.9].map((x) => dye(put(new THREE.SphereGeometry(0.12, 8, 6), x, 1.32), "#ffb11e")), ...cone(-1.3, -1.1), ...cone(0, -1.3), ...cone(1.3, -1.1)]),
      tyres: () => join([0, 0.3, 0.6].flatMap((y) => [[-0.65, 0], [0.05, -0.35], [0.7, 0.1], [0.05, 0.6]].map(([x, z]) => tyre(x, y + 0.15, z)))),
      rock: () => {
        const g = lump0(1.5, 3), p = g.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color(place === "canyon" ? "#8a452a" : "#5f5c57"), b = new THREE.Color(place === "canyon" ? "#c78a5f" : "#99948b"), c = new THREE.Color();
        for (let i = 0; i < p.count; i++) {
          const n = 0.75 + bumps(p.getX(i) * 20 + 50, p.getY(i) * 20 + p.getZ(i) * 13, 14) * 0.5;
          p.setXYZ(i, p.getX(i) * n * 1.1, max(-0.2, p.getY(i) * n * 0.85 + 0.5), p.getZ(i) * n);
          c.copy(a).lerp(b, n - 0.6 + max(0, p.getY(i)) * 0.25);
          col.set([c.r, c.g, c.b], i * 3);
        }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
      },
      island: () => join([dye(put(box(1.5, 0.62, 2.55), 0, 0.31), "#c3bdb0"), dye(put(box(1.0, 0.16, 2.55), 0, 0.7), "#d9d4c8"), dye(put(box(1.53, 0.2, 0.7), 0, 0.42), R), dye(put(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 6), 0, 1.1), "#8d9295"), dye(put(box(0.16, 0.22, 0.05), 0, 1.36), "#ffd257")]),
    };
    for (const k in by) copies(shapes[k](), both, by[k]!, { cast: true, area: AREA });
    // Where the road splits: a big board each way in front of the wall, and a rounded, padded end.
    const noses: Item[] = track.islands.map((s) => ({ ...beside(s.from - 1, s.side) })).map((a) => ({ x: a.x, y: a.y, z: a.z, turn: a.h }));
    copies(join([dye(put(new THREE.CylinderGeometry(1.1, 1.1, 1.1, 18), 0, 0.55), Y), ...[0, 1, 2, 3, 4, 5].map((k) => dye(put(box(0.36, 1.12, 0.1), sin(k * 1.047) * 1.08, 0.55, cos(k * 1.047) * 1.08, 0, k * 1.047), D)), dye(put(box(0.12, 2.4, 0.12), 0, 2.2), "#8d9295"), dye(put(box(2.3, 0.9, 0.08), 0, 3, -0.1), "#1c5ea8"), ...[1, -1].flatMap((s) => [dye(put(box(0.7, 0.13, 0.03), s * 0.55, 3, -0.16), W), dye(put(box(0.36, 0.12, 0.03), s * 0.85, 3.1, -0.16, 0, 0, s * -0.78), W), dye(put(box(0.36, 0.12, 0.03), s * 0.85, 2.9, -0.16, 0, 0, s * 0.78), W)])]), both, noses, { cast: true });
    const arrow = new THREE.ShapeGeometry(new THREE.Shape([[-0.32, -2], [0.32, -2], [0.32, 0.3], [1.05, 0.3], [0, 2], [-1.05, 0.3], [-0.32, 0.3]].map(([a, b]) => new THREE.Vector2(a, b)))).rotateX(PI / 2);
    copies(arrow, std({ color: "#f3efe2", roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, emissive: "#ffffff", emissiveIntensity: P.night ? 0.12 : 0 }), arrows);
    copies(join([dye(put(box(0.09, 2.2, 0.09), 0, 1.1), "#8d9295"), ...Array.from({ length: 4 }, (_, k) => dye(put(box(0.62, 0.3, 0.05), 0, 1.0 + k * 0.3, 0.04), k % 2 ? R : W))]), both, posts, { cast: high });
  }
  /* ---- chevrons on the outside of sharp bends, so you see the way before you reach it ---- */
  {
    const left: Item[] = [], right: Item[] = [];
    for (let i = 0, last = -99; i < N; i++) {
      if (i - last < 4 || abs(bend[i]) < 0.045 || inside(track.tunnels, i) || inside(track.bridges, i)) continue;
      const s = bend[i] > 0 ? -1 : 1, a = beside(i, s * (wallAt(i) + 0.5));
      if (clear(a.x, a.z) < wallAt(i) - 0.4) continue;
      (s > 0 ? left : right).push({ x: a.x, y: a.y + (P.night ? 0.2 : 0), z: a.z, turn: a.h + (s * PI) / 2 + s * 0.35 });
      last = i;
    }
    const board = (d: number) => join([dye(put(box(1.9, 1.2, 0.08), 0, 1.75), "#b3261e"), ...[-1, 1].map((x) => dye(put(box(0.08, 1.3, 0.08), x * 0.7, 0.6, -0.04), "#8d9295")), ...[-0.5, 0.1].flatMap((x) => [1, -1].map((v) => dye(put(box(0.72, 0.24, 0.03), d * (x + 0.2), 1.75 + v * 0.23, 0.06, 0, 0, d * v * -0.8), "#f4f0e6")))]);
    copies(board(-1), both, left, { cast: high, area: AREA });
    copies(board(1), both, right, { cast: high, area: AREA });
  }

  /* ================================================================== */
  /* Helpers for filling the land                                        */
  /* ================================================================== */
  /** Places beside the road, `near` to `far` metres beyond its barrier, at least `gap` apart. */
  function scatter(n: number, near: number, far: number, gap: number, ok: (x: number, z: number, y: number, i: number) => boolean = () => true, power = 1.6): Item[] {
    const out: Item[] = [], taken = new Map<string, Item[]>(), key = (x: number, z: number) => `${floor(x / gap)},${floor(z / gap)}`;
    for (let tries = 0; out.length < n && tries < n * 14; tries++) {
      const i = (rnd() * N) | 0, s = rnd() < 0.5 ? 1 : -1, p = beside(i, s * (wallAt(i) + near + (far - near) * rnd() ** power)), [k, d] = nearest(p.x, p.z);
      if (d < wallAt(k) + near - 0.4 || hypot(p.x - kit.S0.x, p.z - kit.S0.z) < 50) continue;
      let free = true;
      for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) for (const q of taken.get(key(p.x + a * gap, p.z + b * gap)) ?? []) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < gap * gap) free = false;
      if (!free) continue;
      const y = lay.height(p.x, p.z);
      if (!ok(p.x, p.z, y, k)) continue;
      const it: Item = { x: p.x, y, z: p.z, turn: rnd() * 6.28 };
      out.push(it);
      const t = key(p.x, p.z);
      if (taken.has(t)) taken.get(t)!.push(it);
      else taken.set(t, [it]);
    }
    return out;
  }
  const many = (n: number) => Math.round(n * (low ? 0.4 : high ? 1.7 : 1));
  const flat = (x: number, z: number, r: number) => max(...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => lay.height(x + a, z + b))) - min(...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => lay.height(x + a, z + b)));
  const plain = (list: Item[]) => list.map((t) => ({ ...t, color: undefined }));
  const bark = std({ color: "#54402e", roughness: 0.95 });

  /** Conifers: skirts of hanging branches, one over the other, narrow at the top. */
  function pines(items: Item[], snowy = false) {
    const map = needles(snowy);
    const tiers = (n: number, around: number) => {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], shade: number[] = [];
      for (let k = 0; k < n; k++) {
        const t = k / n, y0 = 1.1 + t * 7.0, R = 2.15 * (1 - t) ** 0.9 + 0.22, drop = 1.05 + (1 - t) * 1.0 + 1.6 / n, r0 = R * 0.06, spin = k * 1.9;
        for (let a = 0; a < around; a++) {
          const u = [a / around, (a + 1) / around], at = u.map((v) => v * 2 * PI + spin), wob = [a, a + 1].map((v) => 0.86 + 0.26 * hash(v % around, k));
          const P4 = [[r0, y0 + drop * 0.75, 0, 1], [R * wob[0], y0 - drop * 0.25, 0, 0], [R * wob[1], y0 - drop * 0.25, 1, 0], [r0, y0 + drop * 0.75, 1, 1]] as const;
          for (const q of [0, 1, 2, 0, 2, 3]) {
            const [rad, y, e, v] = P4[q], an = at[e];
            pos.push(cos(an) * rad, y, sin(an) * rad);
            nor.push(cos(an) * 0.78, 0.62, sin(an) * 0.78);
            uv.push(u[e] * 3 + k * 0.37, v);
            shade.push((0.55 + 0.5 * t) * (v ? 0.55 : 1.08));
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("aS", new THREE.Float32BufferAttribute(shade, 1));
      return g;
    };
    copies(tiers(low ? 5 : high ? 10 : 8, low ? 6 : 9), kit.leafy(map, snowy ? "snowpine" : "pine"), items, { cast: true, area: AREA, far: low ? undefined : tiers(4, 6) });
    copies(new THREE.CylinderGeometry(0.1, 0.24, 3, 7).translate(0, 1.2, 0), bark, plain(items), { area: AREA, cast: high, view: 150 });
  }
  /** Rows of whole trees painted on flat cards, for the depth of a wood far beyond the road: two triangles each. */
  function woods(items: Item[], kinds: "pine" | "mixed" | "broad", snowy = false) {
    const g = new THREE.BufferGeometry(), d: number[] = [], u: number[] = [], n: number[] = [], a: number[] = [];
    for (const turn of [0, PI / 2]) for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      d.push(cos(turn) * x * 9, y * 11, sin(turn) * x * 9);
      u.push((x + 1) / 2, y);
      n.push(0, 0.75, 0.66);
      a.push(0.62 + y * 0.42);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(d, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(a, 1));
    copies(g, kit.leafy(grove(kinds, snowy), `woods-${kinds}-${snowy}`), items, { receive: false, area: AREA * 2, view: kit.VIEW * 1.5 });
  }
  /** Broad trees. */
  function broad(items: Item[], greens: string[], name: string) {
    const lobes = [[0, 5.4, 0, 1.9], [1.4, 4.4, 0.4, 1.45], [-1.3, 4.5, -0.5, 1.45], [0.2, 4.2, 1.35, 1.35], [-0.2, 4.3, -1.45, 1.35]];
    const card = (n: number, big: number) => kit.crown(n, 5, (k, r) => {
      const l = lobes[k % 5], a = r() * 6.28, b = Math.acos(r() * 1.75 - 0.75), d = l[3] * (0.7 + r() * 0.32);
      return [l[0] + sin(b) * cos(a) * d, l[1] + cos(b) * d * 0.85, l[2] + sin(b) * sin(a) * d, (0.62 + r() * 0.32) * big];
    });
    copies(card(low ? 28 : high ? 105 : 58, 1), kit.leafy(leaves(greens), name), items, { cast: true, area: AREA, far: low ? undefined : card(18, 1.6) });
    copies(join([put(new THREE.CylinderGeometry(0.15, 0.34, 3.6, 8), 0, 1.7), put(new THREE.CylinderGeometry(0.06, 0.13, 2.4, 6), 0.55, 3.6, 0.1, 0, 0, -0.55), put(new THREE.CylinderGeometry(0.06, 0.12, 2.2, 6), -0.45, 3.5, -0.2, 0.25, 0, 0.5)]), bark, plain(items), { cast: true, area: AREA });
  }
  const bushes = (items: Item[], greens: string[], name: string) =>
    copies(kit.crown(16, 9, (_, r) => {
      const a = r() * 6.28, d = r() * 0.8;
      return [cos(a) * d, 0.35 + r() * 0.6, sin(a) * d, 0.5];
    }), kit.leafy(leaves(greens), name), items, { cast: high, area: AREA });
  const tint = (h: number, s: number, l: number) => new THREE.Color().setHSL(h + rnd() * 0.05, s, l + rnd() * 0.22);
  /** Boulders worn round, in the colours of the place. */
  function boulders(items: Item[], dark: string, light: string, seed: number) {
    // None reaches over the barrier.
    for (const t of items) {
      const [k, d] = nearest(t.x, t.z), room = max(0.4, d - wallAt(k) + 0.3), z = t.size as [number, number, number], f = min(1, room / (max(z[0], z[2]) * 1.1));
      t.size = [z[0] * f, z[1] * f, z[2] * f];
    }
    const g = lump0(1, high ? 4 : 2), p = g.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color(dark), b = new THREE.Color(light), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const n = 0.7 + bumps(p.getX(i) * 12 + seed * 9, p.getY(i) * 12 + p.getZ(i) * 9, 9) * 0.6;
      p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.8, p.getZ(i) * n);
      c.copy(a).lerp(b, min(1, max(0, n - 0.55 + p.getY(i) * 0.3)));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    copies(g, std({ vertexColors: true, roughness: 0.95, normalMap: low ? null : kit.road.normalMap }), items, { cast: true, area: AREA });
  }
  /** Small houses: plastered walls with windows, under a tiled roof. */
  function houses(items: Item[], roof: string[], walls: string[]) {
    const shell = std({ roughness: 0.9 });
    shell.onBeforeCompile = (s) => {
      kit.lit!(s);
      Object.assign(s.uniforms, shared);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vO = position * vSz; vNo = normal;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz; uniform sampler2D uNoise;").replace("#include <map_fragment>", `
        if (abs(vNo.y) < .5) {
          float u = abs(vNo.x) > .5 ? vO.z : vO.x, half0 = (abs(vNo.x) > .5 ? vSz.z : vSz.x) * .5; vec2 q = vec2(u / 2.6, vO.y / 2.9), f = fract(q); 
          float inside = step(.9, half0 - abs(u)), pane = step(abs(f.x - .5), .17) * step(.34, f.y) * step(f.y, .76) * inside, frame = step(abs(f.x - .5), .22) * step(.29, f.y) * step(f.y, .81) * inside - pane, wing = step(.22, abs(f.x - .5)) * step(abs(f.x - .5), .36) * step(.32, f.y) * step(f.y, .78) * inside;
          vec3 stain = texture2D(uNoise, vec2(u * .05, vO.y * .02)).rgb; diffuseColor.rgb *= .8 + .3 * stain.r; diffuseColor.rgb *= mix(.72, 1., smoothstep(0., 1.4, vO.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .83, .76), frame); diffuseColor.rgb = mix(diffuseColor.rgb, ${place === "coast" ? "vec3(.10, .32, .40)" : "vec3(.24, .15, .09)"}, wing * .9); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .10, .13) + .22 * f.y * vec3(.7, .85, 1.), pane);
        }`);
    };
    shell.customProgramCacheKey = () => `house-${place}-${level}`;
    copies(box(1, 1, 1).translate(0, 0.5, 0), shell, items, { cast: true, area: AREA * 2 });
    const a = 0.58, b = 0.56, g = new THREE.BufferGeometry(), p = [[-a, 0, b], [a, 0, b], [a, 1, 0], [-a, 0, b], [a, 1, 0], [-a, 1, 0], [a, 0, -b], [-a, 0, -b], [-a, 1, 0], [a, 0, -b], [-a, 1, 0], [a, 1, 0], [0.5, 0, -0.5], [0.5, 0.92, 0], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 0.92, 0], [-0.5, 0, -0.5]];
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
    g.computeVertexNormals();
    const tiles = std({ roughness: 0.9, side: THREE.DoubleSide });
    tiles.onBeforeCompile = (s) => {
      kit.lit!(s);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO = position * vec3(length(instanceMatrix[0].xyz), 1., length(instanceMatrix[2].xyz));");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <color_fragment>", "#include <color_fragment>\nfloat row = vO.z * 3.; float seen = 1. - smoothstep(.3, .9, fwidth(row)); diffuseColor.rgb *= 1. - .38 * seen * smoothstep(.7, 1., fract(row)); diffuseColor.rgb *= .85 + .3 * fract(sin(dot(floor(vec2(vO.x * 3., row)), vec2(12.99, 78.23))) * 437.5) * seen;");
    };
    tiles.customProgramCacheKey = () => "tiles";
    copies(g, tiles, items.map((t, i) => {
      const [w, h, d] = t.size as [number, number, number];
      return { ...t, y: (t.y ?? 0) + h, size: [w, d * 0.36, d] as [number, number, number], color: roof[i % roof.length] };
    }), { cast: true, area: AREA * 2 });
    void walls;
  }
  /** Water with small waves crossing each other, foam where it meets the land, and light dancing on the bottom where it is shallow. */
  function water(o: { deep: string; clear: string; y: number; from: [number, number, number, number]; cells: number; foam: number; calm?: number }) {
    const [x0, z0, x1, z1] = o.from, nx = Math.ceil((x1 - x0) / o.cells), nz = Math.ceil((z1 - z0) / o.cells), pos: number[] = [], aS: number[] = [], idx: number[] = [], W = nx + 1;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
      pos.push(x, o.y, z);
      aS.push(max(-60, min(20, lay.shore!(x, z))));
      if (i < nx && j < nz) {
        const k = j * W + i;
        idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1);
      }
    }
    // Leave out squares that lie well inland.
    const keep: number[] = [];
    for (let k = 0; k < idx.length; k += 3) if (min(aS[idx[k]], aS[idx[k + 1]], aS[idx[k + 2]]) < 16) keep.push(idx[k], idx[k + 1], idx[k + 2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aShore", new THREE.Float32BufferAttribute(aS, 1));
    g.setIndex(keep);
    g.computeVertexNormals();
    const c = (s: string) => {
      const q = new THREE.Color(s);
      return `vec3(${q.r.toFixed(3)}, ${q.g.toFixed(3)}, ${q.b.toFixed(3)})`;
    }, wave = (o.calm ?? 1).toFixed(2), sunny = kit.sunDir.toArray().map((v) => v.toFixed(4)).join(", ");
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: shared.uT as { value: number }, uRip: { value: ripples() }, uNoise: shared.uNoise as { value: THREE.Texture } },
      vertexShader: `attribute float aShore; varying float vS; varying vec3 vW; uniform float uT;
        #include <common>
        #include <fog_pars_vertex>
        void main() { vec3 p = position; vS = aShore; float far = smoothstep(2., -30., aShore) * ${wave};
          // Three swells of different length, each its own way.
          p.y += far * (sin(p.x * .07 + p.z * .03 + uT * .9) * .30 + sin(p.x * -.045 + p.z * .11 + uT * 1.25) * .19 + sin(p.x * .21 - p.z * .16 + uT * 2.1) * .06);
          vW = p; vec4 mvPosition = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `varying float vS; varying vec3 vW; uniform float uT; uniform sampler2D uRip, uNoise;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec3 a = texture2D(uRip, vW.xz * .045 + uT * vec2(.013, .009)).xyz * 2. - 1., b = texture2D(uRip, vW.zx * .021 - uT * vec2(.008, .011)).xyz * 2. - 1.;
          vec3 eye = normalize(cameraPosition - vW), n = normalize(vec3((a.x + b.x) * ${(0.3 * (o.calm ?? 1)).toFixed(2)}, 1., (a.y + b.y) * ${(0.3 * (o.calm ?? 1)).toFixed(2)}));
          float depth = smoothstep(0., -70., vS), facing = pow(1. - max(0., dot(eye, n)), 4.);
          vec3 body = mix(${c(o.clear)}, ${c(o.deep)}, depth);
          // Light focused by the waves onto the bottom, only where you can see the bottom.
          ${low ? "" : `vec2 k = vW.xz * .11; float net = min(abs(texture2D(uNoise, k + uT * .012).r - .5), abs(texture2D(uNoise, k * 1.31 - uT * .015 + .4).g - .5)); body += ${c(o.clear)} * smoothstep(.035, .0, net) * (1. - smoothstep(.0, .55, depth)) * .8 * ${P.night ? "0." : "1."};`}
          vec3 skyC = mix(${c(P.sky.low)}, ${c(P.sky.middle)}, clamp(reflect(-eye, n).y * 2.5, 0., 1.));
          vec3 col = mix(body, skyC, .05 + .55 * facing);
          col += ${c(P.sky.sun)} * pow(max(0., dot(reflect(-eye, n), vec3(${sunny}))), 160.) * ${(P.sunPower * 0.8).toFixed(2)};
          float f = texture2D(uNoise, vW.xz * .03 + uT * .004).r, line = vS + 1.5 + sin(uT * .55 + f * 5.) * 1.6 + (f - .5) * 6.;
          float foam = ${o.foam.toFixed(2)} * (smoothstep(-2.6, -.2, line) * (1. - smoothstep(2.8, 5.2, line)) * smoothstep(.42, .6, texture2D(uNoise, vW.xz * .16 + uT * .01).g + .1) + smoothstep(.05, .0, abs(fract(vS * .07 + uT * .06 + f * .6) - .5) - .02) * smoothstep(-26., -8., vS) * step(vS, -3.) * smoothstep(.5, .62, f) * .5);
          col = mix(col, vec3(.92, .95, .95) * ${(0.55 + P.sunPower * 0.1).toFixed(2)}, clamp(foam, 0., 1.));
          gl_FragColor = vec4(col, clamp(max(foam, smoothstep(2.5, -7., vS) * .5 + .42 + facing * .4), 0., 1.) * (1. - smoothstep(3., 12., vS)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const x = mesh(g, m, 4);
    x.receiveShadow = false;
    x.frustumCulled = false;
  }
  const kitty: Tools = { scatter, many, flat, pines, broad, bushes, boulders, houses, water, horizon, tint, color, both, mesh, inside, concrete, plain, low, high, woods };
  ({ coast, pass, canyon, city, forest, works })[place](kit, kitty);
  void every;
  void steel;
  return flats;
}

interface Tools {
  scatter: (n: number, near: number, far: number, gap: number, ok?: (x: number, z: number, y: number, i: number) => boolean, power?: number) => Item[];
  many: (n: number) => number;
  flat: (x: number, z: number, r: number) => number;
  pines: (items: Item[], snowy?: boolean) => void;
  woods: (items: Item[], kind: "pine" | "mixed" | "broad", snowy?: boolean) => void;
  broad: (items: Item[], greens: string[], name: string) => void;
  bushes: (items: Item[], greens: string[], name: string) => void;
  boulders: (items: Item[], dark: string, light: string, seed: number) => void;
  houses: (items: Item[], roof: string[], walls: string[]) => void;
  water: (o: { deep: string; clear: string; y: number; from: [number, number, number, number]; cells: number; foam: number; calm?: number }) => void;
  horizon: (rows: Array<[number, number, string]>, sharp: number, from?: number) => void;
  tint: (h: number, s: number, l: number) => THREE.Color;
  color: THREE.MeshStandardMaterial;
  both: THREE.MeshStandardMaterial;
  mesh: (g: THREE.BufferGeometry, m: THREE.Material, order?: number, cast?: boolean) => THREE.Mesh;
  inside: (list: Array<{ from: number; to: number }>, i: number, more?: number) => boolean;
  concrete: THREE.Material;
  plain: (list: Item[]) => Item[];
  low: boolean;
  high: boolean;
}

/* ==================================================================== */
/* Lighthouse Coast                                                      */
/* ==================================================================== */
function coast({ copies, lay, rnd, leafy, P, std, every, scene, clear }: Kit, t: Tools) {
  t.water({ deep: "#0b4f74", clear: "#36b5b0", y: 0, from: [-900, -900, 900, 420], cells: 14, foam: 1 });
  const far = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000).rotateX(-PI / 2), std({ color: "#0d4a69", roughness: 0.6, envMapIntensity: 0.5 }));
  far.position.y = -1.6;
  far.renderOrder = 5;
  scene.add(far);
  // Hills only inland: the sea keeps its horizon.
  const inland = (x: number, z: number) => lay.shore!(x, z);
  /* palms */
  const frond = (() => {
    const pos: number[] = [], shade: number[] = [], uv: number[] = [], n = 13;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + (k % 2) * 0.12, drop = 0.35 + (k % 3) * 0.28;
      let px = cos(a) * 0.1, py = 6.5, pz = sin(a) * 0.1;
      for (let s = 0; s < 5; s++) {
        const u0 = s / 5, u1 = (s + 1) / 5, r1 = u1 * 3.5, qx = cos(a) * r1, qy = 6.5 + sin(u1 * 2.1) * 0.7 - u1 * u1 * (1.1 + drop), qz = sin(a) * r1, w0 = 0.62 * sin(min(1, u0 + 0.18) * PI), w1 = 0.62 * sin(min(1, u1 + 0.1) * PI), ox = -sin(a), oz = cos(a);
        for (const [x, y, z, w, e, u] of [[px, py, pz, w0, -1, u0], [px, py, pz, w0, 1, u0], [qx, qy, qz, w1, 1, u1], [px, py, pz, w0, -1, u0], [qx, qy, qz, w1, 1, u1], [qx, qy, qz, w1, -1, u1]] as const) {
          pos.push(x + ox * w * e, y - w * 0.35, z + oz * w * e);
          shade.push(0.62 + 0.38 * u);
          uv.push(u, (e + 1) / 2);
        }
        [px, py, pz] = [qx, qy, qz];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(shade, 1));
    g.computeVertexNormals();
    return g;
  })();
  const comb = (() => {
    // One frond seen from above: thin leaflets off a middle rib.
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = 256;
    c.height = 64;
    g.lineCap = "round";
    for (let x = 6; x < 250; x += 5) for (const s of [1, -1]) {
      g.strokeStyle = x % 10 < 5 ? "#5e8a3a" : "#77a349";
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(x, 32);
      g.lineTo(min(254, x + 18), 32 + s * 29);
      g.stroke();
    }
    g.strokeStyle = "#a5b45c";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, 32);
    g.lineTo(252, 32);
    g.stroke();
    const m = new THREE.CanvasTexture(c);
    m.colorSpace = THREE.SRGBColorSpace;
    m.anisotropy = 2;
    return m;
  })();
  const palms = t.scatter(t.many(210), 1.8, 34, 6, (x, z, y) => y > 1.4 && inland(x, z) > 6);
  for (const p of palms) {
    p.size = 0.95 + rnd() * 0.55;
    p.color = t.tint(0.2, 0.2, 0.8);
  }
  copies(frond, leafy(comb, "palm"), palms, { cast: true, area: AREA });
  const trunk = new THREE.CylinderGeometry(0.13, 0.24, 6.6, 8, 5).translate(0, 3.3, 0), tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + sin(tp.getY(i) * 0.24) * 0.0);
  copies(trunk, std({ color: "#8b7355", roughness: 0.95 }), t.plain(palms), { cast: true, area: AREA });
  const green = ["#4f7a34", "#648f42", "#7da352", "#3f6a2b"];
  const trees = t.scatter(t.many(190), 7, 120, 7, (x, z, y) => y > 6 && inland(x, z) > 40);
  for (const p of trees) [p.size, p.color] = [0.8 + rnd() * 0.6, t.tint(0.2, 0.18, 0.76)];
  t.broad(trees, green, "coast");
  const shrubs = t.scatter(t.many(300), 0.6, 50, 2.6, (x, z, y) => y > 3.5 && inland(x, z) > 14);
  for (const p of shrubs) [p.size, p.color] = [0.7 + rnd() * 0.9, rnd() < 0.2 ? new THREE.Color("#ffb7c8") : t.tint(0.2, 0.18, 0.76)];
  t.bushes(shrubs, green, "coast-bush");
  const stones = t.scatter(t.many(110), 3, 60, 5, (x, z, y) => y < 5 && inland(x, z) > -8 && inland(x, z) < 26);
  for (const p of stones) p.size = [0.8 + rnd() * 2.4, 0.7 + rnd() * 1.8, 0.8 + rnd() * 2.2];
  t.boulders(stones, "#6d675c", "#a9a08e", 4);
  const groves = t.scatter(150, 60, 230, 14, (x, z, y) => y > 8 && inland(x, z) > 60, 1);
  for (const p of groves) [p.size, p.y, p.color] = [0.7 + rnd() * 0.4, (p.y ?? 0) - 1.4, t.tint(0.21, 0.14, 0.78)];
  t.woods(groves, "broad");
  /* the town: white houses climbing the hill */
  const homes = t.scatter(t.many(120), 6, 95, 13, (x, z, y) => y > 8 && inland(x, z) > 45 && t.flat(x, z, 6) < 5.5);
  for (const h of homes) {
    h.size = [8 + rnd() * 5, 5.6 + floor(rnd() * 2) * 2.9, 7 + rnd() * 3];
    h.turn = floor(rnd() * 4) * (PI / 2) + (rnd() - 0.5) * 0.3;
    h.y = (h.y ?? 0) - 1.8;
    h.color = ["#f3ede0", "#efe2c9", "#f6f2ea", "#e9d3bd", "#dfe6e4"][(rnd() * 5) | 0];
  }
  t.houses(homes, ["#b9603f", "#a9523a", "#c27249"], []);
  /* the lighthouse on its point, with a turning light */
  const lx = 396, lz = -208, ly = lay.height(lx, lz) - 0.5;
  const tower = t.mesh(join([
    dye(put(new THREE.CylinderGeometry(3.1, 4.4, 7.4, 28), 0, 3.7), "#f2ede2"), dye(put(new THREE.CylinderGeometry(2.7, 3.12, 6, 28), 0, 10.4), "#c23b2a"), dye(put(new THREE.CylinderGeometry(2.35, 2.7, 6, 28), 0, 16.4), "#f2ede2"), dye(put(new THREE.CylinderGeometry(2.05, 2.35, 5, 28), 0, 21.9), "#c23b2a"),
    dye(put(new THREE.CylinderGeometry(3.1, 2.4, 0.8, 28), 0, 24.8), "#e8e2d4"), dye(put(new THREE.TorusGeometry(3, 0.06, 6, 28), 0, 26.2, 0, PI / 2), "#30353a"), ...Array.from({ length: 14 }, (_, k) => dye(put(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 5), cos(k * 0.449) * 3, 25.7, sin(k * 0.449) * 3), "#30353a")),
    ...Array.from({ length: 8 }, (_, k) => dye(put(box(0.14, 3, 0.14), cos(k * 0.785) * 1.6, 26.7, sin(k * 0.785) * 1.6), "#30353a")), dye(put(new THREE.ConeGeometry(2.2, 1.9, 28), 0, 29.1), "#c23b2a"), dye(put(new THREE.SphereGeometry(0.3, 10, 8), 0, 30.2), "#d9b04a"),
    ...[3, 10, 16].map((y) => dye(put(box(0.7, 1.2, 0.3), 0, y, -(4.0 - y * 0.075)), "#2a3238")), dye(put(box(8, 4, 6), 7, 2, 2), "#f2ede2"), dye(put(box(8.6, 0.4, 6.6), 7, 4.2, 2), "#a9523a"),
  ]), t.both, 0, true);
  tower.position.set(lx, ly, lz);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10), new THREE.MeshBasicMaterial({ color: "#fff3cf", fog: false }));
  lamp.position.set(lx, ly + 26.6, lz);
  scene.add(lamp);
  /* boats, and parasols on the beach */
  const boats: Item[] = [];
  for (let k = 0; k < 17; k++) {
    const x = -420 + k * 54 + (rnd() - 0.5) * 30, z = alongCoast(x).z - 55 - rnd() * 190;
    if (lay.shore!(x, z) < -30 && clear(x, z) > 45) boats.push({ x, y: -0.1, z, turn: rnd() * 6.28, size: 0.9 + rnd() * 0.6 });
  }
  const sail = new THREE.BufferGeometry();
  sail.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.7, 0.1, 0, 1.7, -3.2, 0, 9, 0.1, 0, 1.6, 0.4, 0, 7.6, 0.3, 0, 1.6, 2.9], 3));
  sail.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  sail.computeVertexNormals();
  const hull = new THREE.CylinderGeometry(1.25, 0.75, 1.3, 14).scale(1, 1, 3.1).toNonIndexed();
  copies(join([dye(put(hull, 0, 0.65), "#f1ece0"), dye(put(box(0.1, 9, 0.1), 0, 5, 0.2), "#a78a62"), dye(sail, "#f7f4ea")]), t.both, boats, { view: 1100 });
  const shades: Item[] = [];
  for (let k = 0; k < 60; k++) {
    const x = -440 + rnd() * 480, z = alongCoast(x).z + 3 + rnd() * 9, y = lay.height(x, z);
    if (y > 0.4 && y < 4.6 && clear(x, z) > 20) shades.push({ x, y, z, turn: rnd() * 6, color: ["#e2573b", "#f4efe2", "#2f8f96", "#f0b63c"][(rnd() * 4) | 0] });
  }
  copies(join([put(new THREE.ConeGeometry(1.5, 0.6, 10), 0, 2.2), put(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5), 0, 1.1)]), std({ roughness: 0.8, side: THREE.DoubleSide }), shades, { area: AREA });
  void P;
  void every;
}

/* ==================================================================== */
/* Summit Pass                                                           */
/* ==================================================================== */
function pass({ copies, lay, rnd, std, track, beside, wallAt, strip, matt, painted, mattSky }: Kit, t: Tools) {
  t.horizon([[950, 210, "#6a6f6c"], [1350, 330, "#7d868c"], [1800, 430, "#96a3b0"]], 0.85);
  const ok = (snow: boolean) => (x: number, z: number, y: number) => (snow ? y > 40 && y < 72 : y < 42 && y > -2) && t.flat(x, z, 3) < 6;
  const pines = t.scatter(t.many(560), 1.8, 110, 4, ok(false), 2.4), white = t.scatter(t.many(210), 1.8, 90, 5, ok(true), 1.8);
  for (const p of [...pines, ...white]) {
    p.size = 0.8 + rnd() * 0.85;
    p.color = t.tint(0.27, 0.12, 0.76);
    p.y = (p.y ?? 0) - 0.25;
  }
  t.pines(pines);
  t.pines(white, true);
  for (const [snow, n] of [[false, 420], [true, 170]] as const) {
    const deep = t.scatter(n, 34, 235, 11, (x, z, y) => (snow ? y > 42 && y < 80 : y < 44 && y > -2) && t.flat(x, z, 5) < 11, 1);
    for (const p of deep) [p.size, p.y, p.color] = [0.8 + rnd() * 0.5, (p.y ?? 0) - 1.6, t.tint(0.25, 0.1, 0.76)];
    t.woods(deep, "pine", snow);
  }
  const rocks = t.scatter(t.many(170), 0.8, 70, 3.2, () => true);
  for (const p of rocks) {
    const s = 0.5 + rnd() ** 3 * 4;
    p.size = [s * (1 + rnd()), s * (0.8 + rnd() * 0.6), s * (1 + rnd())];
  }
  t.boulders(rocks, "#55524d", "#a19c94", 2);
  /* stone walls along the drops, where the road is highest */
  const wallStone = painted("parapet", matt({ roughness: 0.95, side: THREE.DoubleSide }), {
    map_fragment: "float row = floor(vW.y / .42); vec2 q = vec2(vR.y / 1.1 + .5 * mod(row, 2.), vW.y / .42), f = abs(fract(q) - .5); float pick = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 437.5), seen = 1. - smoothstep(.3, .9, fwidth(q.x)); diffuseColor.rgb = mix(vec3(.27, .26, .245), vec3(.47, .45, .42), mix(.5, pick, seen)); diffuseColor.rgb *= 1. - .55 * seen * smoothstep(.38, .5, max(f.x, f.y));",
    lights_fragment_begin: mattSky(0.8),
  });
  void strip;
  void wallStone;
  void track;
  void beside;
  void wallAt;
  /* huts down in the valley, and a cable car over it all */
  const huts = t.scatter(t.many(26), 8, 90, 16, (x, z, y) => y < 24 && t.flat(x, z, 7) < 5);
  for (const h of huts) {
    h.size = [8 + rnd() * 3, 4.4 + rnd() * 1.5, 7 + rnd() * 2];
    h.turn = rnd() * 6.28;
    h.y = (h.y ?? 0) - 1.4;
    h.color = ["#7a5334", "#8a6140", "#6b4a30"][(rnd() * 3) | 0];
  }
  t.houses(huts, ["#6b3f30", "#57413a", "#7c4a34"], []);
  const line: Array<[number, number]> = [[-250, 60], [-150, 0], [-60, -70], [40, -100], [150, -110]], towers: Item[] = [], ropes: Item[] = [], cabins: Item[] = [];
  line.forEach(([x, z], k) => {
    const y = lay.height(x, z), n = line[min(k + 1, line.length - 1)], b = line[max(0, k - 1)], turn = Math.atan2(n[0] - b[0], n[1] - b[1]);
    towers.push({ x, y: y - 1, z, turn });
    if (k === line.length - 1) return;
    const y2 = lay.height(n[0], n[1]), d = hypot(n[0] - x, n[1] - z);
    for (const s of [1, -1]) {
      const o = [cos(turn) * s * 3.4, -sin(turn) * s * 3.4], dy = y2 - y, l = hypot(d, dy);
      ropes.push({ x: (x + n[0]) / 2 + o[0], y: (y + y2) / 2 + 20.5, z: (z + n[1]) / 2 + o[1], turn: Math.atan2(n[0] - x, n[1] - z), tilt: PI / 2 - Math.asin(dy / l), size: [1, l, 1] });
      for (const u of [0.25, 0.7]) cabins.push({ x: x + (n[0] - x) * u + o[0], y: y + dy * u + 20.4, z: z + (n[1] - z) * u + o[1], turn, color: s > 0 ? "#c8402c" : "#e8e4d8" });
    }
  });
  copies(join([put(new THREE.CylinderGeometry(0.4, 0.8, 21, 10), 0, 10.5), put(box(8.4, 0.5, 0.6), 0, 21)]), std({ color: "#8f979c", metalness: 0.5, roughness: 0.5 }), towers, { cast: true, view: 700 });
  copies(new THREE.CylinderGeometry(0.06, 0.06, 1, 4), std({ color: "#33383c" }), ropes, { receive: false, view: 700 });
  copies(join([put(box(2.2, 2.3, 2.8), 0, -3.6), put(box(0.12, 2.6, 0.12), 0, -1.3)]), std({ roughness: 0.5 }), cabins, { cast: true, view: 700 });
}

/* ==================================================================== */
/* Red Canyon                                                            */
/* ==================================================================== */
function canyon({ copies, rnd, std, lay, clear, leafy, crown }: Kit, t: Tools) {
  t.horizon([[900, 120, "#a85f3c"], [1300, 170, "#a9694c"], [1750, 230, "#a87a68"]], 0.45);
  /* table mountains: layers with straight sides */
  const mesa = (seed: number) => {
    const g = new THREE.CylinderGeometry(1, 1.35, 1, 40, 14), p = g.attributes.position, col = new Float32Array(p.count * 3), a = new THREE.Color("#8c4024"), b = new THREE.Color("#c07a4c"), c = new THREE.Color("#dcae82"), q = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) + 0.5, z = p.getZ(i), an = Math.atan2(z, x), r = hypot(x, z), layer = floor(y * 11);
      const n = 1 + sin(an * 3 + seed) * 0.12 + sin(an * 7 + seed * 2) * 0.07 + bumps(cos(an) * 40 + seed * 9, sin(an) * 40 + layer * 3, 11) * 0.12 - (layer % 3 === 0 ? 0.05 : 0) - (y > 0.35 ? 0.05 : 0);
      p.setXYZ(i, x * n, y > 0.98 && r < 0.5 ? 1 : y, z * n);
      q.copy(a).lerp(b, 0.5 + 0.5 * sin(layer * 2.3 + seed)).lerp(c, layer % 4 === 1 ? 0.5 : 0);
      col.set([q.r, q.g, q.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  };
  const stone = std({ vertexColors: true, roughness: 0.95 });
  [2, 5].forEach((seed) => {
    const big = t.scatter(t.many(13), 26, 230, 60, (x, z) => clear(x, z) > 52, 1.1);
    for (const m of big) {
      m.size = [13 + rnd() * 20, 22 + rnd() * 34, 13 + rnd() * 20];
      const R0 = max((m.size as number[])[0], (m.size as number[])[2]) * 1.35;
      m.y = min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => lay.height(m.x + cos(k * 0.785) * R0, m.z + sin(k * 0.785) * R0))) - 1.5;
    }
    copies(mesa(seed), stone, big, { cast: true, area: 200, view: 900 });
  });
  const rocks = t.scatter(t.many(330), 0.6, 80, 2.6, (_x, _z, _y, i) => i >= 0);
  for (const p of rocks) {
    const s = 0.4 + rnd() ** 3.2 * 5;
    p.size = [s * (1 + rnd()), s * (0.8 + rnd() * 0.7), s * (1 + rnd())];
  }
  t.boulders(rocks, "#8a4527", "#cc9162", 6);
  const limb = (r: number, h: number) => {
    const g = new THREE.CapsuleGeometry(r, h, 2, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.12 * cos(Math.atan2(p.getZ(i), p.getX(i)) * 6);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  const cacti = t.scatter(t.many(190), 1.5, 90, 5, (x, z) => t.flat(x, z, 2) < 2);
  for (const p of cacti) [p.size, p.color] = [0.75 + rnd() * 0.8, new THREE.Color().setHSL(0.25 + rnd() * 0.05, 0.3, 0.3 + rnd() * 0.08)];
  copies(join([put(limb(0.3, 3.6), 0, 1.9), put(limb(0.2, 0.5), 0.55, 1.7, 0, 0, 0, PI / 2), put(limb(0.2, 1.2), 0.88, 2.4), put(limb(0.18, 0.4), -0.5, 2.3, 0, 0, 0, PI / 2), put(limb(0.18, 0.8), -0.78, 2.85)]), std({ roughness: 0.8 }), cacti, { cast: true, area: AREA });
  const scrub = t.scatter(t.many(480), 0.3, 60, 2, (x, z) => t.flat(x, z, 1.5) < 1.6);
  for (const p of scrub) p.size = 0.6 + rnd() * 1;
  copies(crown(11, 11, (_, r) => {
    const a = r() * 6.28, d = r() * 0.5;
    return [cos(a) * d, 0.22 + r() * 0.35, sin(a) * d, 0.42];
  }), leafy(leaves(["#9d8a4e", "#b09c60", "#857340", "#7f804a"], true), "dry"), scrub, { area: AREA });
  /* a line of telegraph poles, a water tower and wind pumps by the open road */
  const poles: Item[] = [], wires: Item[] = [];
  for (let k = 0; k < 24; k++) {
    const x = -420 + k * 34, z = -262 - sin(k * 0.3) * 5, y = lay.height(x, z);
    poles.push({ x, y: y - 0.5, z, turn: PI / 2 });
    if (k) {
      const p = poles[k - 1], dy = y - 0.5 - (p.y ?? 0), l = hypot(x - p.x, dy, z - p.z);
      for (const s of [0.9, -0.9]) wires.push({ x: (x + p.x) / 2, y: (y - 0.5 + (p.y ?? 0)) / 2 + 7.9, z: (z + p.z) / 2 + s, turn: Math.atan2(x - p.x, z - p.z), tilt: PI / 2 - Math.asin(dy / l), size: [1, l, 1] });
    }
  }
  copies(join([put(new THREE.CylinderGeometry(0.13, 0.2, 9, 8), 0, 4.5), put(box(2.6, 0.18, 0.18), 0, 8), put(box(1.8, 0.14, 0.14), 0, 7.2)]), std({ color: "#5b4433", roughness: 0.95 }), poles, { cast: true });
  copies(new THREE.CylinderGeometry(0.025, 0.025, 1, 3), std({ color: "#2b2522" }), wires, { receive: false });
  const pumps = t.scatter(t.many(9), 8, 60, 60, (x, z) => t.flat(x, z, 4) < 2.5);
  copies(join([
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => put(box(0.14, 10.2, 0.14), a * 0.75, 5, b * 0.75, b * -0.09, 0, a * 0.09)), ...[2.5, 5, 7.5].flatMap((y) => [put(box(2.2 - y * 0.17, 0.09, 0.09), 0, y, 1.05 - y * 0.085), put(box(2.2 - y * 0.17, 0.09, 0.09), 0, y, -1.05 + y * 0.085)]),
    ...Array.from({ length: 14 }, (_, k) => put(box(0.32, 1.5, 0.03), sin(k * 0.449) * 1.15, 10.3 + cos(k * 0.449) * 1.15, 0.7, 0, 0, -k * 0.449)), put(box(0.05, 0.9, 1.6), 0, 10.3, -1.5), put(box(0.08, 0.08, 1.8), 0, 10.3, -0.2),
  ]), std({ color: "#8b8379", metalness: 0.4, roughness: 0.6 }), pumps, { cast: true });
}

/* ==================================================================== */
/* Midnight City                                                         */
/* ==================================================================== */
function city(kit: Kit, t: Tools) {
  const { copies, rnd, std, track, beside, clear, wallAt, strip, matt, painted, mattSky, scene, spot, S0, every, calm, nearest } = kit;
  const { half: H, wall } = track, N = track.pts.length;
  /* pavements, up to the feet of the buildings */
  const slabs = painted("pavement", matt({ roughness: 0.75, side: THREE.DoubleSide }), {
    map_fragment: "vec2 q = vec2(vR.x, vR.y) / 1.5, f = abs(fract(q) - .5); float seen = 1. - smoothstep(.3, .9, fwidth(q.y)); vec3 g = texture2D(uNoise, vW.xz * .02).rgb; diffuseColor.rgb = vec3(.20, .20, .205) * (.75 + .5 * g.r) * (1. - .4 * seen * smoothstep(.45, .5, max(f.x, f.y)));",
    lights_fragment_begin: mattSky(0.7),
  });
  const tunnel = (i: number) => t.inside(track.tunnels, i);
  for (const s of [1, -1]) {
    mesh(strip([(i) => s * H[i], (i) => s * H[i], (i) => s * wallAt(i)], [0.02, 0.2, 0.22], (i) => !tunnel(i)), slabs);
    // Where the road dips, walls hold the street back.
    mesh(strip([(i) => s * (wallAt(i) + 0.2), (i) => s * (wallAt(i) + 0.2), (i) => s * (wallAt(i) + 1)], [0, (i) => max(0.24, -track.y[i] + 1.1), (i) => max(0.24, -track.y[i] + 1.1)]), slabs);
    mesh(strip([(i) => s * (wallAt(i) + 1), (i) => s * (wallAt(i) + 17)], [(i) => 0.2 - track.y[i], (i) => 0.12 - track.y[i]]), slabs);
  }
  function mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    return t.mesh(g, m, 1);
  }
  // Over the tunnel the street goes on.
  for (const q of track.tunnels) t.mesh(strip([(i) => -wallAt(i) - 1, (i) => wallAt(i) + 1], [(i) => 0.24 - track.y[i], (i) => 0.24 - track.y[i]], (i) => i >= q.from && i < q.to && track.y[i] < -5), slabs, 1);

  /* buildings: glass, stone and brick, with their windows lit here and there */
  const facade = std({ roughness: 0.6 });
  facade.customProgramCacheKey = () => `facade-${t.low}-${t.high}`;
  facade.onBeforeCompile = (s) => {
      kit.lit!(s);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz; flat varying float vOwn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vO = position * vSz; vNo = normal; vOwn = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 437.58) + 3.;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz; flat varying float vOwn; vec3 glowing; float rn(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }").replace("#include <map_fragment>", `
      glowing = vec3(0.);
      if (abs(vNo.y) < .5) {
        float u = abs(vNo.x) > .5 ? vO.z : vO.x, W = (abs(vNo.x) > .5 ? vSz.z : vSz.x), own = fract(vOwn), own2 = fract(vOwn * 7.7);
        vec2 cell = own < .4 ? vec2(1.55, 3.3) : own < .72 ? vec2(2.5, 3.2) : vec2(3.3, 3.5), g = vec2(u, vO.y - 5.2) / cell, id = floor(g), f = fract(g), aa = clamp(fwidth(g), .002, .6);
        float seen = 1. - smoothstep(.25, .7, max(aa.x, aa.y)), wide = own < .4 ? .44 : own < .72 ? .27 : .46, lo = own < .4 ? .08 : .28, hi = own < .72 ? .86 : .8;
        float pane = smoothstep(.5 - wide - aa.x, .5 - wide + aa.x, f.x) * (1. - smoothstep(.5 + wide - aa.x, .5 + wide + aa.x, f.x)) * smoothstep(lo - aa.y, lo + aa.y, f.y) * (1. - smoothstep(hi - aa.y, hi + aa.y, f.y)) * step(5.2, vO.y) * step(vO.y, vSz.y - 1.6);
        pane = mix(wide * 1.3 * step(5.2, vO.y), pane, seen);
        float who = rn(id + floor(vOwn * 91.) + floor(vNo.x * 7. + .5) + floor(vNo.z * 3. + .5)), floorLit = step(.82, rn(vec2(id.y, floor(vOwn * 37.))));
        float lit = max(step(.68, who), floorLit * step(.25, who)); lit = mix(.34, lit, seen);
        vec3 warm = mix(vec3(1., .62, .30), vec3(.92, .94, 1.), step(.6, own2) * .8);
        diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .2 * step(.06, f.y)), vec3(.025, .032, .042), pane);
        glowing = warm * lit * pane * (.08 + .42 * fract(who * 17.)) * (.45 + .55 * f.y) * (1. - .55 * step(.62, fract(who * 5.)) * step(f.y, .58) * seen);
        // The street floor: shop windows, bright and wide, under a dark band.
        if (vO.y < 4.4) { float su = u / 4.6, sf = abs(fract(su) - .5), shop = step(sf, .43) * step(.5, vO.y) * step(vO.y, 3.3); float hue = rn(vec2(floor(su), floor(vOwn * 53.))); vec3 tone = hue < .4 ? vec3(1., .74, .42) : hue < .7 ? vec3(.95, .90, .82) : hue < .85 ? vec3(.45, .80, .86) : vec3(1., .50, .38);
          diffuseColor.rgb = mix(diffuseColor.rgb * .5, vec3(.05), shop); glowing = tone * shop * step(.22, hue) * (.4 + .35 * smoothstep(.5, 3.3, vO.y)); }
        // Light from the street, climbing the walls.
        glowing += diffuseColor.rgb * vec3(1., .72, .46) * .22 * exp(-max(0., vO.y - 4.) * .085) * (1. - pane) * step(4.4, vO.y);
        glowing += step(vSz.y - .5, vO.y) * step(.75, own2) * vec3(1., .45, .22) * .35;
      } else diffuseColor.rgb *= .4;`).replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += glowing;");
  };
  const tones = ["#7d8086", "#9a8f86", "#4c545e", "#86796a", "#66605c", "#3f4a55", "#7d5a4c"], blocks: Item[] = [], signs: Array<{ x: number; y: number; z: number; turn: number }> = [];
  const lots = new Set<string>();
  for (let i = 0; i < N; i += 6) for (const s of [1, -1]) {
    const w = 15 + rnd() * 9, d = 13 + rnd() * 6, c = beside(i, s * (wallAt(i) + 4.6 + d / 2)), key = `${floor(c.x / 15)},${floor(c.z / 15)}`;
    const [k, dist] = nearest(c.x, c.z);
    if (dist < wallAt(k) + 3 + d / 2 || lots.has(key) || hypot(c.x - S0.x, c.z - S0.z) < 34) continue;
    // Corners of the block must clear every street too.
    if ([[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => clear(c.x + cos(c.h) * a * d * 0.5 + sin(c.h) * b * w * 0.5, c.z - sin(c.h) * a * d * 0.5 + cos(c.h) * b * w * 0.5) < wall[k] + 3.4)) continue;
    lots.add(key);
    const h = 14 + rnd() ** 1.7 * 58;
    blocks.push({ x: c.x, y: 0, z: c.z, turn: c.h, size: [d, h, w], color: tones[(rnd() * tones.length) | 0] });
    if (h > 34 && rnd() < 0.6) blocks.push({ x: c.x, y: h, z: c.z, turn: c.h, size: [d * 0.6, 6 + rnd() * 12, w * 0.6], color: tones[(rnd() * tones.length) | 0] });
    if (rnd() < 0.3) {
      const e = beside(i, s * (wallAt(i) + 4.0));
      signs.push({ x: e.x, y: 7.5 + rnd() * 5, z: e.z, turn: e.h });
    }
  }
  // Rows behind, and towers against the sky.
  for (const b of t.scatter(t.many(210), 26, 190, 21, () => true, 1)) blocks.push({ x: b.x, y: 0, z: b.z, turn: floor(rnd() * 2) * (PI / 2), size: [14 + rnd() * 8, 20 + rnd() ** 1.4 * 95, 14 + rnd() * 8], color: tones[(rnd() * tones.length) | 0] });
  copies(box(1, 1, 1).translate(0, 0.5, 0), facade, blocks, { cast: false, area: 150, view: 700 });

  /* street lamps with their pools of light */
  const lamps: Item[] = [];
  for (let i = 3, k = 0; i < N; i += 9, k++) {
    const s = k % 2 ? 1 : -1;
    if (tunnel(i) || track.y[i] < -2) continue;
    const a = beside(i, s * (wallAt(i) + 1.6));
    if (clear(a.x, a.z) > wall[i] + 1) lamps.push({ x: a.x, y: 0.2, z: a.z, turn: a.h + (s > 0 ? 0 : PI) });
  }
  copies(join([put(new THREE.CylinderGeometry(0.08, 0.14, 8, 8), 0, 4), put(box(3, 0.1, 0.1), 1.45, 8), put(box(1, 0.12, 0.36), 2.9, 7.95)]), std({ color: "#2c3136", metalness: 0.5, roughness: 0.5 }), lamps, { receive: false, area: AREA });
  copies(put(box(0.85, 0.04, 0.28), 2.9, 7.87), std({ color: "#000000", emissive: "#ffc27a", emissiveIntensity: 7 }), lamps, { receive: false, area: AREA });
  copies(put(new THREE.PlaneGeometry(19, 19), 6, 0.03, 0, -PI / 2), new THREE.MeshBasicMaterial({ map: spot, color: "#ffb066", transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false }), lamps, { receive: false, area: AREA });

  /* signs: a few words, hung out from the walls. Lit, not blazing. */
  const words: Array<[string, string, string]> = [["NOODLES", "#26110d", "#ff8a5c"], ["HOTEL", "#101a26", "#8fd0ff"], ["CINEMA", "#240f1b", "#ff8fb0"], ["24 HOURS", "#0e211d", "#8fe6c4"], ["RECORDS", "#221a0c", "#ffd27a"]];
  words.forEach(([text, back, ink], k) => {
    const map = sign(text, back, ink, 512, 128), list = signs.filter((_, i) => i % words.length === k).map((q) => ({ ...q, turn: q.turn, size: 1 }));
    copies(join([put(new THREE.PlaneGeometry(5.6, 1.4), 0, 0, -0.12, 0, PI, PI / 2), put(new THREE.PlaneGeometry(5.6, 1.4), 0, 0, 0.12, 0, 0, PI / 2)]), std({ map, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 1.15, roughness: 0.6 }), list, { receive: false });
    copies(box(1.5, 5.7, 0.2), std({ color: "#15181b" }), list, { receive: false });
  });
  /* footbridges over the boulevard, traffic lights, and parked cars */
  for (const i of [Math.round(N * 0.17), Math.round(N * 0.42), Math.round(N * 0.93)]) {
    if (track.y[i] < -0.5) continue;
    const c = beside(i, 0), w = wallAt(i) + 3.4, x = t.mesh(join([dye(put(box(w * 2, 0.5, 3), 0, 7.2), "#6b7076"), ...[-1.45, 1.45].flatMap((z) => [dye(put(box(w * 2, 1.0, 0.08), 0, 8, z), "#39434b"), dye(put(box(w * 2, 0.09, 0.14), 0, 8.55, z), "#c9ced0")]), ...[-1, 1].flatMap((s) => [dye(put(box(0.7, 7.2, 2.4), s * (w - 0.6), 3.6), "#5b6065")])]), t.both, 0, true);
    x.position.set(c.x, 0.1, c.z);
    x.rotation.y = c.h;
    const strip0 = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.6, 0.12), new THREE.MeshBasicMaterial({ color: "#ffd9a0" }));
    strip0.position.set(c.x - sin(c.h) * 1.52, 7.5, c.z - cos(c.h) * 1.52);
    strip0.rotation.y = c.h + PI;
    scene.add(strip0);
  }
  const parked: Item[] = [];
  for (let i = 6; i < N; i += 5) for (const s of [1, -1]) {
    if (rnd() < 0.62 || tunnel(i) || track.y[i] < -0.4 || hypot(beside(i, 0).x - S0.x, beside(i, 0).z - S0.z) < 45) continue;
    const a = beside(i, s * (wallAt(i) + 2.6));
    if (clear(a.x, a.z) > wall[i] + 2) parked.push({ x: a.x, y: 0.2, z: a.z, turn: a.h + (rnd() < 0.5 ? PI : 0), color: ["#8a2f28", "#2f4a63", "#c9c6bd", "#23272b", "#6d7378", "#a8792d"][(rnd() * 6) | 0] });
  }
  copies(join([put(box(1.75, 0.55, 4.1), 0, 0.62), put(box(1.5, 0.5, 2.0), 0, 1.12, -0.15)]), std({ roughness: 0.35, metalness: 0.3 }), parked, { area: AREA, cast: false });
  copies(join([put(box(1.53, 0.34, 1.7), 0, 1.13, -0.15), ...[-0.8, 0.8].flatMap((x) => [-1.25, 1.3].map((z) => put(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12), x, 0.33, z, 0, 0, PI / 2)))]), std({ color: "#0c0f12", roughness: 0.4 }), t.plain(parked), { area: AREA });
  void matt;
  void mattSky;
  void every;
  void calm;
}

/* ==================================================================== */
/* Fern Valley                                                           */
/* ==================================================================== */
function forest({ copies, rnd, std, lay, scene, P, sunDir, spot, clear }: Kit, t: Tools) {
  t.horizon([[850, 110, "#4e6246"], [1200, 170, "#64786c"], [1700, 240, "#869a98"]], 0.4);
  t.water({ deep: "#14312e", clear: "#3f6a55", y: lay.water!, from: [-160, -170, 540, 110], cells: 7, foam: 0.12, calm: 0.35 });
  const dry = (x: number, z: number, y: number) => y > 0.2 && lay.shore!(x, z) > 5;
  const pines = t.scatter(t.many(720), 1.4, 120, 3.4, (x, z, y) => dry(x, z, y) && bumps(x, z, 70) > 0.4, 2.6);
  const oaks = t.scatter(t.many(420), 2, 110, 4.6, (x, z, y) => dry(x, z, y) && bumps(x, z, 70) < 0.55, 2.4);
  for (const p of pines) [p.size, p.color, p.y] = [0.9 + rnd() * 1, t.tint(0.26, 0.14, 0.74), (p.y ?? 0) - 0.2];
  // A few have already turned.
  for (const p of oaks) [p.size, p.color, p.y] = [0.9 + rnd() * 0.9, rnd() < 0.14 ? new THREE.Color("#ffce7a") : t.tint(0.2, 0.2, 0.74), (p.y ?? 0) - 0.15];
  t.pines(pines);
  t.broad(oaks, ["#476b2a", "#567f33", "#6b953f", "#3a5c22", "#82a24a"], "oak");
  const deep = t.scatter(640, 26, 235, 9.5, (x, z, y) => dry(x, z, y), 1);
  for (const p of deep) [p.size, p.y, p.color] = [0.85 + rnd() * 0.5, (p.y ?? 0) - 1.2, t.tint(0.23, 0.14, 0.74)];
  t.woods(deep, "mixed");
  const ferns = t.scatter(t.many(760), 0.2, 34, 1.5, dry, 1.4);
  for (const p of ferns) [p.size, p.color] = [0.5 + rnd() * 0.8, t.tint(0.21, 0.2, 0.74)];
  t.bushes(ferns, ["#4c7a30", "#5f9139", "#74a548"], "fern");
  const rocks = t.scatter(t.many(120), 0.6, 60, 4, () => true);
  for (const p of rocks) {
    const s = 0.4 + rnd() ** 3 * 2.4;
    p.size = [s * (1 + rnd()), s, s * (1 + rnd())];
  }
  t.boulders(rocks, "#4f5147", "#8b8d7c", 8);
  const trunks = t.scatter(t.many(60), 0.8, 30, 7, dry);
  copies(join([put(new THREE.CylinderGeometry(0.3, 0.36, 4.4, 9), 0, 0.3, 0, 0, 0, PI / 2), put(new THREE.CylinderGeometry(0.42, 0.5, 0.6, 9), 2.9, 0.3, 0.8)]), std({ color: "#5b4530", roughness: 1 }), trunks, { cast: true, area: AREA });
  const cabins = t.scatter(t.many(12), 7, 50, 26, (x, z, y) => dry(x, z, y) && t.flat(x, z, 6) < 4);
  for (const h of cabins) [h.size, h.y, h.color] = [[7 + rnd() * 2, 4.2, 6 + rnd() * 2], (h.y ?? 0) - 1.2, ["#6d4a2e", "#7b5636"][(rnd() * 2) | 0]];
  t.houses(cabins, ["#4d4a40", "#5d4436"], []);
  /* light falling through the crowns, and mist lying on the water */
  if (!t.low) {
    const el = Math.asin(sunDir.y), ray = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "varying vec2 vu; varying float vd; void main() { vu = uv; vec4 w = modelViewMatrix * instanceMatrix * vec4(position, 1.); vd = -w.z; gl_Position = projectionMatrix * w; }",
      fragmentShader: "varying vec2 vu; varying float vd; void main() { float a = pow(sin(vu.x * 3.14159), 2.) * smoothstep(0., .25, vu.y) * (1. - smoothstep(.55, 1., vu.y)); gl_FragColor = vec4(vec3(1., .90, .66) * a * .075 * smoothstep(8., 26., vd) * (1. - smoothstep(90., 150., vd)), 1.); }",
    });
    copies(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), ray, t.scatter(t.many(150), 1, 40, 8, dry).map((q) => ({ x: q.x - sunDir.x * 6, y: q.y, z: q.z - sunDir.z * 6, turn: Math.atan2(sunDir.x, sunDir.z), tilt: PI / 2 - el, size: [0.8 + rnd() * 1.8, 13 + rnd() * 6, 1] as [number, number, number] })), { receive: false, area: AREA, view: 160 });
  }
  const mist = new THREE.MeshBasicMaterial({ map: spot, color: P.haze[0], transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, fog: false }), banks: Item[] = [];
  for (let k = 0; k < (t.low ? 8 : 26); k++) {
    const x = LAKE[0] + (rnd() - 0.5) * 240, z = LAKE[1] + (rnd() - 0.5) * 170;
    if (clear(x, z) > 34) banks.push({ x, y: lay.water! + 2 + rnd() * 2, z, turn: rnd() * 6, size: [34 + rnd() * 30, 1, 26 + rnd() * 20] });
  }
  copies(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), mist, banks, { receive: false });
  void scene;
}

/* ==================================================================== */
/* Ironworks                                                             */
/* ==================================================================== */
function works(kit: Kit, t: Tools) {
  const { copies, rnd, std, track, beside, clear, wallAt, spot, every, calm, scene, soil, P, S0 } = kit;
  t.horizon([[900, 60, "#6f7468"], [1300, 95, "#868d88"], [1750, 130, "#a0a8a6"]], 0.2);
  const N = track.pts.length, rust = ["#74574a", "#7b7f80", "#5c6a72", "#8a7c6a", "#676058"];
  /* sheds: ribbed walls, a sawtooth roof, tall windows */
  const shed = std({ roughness: 0.75, metalness: 0.15 });
  shed.customProgramCacheKey = () => "shed";
  shed.onBeforeCompile = (s) => {
      kit.lit!(s);
    s.uniforms.uNoise = { value: soil.map };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vO = position * vSz; vNo = normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vO; varying vec3 vNo; flat varying vec3 vSz; uniform sampler2D uNoise; float rn(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }").replace("#include <map_fragment>", `
      if (abs(vNo.y) < .6) {
        float u = abs(vNo.x) > .5 ? vO.z : vO.x, rib = u / .55, seen = 1. - smoothstep(.3, .9, fwidth(rib)); diffuseColor.rgb *= mix(.85, .7 + .3 * abs(fract(rib) * 2. - 1.), seen);
        if (vSz.y > 3.) { float streak = rn(vec2(floor(u / .9), 3.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26, .13, .07), smoothstep(.62, 1., streak) * smoothstep(vSz.y * .2, vSz.y, vO.y) * .7);
        vec2 q = vec2(u / 6.5, vO.y / vSz.y), f = fract(q); float win = step(abs(f.x - .5), .36) * step(.58, q.y) * step(q.y, .82), pane = step(.12, fract(f.x * 7.)) * step(.1, fract(q.y * 18.));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.05), mix(vec3(.13, .17, .19), vec3(.42, .47, .47), rn(floor(vec2(u / .93, q.y * 18.)))), pane), win);
        float door = step(abs(f.x - .5), .3) * step(vO.y, 4.6) * step(.55, rn(vec2(floor(q.x), vSz.x))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .13, .14) * (1. + .5 * step(.5, fract(vO.y * 2.))), door); }
        diffuseColor.rgb *= mix(.62, 1., smoothstep(0., 2.5, vO.y));
      } else diffuseColor.rgb *= .6;`);
  };
  const sheds: Item[] = [], teeth: Item[] = [], lots: Item[] = [];
  for (let i = 0; i < N; i += 7) for (const s of [1, -1]) {
    const w = 26 + rnd() * 18, d = 15 + rnd() * 9, h = 9 + rnd() * 6, c = beside(i, s * (wallAt(i) + 8 + d / 2 + rnd() * 9));
    if (hypot(c.x - S0.x, c.z - S0.z) < 62 || lots.some((q) => hypot(q.x - c.x, q.z - c.z) < 33)) continue;
    if ([[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1]].some(([a, b]) => clear(c.x + cos(c.h) * a * d * 0.55 + sin(c.h) * b * w * 0.55, c.z - sin(c.h) * a * d * 0.55 + cos(c.h) * b * w * 0.55) < wallAt(i) + 4)) continue;
    const it: Item = { x: c.x, y: -0.3, z: c.z, turn: c.h, size: [d, h, w], color: rust[(rnd() * rust.length) | 0] };
    lots.push(it);
    if (rnd() < 0.24) continue; // left open for tanks and stacks
    sheds.push(it);
    const n = Math.round(w / 6.5);
    for (let k = 0; k < n; k++) {
      const o = (k + 0.5) * (w / n) - w / 2;
      teeth.push({ x: c.x + sin(c.h) * o, y: h - 0.3, z: c.z + cos(c.h) * o, turn: c.h, size: [d, 2.6, w / n] });
    }
  }
  copies(box(1, 1, 1).translate(0, 0.5, 0), shed, sheds, { cast: true, area: 160, view: 600 });
  const tooth = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.5, 0], [0.5, 0], [0.5, 1]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(-PI / 2);
  copies(tooth, std({ color: "#4b5257", roughness: 0.7, metalness: 0.2 }), teeth, { cast: true, area: 160, view: 600 });
  /* chimneys in stripes, with smoke that drifts; cooling towers; tanks */
  const open = (r: number) => t.scatter(t.many(r), 12, 130, 24, (x, z) => lots.every((q) => sheds.indexOf(q) < 0 || hypot(q.x - x, q.z - z) > 27) && clear(x, z) > 34, 1.1);
  const stacks = open(17);
  for (const s of stacks) s.size = 0.8 + rnd() * 0.5;
  copies(join([dye(put(new THREE.CylinderGeometry(1.5, 2.6, 42, 18), 0, 21), "#8f7466"), ...[33, 37.5].map((y) => dye(put(new THREE.CylinderGeometry(1.56 + (42 - y) * 0.026, 1.6 + (42 - y) * 0.026, 2.2, 18), 0, y), "#d8d2c6")), ...[35.2, 39.7].map((y) => dye(put(new THREE.CylinderGeometry(1.56 + (42 - y) * 0.026, 1.6 + (42 - y) * 0.026, 2.2, 18), 0, y), "#b23a28")), dye(put(new THREE.TorusGeometry(2.0, 0.09, 5, 18), 0, 30, 0, PI / 2), "#3b3f42")]), t.color, stacks, { cast: true, view: 900 });
  const plume = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: spot }, tint: { value: new THREE.Color(P.haze[0]) } },
    vertexShader: "varying vec2 u; varying float a; void main() { u = uv; vec4 c = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.); float s = length(instanceMatrix[0].xyz); a = instanceMatrix[1].y / s; gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0., 0.)); }",
    fragmentShader: "uniform sampler2D map; uniform vec3 tint; varying vec2 u; varying float a; void main() { gl_FragColor = vec4(tint * .82, texture2D(map, u).a * a * .5);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  }), stacks.length * 9);
  plume.frustumCulled = false;
  plume.renderOrder = 7;
  scene.add(plume);
  const M = new THREE.Matrix4();
  let lastPuff = -1;
  every.push((time) => {
    if (time - lastPuff < 0.05 || (calm && lastPuff >= 0)) return;
    lastPuff = time;
    stacks.forEach((q, i) => {
      for (let k = 0; k < 9; k++) {
        const u = (k / 9 + time * 0.03 + i * 0.13) % 1, s = 5 + u * 17, top = 42 * (q.size as number);
        plume.setMatrixAt(i * 9 + k, M.makeScale(s, s * min(1, u * 6) * (1 - u), s).setPosition(q.x + u * 34 + sin(u * 7 + i) * 2, (q.y ?? 0) + top + 1 + u * 15, q.z + u * 12));
      }
    });
    plume.instanceMatrix.needsUpdate = true;
  });
  const cooling = open(5).map((q) => ({ ...q, size: 0.85 + rnd() * 0.3 }));
  const hyper = new THREE.LatheGeometry(Array.from({ length: 15 }, (_, k) => new THREE.Vector2(9.5 * sqrt(1 + ((k / 14 - 0.72) / 0.52) ** 2), (k / 14) * 34)), 36);
  copies(hyper, std({ color: "#a7a49b", roughness: 0.95, side: THREE.DoubleSide, map: soil.map }), cooling.filter((q) => clear(q.x, q.z) > 46), { cast: true, view: 900 });
  const tanks = open(24);
  for (const q of tanks) [q.size, q.color] = [0.7 + rnd() * 0.6, ["#c9c5b8", "#a9b1b4", "#b99f7d"][(rnd() * 3) | 0]];
  copies(join([put(new THREE.CylinderGeometry(6, 6, 8.5, 28), 0, 4.25), put(new THREE.CylinderGeometry(0.4, 6.05, 1.3, 28), 0, 9.1), ...[2.8, 5.6, 8.4].map((y) => put(new THREE.TorusGeometry(6.03, 0.09, 5, 28), 0, y, 0, PI / 2)), ...Array.from({ length: 12 }, (_, k) => put(box(1.2, 0.08, 0.5), sin(k * 0.14 - 0.6) * 6.35, 0.6 + k * 0.7, cos(k * 0.14 - 0.6) * 6.35, 0, k * 0.14 - 0.6))]), std({ roughness: 0.6, metalness: 0.25 }), tanks, { cast: true, view: 600 });
  /* pipes that cross over the road on frames */
  for (const u of [0.13, 0.335, 0.56, 0.7, 0.86]) {
    const i = Math.round(N * u), c = beside(i, 0), w = wallAt(i) + 4;
    const x = t.mesh(join([
      ...[-1, 1].flatMap((s) => [...[-1.4, 1.4].map((z) => dye(put(box(0.4, 9.4, 0.4), s * w, 4.7, z), "#b98a1e")), ...[2.5, 5.5, 8.5].map((y) => dye(put(box(0.24, 0.24, 2.8), s * w, y), "#b98a1e"))]),
      ...[-1.4, 1.4].map((z) => dye(put(box(w * 2, 0.4, 0.3), 0, 8.4, z), "#b98a1e")), ...[[-0.8, 0.5, "#7a4a34"], [0.35, 0.62, "#8f989c"], [1.25, 0.3, "#4f6f5c"]].map(([z, r, c0]) => dye(put(new THREE.CylinderGeometry(r as number, r as number, w * 2 + 26, 14), 0, 8.7 + (r as number), z as number, 0, 0, PI / 2), c0 as string)),
      ...[-0.6, -0.2, 0.2, 0.6].map((k) => dye(put(new THREE.TorusGeometry(0.66, 0.08, 6, 14), k * w, 9.32, 0.35, 0, PI / 2), "#5d6468")),
    ]), t.color, 0, true);
    x.position.set(c.x, c.y, c.z);
    x.rotation.y = c.h;
  }
  /* pylons, heaps of coal and ore, stacked containers, floodlights */
  const heaps = t.scatter(t.many(46), 3, 60, 12, (x, z) => lots.every((q) => sheds.indexOf(q) < 0 || hypot(q.x - x, q.z - z) > 24));
  for (const h of heaps) [h.size, h.color, h.y] = [[4 + rnd() * 4, 2 + rnd() * 2.4, 4 + rnd() * 4], ["#2a2a2c", "#6b3f2a", "#8d867a"][(rnd() * 3) | 0], -0.4];
  const heap = new THREE.ConeGeometry(1, 1, 22, 5).translate(0, 0.5, 0), hp = heap.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const n = 0.88 + bumps(hp.getX(i) * 30 + 40, hp.getZ(i) * 30 + hp.getY(i) * 20, 9) * 0.3;
    hp.setXYZ(i, hp.getX(i) * n, hp.getY(i), hp.getZ(i) * n);
  }
  heap.computeVertexNormals();
  copies(heap, std({ roughness: 1, normalMap: t.low ? null : soil.normalMap }), heaps, { cast: true, area: AREA });
  const boxes: Item[] = [], hues = ["#8f3422", "#1f4f73", "#a8741d", "#2f5f48", "#6d7075"];
  for (const q of t.scatter(t.many(80), 2.5, 26, 9, (x, z) => lots.every((l) => sheds.indexOf(l) < 0 || hypot(l.x - x, l.z - z) > 25))) {
    q.turn = floor(rnd() * 2) * (PI / 2);
    for (let k = 0; k < 1 + ((rnd() * 2.6) | 0); k++) if (clear(q.x, q.z) > 24) boxes.push({ ...q, y: k * 2.62 - 0.1, color: hues[(rnd() * 5) | 0] });
  }
  copies(box(2.5, 2.6, 6.1).translate(0, 1.3, 0), shed, boxes, { cast: true, area: AREA });
  const flood: Item[] = [];
  for (let i = 5; i < N; i += 16) {
    const s = (i / 16) & 1 ? 1 : -1, a = beside(i, s * (wallAt(i) + 1.5));
    if (clear(a.x, a.z) > wallAt(i)) flood.push({ x: a.x, y: a.y, z: a.z, turn: a.h + (s > 0 ? 0 : PI) });
  }
  copies(join([put(new THREE.CylinderGeometry(0.12, 0.2, 13, 8), 0, 6.5), put(box(0.3, 0.9, 3), 0.2, 13, 0, 0, 0, 0.4), ...[-1, 0, 1].map((z) => put(box(0.2, 0.6, 0.7), 0.42, 12.95, z, 0, 0, 0.4))]), std({ color: "#777e82", metalness: 0.5, roughness: 0.5 }), flood, { cast: true, area: AREA });
}
