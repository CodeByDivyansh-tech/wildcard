import * as THREE from "three";
import * as G from "@toli/shared/games/golf";
import type { Level } from "../../race/scene/quality";
import { BALL, CUP, DEEP, level as restsAt, openness, sandLevel, stand, toCourse, toWorld, UNIT } from "./space";

/**
 * Mini Golf in 3D: a real green in a real place. The three places were built
 * by us offline, with their soft shade worked out in advance, and come as
 * small files. The walls, sand, cup and bumpers of a hole are made here from
 * the same numbers the physics uses, so what you see is what the ball hits.
 */
export interface GolfView {
  /** Course sheet units. */
  ball: [number, number];
  rolling: boolean;
  holed: boolean;
  aim: { dx: number; dy: number; power: number } | null;
}
export interface GolfWorld {
  setHole(index: number, sign: string): Promise<void>;
  resize(w: number, h: number): void;
  frame(v: GolfView, now: number): boolean;
  /** Where on the course a point of the picture is (0–1 across, 0–1 down). */
  at(u: number, v: number): { x: number; y: number };
  /** Where in the picture a spot of the course is (0–1 across, 0–1 down). */
  spot(x: number, y: number): { u: number; v: number };
  strike(): void;
  dispose(): void;
  readonly stats: { calls: number; triangles: number };
}

const BASE = "/golf/";
type Raw = { p: Int16Array; n: Int8Array; c: Uint8Array; uv?: Int16Array; i?: Uint16Array };
interface Head { parts: Record<string, Record<string, [at: number, count: number, type: string]>>; hub: [number, number, number] | null }
const KIND: Record<string, { new (b: ArrayBuffer, at: number, n: number): Int16Array | Int8Array | Uint8Array | Uint16Array }> = { i2: Int16Array, i1: Int8Array, u1: Uint8Array, u2: Uint16Array };

const kept = new Map<string, Promise<unknown>>();
function once<T>(url: string, use: (r: Response) => Promise<T>) {
  let p = kept.get(url) as Promise<T> | undefined;
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return use(r); });
    kept.set(url, p);
    p.catch(() => kept.delete(url));
  }
  return p;
}
export function readParts(buf: ArrayBuffer): { hub: Head["hub"]; parts: Record<string, Raw> } {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31524143) throw new Error("not a model file");
  const n = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, n))) as Head;
  const parts = Object.fromEntries(Object.entries(head.parts).map(([g, q]) => [g, Object.fromEntries(Object.entries(q).map(([k, [at, count, type]]) => [k, new KIND[type](buf, 12 + n + at, count)])) as unknown as Raw]));
  return { hub: head.hub, parts };
}
const model = async (name: string) => readParts(await once(`${BASE}${name}.bin`, (r) => r.arrayBuffer()));
const image = (name: string) => once(`${BASE}${name}.webp`, async (r) => createImageBitmap(await r.blob(), { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" }));

/** Colours are kept the way screens store them; light is worked out on plain amounts. */
const PLAIN = Uint16Array.from({ length: 256 }, (_, i) => { const c = i / 255; return Math.round(65535 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });
const REACH = 8 / 32767, WRAP = 16 / 32767;
function geometry(r: Raw) {
  const g = new THREE.BufferGeometry(), n = r.p.length / 3, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4);
  for (let i = 0; i < n * 3; i++) pos[i] = r.p[i] * REACH;
  for (let i = 0; i < n; i++) nor.set([r.n[i * 3], r.n[i * 3 + 1], r.n[i * 3 + 2]], i * 4);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute("color", new THREE.BufferAttribute(Uint16Array.from(r.c, (c, i) => (i % 4 === 3 ? c * 257 : PLAIN[c])), 4, true));
  if (r.uv) g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(r.uv, (x) => x * WRAP), 2));
  if (r.i) g.setIndex(new THREE.BufferAttribute(new Uint16Array(r.i), 1));
  return g;
}
/** Leaves are kept as four corners with one colour each; a slower phone draws fewer of them. */
function leaves(r: Raw, share: number) {
  const g = new THREE.BufferGeometry(), n = Math.floor((r.p.length / 12) * share), pos = new Float32Array(n * 12), nor = new Int8Array(n * 16), col = new Uint16Array(n * 16), idx = new Uint32Array(n * 6);
  // Fewer leaves, each a little bigger: the bush keeps its shape.
  const grow = share < 1 ? 1 / Math.sqrt(share) : 1;
  for (let i = 0; i < n; i++) {
    let mx = 0, my = 0, mz = 0;
    for (let k = 0; k < 4; k++) { mx += r.p[i * 12 + k * 3] / 4; my += r.p[i * 12 + k * 3 + 1] / 4; mz += r.p[i * 12 + k * 3 + 2] / 4; }
    for (let k = 0; k < 4; k++) {
      const o = i * 12 + k * 3, tip = k === 2 ? 1.25 : 1;
      pos[o] = (mx + (r.p[o] - mx) * grow) * REACH;
      pos[o + 1] = (my + (r.p[o + 1] - my) * grow) * REACH;
      pos[o + 2] = (mz + (r.p[o + 2] - mz) * grow) * REACH;
      nor.set([r.n[i * 3], r.n[i * 3 + 1], r.n[i * 3 + 2]], i * 16 + k * 4);
      col.set([Math.min(65535, PLAIN[r.c[i * 4]] * tip), Math.min(65535, PLAIN[r.c[i * 4 + 1]] * tip), Math.min(65535, PLAIN[r.c[i * 4 + 2]] * tip), (80 + r.c[i * 4 + 3] * 0.69) * 257], i * 16 + k * 4);
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute("color", new THREE.BufferAttribute(col, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** A place: its light, its air and what the green is made of. */
interface Place {
  name: string; turf: string; ground: string; groundWide: number; wood: string; stone: string;
  sun: string; sunAt: [number, number, number]; strength: number; sky: string; earth: string; fill: number;
  air: string; haze: [number, number]; exposure: number; turfTone: string; groundTone: string; soft: number; sandTone: string;
  flag: string; wallTone: [number, number, number];
}
const PLACES: Place[] = [
  {
    name: "garden", turf: "turf", ground: "lawn", groundWide: 0.95, wood: "wood", stone: "paving",
    sun: "#fff0d6", sunAt: [-3.7, 5.0, 0.9], strength: 3.4, sky: "#c3dbff", earth: "#66783f", fill: 1.0,
    air: "#9dbd96", haze: [2.2, 9], exposure: 0.8, turfTone: "#ffffff", groundTone: "#d9e6cf", soft: 3, sandTone: "#ffffff",
    flag: "#c8402f", wallTone: [1.05, 0.95, 0.85],
  },
  {
    name: "hall", turf: "felt", ground: "floor", groundWide: 1.5, wood: "wood", stone: "paving",
    sun: "#ffdcae", sunAt: [-1.5, 5.4, 1.1], strength: 3.4, sky: "#ffdfbd", earth: "#6b3f2c", fill: 0.8,
    air: "#24140f", haze: [2.4, 8], exposure: 0.95, turfTone: "#ffffff", groundTone: "#ffffff", soft: 6, sandTone: "#ffffff",
    flag: "#d9a441", wallTone: [0.7, 0.5, 0.4],
  },
  {
    name: "desert", turf: "dry", ground: "sand", groundWide: 1.7, wood: "wood", stone: "sandstone",
    sun: "#ffdcb0", sunAt: [-4.1, 4.3, 1.0], strength: 3.5, sky: "#c2d3f0", earth: "#a87848", fill: 0.7,
    air: "#d9b98f", haze: [2, 9], exposure: 0.72, turfTone: "#eef0d8", groundTone: "#f0d2ac", soft: 3, sandTone: "#ffe9cc",
    flag: "#1f6a78", wallTone: [1, 0.96, 0.92],
  },
];

/** A squared timber or stone with softened top edges, grain along its length. */
function beam(x0: number, x1: number, z0: number, z1: number, high: number, r: number, seed: number, tint: [number, number, number], y0 = -0.01) {
  const long = x1 - x0 >= z1 - z0, a0 = long ? x0 : z0, a1 = long ? x1 : z1, b0 = long ? z0 : x0, b1 = long ? z1 : x1;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const rnd = (k: number) => { const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
  const du = rnd(1) * 3, dv = Math.floor(rnd(2) * 4) / 4 + 0.02;
  const put = (a: number, b: number, y: number, na: number, nb: number, ny: number, u: number, v: number, sky: number) => {
    pos.push(...(long ? [a, y, b] : [b, y, a]));
    nor.push(...(long ? [na, ny, nb] : [nb, ny, na]));
    uv.push(u, v);
    col.push(tint[0] / 2, tint[1] / 2, tint[2] / 2, sky);
    return pos.length / 3 - 1;
  };
  const face = (a: number, b: number, c: number) => {
    const p = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const f = p(b).sub(p(a)).cross(p(c).sub(p(a)));
    if (f.dot(new THREE.Vector3(nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2])) < 0) idx.push(a, c, b);
    else idx.push(a, b, c);
  };
  // Outline of the end, from the foot of one side over the top to the other.
  const out: Array<[b: number, y: number, nb: number, ny: number, sky: number]> = [[b0, y0, -1, 0, 0.42], [b0, high * 0.45, -1, 0, 0.62]];
  for (let i = 0; i <= 3; i++) { const q = (i / 3) * (Math.PI / 2); out.push([b0 + r - r * Math.cos(q), high - r + r * Math.sin(q), -Math.cos(q), Math.sin(q), 0.8 + 0.2 * (i / 3)]); }
  for (let i = 3; i >= 0; i--) { const q = (i / 3) * (Math.PI / 2); out.push([b1 - r + r * Math.cos(q), high - r + r * Math.sin(q), Math.cos(q), Math.sin(q), 0.8 + 0.2 * (i / 3)]); }
  out.push([b1, high * 0.45, 1, 0, 0.62], [b1, y0, 1, 0, 0.42]);
  const steps = Math.max(1, Math.ceil((a1 - a0) / 0.4)), rows: number[][] = [];
  for (let s = 0; s <= steps; s++) {
    const a = a0 + r * 0.6 + ((a1 - a0 - r * 1.2) * s) / steps;
    let run = 0;
    rows.push(out.map(([b, y, nb, ny, sky], i) => {
      if (i) run += Math.hypot(b - out[i - 1][0], y - out[i - 1][1]);
      return put(a, b, y, 0, nb, ny, a * 0.95 + du, run * 0.95 + dv, sky);
    }));
  }
  for (let s = 0; s < steps; s++) for (let i = 0; i + 1 < out.length; i++) { face(rows[s][i], rows[s + 1][i], rows[s][i + 1]); face(rows[s][i + 1], rows[s + 1][i], rows[s + 1][i + 1]); }
  for (const [e, n] of [[a0, -1], [a1, 1]] as const) {
    const ring = out.map(([b, y, , , sky]) => put(e, Math.min(b1 - 0.003, Math.max(b0 + 0.003, b)), Math.min(high - 0.003, y), n, 0, 0, b * 0.9 + du, y * 0.9 + dv + 0.1, sky));
    for (let i = 1; i + 1 < ring.length; i++) face(ring[0], ring[i], ring[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

const SHADE = "\n#ifdef USE_COLOR_ALPHA\nreflectedLight.indirectDiffuse *= vColor.a; reflectedLight.indirectSpecular *= vColor.a * vColor.a;\n#endif\n";

export async function createGolfWorld(canvas: HTMLCanvasElement, opts: { level: Level; calm: () => boolean; software: boolean; onLost: () => void }): Promise<GolfWorld> {
  const { level } = opts, low = level === "low", high = level === "high";
  const gl = new THREE.WebGLRenderer({ canvas, antialias: !(low && opts.software), powerPreference: low ? "default" : "high-performance", stencil: false });
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
  // Nothing that throws a shadow moves, so the shadows are drawn once for each hole.
  gl.shadowMap.autoUpdate = false;
  const lost = (e: Event) => { e.preventDefault(); opts.onLost(); };
  canvas.addEventListener("webglcontextlost", lost);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 0.65, 0.5, 30);
  const sharp = Math.min(gl.capabilities.getMaxAnisotropy(), high ? 8 : low ? 2 : 4);
  const sun = new THREE.DirectionalLight("#fff", 3), air = new THREE.HemisphereLight("#fff", "#777", 1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(high ? 2048 : low ? 1024 : 1536);
  Object.assign(sun.shadow.camera, { left: -2.7, right: 2.7, top: 2.7, bottom: -2.7, near: 1, far: 14 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  scene.add(sun, sun.target, air);

  const bin: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => { bin.push(x); return x; };
  const textures = new Map<string, Promise<THREE.Texture>>();
  let gone = false;
  const texture = (name: string, colour: boolean) => {
    let t = textures.get(name);
    if (!t) {
      t = image(name).then((im) => {
        const x = new THREE.Texture(im as unknown as HTMLImageElement);
        x.flipY = false;
        x.wrapS = x.wrapT = THREE.RepeatWrapping;
        x.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        x.anisotropy = sharp;
        x.needsUpdate = true;
        return keep(x);
      });
      textures.set(name, t);
    }
    return t;
  };
  type Mat = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  /** Soft shade, worked out beforehand, dims only the light from the sky. */
  const shaded = <T extends THREE.Material>(m: T, more?: (s: THREE.WebGLProgramParametersWithUniforms) => void) => {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <aomap_fragment>", `#include <aomap_fragment>${SHADE}`);
      more?.(s);
    };
    m.customProgramCacheKey = () => (more ? "golf-turf" : "golf");
    return keep(m);
  };
  const surface = (p: THREE.MeshStandardMaterialParameters & { bump?: number }): Mat => {
    const { bump = 1, normalMap, roughness = 1, metalness = 0, envMapIntensity, ...rest } = p;
    if (!rest.map) delete rest.map;
    if (low) return new THREE.MeshLambertMaterial(rest as THREE.MeshLambertMaterialParameters);
    const m = new THREE.MeshStandardMaterial({ ...rest, roughness, metalness, envMapIntensity: envMapIntensity ?? 0.3 });
    if (normalMap) { m.normalMap = normalMap; m.normalScale.set(bump, bump); }
    return m;
  };

  // Something for polished things to reflect: a bright ceiling, darker walls, two windows.
  if (!low) {
    const room = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl);
    const wall = (c: string, k: number, w: number, h: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    room.background = new THREE.Color("#8d8a84");
    wall("#fff6e6", 3.2, 5, 5, 0, 6, 0);
    wall("#e6eeff", 2.2, 3, 5, -6, 2, -2);
    wall("#fff0dc", 1.6, 3, 4, 5, 3, 4);
    wall("#40352c", 1, 14, 14, 0, -5, 0);
    scene.environment = keep(pm.fromScene(room, 0.05)).texture;
    room.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    pm.dispose();
  }
  const envBy = 0.3;

  let place: THREE.Group | null = null, placeIs = -1, turning: THREE.Object3D | null = null, look = PLACES[0];
  let green: THREE.Group | null = null, greenBin: Array<{ dispose(): void }> = [], hole = G.HOLES[0];
  const mats: Partial<Record<"plain" | "leaf" | "gloss" | "glow" | "wood" | "stone", THREE.Material>> = {};
  const placeBin: Array<{ dispose(): void }> = [];

  const matFor = async (kind: string, p: Place): Promise<THREE.Material> => {
    if (kind === "glow") return keep(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color().setScalar(1.05) }));
    const base = { vertexColors: true, envMapIntensity: envBy };
    if (kind === "wood" || kind === "stone") {
      const name = p[kind], [map, normalMap] = await Promise.all([texture(name, true), low ? undefined : texture(`${name}-n`, false)]);
      return shaded(surface({ ...base, map, normalMap, bump: 0.8, roughness: kind === "wood" ? 0.62 : 0.92, metalness: 0, color: new THREE.Color().setScalar(2), side: THREE.DoubleSide }));
    }
    if (kind === "gloss") return shaded(surface({ ...base, roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide, envMapIntensity: 1 }));
    return shaded(surface({ ...base, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, color: kind === "leaf" ? new THREE.Color(1.75, 1.7, 1.5) : "#ffffff" }));
  };
  const share = low ? 0.5 : high ? 1 : 0.8;
  /** Everything in a file as meshes. */
  const build = async (name: string, p: Place, into: THREE.Object3D, trash: Array<{ dispose(): void }>, shadow = true) => {
    const { parts, hub } = await model(name);
    for (const [kind, raw] of Object.entries(parts)) {
      const k = kind as keyof typeof mats;
      if (!mats[k]) mats[k] = await matFor(kind, p);
      const g = kind === "leaf" ? leaves(raw, share) : geometry(raw), m = new THREE.Mesh(g, mats[k]);
      trash.push(g);
      m.castShadow = shadow && kind !== "glow";
      m.receiveShadow = true;
      into.add(m);
    }
    return hub;
  };

  const setPlace = async (n: number) => {
    const p = PLACES[n];
    if (place) scene.remove(place);
    placeBin.splice(0).forEach((x) => x.dispose());
    for (const k of Object.keys(mats) as Array<keyof typeof mats>) { mats[k]?.dispose(); delete mats[k]; }
    turning = null;
    putter.clear();
    const g = new THREE.Group();
    const [map, normalMap, shade] = await Promise.all([texture(p.ground, true), low ? undefined : texture(`${p.ground}-n`, false), image(`${p.name}-shade`)]);
    const hub = await build(p.name, p, g, placeBin);
    // The ground around, with the shade of everything that stands on it.
    const st = new THREE.Texture(shade as unknown as HTMLImageElement);
    st.flipY = false;
    st.needsUpdate = true;
    placeBin.push(st);
    // Open under the green, where the cup and the bunkers go down.
    const land = new THREE.Shape([new THREE.Vector2(-12, -12), new THREE.Vector2(12, -12), new THREE.Vector2(12, 12), new THREE.Vector2(-12, 12)]);
    land.holes.push(new THREE.Path([new THREE.Vector2(-1.005, -1.605), new THREE.Vector2(-1.005, 1.605), new THREE.Vector2(1.005, 1.605), new THREE.Vector2(1.005, -1.605)]));
    const pg = new THREE.ShapeGeometry(land).rotateX(-Math.PI / 2), at = pg.attributes.position, uv = pg.attributes.uv as THREE.BufferAttribute, two = new Float32Array(at.count * 2);
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), z = at.getZ(i);
      uv.setXY(i, x / p.groundWide, z / p.groundWide);
      two.set([(x + 4) / 8, (z + 4.2) / 7], i * 2);
    }
    pg.setAttribute("uv1", new THREE.BufferAttribute(two, 2));
    st.channel = 1;
    const gm = surface({ map, normalMap, bump: 0.9, aoMap: st, roughness: n === 1 ? 0.42 : 0.95, metalness: 0, color: p.groundTone, envMapIntensity: n === 1 ? 0.7 : 0.35 }), ground = new THREE.Mesh(pg, gm);
    ground.position.y = -0.004;
    ground.receiveShadow = true;
    placeBin.push(pg, gm);
    g.add(ground);
    if (hub) {
      const s = new THREE.Group();
      await build("sails", p, s, placeBin, false);
      s.position.set(...hub);
      s.rotation.z = 0.5;
      g.add(s);
      turning = s;
    }
    if (gone) return;
    look = p;
    place = g;
    placeIs = n;
    scene.add(g);
    scene.background = new THREE.Color(p.air);
    scene.fog = new THREE.Fog(p.air, 1, 2);
    hazy();
    sun.color.set(p.sun);
    sun.intensity = p.strength;
    sun.position.set(...p.sunAt).multiplyScalar(1.05);
    sun.shadow.radius = low ? 1.5 : p.soft;
    air.color.set(p.sky);
    air.groundColor.set(p.earth);
    // Polished surroundings already add some light from all sides.
    air.intensity = p.fill * (low ? 2.1 : 1);
    gl.toneMappingExposure = p.exposure;
  };

  /* ---------- the ball, the aim and the putter ---------- */
  const actors = new THREE.Group();
  scene.add(actors);
  const dimples = (() => {
    const c = document.createElement("canvas"), x = c.getContext("2d")!;
    c.width = 256;
    c.height = 128;
    x.fillStyle = "#f7f6f1";
    x.fillRect(0, 0, 256, 128);
    for (let r = 0; r < 9; r++) {
      const lat = ((r + 0.5) / 9) * Math.PI, n = Math.max(3, Math.round(18 * Math.sin(lat)));
      for (let k = 0; k < n; k++) {
        const u = ((k + (r % 2) / 2) / n) * 256, v = ((r + 0.5) / 9) * 128, w = 4.4 / Math.max(0.25, Math.sin(lat));
        x.fillStyle = "rgba(120,124,130,.42)";
        x.beginPath();
        x.ellipse(u, v, w, 4.4, 0, 0, 7);
        x.fill();
      }
    }
    // One thin line, so that you can see it roll.
    x.fillStyle = "#c33d2e";
    x.fillRect(0, 61, 256, 5);
    const t = keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = sharp;
    return t;
  })();
  const ball = new THREE.Mesh(keep(new THREE.SphereGeometry(BALL, 28, 18)), keep(surface({ map: dimples, roughness: 0.28, metalness: 0, envMapIntensity: 0.9 })));
  ball.receiveShadow = true;
  const soft = (inner: number) => {
    const c = document.createElement("canvas"), x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, inner, 32, 32, 32);
    c.width = c.height = 64;
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.6, "rgba(0,0,0,.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return keep(new THREE.CanvasTexture(c));
  };
  const flat = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const blob = (map: THREE.Texture, opacity: number, order: number) => {
    const m = new THREE.Mesh(flat, keep(new THREE.MeshBasicMaterial({ map, color: "#0a0d08", transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.renderOrder = order;
    return m;
  };
  const cast = blob(soft(14), 0.5, 3), touch = blob(soft(4), 0.55, 3);
  // Aim: a row of dots ahead that ends in an arrow, and a band that grows behind the ball as you pull.
  const DOTS = 12, dots = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(0.0135, 14).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false })), DOTS);
  dots.frustumCulled = false;
  dots.renderOrder = 4;
  const tipShape = new THREE.Shape([new THREE.Vector2(0, 0.06), new THREE.Vector2(0.042, -0.022), new THREE.Vector2(0, -0.004), new THREE.Vector2(-0.042, -0.022)]);
  const tip = new THREE.Mesh(keep(new THREE.ShapeGeometry(tipShape).rotateX(-Math.PI / 2)), dots.material as THREE.Material);
  tip.renderOrder = 4;
  const pullMat = keep(new THREE.MeshBasicMaterial({ color: "#f3c65d", toneMapped: false, depthWrite: false, transparent: true }));
  const pull = new THREE.Mesh(flat, pullMat);
  pull.renderOrder = 4;
  const putter = new THREE.Group();
  actors.add(cast, touch, ball, dots, tip, pull, putter);

  /* ---------- a hole ---------- */
  const flagParts: { cloth: THREE.Mesh | null; rest: Float32Array | null } = { cloth: null, rest: null };
  const buildHole = async (index: number, sign: string) => {
    const h = G.HOLES[index], p = look, g = new THREE.Group(), trash: Array<{ dispose(): void }> = [];
    const own = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };
    const [map, normalMap, sandMap, sandN] = await Promise.all([texture(p.turf, true), low ? undefined : texture(`${p.turf}-n`, false), h.sand.length ? texture("sand", true) : undefined, h.sand.length && !low ? texture("sand-n", false) : undefined]);
    for (const k of placeIs === 2 ? (["plain", "stone"] as const) : (["wood", "gloss", "plain"] as const)) if (!mats[k]) mats[k] = await matFor(k, p);

    // Turf: one sheet with holes cut for the cup and the bunkers.
    const sheet = new THREE.Shape([new THREE.Vector2(-1.02, -1.62), new THREE.Vector2(1.02, -1.62), new THREE.Vector2(1.02, 1.62), new THREE.Vector2(-1.02, 1.62)]);
    const [cx, cz] = toWorld(h.cup.x, h.cup.y), cut = new THREE.Path().absarc(cx, cz, CUP, 0, Math.PI * 2, true);
    sheet.holes.push(cut);
    const round = (s: G.Rect) => {
      const [x0, z0] = toWorld(s.x, s.y), x1 = x0 + s.w / UNIT, z1 = z0 + s.h / UNIT, r = Math.min(0.09, s.w / UNIT / 3, s.h / UNIT / 3), q = new THREE.Path();
      // Kept inside the borders, so that a bunker at the edge keeps its lip.
      const a0 = Math.max(x0, -0.985), a1 = Math.min(x1, 0.985), b0 = Math.max(z0, -1.585), b1 = Math.min(z1, 1.585);
      q.moveTo(a0 + r, b0);
      q.lineTo(a1 - r, b0); q.quadraticCurveTo(a1, b0, a1, b0 + r);
      q.lineTo(a1, b1 - r); q.quadraticCurveTo(a1, b1, a1 - r, b1);
      q.lineTo(a0 + r, b1); q.quadraticCurveTo(a0, b1, a0, b1 - r);
      q.lineTo(a0, b0 + r); q.quadraticCurveTo(a0, b0, a0 + r, b0);
      return q;
    };
    const rims = h.sand.map(round);
    sheet.holes.push(...rims);
    const tg = own(new THREE.ShapeGeometry(sheet, 24)), tp = tg.attributes.position, tu = tg.attributes.uv as THREE.BufferAttribute, t2 = new Float32Array(tp.count * 2);
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), z = tp.getY(i);
      tp.setXYZ(i, x, 0, z);
      (tg.attributes.normal as THREE.BufferAttribute).setXYZ(i, 0, 1, 0);
      tu.setXY(i, x / 0.62, z / 0.62);
      t2.set([(x + 1) / 2, (z + 1.6) / 3.2], i * 2);
    }
    tg.setAttribute("uv1", new THREE.BufferAttribute(t2, 2));
    const ix = tg.index!; // the sheet was drawn face down: turn it over
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
    // Shade beside the walls (red) and the mower's stripes (green).
    const TW = 160, TH = 256, px = new Uint8Array(TW * TH * 4);
    for (let j = 0; j < TH; j++)
      for (let i = 0; i < TW; i++) {
        const x = ((i + 0.5) / TW) * G.W, y = ((j + 0.5) / TH) * G.H, o = (j * TW + i) * 4;
        const s = Math.sin((y / 32) * Math.PI * 2), stripe = placeIs === 1 ? 0 : Math.max(-1, Math.min(1, s * 5));
        const patch = Math.sin(x * 0.061 + 1.3 * Math.sin(y * 0.037)) * Math.sin(y * 0.053 + 0.8 * Math.sin(x * 0.045));
        px[o] = 255 * openness(h, x, y);
        px[o + 1] = 255 * (0.8 + 0.055 * stripe + 0.035 * patch);
        px[o + 3] = 255;
      }
    const st = own(new THREE.DataTexture(px, TW, TH));
    st.magFilter = st.minFilter = THREE.LinearFilter;
    st.channel = 1;
    st.needsUpdate = true;
    const tm = shaded(surface({ map, normalMap, bump: 0.75, aoMap: st, aoMapIntensity: 1, roughness: 0.95, metalness: 0, color: p.turfTone, envMapIntensity: 0.3 }), (s) => {
      s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= texture2D(aoMap, vAoMapUv).g * 1.25;");
    });
    trash.push(tm);
    const turf = new THREE.Mesh(tg, tm);
    turf.receiveShadow = true;
    g.add(turf);

    // Bunkers: a dish of sand and the cut edge of the turf round it.
    if (h.sand.length) {
      const sm = own(surface({ map: sandMap, normalMap: sandN, bump: 1, roughness: 0.95, metalness: 0, vertexColors: true, envMapIntensity: 0.3, color: p.sandTone })), lip = own(surface({ color: placeIs === 2 ? "#8a7444" : "#4a3a22", roughness: 1, metalness: 0, side: THREE.DoubleSide }));
      shaded(sm);
      h.sand.forEach((s, k) => {
        const nx = Math.round(s.w / 3.5), nz = Math.round(s.h / 3.5), sg = own(new THREE.PlaneGeometry(s.w / UNIT, s.h / UNIT, nx, nz).rotateX(-Math.PI / 2)), [x0, z0] = toWorld(s.x + s.w / 2, s.y + s.h / 2);
        sg.translate(x0, 0, z0);
        const sp = sg.attributes.position, su = sg.attributes.uv as THREE.BufferAttribute, sc = new Float32Array(sp.count * 4);
        for (let i = 0; i < sp.count; i++) {
          const c = toCourse(sp.getX(i), sp.getZ(i)), y = sandLevel(s, c.x, c.y), rake = 0.0018 * Math.sin((c.x + c.y * 0.35 + 3 * Math.sin(c.y * 0.09)) * 0.95);
          sp.setY(i, y + (y < -0.02 ? rake : 0));
          su.setXY(i, sp.getX(i) / 0.7, sp.getZ(i) / 0.7);
          const o = openness({ ...h, sand: [] }, c.x, c.y) * (0.5 + 0.5 * Math.min(1, Math.min(c.x - s.x, s.x + s.w - c.x, c.y - s.y, s.y + s.h - c.y) / 9 + 0.1));
          sc.set([0.7 + 0.3 * o, 0.68 + 0.32 * o, 0.64 + 0.36 * o, o], i * 4);
        }
        sg.setAttribute("color", new THREE.BufferAttribute(sc, 4));
        sg.computeVertexNormals();
        const dish = new THREE.Mesh(sg, sm);
        dish.receiveShadow = true;
        const pts = rims[k].getPoints(8), lg = own(new THREE.BufferGeometry()), lp: number[] = [], ln: number[] = [], li: number[] = [];
        pts.forEach((q, i) => {
          const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], nx2 = b.y - a.y, nz2 = a.x - b.x, l = Math.hypot(nx2, nz2) || 1;
          lp.push(q.x, 0.001, q.y, q.x, -DEEP, q.y);
          ln.push(-nx2 / l, 0.5, -nz2 / l, -nx2 / l, 0.2, -nz2 / l);
          if (i) li.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
        });
        lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
        lg.setAttribute("normal", new THREE.Float32BufferAttribute(ln, 3));
        lg.setIndex(li);
        g.add(dish, new THREE.Mesh(lg, lip));
      });
    }

    // The cup, sunk into the turf, and its flag.
    const inside = own(new THREE.CylinderGeometry(CUP, CUP * 0.98, 0.13, 32, 4, true)), ip = inside.attributes.position, ic = new Float32Array(ip.count * 3);
    for (let i = 0; i < ip.count; i++) { const d = (ip.getY(i) + 0.065) / 0.13; ic.set(d > 0.8 ? [0.8, 0.79, 0.76] : [0.16 * d + 0.015, 0.15 * d + 0.013, 0.13 * d + 0.012], i * 3); }
    inside.setAttribute("color", new THREE.BufferAttribute(ic, 3));
    const cupM = own(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.BackSide })), cup = new THREE.Mesh(inside, cupM);
    cup.position.set(cx, -0.067, cz);
    const floor = new THREE.Mesh(own(new THREE.CircleGeometry(CUP, 24).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: "#0b0a08" })));
    floor.position.set(cx, -0.125, cz);
    const rim = new THREE.Mesh(own(new THREE.RingGeometry(CUP - 0.002, CUP + 0.010, 40).rotateX(-Math.PI / 2)), own(surface({ color: "#e9e6dc", roughness: 0.5, metalness: 0 })));
    rim.position.set(cx, 0.0025, cz);
    rim.receiveShadow = true;
    const pole = new THREE.Mesh(own(new THREE.CylinderGeometry(0.0075, 0.0075, 0.62, 10)), own(surface({ color: "#f1eee6", roughness: 0.35, metalness: 0 })));
    pole.position.set(cx, 0.19, cz);
    pole.castShadow = true;
    const cc = document.createElement("canvas"), c2 = cc.getContext("2d")!;
    cc.width = 256;
    cc.height = 160;
    c2.fillStyle = p.flag;
    c2.fillRect(0, 0, 256, 160);
    c2.fillStyle = "rgba(255,255,255,.16)";
    c2.fillRect(0, 0, 10, 160);
    c2.fillStyle = "#fbf7ec";
    c2.font = "800 118px system-ui, sans-serif";
    c2.textAlign = "center";
    c2.textBaseline = "middle";
    c2.fillText(sign, 118, 86);
    const ct = own(new THREE.CanvasTexture(cc));
    ct.colorSpace = THREE.SRGBColorSpace;
    ct.anisotropy = sharp;
    const left = cx > 0.55, fg = own(new THREE.PlaneGeometry(0.27, 0.165, 14, 3).translate(0.135, 0, 0)), cloth = new THREE.Mesh(fg, own(surface({ map: ct, side: THREE.DoubleSide, roughness: 0.8, metalness: 0 })));
    // A cup by the right border flies its flag to the left, with the number still the right way round.
    if (left) { fg.translate(-0.27, 0, 0); }
    cloth.position.set(cx, 0.41, cz);
    cloth.castShadow = true;
    flagParts.cloth = cloth;
    flagParts.rest = Float32Array.from(fg.attributes.position.array);
    g.add(cup, floor, rim, pole, cloth);

    // Walls, exactly where the ball meets them.
    const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(own(geo), m); q.castShadow = q.receiveShadow = true; g.add(q); };
    h.walls.forEach((r, i) => {
      const [x0, z0] = toWorld(r.x, r.y), x1 = x0 + r.w / UNIT, z1 = z0 + r.h / UNIT, seed = index * 7 + i;
      if (placeIs === 2) {
        // Hewn stones, laid end to end.
        const long = x1 - x0 >= z1 - z0, n = Math.max(1, Math.round(((long ? x1 - x0 : z1 - z0)) / 0.24)), a0 = long ? x0 : z0, step = (long ? x1 - x0 : z1 - z0) / n;
        for (let k = 0; k < n; k++) {
          const j = (q: number) => (q === 0 || q === n ? 0 : Math.sin(seed * 5 + q * 9.7) * 0.03), a = a0 + step * k + j(k) + (k ? 0.002 : 0), b = a0 + step * (k + 1) + j(k + 1) - (k + 1 < n ? 0.002 : 0), t = 0.88 + 0.24 * Math.abs(Math.sin(seed * 3 + k * 4.1));
          add(long ? beam(a, b, z0, z1, 0.078 + 0.004 * Math.sin(k * 7 + seed), 0.014, seed * 11 + k, [t, t * 0.97, t * 0.93]) : beam(x0, x1, a, b, 0.078 + 0.004 * Math.sin(k * 7 + seed), 0.014, seed * 11 + k, [t, t * 0.97, t * 0.93]), mats.stone!);
        }
        return;
      }
      add(beam(x0, x1, z0, z1, placeIs === 1 ? 0.07 : 0.078, 0.011, seed, p.wallTone), mats.wood!);
      if (placeIs === 1) add(beam(x0 + 0.018, x1 - 0.018, z0 + 0.018, z1 - 0.018, 0.078, 0.004, seed, [1.15, 0.66, 0.16], 0.06), mats.gloss!);
    });
    if (h.bumpers.length) {
      const post = new THREE.Group();
      await build(`post-${p.name}`, p, post, trash);
      for (const b of h.bumpers) {
        const q = post.clone(), [x, z] = toWorld(b.x, b.y);
        q.position.set(x, 0, z);
        q.scale.setScalar(b.r / 14);
        q.rotation.y = b.x * 1.7 + b.y;
        g.add(q);
      }
    }
    // The tee: a rubber mat with a brass spot.
    const [tx, tz] = toWorld(h.tee.x, h.tee.y), mat = beam(tx - 0.13, tx + 0.13, tz - 0.075, tz + 0.075, 0.004, 0.003, 1, [0.09, 0.1, 0.1]);
    const mm = new THREE.Mesh(own(mat), mats.plain!);
    mm.receiveShadow = true;
    g.add(mm);
    return { g, trash, h };
  };

  /* ---------- camera ---------- */
  let W = 1, H = 1, shot = stand(0.65, 0.5), arrive = 0, dirty = true, holedAt = 0, swingAt = 0;
  const eye = new THREE.Vector3(), aimAt = new THREE.Vector3(), roll = new THREE.Quaternion(), axis = new THREE.Vector3();
  const pose = (t: number) => {
    // t: 1 standing at the tee end, 0 low beside the cup.
    const e = t * t * (3 - 2 * t), pitch = shot.pitch * (0.42 + 0.58 * e), far = shot.far * (0.5 + 0.5 * e), [cx, cz] = toWorld(hole.cup.x, hole.cup.y);
    aimAt.set(cx * 0.8 * (1 - e), 0.1 * (1 - e), cz * (1 - e) + shot.aim * e);
    eye.set(aimAt.x, aimAt.y + Math.sin(pitch) * far, aimAt.z + Math.cos(pitch) * far);
    cam.position.copy(eye);
    cam.lookAt(aimAt);
    cam.updateMatrixWorld();
  };
  /** Haze begins behind the green, however far away the camera has to stand. */
  const hazy = () => { if (scene.fog instanceof THREE.Fog) { scene.fog.near = shot.far + look.haze[0]; scene.fog.far = shot.far + look.haze[1]; } };
  const last = { x: NaN, z: NaN }, tmp = new THREE.Matrix4(), v3 = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2();
  let key = "", lastDecor = 0, bestRatio = 1, slowed = 1, costs: number[] = [], lastDraw = 0;

  let queue: Promise<void> = Promise.resolve();
  const setHole = (index: number, sign: string) => {
    queue = queue.catch(() => {}).then(async () => {
      if (gone) return;
      const c = G.courseOf(index);
      if (c !== placeIs) await setPlace(c);
      const next = await buildHole(index, sign);
      if (gone) { next.trash.forEach((x) => x.dispose()); return; }
      if (green) scene.remove(green);
      greenBin.forEach((x) => x.dispose());
      ({ g: green, trash: greenBin, h: hole } = next);
      scene.add(green);
      if (!putter.children.length) await build("putter", look, putter, placeBin, false);
      last.x = NaN;
      holedAt = swingAt = 0;
      arrive = low || opts.calm() ? 1 : 0;
      gl.shadowMap.needsUpdate = true;
      dirty = true;
      lastDraw = 0;
      // Have everything ready before the first picture, so that the first putt doesn't stutter.
      pose(1);
      gl.compile(scene, cam);
    });
    return queue;
  };

  const frame = (v: GolfView, now: number) => {
    if (!green) return false;
    const calm = opts.calm(), dt = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0.016;
    if (arrive < 1) { arrive = Math.min(1, arrive + dt / 1.5); if (v.rolling) arrive = 1; dirty = true; }
    if (v.holed && !holedAt) holedAt = now;
    if (!v.holed) holedAt = 0;
    const swinging = now - swingAt < 260, dropping = holedAt && now - holedAt < 420;
    const alive = !low && !calm && now - lastDecor >= 32;
    const k = `${v.ball[0].toFixed(2)},${v.ball[1].toFixed(2)}|${v.aim ? `${v.aim.dx.toFixed(4)},${v.aim.dy.toFixed(4)},${v.aim.power.toFixed(3)}` : "-"}|${v.holed}`;
    if (!dirty && !swinging && !dropping && !alive && k === key) return false;
    key = k;
    dirty = false;
    const t0 = performance.now();
    pose(arrive);
    // Ball: rolls by exactly the distance it moves.
    const [bx, bz] = toWorld(v.ball[0], v.ball[1]);
    let y = restsAt(hole, v.ball[0], v.ball[1]) + BALL, x = bx, z = bz;
    if (!Number.isNaN(last.x)) {
      const dx = bx - last.x, dz = bz - last.z, d = Math.hypot(dx, dz);
      if (d > 1e-5 && d < 0.6) ball.quaternion.premultiply(roll.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / BALL));
    }
    last.x = bx;
    last.z = bz;
    const [cx, cz] = toWorld(hole.cup.x, hole.cup.y);
    if (v.holed) {
      const q = Math.min(1, (now - holedAt) / 260);
      x = bx + (cx - bx) * Math.min(1, q * 2);
      z = bz + (cz - bz) * Math.min(1, q * 2);
      y = BALL - 0.13 * q * q;
    }
    ball.position.set(x, y, z);
    const s = look.sunAt, slope = 1 / s[1], ground = y - BALL + 0.003;
    cast.visible = touch.visible = !v.holed;
    cast.position.set(x - s[0] * slope * BALL, ground, z - s[2] * slope * BALL);
    cast.rotation.y = Math.atan2(s[0], s[2]);
    cast.scale.set(BALL * 2.35, 1, BALL * 2.35 * Math.min(1.7, Math.hypot(s[0] * slope, s[2] * slope, 1) * 1.05));
    touch.position.set(x, ground + 0.0005, z);
    touch.scale.setScalar(BALL * 1.9);
    // Aim
    const a = v.aim;
    dots.visible = tip.visible = pull.visible = !!a;
    putter.visible = !!putter.children.length && (!!a || swinging) && arrive > 0.6;
    if (a) {
      const l = Math.hypot(a.dx, a.dy) || 1, ux = a.dx / l, uz = a.dy / l, reach = (24 + a.power * 90) / UNIT, turn = Math.atan2(-ux, -uz), up = 0.006;
      const n = Math.max(3, Math.min(DOTS, Math.round(reach / 0.085)));
      for (let i = 0; i < DOTS; i++) {
        const d = 0.075 + ((reach - 0.12) * (i + 0.2)) / n, f = i < n ? 1 : 0;
        dots.setMatrixAt(i, tmp.makeScale(f, 1, f).setPosition(x + ux * d, up, z + uz * d));
      }
      dots.instanceMatrix.needsUpdate = true;
      tip.position.set(x + ux * reach, up, z + uz * reach);
      tip.rotation.y = turn;
      const long = 0.02 + a.power * 0.4;
      pull.position.set(x - ux * (0.07 + long / 2), up, z - uz * (0.07 + long / 2));
      pull.rotation.y = turn;
      pull.scale.set(0.042, 1, long);
      pullMat.color.set(a.power > 0.75 ? "#ee6a4e" : "#f3c65d");
      putter.userData.turn = turn;
      putter.userData.back = 0.075 + a.power * 0.3;
      putter.userData.at = [x, z, ux, uz];
    }
    if (putter.visible && putter.userData.at) {
      const [px, pz, ux, uz] = putter.userData.at as number[], q = Math.min(1, (now - swingAt) / 90), back = swinging ? putter.userData.back * (1 - q) + 0.05 * q : putter.userData.back;
      putter.position.set(px - ux * back, 0, pz - uz * back);
      putter.rotation.y = putter.userData.turn;
    }
    // Wind
    if (alive) {
      const dw = Math.min(0.1, (now - lastDecor) / 1000);
      lastDecor = now;
      if (turning) turning.rotation.z -= dw * 0.55;
    }
    const { cloth, rest } = flagParts;
    if (cloth && rest) {
      const p = cloth.geometry.attributes.position, t = calm || low ? 0.7 : now / 1000, away = placeIs === 1 ? 0.35 : 1;
      for (let i = 0; i < p.count; i++) {
        const u = Math.abs(rest[i * 3]) / 0.27;
        p.setXYZ(i, rest[i * 3] * (1 - 0.05 * u), rest[i * 3 + 1] - 0.03 * u * u, away * u * (0.045 * Math.sin(u * 5.2 - t * 4.2) + 0.012 * Math.sin(u * 11 - t * 7)));
      }
      p.needsUpdate = true;
      cloth.geometry.computeVertexNormals();
    }
    gl.render(scene, cam);
    // A phone that struggles gets a slightly coarser picture instead of a slow one.
    if (lastDraw && (v.rolling || arrive < 1)) {
      costs.push(Math.max(performance.now() - t0, now - lastDraw));
      if (costs.length >= 24) {
        const mid = [...costs].sort((p, q) => p - q)[12];
        costs = [];
        if (mid > 30 && slowed > 0.62) { slowed *= 0.8; apply(); }
      }
    }
    lastDraw = now;
    return true;
  };
  const apply = () => {
    gl.setPixelRatio(Math.max(0.6, bestRatio * slowed));
    gl.setSize(W, H, false);
    dirty = true;
  };

  return {
    setHole,
    frame,
    resize(w, h) {
      if (w < 2 || h < 2) return;
      W = w;
      H = h;
      bestRatio = Math.min(window.devicePixelRatio || 1, opts.software ? 1 : low ? 1.5 : 2);
      cam.aspect = w / h;
      shot = stand(w / h, 0.5);
      cam.fov = (shot.fov * 180) / Math.PI;
      cam.updateProjectionMatrix();
      hazy();
      apply();
    },
    at(u, v) {
      // Touching the picture ends the opening shot: from here on the ground must hold still.
      if (arrive < 1) { arrive = 1; dirty = true; pose(1); }
      ray.setFromCamera(v2.set(u * 2 - 1, 1 - v * 2), cam);
      const hit = ray.ray.intersectPlane(plane, v3);
      // Above the horizon there is no ground: a far point in that direction does.
      if (!hit) v3.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 20);
      return toCourse(v3.x, v3.z);
    },
    spot(x, y) {
      const [a, b] = toWorld(x, y);
      v3.set(a, 0, b).project(cam);
      return { u: (v3.x + 1) / 2, v: (1 - v3.y) / 2 };
    },
    strike() {
      swingAt = performance.now();
    },
    dispose() {
      gone = true;
      canvas.removeEventListener("webglcontextlost", lost);
      greenBin.forEach((x) => x.dispose());
      placeBin.forEach((x) => x.dispose());
      Object.values(mats).forEach((m) => m?.dispose());
      dots.dispose();
      bin.forEach((x) => x.dispose());
      gl.dispose();
      gl.forceContextLoss();
    },
    get stats() {
      return { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
    },
  };
}
