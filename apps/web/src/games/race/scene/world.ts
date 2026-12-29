import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Race, type CarModel } from "@toli/shared";
import { angleDiff, type RaceStore } from "../raceStore";
import { haunt, makeCar, sculpt, Wheels, type Car, type CarOptions } from "./cars";
import { loadKit } from "./sculpted";
import { dress, landscape, type Kit, type Land } from "./long";
import { PLACES } from "./places";
import type { Level } from "./quality";
import { blades, glow, leaves, puff, ribbedSteel, ripples, seeded, setSharpness, sign, sky, speckle, surface } from "./surfaces";

export interface WorldOptions {
  host: HTMLElement;
  store: RaceStore;
  trackId: Race.TrackId;
  level: Level;
  racers: Array<{ id: string; model: CarModel; color: number; ghost?: boolean }>;
  /** Whose car the camera follows; null = the leader. */
  follow: () => string | null;
  /** Milliseconds until GO; negative once the race is on. */
  toGo: () => number;
  /** The player has finished: the camera goes round the car. */
  over: () => boolean;
  /** The checkpoint this player needs next. */
  next: () => number;
  /** No graphics chip: every pixel is worked out by the processor, so draw far fewer of them. */
  software: boolean;
  /** The person asked for less movement on screen. */
  calm: boolean;
  /** The browser took the 3D away: show the simple race instead. */
  onLost: () => void;
}

/** One of many copies. */
export interface Item {
  x: number;
  y?: number;
  z: number;
  turn?: number;
  tilt?: number;
  size?: number | [number, number, number];
  color?: string | THREE.Color;
}

const { sin, cos, abs, min, max, hypot, floor, PI } = Math;
const V3 = THREE.Vector3;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** A piece in place, ready for joining. */
const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const outline = (pts: Array<[number, number]>) => pts.map(([a, b]) => new THREE.Vector2(a, b));
const glsl = (s: string) => {
  const c = new THREE.Color(s);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};
const TONE = THREE.ShaderChunk as unknown as Record<string, string>;
const PLAIN_TONE = TONE.tonemapping_pars_fragment;

/**
 * The 3D race: a whole circuit built in code from the same track the server
 * uses. It only draws; where every car is comes from the store.
 */
export function createWorld(o: WorldOptions) {
  const { store, level } = o;
  const place = Race.placeOf(o.trackId);
  const P = PLACES[place], track = store.track, { pts, tan } = track, N = pts.length, hw = track.halfWidth;
  /** A long route has hills, and a road that changes width. On a short circuit all of these are the same everywhere. */
  const { long, y: Y, half: H } = track, wallAt = (i: number) => track.wall[((i % N) + N) % N] + 1.2;
  const high = level === "high", low = level === "low";
  const rnd = seeded(7 + N);
  const every: Array<(time: number, dt: number) => void> = [];

  setSharpness(high ? 8 : low ? 1 : 2);

  /* ---- colour grade: part of the tone curve, so it is free on a phone ---- */
  TONE.tonemapping_pars_fragment = PLAIN_TONE.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    `vec3 CustomToneMapping( vec3 color ) {
      color = AgXToneMapping( color * 1.32 );
      float l = dot( color, vec3( .2126, .7152, .0722 ) );
      color = mix( vec3( l ), color, ${(P.grade[2] * 1.22).toFixed(3)} );
      color = max( vec3( 0. ), ( color - .18 ) * ${(P.grade[3] * 1.13).toFixed(3)} + .18 );
      color = mix( color + ${glsl(P.grade[0])} * ( 1. - smoothstep( 0., .35, l ) ), color * ${glsl(P.grade[1])}, smoothstep( .1, .8, l ) );
      return clamp( color, 0., 1. );
    }`,
  );
  const gl = new THREE.WebGLRenderer({ antialias: !high && !o.software, powerPreference: "high-performance" });
  let sharp = min(window.devicePixelRatio || 1, o.software ? 0.6 : low ? 1 : high ? 1.75 : 1.5);
  gl.setPixelRatio(sharp);
  gl.toneMapping = THREE.CustomToneMapping;
  gl.toneMappingExposure = P.exposure;
  gl.shadowMap.enabled = !low;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.info.autoReset = false;
  gl.debug.checkShaderErrors = false; // checking makes the page wait for the graphics chip, once for every material
  const canvas = gl.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%";
  o.host.replaceChildren(canvas);

  /**
   * A material for the place. Low uses plain matt shading: about a third of
   * the work for each pixel, and the ground fills most of the screen.
   */
  function std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    if (!low) return new THREE.MeshStandardMaterial(p);
    const { roughness: _r, metalness: _m, normalMap: _n, normalScale: _s, envMapIntensity: _e, ...rest } = p;
    return new THREE.MeshLambertMaterial(rest) as unknown as THREE.MeshStandardMaterial;
  }

  /**
   * For rough things that cover much of the screen (land, road, leaves, grass).
   * Medium gives them matt shading too, with the light of the sky added by
   * hand: on earth and leaves it looks the same for about half the work, and
   * a phone's graphics chip spends most of a picture on exactly these.
   */
  const mattSky = level === "medium" ? (k = 1) => `irradiance += mix(${glsl(P.groundTones[1])}, mix(${glsl(P.fill)}, ${glsl(P.sky.middle)}, .5), .5 + .5 * dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz))) * ${(P.skyPower * 1.25 * k).toFixed(3)};` : () => "";
  function matt(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    if (level !== "medium") return std(p);
    const { roughness: _r, metalness: _m, envMapIntensity: _e, ...rest } = p;
    return new THREE.MeshLambertMaterial(rest) as unknown as THREE.MeshStandardMaterial;
  }

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, 0.3, long ? 2600 : 1400);
  const el = THREE.MathUtils.degToRad(P.sun[0]), az = THREE.MathUtils.degToRad(P.sun[1]);
  const sunDir = new V3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
  const skyMap = sky(P.sky, sunDir, low ? 512 : 1024);
  scene.background = skyMap;
  scene.backgroundIntensity = P.night ? 0.8 : 1.05;
  // What everything reflects, softer for rougher surfaces. Preparing it takes a weak phone most of a second, so on Low
  // only the cars reflect, straight from the sky picture.
  let env: THREE.WebGLRenderTarget | null = null;
  if (!low) {
    const reflected = high ? skyMap : sky(P.sky, sunDir, 256), pm = new THREE.PMREMGenerator(gl);
    env = pm.fromEquirectangular(reflected);
    if (reflected !== skyMap) reflected.dispose();
    scene.environment = env.texture;
    scene.environmentIntensity = P.skyPower;
    pm.dispose();
  }
  scene.fog = new THREE.FogExp2(P.haze[0], P.haze[1]);
  const sun = new THREE.DirectionalLight(P.sunColor, P.sunPower);
  scene.add(sun, sun.target, new THREE.HemisphereLight(P.fill, P.groundTones[1], P.fillPower + (low ? P.skyPower * 1.5 : 0)));
  if (!low) {
    const reach = high ? 46 : 32, s = sun.shadow;
    sun.castShadow = true;
    s.mapSize.setScalar(high ? 2048 : 1024);
    Object.assign(s.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 240 });
    s.bias = -0.0012;
    s.normalBias = 0.09;
    s.radius = 3;
  }

  /* ---- reading the track ---- */
  const smooth = (v: number[], w: number) => v.map((_, i) => {
    let s = 0;
    for (let k = -w; k <= w; k++) s += v[(i + k + N) % N];
    return s / (2 * w + 1);
  });
  /** How sharply the road turns at each sample. */
  const bend = pts.map((_, i) => {
    let s = 0;
    for (let k = -5; k < 5; k++) {
      const a = tan[(i + k + N) % N], b = tan[(i + k + 1 + N) % N];
      s += a.x * b.z - a.z * b.x;
    }
    return s / 10;
  });
  /** Where cars really drive: towards the inside of each corner. */
  const line = smooth(bend.map((c) => max(-5.2, min(5.2, c * 95))), 10);
  /** A spot beside sample i, `side` metres to the driver's right. */
  const beside = (i: number, side: number) => {
    const k = ((i % N) + N) % N, p = pts[k], t = tan[k];
    return { x: p.x - t.z * side, y: Y[k], z: p.z + t.x * side, h: Math.atan2(t.x, t.z), pitch: -Math.atan(track.climb[k]) };
  };
  // The road's points sorted into squares, so asking what is near doesn't look at all of them.
  const CELL = 40, cellOf = new Map<number, number[]>(), cellKey = (a: number, b: number) => (a + 500) * 1000 + b + 500;
  pts.forEach((p, i) => {
    const k = cellKey(floor(p.x / CELL), floor(p.z / CELL)), list = cellOf.get(k);
    if (list) list.push(i);
    else cellOf.set(k, [i]);
  });
  /** The nearest sample and how far it is, metres. Looks no further than `reach`. */
  const nearest = (x: number, z: number, reach = 1e9): [number, number] => {
    const cx = floor(x / CELL), cz = floor(z / CELL);
    let best = -1, m = reach === 1e9 ? 1e18 : reach * reach;
    for (let ring = 0; ring < 60; ring++) {
      if (ring > 1 && m <= ((ring - 1) * CELL) ** 2) break;
      if ((ring - 1) * CELL > reach) break;
      for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b += abs(a) === ring ? 1 : max(1, ring * 2)) for (const i of cellOf.get(cellKey(cx + a, cz + b)) ?? []) {
        const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
        if (d < m) [m, best] = [d, i];
      }
    }
    return [best, Math.sqrt(m)];
  };
  /** Distance to the middle of the nearest road. */
  const clear = (x: number, z: number) => nearest(x, z)[1];
  /** Height of the road under a car, and how it tips the car, near sample `i`. */
  const under0 = { y: 0, pitch: 0 };
  const roadUnder = (x: number, z: number, i: number) => {
    if (!long) return under0;
    const p = pts[i], t = tan[i], f = max(-1, min(1, ((x - p.x) * t.x + (z - p.z) * t.z) / 2.5)), j = (i + (f < 0 ? -1 : 1) + N) % N, k = abs(f);
    return { y: Y[i] + (Y[j] - Y[i]) * k, pitch: track.climb[i] + (track.climb[j] - track.climb[i]) * k };
  };
  const corner = smooth(bend.map((c) => (abs(c) > 0.016 ? 1 : 0)), 5).map((v) => v > 0.12);

  /** A strip that follows the road. Each point also knows its side, its distance along the lap and the racing line. */
  function strip(sides: Array<number | ((i: number) => number)>, heights: Array<number | ((i: number) => number)>, on: (i: number) => boolean = () => true) {
    const at = (v: number | ((i: number) => number), i: number) => (typeof v === "number" ? v : v(i));
    const pos: number[] = [], road: number[] = [], uv: number[] = [], idx: number[] = [], W = sides.length;
    for (let j = 0; j <= N; j++) {
      const i = j % N, p = pts[i], t = tan[i];
      sides.forEach((w, k) => {
        const s = at(w, i), x = p.x - t.z * s, z = p.z + t.x * s;
        pos.push(x, Y[i] + at(heights[k], i), z);
        road.push(s, (j * track.length) / N, line[i], H[i]);
        uv.push(x / 2.6, z / 2.6);
      });
    }
    const flip = at(sides[0], 0) < at(sides[W - 1], 0);
    for (let j = 0; j < N; j++) if (on(j)) for (let k = 0; k < W - 1; k++) {
      const a = j * W + k, q = [a, a + 1, a + W, a + 1, a + W + 1, a + W];
      if (!flip) for (let n = 0; n < 6; n += 3) [q[n], q[n + 1]] = [q[n + 1], q[n]];
      idx.push(...q);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aR", new THREE.Float32BufferAttribute(road, 4));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
      const x = g.index!.array;
      for (let i = 0; i < x.length; i += 3) [x[i], x[i + 1]] = [x[i + 1], x[i]];
      g.computeVertexNormals();
    }
    return g;
  }

  /* ---- a mirror for the wet dock: the scene upside down, drawn small ---- */
  const mirror = high && P.wet ? { to: new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera(), at: new THREE.Matrix4(), on: true } : null;
  const shared = { uMir: { value: mirror?.to.texture ?? null }, uMirM: { value: mirror?.at ?? new THREE.Matrix4() }, uMirOn: { value: mirror ? 1 : 0 }, uT: { value: 0 }, uNoise: { value: speckle() } };

  /** Add our own painting to a standard material: `into` maps a shader step to extra code after it. */
  function painted(name: string, m: THREE.MeshStandardMaterial, into: Record<string, string>) {
    m.customProgramCacheKey = () => `${name}-${place}-${level}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec3 vW;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvR = aR; vW = (modelMatrix * vec4(position, 1.)).xyz;");
      s.fragmentShader = s.fragmentShader.replace(
        "#include <common>",
        `#include <common>
        varying vec4 vR; varying vec3 vW; uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirOn; uniform sampler2D uNoise;
        float vn(vec2 p) { return texture2D(uNoise, p / 32.).r; }
        float vn0(vec2 p) { return textureLod(uNoise, p / 32., 0.).r; }`,
      );
      for (const k in into) s.fragmentShader = s.fragmentShader.replace(`#include <${k}>`, k === "opaque_fragment" ? `${into[k]}\n#include <${k}>` : `#include <${k}>\n${into[k]}`);
    };
    return m;
  }

  /* ---- road ---- */
  const texSize = high ? 512 : 256;
  const asphalt = surface("asphalt", P.road, texSize);
  const L = track.length.toFixed(2), startAt = ((track.start * track.length) / N).toFixed(2);
  /** What the mirror shows in standing water (`wet`, 0 to 1), and faintly on the damp road round it. */
  const reflect = mirror
    ? `if (uMirOn > .5) {
         vec4 mp = uMirM * vec4(vW, 1.);
         vec2 mu = mp.xy / mp.w + (vec2(vn(vW.xz * 3.), vn(vW.zx * 3. + 9.)) - .5) * .012 * (6. - wet * 5.);
         float f = pow(1. - max(0., dot(normalize(cameraPosition - vW), vec3(0, 1, 0))), 4.);
         outgoingLight = outgoingLight * (1. - wet * .3) + min(texture2D(uMir, mu).rgb, vec3(4.)) * (wet * (.08 + .6 * f) + .10 * f);
       }`
    : "";
  const roadMat = painted("road", (P.wet ? std : matt)({ map: asphalt.map, normalMap: low ? null : asphalt.normalMap, roughness: 1, normalScale: new THREE.Vector2(0.34, 0.34), envMapIntensity: P.wet ? 1 : 0.8 }), {
    map_fragment: `
      vec3 spots = texture2D(uNoise, vW.xz * .0028).rgb;
      float big = spots.r * .6 + spots.g * .4;
      diffuseColor.rgb *= .78 + .42 * big;
      float side = abs(vR.x), fw = fwidth(vR.x) + .01;
      // Rubber laid down by thousands of laps, two tracks wide.
      float lane = abs(vR.x - vR.z);
      float rub = (exp(-pow((lane - 1.05) / .62, 2.)) * .8 + exp(-lane * lane / 7.) * .3) * (.55 + .45 * vn(vec2(vR.x * 1.6, vR.y * .045)));
      diffuseColor.rgb *= 1. - .52 * rub;
      // Repairs.
      diffuseColor.rgb *= 1. - .13 * step(.8, fract(sin(dot(floor(vec2(vR.x / 4.5 + 20., vR.y / 17.)), vec2(12.99, 78.23))) * 437.58));
      // White edge lines, start grid, finish line.
      float sd = mod(vR.y - ${startAt} + ${L} * 1.5, ${L}) - ${L} * .5, fs = fwidth(sd) + .01;
      // Only paint needs this: skip it everywhere else.
      float worn = side > vR.w - 1. || abs(sd) < 40. ? .72 + .28 * smoothstep(.25, .6, vn0(vW.xz * 2.3)) : 1.;
      float white = smoothstep(vR.w - .85 - fw, vR.w - .85 + fw, side) * (1. - smoothstep(vR.w - .55 - fw, vR.w - .55 + fw, side)) * worn;
      if (abs(sd) < 40.) {
        float box = 0.;
        for (int k = 0; k < 4; k++) {
          float z = -6.4 - float(k) * 7.5;
          box = max(box, step(abs(sd - z), .09) * step(abs(side - 4.), 1.35));
          box = max(box, step(abs(sd - z + .9), .9) * step(abs(abs(side - 4.) - 1.3), .07));
        }
        white = max(white, box * worn);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .79, .75), white * .92);
      float inS = smoothstep(-1.5 - fs, -1.5 + fs, sd) * (1. - smoothstep(1.5 - fs, 1.5 + fs, sd));
      float chk = mod(floor((vR.x + vR.w) / .75) + floor((sd + 1.5) / .75), 2.);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.025), vec3(.82), chk), inS * step(side, vR.w - .6));
      ${low && P.wet ? `// Matt shading can't shine, so wet patches are painted with the colour of the sky.
      float pool = smoothstep(.56, .74, big * 1.02) * (1. - .75 * white);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .15, .21), pool * .75);` : ""}`,
    roughnessmap_fragment: P.wet
      ? `float wet = smoothstep(.56, .74, big * 1.02 + .1 * smoothstep(5., 9., side)) * (1. - .75 * white);
         roughnessFactor = mix(.44, .05, wet); diffuseColor.rgb *= 1. - .3 * wet;`
      : `roughnessFactor = .93 - .22 * rub - .2 * white;`,
    normal_fragment_maps: P.wet && !low ? `normal = normalize(mix(normal, nonPerturbedNormal, wet * .96));` : "",
    ...(P.wet ? {} : { lights_fragment_begin: mattSky(0.8) }),
    opaque_fragment: reflect,
  });
  const road = new THREE.Mesh(strip([(i) => -H[i], (i) => -H[i] / 2, 0, (i) => H[i] / 2, (i) => H[i]], [0.02, 0.02, 0.02, 0.02, 0.02], (i) => track.surface[i] === "tar" && !track.tunnels.some((t) => t.kind !== "arch" && i >= t.from && i < t.to)), roadMat);
  road.receiveShadow = true;
  // Drawn from the front backwards: cars and trees, then the road, then the land, then the hills. What is hidden is never painted.
  road.renderOrder = 1;
  scene.add(road);

  /* ---- kerbs: only at corners, so a kerb always means a corner is coming ---- */
  const kerbMat = painted("kerb", std({ roughness: 0.62, normalMap: low ? null : asphalt.normalMap, normalScale: new THREE.Vector2(0.4, 0.4) }), {
    color_fragment: `
      float kf = fwidth(vR.y) / 1.6 + .004, k = smoothstep(.5 - kf, .5 + kf, abs(fract(vR.y / 3.2) - .5) * 2.);
      diffuseColor.rgb = mix(${glsl(P.kerb[0])}, ${glsl(P.kerb[1])}, k) * (.72 + .34 * vn(vW.xz * 1.4)) * (1. - .45 * smoothstep(.55, .9, vn(vec2(vR.x * 5., vR.y * .35))));`,
    ...(P.wet ? { roughnessmap_fragment: "roughnessFactor = .28;" } : {}),
  });
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(strip([-0.15, 0.35, 1.15, 1.3].map((d) => (i: number) => s * (H[i] + d)), [0.025, 0.07, 0.14, long ? -0.1 : 0], (i) => corner[i] && track.surface[i] === "tar" && track.wall[i] - H[i] > 1.7), kerbMat);
    m.receiveShadow = true;
    m.renderOrder = 1;
    scene.add(m);
  }

  /* ---- ground: flat where cars can go, rolling beyond the barriers ---- */
  const hills = P.ground === "concrete" ? 0 : P.ground === "sand" ? 6 : 3.4;
  const lay: Land | null = long ? landscape(place as Race.LongPlaceId, track, nearest) : null;
  const landY = (x: number, z: number, d = clear(x, z)) => {
    if (lay) return lay.height(x, z);
    const k = min(1, max(0, d - 26) / 60);
    return hills ? max(0, (sin(x * 0.021 + 1) * cos(z * 0.026) + 1) * hills * k + k * k * sin(x * 0.06 + z * 0.04) * 1.1) - 0.04 : -0.04;
  };
  let ground: THREE.Object3D | null = null;
  const soil = surface(P.ground, P.groundTones, texSize);
  if (!lay) {
  const cells = high ? 130 : low ? 60 : 84, land = new THREE.PlaneGeometry(1500, 1500, cells, cells).rotateX(-PI / 2);
  {
    const p = land.attributes.position, uv = land.attributes.uv, aR = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // Small squares near the circuit, big ones far away.
      const sx = p.getX(i) / 750, sz = p.getZ(i) / 750, x = 750 * sx * (0.3 + 0.7 * sx * sx), z = 750 * sz * (0.3 + 0.7 * sz * sz), d = clear(x, z);
      p.setXYZ(i, x, landY(x, z, d), z);
      uv.setXY(i, x / P.groundTile, z / P.groundTile);
      aR[i * 3] = d;
    }
    land.setAttribute("aR", new THREE.BufferAttribute(aR, 3));
    land.computeVertexNormals();
  }
  const landMat = painted("land", (P.wet ? std : matt)({ map: soil.map, normalMap: low ? null : soil.normalMap, roughness: 0.95, envMapIntensity: P.night ? 0.45 : 0.7 }), {
    map_fragment: `
      // The same tile again, much larger, hides the repeat.
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv * .137).rgb, .45);
      vec3 spots = texture2D(uNoise, vW.xz * .00066).rgb;
      diffuseColor.rgb *= .72 + .56 * (spots.r * .6 + spots.g * .4);
      ${place === "meadow" ? `
      float mow = smoothstep(.45, .55, abs(fract((vW.x * .8 + vW.z * .6) / 14.) - .5) * 2.);
      diffuseColor.rgb *= .94 + .12 * mow;
      float dry = smoothstep(.62, .8, spots.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.12, .72), dry * .6);` : ""}
      ${place === "harbour" ? "" : `// Worn earth where the road ends.
      float edge = vR.x < 17. ? 1. - smoothstep(9.4, 15., vR.x + (vn0(vW.xz * 1.1) - .5) * 4.) : 0.;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${place === "meadow" ? "vec3(.235, .185, .115)" : "diffuseColor.rgb * .8"}, edge * .62);`}`,
    ...(P.wet ? {} : { lights_fragment_begin: mattSky(0.7) }),
    ...(P.wet ? { roughnessmap_fragment: "vec2 dampness = texture2D(uNoise, vW.xz * .0025).rg; float gw = smoothstep(.62, .8, dampness.r * .7 + dampness.g * .3); roughnessFactor = mix(.82, .34, gw); diffuseColor.rgb *= 1. - .3 * gw;" } : {}),
  });
  ground = new THREE.Mesh(land, landMat);
  ground.receiveShadow = true;
  ground.renderOrder = 2;
  scene.add(ground);

  }

  /* ---- many copies of one thing, in groups by area so the unseen ones are skipped ---- */
  /** Groups with a simpler shape for when they are far away. */
  const detail: Array<{ near: THREE.Object3D; far: THREE.Object3D | null; x: number; z: number; reach: number; gone: number }> = [];
  /** On a long route, nothing further than this is drawn, metres: the haze has it. */
  const VIEW = long ? (low ? 260 : high ? 520 : 320) : 1e9;
  function copies(g: THREE.BufferGeometry, m: THREE.Material, items: Item[], opt: { cast?: boolean; receive?: boolean; area?: number; to?: THREE.Object3D; far?: THREE.BufferGeometry; /** Drawn this far away, metres. */ view?: number } = {}) {
    const groups = new Map<string, Item[]>();
    for (const t of items) {
      const k = opt.area ? `${floor(t.x / opt.area)},${floor(t.z / opt.area)}` : "";
      const list = groups.get(k);
      if (list) list.push(t);
      else groups.set(k, [t]);
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color(), at = new V3(), size = new V3();
    for (const list of groups.values()) {
      const im = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((t, i) => {
        const s = t.size ?? 1;
        if (typeof s === "number") size.setScalar(s);
        else size.set(...s);
        im.setMatrixAt(i, M.compose(at.set(t.x, t.y ?? 0, t.z), Q.setFromEuler(E.set(t.tilt ?? 0, t.turn ?? 0, 0, "YXZ")), size));
        if (t.color) im.setColorAt(i, C.set(t.color as THREE.ColorRepresentation));
      });
      im.castShadow = !!opt.cast && !low;
      im.receiveShadow = opt.receive ?? true;
      im.computeBoundingSphere();
      im.matrixAutoUpdate = false;
      (opt.to ?? scene).add(im);
      const gone = (opt.view ?? VIEW) + im.boundingSphere!.radius;
      if (long && !opt.far && !opt.to) detail.push({ near: im, far: null, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, reach: gone, gone });
      if (opt.far) {
        const far = new THREE.InstancedMesh(opt.far, m, list.length), ball = im.boundingSphere!;
        far.instanceMatrix = im.instanceMatrix;
        far.instanceColor = im.instanceColor;
        far.boundingSphere = ball;
        far.receiveShadow = false;
        far.matrixAutoUpdate = false;
        far.visible = false;
        (opt.to ?? scene).add(far);
        detail.push({ near: im, far, x: ball.center.x, z: ball.center.z, reach: ball.radius + (high ? 90 : 42), gone });
      }
    }
  }
  const steel = std({ color: "#3a3f45", metalness: 0.7, roughness: 0.45 });

  /* ---- barriers stand exactly where the game stops a car ---- */
  const WALL = hw + 11.2;
  {
    const rails: Item[] = [], tyres: Item[] = [];
    const bare = lay?.bare ?? (() => false);
    for (const s of [1, -1]) for (let i = 0; i < N; i++) {
      if (bare(i, s)) continue;
      const WALL = wallAt(i), a = beside(i, s * WALL);
      if (clear(a.x, a.z) < WALL - 0.6) continue; // another part of the road is too near
      const b = beside(i + 1, s * wallAt(i + 1)), sharp = bend[i] * -s > 0.03;
      if (!sharp) rails.push({ x: a.x, y: a.y, z: a.z, turn: Math.atan2(b.x - a.x, b.z - a.z), tilt: a.pitch, size: [s, 1, hypot(b.x - a.x, b.z - a.z) / 2.5], color: i % 4 === 0 ? "#b23a2a" : i % 4 === 2 ? "#d8d4ca" : "#8f8d88" });
      // Tyre stacks instead of the rail on the outside of sharp corners.
      else for (let k = 0; k < 3; k++) {
        const q = beside(i, s * (WALL + 0.22));
        tyres.push({ y: q.y, x: q.x + sin(a.h) * (k - 1) * 0.82, z: q.z + cos(a.h) * (k - 1) * 0.82, turn: rnd() * 6, color: (i >> 1) % 4 === 0 ? "#c9c4b8" : "#1c1c1e" });
      }
    }
    if (place === "harbour" || place === "works" || place === "city") {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline([[-0.32, 0], [0.32, 0], [0.26, 0.2], [0.11, 0.42], [0.09, 0.95], [-0.09, 0.95], [-0.11, 0.42], [-0.26, 0.2]])), { depth: 2.42, bevelEnabled: false });
      const m = std({ roughness: 0.6 });
      m.side = THREE.DoubleSide;
      copies(g, m, rails, { cast: high, area: 90 });
    } else {
      for (const r of rails) r.color = undefined;
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline([[0, 0.42], [-0.09, 0.48], [-0.09, 0.56], [-0.01, 0.62], [-0.09, 0.68], [-0.09, 0.76], [0, 0.82], [0.03, 0.82], [0.03, 0.42]])), { depth: 2.5, bevelEnabled: false });
      const m = std({ color: "#aab0b4", metalness: 0.85, roughness: 0.42 });
      m.side = THREE.DoubleSide;
      copies(g, m, rails, { cast: high, receive: false, area: 90 });
      copies(put(box(0.11, 0.86, 0.09), 0.1, 0.42), std({ color: "#6e7274", metalness: 0.6, roughness: 0.6 }), rails, { receive: false, area: 90 });
    }
    const one = new THREE.LatheGeometry(outline([[0.2, 0], [0.38, 0], [0.41, 0.13], [0.38, 0.26], [0.2, 0.26]]), high ? 12 : 8);
    copies(join([0, 0.27, 0.54].map((y) => put(one.clone(), 0, y))), std({ roughness: 0.9, side: THREE.DoubleSide }), tyres, { cast: high, area: 90 });
  }

  /* ---- start: a gantry whose lights count down, and a stand full of people ---- */
  const S0 = beside(track.start, 0);
  {
    const gantry = new THREE.Group(), W = wallAt(track.start) + 0.9, parts: THREE.BufferGeometry[] = [];
    gantry.position.set(S0.x, S0.y, S0.z);
    gantry.rotation.y = S0.h;
    scene.add(gantry);
    for (const s of [1, -1]) {
      for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) parts.push(put(box(0.1, 8.4, 0.1), s * W + a, 4.2, b));
      for (let y = 0.4; y < 8; y += 0.95) parts.push(put(box(0.05, 1.15, 0.05), s * W, y + 0.4, 0.35, 0, 0, 0.68), put(box(0.05, 1.15, 0.05), s * W, y + 0.4, -0.35, 0, 0, -0.68));
      parts.push(put(box(1.5, 0.35, 1.5), s * W, 0.17, 0));
    }
    for (const [y, z] of [[8.4, -0.35], [8.4, 0.35], [7.0, -0.35], [7.0, 0.35]]) parts.push(put(box(W * 2 + 0.8, 0.1, 0.1), 0, y, z));
    for (let x = -W + 0.7, k = 0; x < W - 0.7; x += 1.4, k++) parts.push(put(box(0.05, 1.95, 0.05), x + 0.7, 7.7, -0.35, 0, 0, k % 2 ? 0.8 : -0.8));
    parts.push(put(box(3.5, 0.62, 0.3), 0, 6.5, -0.12), put(box(0.08, 0.5, 0.08), -1.2, 6.95, -0.12), put(box(0.08, 0.5, 0.08), 1.2, 6.95, -0.12));
    const frame = new THREE.Mesh(join(parts), steel);
    frame.castShadow = !low;
    gantry.add(frame);
    const map = sign("WILDCARD   KERB RUSH", "#14181c", "#f1ede2", 1024, 80, "#0f8f86");
    const cloth = std({ map, roughness: 0.55, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: P.night ? 0.9 : 0 });
    for (const s of [1, -1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 1.3), cloth);
      p.position.set(0, 7.72, s * 0.44);
      if (s < 0) p.rotation.y = PI;
      gantry.add(p);
    }
    // Five red lights come on one by one; green means go.
    const lamps = [0, 1, 2, 3, 4].map((k) => {
      const m = std({ color: "#101010", emissive: "#000000", emissiveIntensity: 1.2 });
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8), m);
      l.position.set((2 - k) * 0.64, 6.5, -0.27); // first lamp on the driver's left
      gantry.add(l);
      return m;
    });
    let shown = "";
    every.push(() => {
      const t = o.toGo(), lit = t > 0 ? min(5, max(0, 5 - floor(t / 700))) : 0, now = t <= 0 ? "go" : String(lit);
      if (now === shown) return;
      shown = now;
      lamps.forEach((m, k) => m.emissive.set(t <= 0 ? "#12ff50" : k < lit ? "#ff0000" : "#000000"));
    });
  }
  function stand(at: number, side: 1 | -1, wide: number) {
    const WALL = wallAt(at), c = beside(at, side * (WALL + 9));
    if (clear(c.x, c.z) < WALL + 7) return;
    const g = new THREE.Group(), seats: Item[] = [], people: Item[] = [], parts: THREE.BufferGeometry[] = [];
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = c.h + (side > 0 ? 0 : PI);
    // Turned so that the seats rise away from the road.
    const probe = new V3(1, 0, 0).applyEuler(g.rotation);
    if (clear(c.x + probe.x * 3, c.z + probe.z * 3) < clear(c.x, c.z)) g.rotation.y += PI;
    scene.add(g);
    const shirts = ["#c7402f", "#f0ede4", "#2f4f7f", "#d9a531", "#20242a", "#3f7f5c", "#8f3a5c", "#cfd6da"];
    for (let k = 0; k < 9; k++) {
      const x = -4 + k * 0.95, y = k * 0.48;
      parts.push(put(box(0.95, 0.5 + y, wide), x, (0.5 + y) / 2, 0));
      for (let z = -wide / 2 + 0.5; z < wide / 2 - 0.3; z += 0.62) {
        if (abs(((z + wide / 2) % 12) - 6) < 0.6) continue; // stairs
        seats.push({ x, y: 0.72 + y, z, color: ((z + 100) / 6) & 1 ? "#0f766e" : "#d9d4c8" });
        if (rnd() < 0.62) people.push({ x: x + 0.05, y: 0.95 + y + rnd() * 0.12, z: z + (rnd() - 0.5) * 0.1, turn: rnd() - 0.5, size: 0.85 + rnd() * 0.25, color: shirts[(rnd() * 8) | 0] });
      }
    }
    parts.push(put(box(9.6, 0.16, wide + 1.4), 0.6, 7.7, 0, 0, 0, 0.07));
    for (let z = -wide / 2; z <= wide / 2 + 0.1; z += wide / 4) parts.push(put(box(0.22, 7.9, 0.22), 4.9, 3.95, z), put(box(9.4, 0.22, 0.14), 0.6, 7.45, z, 0, 0, 0.07));
    const base = new THREE.Mesh(join(parts), std({ color: "#8d8f90", roughness: 0.75 }));
    base.castShadow = !low;
    base.receiveShadow = true;
    g.add(base);
    copies(box(0.42, 0.42, 0.46), std({ roughness: 0.8 }), seats, { to: g });
    copies(join([put(new THREE.CapsuleGeometry(0.17, 0.3, 1, 6), 0, 0.12), put(new THREE.SphereGeometry(0.115, 6, 4), 0, 0.52)]), std({ roughness: 0.8 }), people, { to: g });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(wide + 1.4, 0.9), std({ map: sign("WILDCARD", "#0f766e", "#f4f0e6", 1024, 40), roughness: 0.6 }));
    front.position.set(-4.25, 7.35, 0);
    front.rotation.y = -PI / 2;
    g.add(front);
  }
  stand(track.start + 9, -1, 40);
  if (high) stand(track.start - 12, -1, 30);

  /* ---- boards on the outside of corners, facing the drivers ---- */
  {
    const words: Array<[string, string, string]> = [["WILDCARD", "#0f766e", "#f4f0e6"], ["PLAY WITH FRIENDS", "#f4f0e6", "#17191c"], ["KERB RUSH", "#c22a1c", "#f4f0e6"], ["NO SIGN UP", "#17191c", "#f0b429"]];
    const spots: Item[][] = [[], [], [], []];
    for (let i = 0, k = 0, last = -99; i < N; i++) {
      if (i - last < 5 || abs(bend[i]) < 0.02) continue;
      const s = bend[i] > 0 ? -1 : 1, WALL = wallAt(i), a = beside(i, s * (WALL + 1.4));
      if (clear(a.x, a.z) < WALL + 0.6 || lay?.bare(i, s)) continue;
      spots[k++ % 4].push({ x: a.x, y: a.y + 0.95, z: a.z, turn: a.h + (s * PI) / 2 });
      last = i;
    }
    words.forEach(([text, back, ink], j) => {
      const map = sign(text, back, ink, 512, 80);
      copies(new THREE.PlaneGeometry(9.5, 1.5), std({ map, roughness: 0.6, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: P.night ? 0.35 : 0 }), spots[j]);
      copies(put(box(9.5, 1.5, 0.06), 0, 0, -0.05), steel, spots[j]);
    });
  }

  /* ---- checkpoints: tall flags; the pair you need next turns teal ---- */
  {
    const flag = new THREE.Shape();
    flag.moveTo(0, 0.9);
    flag.lineTo(0, 4.7);
    flag.quadraticCurveTo(1.15, 4.6, 1.15, 3.4);
    flag.lineTo(1.0, 0.9);
    const cloth = new THREE.ShapeGeometry(flag, 8), pole = new THREE.CylinderGeometry(0.045, 0.06, 4.8, 7).translate(0, 2.4, 0);
    const on = std({ color: "#12a89c", roughness: 0.7, side: THREE.DoubleSide, emissive: "#0c7d74", emissiveIntensity: P.night ? 0.9 : 0.45 }), off = std({ color: "#cfcabd", roughness: 0.8, side: THREE.DoubleSide });
    track.checkpoints.forEach((i, k) => {
      const flags = [1, -1].map((s) => {
        const a = beside(i, s * min(H[i] + 2.1, track.wall[i] - 0.1)), g = new THREE.Group(), f = new THREE.Mesh(cloth, off), p = new THREE.Mesh(pole, steel);
        g.position.set(a.x, a.y, a.z);
        g.rotation.y = a.h + (s > 0 ? PI : 0);
        f.castShadow = p.castShadow = !low;
        g.add(f, p);
        scene.add(g);
        return { f, g, turn: g.rotation.y };
      });
      every.push((time) => {
        const mine = o.next() === k + 1;
        for (const { f, g, turn } of flags) {
          f.material = mine ? on : off;
          if (!o.calm) g.rotation.y = turn + sin(time * 2.1 + k) * 0.09;
        }
      });
    });
  }

  /* ---- boost pads: three painted arrows with a light running through them ---- */
  {
    const arrow = new THREE.ShapeGeometry(new THREE.Shape(outline([[-2.4, -0.9], [0, 0.7], [2.4, -0.9], [2.4, 0.3], [0, 1.9], [-2.4, 0.3]]))).rotateX(PI / 2);
    for (const pad of track.pads) {
      const a = beside(pad.idx, pad.side), g = new THREE.Group();
      g.position.set(a.x, a.y + 0.045, a.z);
      g.rotation.set(a.pitch, a.h, 0, "YXZ");
      scene.add(g);
      const mats = [-2.4, 0, 2.4].map((z) => {
        const m = std({ color: "#f2a413", roughness: 0.55, emissive: "#ff9a10", emissiveIntensity: 0.4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
        const x = new THREE.Mesh(arrow, m);
        x.position.z = z;
        x.receiveShadow = true;
        g.add(x);
        return m;
      });
      every.push((time) => mats.forEach((m, k) => (m.emissiveIntensity = (P.night ? 0.7 : 0.35) + (o.calm ? 0.3 : max(0, sin(time * 7 - k * 1.1)) * 1.1))));
    }
  }

  /* ---- plants ---- */
  /** Leaf cards with soft light: every card is lit as if it were part of one round crown. */
  function leafy(map: THREE.Texture, name: string) {
    const m = matt({ map, alphaTest: 0.42, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.9 });
    m.customProgramCacheKey = () => `leaf-${name}-${place}`;
    const through = `vec3(1., .93, .6) * ${(0.025 * P.sunPower).toFixed(3)}`;
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = shared.uT;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT; attribute float aS; varying float vS;").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vS = aS; { vec3 at = vec3(instanceMatrix[3]); float w = sin(uT * 1.3 + at.x * .3 + position.y) * .0125 * position.y; transformed.x += w; transformed.z += w * .6; }`,
      );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vS;")
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= vS;")
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
        .replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>\n${mattSky(0.9)}`)
        .replace("#include <opaque_fragment>", `outgoingLight += diffuseColor.rgb * ${through} * vS * pow(max(0., dot(normalize(vViewPosition), -normalize((viewMatrix * vec4(${sunDir.toArray().map((v) => v.toFixed(4)).join(", ")}, 0.)).xyz))), 3.);\n#include <opaque_fragment>`);
    };
    return m;
  }
  /** Leaf cards spread over a shape, darker inside and below. */
  function crown(n: number, seed: number, shape: (k: number, r: () => number) => [number, number, number, number]) {
    const r = seeded(seed), cards = Array.from({ length: n }, (_, k) => shape(k, r));
    const lo = min(...cards.map((c) => c[1])), hi = max(...cards.map((c) => c[1])), mid = lo + (hi - lo) * 0.35;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], shade: number[] = [], m = new THREE.Matrix4(), e = new THREE.Euler(), out = new V3(), p = new V3();
    for (const [x, y, z, s] of cards) {
      m.makeRotationFromEuler(e.set(r() * 6, r() * 6, r() * 6));
      out.set(x, (y - mid) * 0.8 + 0.3, z);
      const dark = 0.46 + 0.54 * min(1, ((y - lo) / (hi - lo + 0.01)) * 0.8 + out.length() * 0.12);
      out.normalize();
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        p.set(a * s, b * s, 0).applyMatrix4(m);
        pos.push(x + p.x, y + p.y, z + p.z);
        p.multiplyScalar(0.3 / s).add(out).normalize();
        nor.push(p.x, p.y, p.z);
        uv.push((a + 1) / 2, (b + 1) / 2);
        shade.push(dark);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(shade, 1));
    return g;
  }
  /** Places beside the road, between `near` and `far` metres from its middle, at least `gap` apart. */
  function spots(n: number, near: number, far: number, gap: number): Item[] {
    const out: Item[] = [];
    for (let tries = 0; out.length < n && tries < n * 40; tries++) {
      const s = rnd() < 0.5 ? 1 : -1, p = beside((rnd() * N) | 0, s * (near + (far - near) * rnd() ** 1.6));
      const d = clear(p.x, p.z);
      if (d < near - 0.5 || out.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < gap * gap)) continue;
      if (hypot(p.x - S0.x, p.z - S0.z) < 46 && s < 0) continue; // the stand is here
      if (place === "harbour" && p.z < -108) continue; // the sea
      out.push({ x: p.x, y: landY(p.x, p.z, d), z: p.z, turn: rnd() * 6 });
    }
    return out;
  }
  const plain = (list: Item[]) => list.map((t) => ({ ...t, color: undefined }));
  const AREA = 80;

  if (place === "meadow") {
    const bark = std({ color: "#5b4633", roughness: 0.95 });
    const trunk = join([put(new THREE.CylinderGeometry(0.15, 0.34, 3.4, 8), 0, 1.7), put(new THREE.CylinderGeometry(0.06, 0.13, 2.4, 6), 0.55, 3.6, 0.1, 0, 0, -0.55), put(new THREE.CylinderGeometry(0.06, 0.12, 2.2, 6), -0.45, 3.5, -0.2, 0.25, 0, 0.5)]);
    const lobes = (list: number[][]) => (k: number, r: () => number): [number, number, number, number] => {
      const l = list[k % list.length], a = r() * 6.28, b = Math.acos(r() * 1.75 - 0.75), d = l[3] * (0.7 + r() * 0.32);
      return [l[0] + sin(b) * cos(a) * d, l[1] + cos(b) * d * 0.85, l[2] + sin(b) * sin(a) * d, 0.62 + r() * 0.32];
    };
    const cards = low ? 30 : high ? 110 : 62;
    const wide = crown(cards, 5, lobes([[0, 5.4, 0, 1.9], [1.4, 4.4, 0.4, 1.45], [-1.3, 4.5, -0.5, 1.45], [0.2, 4.2, 1.35, 1.35], [-0.2, 4.3, -1.45, 1.35]]));
    const tall = crown(cards, 19, lobes([[0.2, 6.4, 0, 1.5], [-0.7, 5.2, 0.5, 1.5], [0.9, 4.7, -0.3, 1.35], [0, 4.1, 0.9, 1.2], [-0.4, 4.2, -1.1, 1.2]]));
    const poplar = crown(low ? 24 : 54, 7, (k, r) => {
      const t = k / (low ? 24 : 54), a = k * 2.4, w = sin(min(1, t * 1.15 + 0.12) * PI) * 0.8 + 0.12;
      return [cos(a) * w, 1.6 + t * 8.2, sin(a) * w, 0.62 + r() * 0.2];
    });
    // From far away a third of the leaves, each larger, look the same.
    const few = low ? 0 : 20, bigger = (f: ReturnType<typeof lobes>) => (k: number, r: () => number): [number, number, number, number] => {
      const [x, y, z, s] = f(k, r);
      return [x, y, z, s * 1.55];
    };
    const wideFar = few ? crown(few, 5, bigger(lobes([[0, 5.4, 0, 1.7], [1.4, 4.4, 0.4, 1.25], [-1.3, 4.5, -0.5, 1.25], [0.2, 4.2, 1.35, 1.15], [-0.2, 4.3, -1.45, 1.15]]))) : undefined;
    const tallFar = few ? crown(few, 19, bigger(lobes([[0.2, 6.4, 0, 1.3], [-0.7, 5.2, 0.5, 1.3], [0.9, 4.7, -0.3, 1.15], [0, 4.1, 0.9, 1.0], [-0.4, 4.2, -1.1, 1.0]]))) : undefined;
    const broad = leafy(leaves(["#4b7029", "#5b8232", "#6a923b", "#41641f", "#7da045"]), "broad");
    const tint = () => new THREE.Color().setHSL(0.22 + rnd() * 0.05, 0.18, 0.78 + rnd() * 0.2);
    const trees = spots(low ? 56 : high ? 230 : 130, WALL + 4, 95, 5.5);
    for (const t of trees) {
      t.size = 0.85 + rnd() * 0.75;
      t.color = tint();
    }
    copies(wide, broad, trees.filter((_, i) => i % 2), { cast: true, area: AREA, far: wideFar });
    copies(tall, broad, trees.filter((_, i) => !(i % 2)), { cast: true, area: AREA, far: tallFar });
    copies(trunk, bark, plain(trees), { cast: true, area: AREA });
    // A windbreak: poplars in one straight row, the way farmers plant them.
    const row: Item[] = [];
    for (let k = 0; k < 34; k++) {
      const x = -150 + k * 9, z = -112 - sin(k * 0.4) * 2;
      if (clear(x, z) > WALL + 5) row.push({ x, y: landY(x, z), z, turn: rnd() * 6, size: 1 + rnd() * 0.35, color: tint() });
    }
    copies(poplar, broad, row, { area: AREA });
    copies(new THREE.CylinderGeometry(0.12, 0.2, 3, 7).translate(0, 1.5, 0), bark, plain(row), { area: AREA });
    const bush = crown(18, 9, (_, r) => {
      const a = r() * 6.28, d = r() * 0.8;
      return [cos(a) * d, 0.35 + r() * 0.6, sin(a) * d, 0.5];
    });
    const bushes = spots(low ? 36 : 110, WALL + 1.6, 40, 2.4);
    for (const t of bushes) {
      t.size = 0.7 + rnd() * 0.9;
      t.color = tint();
    }
    copies(bush, broad, bushes, { cast: high, area: AREA });
    if (!low) {
      const bales = spots(24, WALL + 7, 70, 9);
      for (const t of bales) t.y = (t.y ?? 0) + 0.72;
      copies(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 18).rotateZ(PI / 2), std({ color: "#b8944e", roughness: 1, normalMap: soil.normalMap }), bales, { cast: true, area: AREA });
    }
  }

  if (place === "dunes") {
    /** A rock worn into layers by the wind. */
    const rock = (seed: number, detail: number) => {
      const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, col = new Float32Array(p.count * 3), r = seeded(seed), ph = [r() * 9, r() * 9, r() * 9];
      const dark = new THREE.Color("#a3683f"), mid = new THREE.Color("#bd8354"), top = new THREE.Color("#d9ab78"), c = new THREE.Color(), v = new V3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = sin(v.x * 3 + ph[0]) * cos(v.z * 2.6 + ph[1]) * 0.16 + sin(v.x * 7 + v.z * 6 + ph[2]) * 0.06, y = v.y * 0.9, step = Math.round(y * 5.5) / 5.5;
        v.multiplyScalar(1 + n);
        v.x *= 1 + sin(step * 13 + ph[0]) * 0.09 - max(0, y) * 0.22;
        v.z *= 1 + sin(step * 11 + ph[1]) * 0.09 - max(0, y) * 0.22;
        p.setXYZ(i, v.x, max(-0.4, v.y * 0.7 + step * 0.25), v.z);
        c.copy(dark).lerp(mid, 0.5 + 0.5 * sin(step * 17 + seed)).lerp(top, max(0, y) * 0.6);
        col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    };
    const stone = std({ vertexColors: true, roughness: 0.95, normalMap: low ? null : asphalt.normalMap, normalScale: new THREE.Vector2(0.9, 0.9) });
    [3, 8, 14].forEach((seed) => {
      const large = spots(low ? 14 : 30, WALL + 4.5, 100, 9);
      for (const t of large) {
        const big = rnd() ** 2.2;
        t.size = [1.4 + big * 7, 1.1 + big * 8, 1.4 + big * 6];
      }
      copies(rock(seed, high ? 5 : 3), stone, large, { cast: true, area: AREA });
      const small = spots(low ? 10 : 60, WALL + 1.2, 45, 1.6);
      for (const t of small) t.size = 0.18 + rnd() * 0.6;
      copies(rock(seed + 40, 1), stone, small, { area: AREA });
    });
    const limb = (r: number, h: number) => {
      const ribs = high ? 10 : 6, g = new THREE.CapsuleGeometry(r, h, 2, ribs * 2), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.12 * cos(Math.atan2(p.getZ(i), p.getX(i)) * ribs);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const cactus = join([put(limb(0.3, 3.6), 0, 1.9), put(limb(0.2, 0.5), 0.55, 1.7, 0, 0, 0, PI / 2), put(limb(0.2, 1.2), 0.88, 2.4), put(limb(0.18, 0.4), -0.5, 2.3, 0, 0, 0, PI / 2), put(limb(0.18, 0.8), -0.78, 2.85)]);
    const cacti = spots(low ? 20 : 54, WALL + 2.5, 80, 5);
    for (const t of cacti) {
      t.size = 0.75 + rnd() * 0.7;
      t.color = new THREE.Color().setHSL(0.25 + rnd() * 0.05, 0.3, 0.3 + rnd() * 0.08);
    }
    copies(cactus, std({ roughness: 0.8 }), cacti, { cast: true, area: AREA });
    const scrub = crown(12, 11, (_, r) => {
      const a = r() * 6.28, d = r() * 0.5;
      return [cos(a) * d, 0.22 + r() * 0.35, sin(a) * d, 0.42];
    });
    const bushes = spots(low ? 40 : 170, WALL - 6, 50, 2);
    for (const t of bushes) t.size = 0.6 + rnd() * 0.9;
    copies(scrub, leafy(leaves(["#9d8a4e", "#b09c60", "#857340", "#7f804a"], true), "dry"), bushes, { area: AREA });
  }

  const spot = glow();
  if (place === "harbour") {
    const ribs = ribbedSteel();
    /* containers, stacked in straight rows */
    const colors = ["#8f3422", "#1f4f73", "#a8741d", "#2f5f48", "#6d7075", "#7a2f3a", "#23586a"], all: Item[] = [];
    for (const t of spots(low ? 26 : 58, WALL + 5.5, 80, 7.4)) {
      t.turn = floor(rnd() * 2) * (PI / 2);
      const tall = 1 + ((rnd() * 3.4) | 0), wide = 1 + ((rnd() * 2.2) | 0);
      for (let w = 0; w < wide; w++) for (let k = 0; k < tall - (w ? 1 : 0); k++) {
        const x = t.x + cos(t.turn) * w * 2.62, z = t.z - sin(t.turn) * w * 2.62;
        if (clear(x, z) > WALL + 4) all.push({ x, y: k * 2.62, z, turn: t.turn + (rnd() - 0.5) * 0.02, color: colors[(rnd() * colors.length) | 0] });
      }
    }
    copies(box(2.5, 2.6, 6.1).translate(0, 1.3, 0), std({ ...ribs, roughness: 0.55, metalness: 0.3, normalScale: new THREE.Vector2(1.2, 1.2) }), all, { cast: true, area: AREA });

    /* tall lamps along the road, each with its own pool of light */
    const lamps: Item[] = [];
    for (let i = 4; i < N; i += 11) {
      const s = (i / 11) & 1 ? 1 : -1, a = beside(i, s * (WALL + 0.7));
      if (clear(a.x, a.z) > WALL + 0.2) lamps.push({ x: a.x, z: a.z, turn: a.h + (s > 0 ? PI : 0) });
    }
    copies(join([put(new THREE.CylinderGeometry(0.09, 0.16, 9, 8), 0, 4.5), put(box(3.2, 0.12, 0.12), 1.5, 9), put(box(1.1, 0.14, 0.42), 3, 8.95)]), steel, lamps, { receive: false });
    copies(put(box(0.95, 0.04, 0.34), 3, 8.86), std({ color: "#000000", emissive: "#ffb765", emissiveIntensity: 9 }), lamps, { receive: false });
    copies(put(new THREE.PlaneGeometry(20, 20), 5.2, 0.05, 0, -PI / 2), new THREE.MeshBasicMaterial({ map: spot, color: "#ffa85c", transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false }), lamps, { receive: false });
    if (!low) {
      // Light you can see in the damp air under each lamp.
      const beam = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        vertexShader: "varying float vy; varying vec3 vn; varying vec3 vv; void main() { vy = position.y / 8.8; vec4 w = modelViewMatrix * instanceMatrix * vec4(position, 1.); vn = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal); vv = normalize(-w.xyz); gl_Position = projectionMatrix * w; }",
        fragmentShader: "varying float vy; varying vec3 vn; varying vec3 vv; void main() { gl_FragColor = vec4(vec3(1., .72, .45) * pow(abs(dot(normalize(vn), normalize(vv))), 2.2) * pow(clamp(vy, 0., 1.), 2.6) * .11, 1.); }",
      });
      copies(put(new THREE.ConeGeometry(4.6, 8.8, 20, 1, true), 3, 4.45), beam, lamps, { receive: false });
    }

    /* sheds: ribbed walls, a zigzag roof, big doors, some lit from inside */
    const walls: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [], doors: THREE.BufferGeometry[] = [];
    const fit = (g: THREE.BufferGeometry, u: number, v: number) => {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
      return g;
    };
    for (let k = 0; k < 15; k++) {
      const a = (k / 15) * 6.283 + 0.2, x = cos(a) * 208, z = sin(a) * 172 + 12;
      if (z < -96) continue;
      const w = 26 + rnd() * 18, h = 6.5 + rnd() * 3, d = 15 + rnd() * 8, bays = Math.round(w / 6.5), bw = w / bays, face = Math.atan2(-x, -z);
      const M = new THREE.Matrix4().makeRotationY(face).setPosition(x, 0, z), to = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g).applyMatrix4(M);
      walls.push(to(fit(new THREE.PlaneGeometry(w, h), w / 4, h / 5).translate(0, h / 2, d / 2)));
      for (const s of [1, -1]) walls.push(to(fit(new THREE.PlaneGeometry(d, h), d / 4, h / 5).rotateY((s * PI) / 2).translate((s * w) / 2, h / 2, 0)));
      for (let b = 0; b < bays; b++) {
        const x0 = -w / 2 + b * bw, tooth = new THREE.ExtrudeGeometry(new THREE.Shape(outline([[0, 0], [bw, 0], [bw, 2.2]])), { depth: d, bevelEnabled: false });
        tooth.translate(x0, h, -d / 2);
        roofs.push(to(tooth));
        const open = rnd() < 0.45, dw = bw * 0.62, dh = h * 0.6;
        (open ? lit : doors).push(to(new THREE.PlaneGeometry(dw, dh).translate(x0 + bw / 2, dh / 2, d / 2 + 0.06)));
        if (rnd() < 0.7) lit.push(to(new THREE.PlaneGeometry(bw * 0.55, 0.5).translate(x0 + bw / 2, h * 0.84, d / 2 + 0.06)));
      }
    }
    const block = (parts: THREE.BufferGeometry[], m: THREE.Material) => scene.add(new THREE.Mesh(join(parts), m));
    block(walls, std({ color: "#7d858c", map: ribs.map, normalMap: ribs.normalMap, roughness: 0.7 }));
    block(roofs, std({ color: "#3c434b", roughness: 0.6, metalness: 0.3 }));
    block(doors, std({ color: "#30566a", roughness: 0.6, metalness: 0.2 }));
    block(lit, std({ color: "#2a1c0e", emissive: "#ffb86a", emissiveIntensity: 1.5 }));

    /* dock cranes with a red warning light on top */
    const beams: THREE.BufferGeometry[] = [];
    for (const [a, b] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) beams.push(put(box(1, 34, 1), a, 17, b));
    for (const s of [5, -5]) for (const t of [1, -1]) beams.push(put(box(0.4, 19, 0.4), 0, 11, s, 0, 0, t * 0.82));
    beams.push(put(box(16, 1.4, 1.2), 0, 22, -5), put(box(16, 1.4, 1.2), 0, 22, 5), put(box(5, 3.4, 12), 0, 35, 0), put(box(1, 1.8, 62), -1.4, 34, -14), put(box(1, 1.8, 62), 1.4, 34, -14), put(box(0.6, 16, 0.6), 0, 43, 2), put(box(0.35, 0.35, 40), 0, 43, -16, 0.38), put(box(0.35, 0.35, 24), 0, 43, 12, -0.6), put(box(4, 3, 4), 0, 32, -24));
    const cranes: Item[] = [[-60, -138, 0], [14, -144, 0.1], [92, -138, -0.08]].map(([x, z, turn]) => ({ x, z, turn }));
    copies(join(beams), std({ color: "#7a4a3a", metalness: 0.4, roughness: 0.6 }), cranes, { receive: false });
    copies(put(new THREE.SphereGeometry(0.7, 10, 8), 0, 51.5, 2), std({ color: "#000000", emissive: "#ff2a18", emissiveIntensity: 9 }), cranes, { receive: false });

    /* the sea, behind a stone edge */
    const waves = ripples();
    waves.repeat.set(70, 34);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1500, 700).rotateX(-PI / 2), std({ color: "#0d1a24", roughness: 0.16, metalness: 0.1, normalMap: waves, envMapIntensity: 1.6 }));
    sea.position.set(0, 0.03, -462);
    const quay = new THREE.Mesh(box(1500, 0.7, 1.4), std({ color: "#7c7970", roughness: 0.7 }));
    quay.position.set(0, 0.2, -112);
    scene.add(sea, quay);
    every.push((t) => waves.offset.set(t * 0.012, t * 0.007));
  }

  /* ---- grass close to the road, shrinking away with distance ---- */
  const tufts = new THREE.Group();
  scene.add(tufts);
  if (!low && (place === "meadow" || place === "dunes" || lay?.grass)) {
    const items: Item[] = [], want = place === "dunes" ? (high ? 3000 : 1300) : (high ? 15000 : 5000) * (long ? 2 : 1);
    for (let k = 0; k < want; k++) {
      const at = (rnd() * N) | 0, p = beside(at, (rnd() < 0.5 ? 1 : -1) * (H[at] + 1.9 + rnd() ** 1.5 * 17)), x = p.x + (rnd() - 0.5) * 2.4, z = p.z + (rnd() - 0.5) * 2.4;
      if (long ? !lay!.grass!(x, z, at) : k % 4 === 0 && clear(x, z) < hw + 1.7) continue;
      items.push({ x, y: long ? landY(x, z) - 0.05 : -0.05, z, turn: rnd() * 6.28, size: [0.7 + rnd() * 0.6, 0.35 + rnd() * 0.7, 1], color: new THREE.Color().setHSL(0.2 + rnd() * 0.06, 0.25, 0.62 + rnd() * 0.36) });
    }
    const one = new THREE.PlaneGeometry(0.95, 0.6).translate(0, 0.3, 0), g = join([one, one.clone().rotateY(1.05), one.clone().rotateY(2.1)]);
    g.attributes.normal.array.forEach((_, i, all) => ((all as Float32Array)[i] = i % 3 === 1 ? 1 : 0)); // lit like the ground it grows on
    const m = matt({ map: blades(place !== "dunes" ? ["#5b7a31", "#729142", "#89a650", "#9baa5b"] : ["#a89258", "#c0a868", "#93824e"]), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9 });
    m.customProgramCacheKey = () => `tuft-${level}`;
    m.onBeforeCompile = (s) => {
      s.uniforms.uT = shared.uT;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        { vec3 at = vec3(instanceMatrix[3]); transformed *= 1. - smoothstep(${high ? "55., 85." : "34., 54."}, distance(at.xz, cameraPosition.xz)); transformed.x += sin(uT * 2. + at.x + at.z) * .05 * position.y; }`,
      );
      s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);").replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>\n${mattSky(1)}`);
    };
    copies(g, m, items, { area: 42, to: tufts });
    // On a long route most of the grass is out of sight.
    if (long) for (const x of tufts.children as THREE.InstancedMesh[]) detail.push({ near: x, far: null, x: x.boundingSphere!.center.x, z: x.boundingSphere!.center.z, reach: 130, gone: 130 });
  }

  /* ---- far hills, each row paler than the one before ---- */
  if (!long && place !== "harbour")
    [[330, 34], [480, 62], [680, 105]].forEach(([rad, h], j) => {
      const g = new THREE.CylinderGeometry(rad, rad * 0.86, 1, low ? 90 : 180, 5, true), p = g.attributes.position, ph = j * 7.1;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), t = p.getY(i) + 0.5, k = 1 - (1 - t) * 0.35;
        const ridge = 0.45 + 0.3 * sin(a * 5 + ph) + 0.18 * sin(a * 13 + ph * 2) + 0.09 * sin(a * 31 + ph) + (place === "dunes" ? 0.12 * Math.sign(sin(a * 9 + ph)) : 0);
        p.setXYZ(i, x * (1.25 - 0.25 * k), -3 + t ** 0.8 * h * max(0.12, ridge), z * (1.25 - 0.25 * k));
      }
      g.computeVertexNormals();
      const far = new THREE.Mesh(g, std({ color: (place === "meadow" ? ["#566b38", "#5a6f4c", "#6b7f77"] : ["#b07a4c", "#a8714e", "#9a7568"])[j], roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.8 }));
      far.renderOrder = 3 + j;
      scene.add(far);
    });

  /* ---- low sun through the trees ---- */
  if (!low && place === "meadow") {
    const ray = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "varying vec2 vu; varying float vd; void main() { vu = uv; vec4 w = modelViewMatrix * instanceMatrix * vec4(position, 1.); vd = -w.z; gl_Position = projectionMatrix * w; }",
      fragmentShader: "varying vec2 vu; varying float vd; void main() { float a = pow(sin(vu.x * 3.14159), 2.) * smoothstep(0., .25, vu.y) * (1. - smoothstep(.55, 1., vu.y)); gl_FragColor = vec4(vec3(1., .86, .58) * a * .05 * smoothstep(8., 26., vd) * (1. - smoothstep(90., 150., vd)), 1.); }",
    });
    const flat = Math.atan2(sunDir.x, sunDir.z);
    copies(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), ray, spots(40, WALL + 3, 60, 9).map((t) => ({ x: t.x - sunDir.x * 7, y: t.y, z: t.z - sunDir.z * 7, turn: flat, tilt: PI / 2 - el, size: [0.8 + rnd() * 1.6, 13 + rnd() * 5, 1] })), { receive: false });
  }

  /** What the mirror leaves out: the ground itself. */
  const flats: THREE.Object3D[] = ground ? [road, ground] : [road];
  if (lay) {
    const kit: Kit = { scene, place: place as Race.LongPlaceId, P, track, level, lay, rnd, every, copies, beside, clear, nearest, strip, wallAt, corner, bend, std, matt, painted, leafy, crown, steel, soil, spot, shared, sunDir, calm: o.calm, S0, road: asphalt, mattSky, VIEW, reflect };
    flats.push(...dress(kit));
  }

  /* ---- cars ---- */
  const NUMBERS = [7, 12, 24, 31, 45, 58, 63, 88];
  const under = new THREE.MeshBasicMaterial({ map: glow(0.3, 1.3), color: "#000000", transparent: true, opacity: low ? 0.75 : 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  const underGeo = new THREE.PlaneGeometry(3.0, 5.0).rotateX(-PI / 2);
  const headlight = new THREE.MeshBasicMaterial({ map: spot, color: "#ffdcaa", transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, fog: false });
  const headGeo = new THREE.PlaneGeometry(7.5, 17).rotateX(-PI / 2);
  const tailGlow = new THREE.SpriteMaterial({ map: spot, color: "#ff2a14", transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flameMat = new THREE.MeshBasicMaterial({ map: spot, color: "#ffab3d", transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  // Two crossed soft lights, brightest at the pipe.
  const blaze = new THREE.PlaneGeometry(0.62, 2.6).rotateX(-PI / 2).translate(0, 0, -0.75), flameGeo = join([blaze, blaze.clone().rotateZ(PI / 2)]);
  const sparkGold = new THREE.SpriteMaterial({ map: spot, color: "#ffb52b", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparkWhite = new THREE.SpriteMaterial({ map: spot, color: "#fff3e0", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  interface Driven extends Car {
    id: string;
    first: number;
    flames: THREE.Group;
    spark: THREE.Sprite;
    roll: number;
    steer: number;
    slide: number;
    lastH: number;
    lastV: number;
    braking: number;
    due: number;
    ghost: boolean;
    /** The nearest track sample, and the height of the road there. */
    near: number;
    y: number;
    wheelSet: Wheels;
    /** How hard the car was just knocked, and which way. It dies away quickly. */
    knock: number;
    /** Where the two back tyres last left a mark. */
    mark: Array<[number, number]> | null;
  }
  const ghostly = new THREE.MeshLambertMaterial({ color: "#e4edf6", emissive: "#8fa6bd", emissiveIntensity: P.night ? 0.55 : 0.2, transparent: true, opacity: 0.4 });
  const wheels = new Wheels(scene, o.racers.length * 4, !low, low ? skyMap : null);
  const ghostWheels = o.racers.some((r) => r.ghost) ? new Wheels(scene, 4, false, null, ghostly) : null;
  /** A flame at the end of every pipe. */
  function light(flames: THREE.Group, c: Car) {
    flames.clear();
    for (const [x, y, z] of c.exhaust) {
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.set(x, y, z);
      flames.add(f);
    }
  }
  const looks = (r: (typeof o.racers)[number], i: number): CarOptions => ({ model: r.model, color: r.color, number: NUMBERS[i % 8], night: P.night, lacquer: high, shadows: !low, mirror: low ? skyMap : null });
  const cars: Driven[] = o.racers.map((r, i) => {
    const c = makeCar(looks(r, i));
    if (r.ghost) haunt(c, ghostly);
    else {
      const shade = new THREE.Mesh(underGeo, under);
      shade.position.y = 0.045;
      c.group.add(shade);
    }
    if (P.night && !r.ghost) {
      const pool = new THREE.Mesh(headGeo, headlight);
      pool.position.set(0, 0.06, 9.8);
      c.group.add(pool);
      for (const s of [1, -1]) {
        const g = new THREE.Sprite(tailGlow);
        g.scale.setScalar(1.2);
        g.position.set(s * 0.5, 0.66, -1.95);
        c.body.add(g);
      }
    }
    const flames = new THREE.Group();
    light(flames, c);
    flames.visible = false;
    const spark = new THREE.Sprite(sparkWhite);
    spark.visible = false;
    c.body.add(flames, spark);
    c.group.visible = false;
    scene.add(c.group);
    return { ...c, id: r.id, ghost: !!r.ghost, near: track.start, y: 0, wheelSet: r.ghost ? ghostWheels! : wheels, knock: 0, first: r.ghost ? 0 : i * 4, flames, spark, roll: 0, steer: 0, slide: 0, lastH: NaN, lastV: 0, braking: 0, due: 0, mark: null };
  });
  // A wheel nobody uses (the ghost has its own) stays out of sight.
  for (let i = 0; i < cars.length * 4; i++) wheels.hide(i);

  /* ---- smoke, dust and spray: one draw call for all of it ---- */
  const PUFFS = low ? 36 : 110;
  const smoke = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, age: 9, life: 1, big: 1, dark: 0, turn: 0 }));
  let nextPuff = 0;
  const puffGeo = new THREE.InstancedBufferGeometry();
  puffGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  puffGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const puffAt = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4), puffLook = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2);
  puffAt.setUsage(THREE.DynamicDrawUsage);
  puffLook.setUsage(THREE.DynamicDrawUsage);
  puffGeo.setAttribute("aAt", puffAt);
  puffGeo.setAttribute("aLook", puffLook);
  puffGeo.instanceCount = PUFFS;
  const puffMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { map: { value: puff() }, color: { value: new THREE.Color(P.dust) } },
    vertexShader: "attribute vec4 aAt; attribute vec2 aLook; varying vec2 vu; varying float va; void main() { float c = cos(aLook.y), s = sin(aLook.y); vec2 q = mat2(c, s, -s, c) * position.xy; vu = position.xy * .5 + .5; va = aLook.x; gl_Position = projectionMatrix * (viewMatrix * vec4(aAt.xyz, 1.) + vec4(q * aAt.w, 0., 0.)); }",
    fragmentShader: "uniform sampler2D map; uniform vec3 color; varying vec2 vu; varying float va; void main() { float a = texture2D(map, vu).a * va; if (a < .004) discard; gl_FragColor = vec4(color, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  });
  const puffs = new THREE.Mesh(puffGeo, puffMat);
  puffs.frustumCulled = false;
  puffs.renderOrder = 6;
  scene.add(puffs);

  /* ---- black marks left by drifting ---- */
  const MARKS = low ? 0 : 400;
  const marks = MARKS ? new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: "#0b0b0c", transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), MARKS) : null;
  let nextMark = 0;
  if (marks) {
    marks.frustumCulled = false;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MARKS; i++) marks.setMatrixAt(i, none);
    scene.add(marks);
  }

  /* ---- sparks where metal meets metal: one draw call ---- */
  const BITS = low ? 40 : 90;
  const bits = Array.from({ length: BITS }, () => ({ x: 0, y: -60, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, floor: 0 }));
  let nextBit = 0;
  const bitGeo = new THREE.InstancedBufferGeometry();
  bitGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  bitGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const bitHead = new THREE.InstancedBufferAttribute(new Float32Array(BITS * 4), 4), bitTail = new THREE.InstancedBufferAttribute(new Float32Array(BITS * 3), 3);
  bitHead.setUsage(THREE.DynamicDrawUsage);
  bitTail.setUsage(THREE.DynamicDrawUsage);
  bitGeo.setAttribute("aHead", bitHead);
  bitGeo.setAttribute("aTail", bitTail);
  bitGeo.instanceCount = BITS;
  // Each spark is a thin streak facing the camera, hot at the front, never thinner than about two dots.
  const bitLines = new THREE.Mesh(bitGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: "attribute vec4 aHead; attribute vec3 aTail; varying float vk; varying float vy; void main() { vec4 a = viewMatrix * vec4(aHead.xyz, 1.), b = viewMatrix * vec4(aTail, 1.); vec2 d = a.xy - b.xy; d = length(d) > .0001 ? normalize(d) : vec2(0., 1.); vec4 p = mix(b, a, position.y); p.xy += vec2(-d.y, d.x) * position.x * max(.018, -p.z * .0022); vk = aHead.w; vy = position.y; gl_Position = projectionMatrix * p; }",
    fragmentShader: "varying float vk; varying float vy; void main() { if (vk <= 0.) discard; gl_FragColor = vec4(mix(vec3(1., .22, .02), vec3(1., .86, .5), vy) * vk * (.25 + vy) * 1.3, 1.); }",
  }));
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: spot, color: "#ffd9a0", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  bitLines.frustumCulled = false;
  bitLines.visible = flash.visible = false;
  scene.add(bitLines, flash);
  let flashAge = 9, flashBig = 1;
  /** Throw `n` sparks from a spot, mostly the way things were already going. */
  function strike(x: number, y: number, z: number, vx: number, vz: number, n: number, hard: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * PI * 2, s = (2 + Math.random() * 7) * (0.5 + hard);
      Object.assign(bits[nextBit++ % BITS], { x, y, z, floor: y - 0.6, vx: vx * 0.8 + sin(a) * s, vy: 2 + Math.random() * 5 * (0.5 + hard), vz: vz * 0.8 + cos(a) * s, age: 0, life: 0.3 + Math.random() * 0.4 });
    }
  }
  function moveBits(dt: number) {
    let any = false;
    bits.forEach((b, i) => {
      b.age += dt;
      const k = 1 - b.age / b.life;
      if (k <= 0) {
        bitHead.setW(i, 0);
        return;
      }
      any = true;
      b.vy -= 16 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.y < b.floor) {
        b.y = b.floor;
        b.vy *= -0.4;
      }
      const tail = 0.04;
      bitHead.setXYZW(i, b.x, b.y, b.z, min(1, k * 1.6));
      bitTail.setXYZ(i, b.x - b.vx * tail, b.y - b.vy * tail, b.z - b.vz * tail);
    });
    bitLines.visible = any;
    if (any) bitHead.needsUpdate = bitTail.needsUpdate = true;
    flashAge += dt;
    flash.visible = flashAge < 0.12;
    if (flash.visible) {
      flash.scale.setScalar(flashBig * (1 + flashAge * 6));
      flash.material.opacity = 0.7 * (1 - flashAge / 0.12);
    }
  }

  /* ---- air streaming past while in a slipstream ---- */
  const WISPS = 9;
  const wispMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, fog: false });
  const wisps = new THREE.InstancedMesh(box(0.022, 0.022, 1), wispMat, WISPS);
  wisps.frustumCulled = false;
  wisps.visible = false;
  scene.add(wisps);
  const wisp = Array.from({ length: WISPS }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (1.15 + rnd() * 1.1), y: 0.35 + rnd() * 1.5, at: rnd(), speed: 1.5 + rnd() * 0.9, long: 1.6 + rnd() * 1.8 }));

  /* ---- bloom: only on High, only for lamps ---- */
  let comp: EffectComposer | null = null;
  if (high) {
    comp = new EffectComposer(gl, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    comp.addPass(new RenderPass(scene, cam));
    comp.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), P.night ? 0.24 : 0.05, 0.45, P.night ? 1.6 : 7));
    comp.addPass(new OutputPass());
  }

  let narrow = false;
  const size = () => {
    const w = o.host.clientWidth || 1, h = o.host.clientHeight || 1;
    gl.setSize(w, h, false);
    cam.aspect = w / h;
    narrow = w < h;
    cam.updateProjectionMatrix();
    comp?.setPixelRatio(sharp);
    comp?.setSize(w, h);
    mirror?.to.setSize(Math.round(w * sharp * 0.45), Math.round(h * sharp * 0.45));
  };
  size();
  const watch = new ResizeObserver(size);
  watch.observe(o.host);
  const lost = (e: Event) => {
    e.preventDefault();
    o.onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  /* ---- every picture ---- */
  let time = 0, pictures = 0;
  const eye = new V3(), aim = new V3(), wantEye = new V3(), wantAim = new V3();
  let started = false, over = false;
  /** Camera: how hard it is shaking, how far it leans, seconds since the finish, and the road ahead. */
  let shake = 0, lean = 0, round = 0, spotAt = track.start, hitSeen = store.hits[store.hits.length - 1]?.no ?? 0;
  const markAt = new V3(), markSize = new V3(), markM = new THREE.Matrix4(), markQ = new THREE.Quaternion(), UP = new V3(0, 1, 0);

  /** Where the back tyres touch the road, while the car is drifting. */
  function drifting(c: Driven, x: number, z: number, h: number, charge: number): Array<[number, number]> | null {
    if (charge < 0.08) return null;
    const a = h + c.slide, s = sin(a), k = cos(a);
    return [0.82, -0.82].map((side) => [x + k * side - s * 1.15, z - s * side - k * 1.15]);
  }

  /** Show the bumps the server has told us about since the last picture. */
  function bump() {
    for (const h of store.hits) {
      if (h.no <= hitSeen) continue;
      hitSeen = h.no;
      const a = store.pose(h.a), b = store.pose(h.b);
      if (!a || !b) continue;
      const hard = min(1, h.v / 14), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      const y = cars.find((k) => k.id === h.a)?.y ?? 0;
      strike(x, y + 0.7, z, (sin(a.h) * a.v + sin(b.h) * b.v) / 2, (cos(a.h) * a.v + cos(b.h) * b.v) / 2, Math.round((low ? 5 : 8) + hard * (low ? 9 : 20)), hard);
      flash.position.set(x, y + 0.8, z);
      flashAge = 0;
      flashBig = 1.1 + hard * 1.6;
      for (const [id, p, q] of [[h.a, a, b], [h.b, b, a]] as const) {
        const c = cars.find((k) => k.id === id);
        // Rock away from the other car.
        if (c && !o.calm) c.knock = ((q.x - p.x) * cos(p.h) - (q.z - p.z) * sin(p.h) > 0 ? 1 : -1) * (0.05 + hard * 0.11);
        if (id === watched() && !o.calm) shake = max(shake, 0.3 + hard * 0.7);
      }
    }
  }
  const watched = () => o.follow() ?? store.latest()?.order[0] ?? null;

  function moveCars(dt: number) {
    for (const c of cars) {
      const p = store.pose(c.id);
      c.group.visible = !!p;
      if (!p) {
        for (let w = 0; w < 4; w++) c.wheelSet.hide(c.first + w);
        continue;
      }
      const fast = min(1, abs(p.v) / 20);
      c.near = Race.nearestIndex(track, p.x, p.z, c.near, 20);
      if (long && hypot(p.x - pts[c.near].x, p.z - pts[c.near].z) > 60) c.near = nearest(p.x, p.z)[0]; // put back somewhere else
      const on = roadUnder(p.x, p.z, c.near), along = sin(p.h) * tan[c.near].x + cos(p.h) * tan[c.near].z, across = cos(p.h) * tan[c.near].x - sin(p.h) * tan[c.near].z;
      c.y = on.y;
      c.group.position.set(p.x, on.y, p.z);
      c.group.rotation.set(-Math.atan(on.pitch * along), p.h, Math.atan(on.pitch * across), "YXZ");
      c.roll += (p.v / 0.345) * dt;
      // The front wheels follow the turn, and brake lights come on when the car slows down.
      if (dt > 0 && !Number.isNaN(c.lastH)) {
        const turning = angleDiff(p.h, c.lastH) / dt, slowing = (p.v - c.lastV) / dt;
        c.steer += (max(-0.42, min(0.42, turning * 0.24)) - c.steer) * min(1, dt * 10);
        c.braking += ((slowing < -5 ? 1 : 0) - c.braking) * min(1, dt * 12);
      }
      c.lastH = p.h;
      c.lastV = p.v;
      c.tail.emissiveIntensity = (P.night ? 0.8 : 0.35) + c.braking * 1.7;
      // The tail swings out while drifting. The road position is the server's; this is only how the car sits on it.
      const swing = p.charge ? Math.sign(p.charge) * min(0.5, 0.2 + abs(p.charge) * 0.24) : 0;
      c.slide += (swing - c.slide) * min(1, dt * 9);
      c.knock *= Math.exp(-dt * 9);
      c.body.rotation.set(-c.braking * 0.02 * fast, c.slide, -c.steer * 0.09 * fast + c.knock);
      c.body.position.y = o.calm ? 0 : sin(time * 31 + c.first) * 0.006 * fast;
      c.group.updateMatrixWorld(true);
      c.wheels.forEach((w, i) => c.wheelSet.set(c.first + i, c.body.matrixWorld, w, i < 2 ? c.steer - c.slide * 0.8 : 0, c.roll / w[2]));
      if (c.ghost) {
        // Faint, and fainter still when it is right on top of you.
        const you = store.pose(watched() ?? "");
        ghostly.opacity = 0.42 * max(0, min(1, ((you ? hypot(p.x - you.x, p.z - you.z) : 9) - 0.8) / 4));
        c.group.visible = ghostly.opacity > 0.02;
        if (!c.group.visible) for (let w = 0; w < 4; w++) c.wheelSet.hide(c.first + w);
        continue;
      }
      // Along the barrier: sparks from the side that touches.
      if (abs(p.v) > 5) {
        const at = c.near, t = tan[at], off = (p.x - pts[at].x) * -t.z + (p.z - pts[at].z) * t.x;
        if (abs(off) > track.wall[at] - 0.3 && Math.random() < dt * 40) strike(p.x - t.z * Math.sign(off) * 0.9, c.y + 0.5, p.z + t.x * Math.sign(off) * 0.9, sin(p.h) * p.v, cos(p.h) * p.v, 2, 0.25);
      }
      c.flames.visible = p.boost > 0;
      if (p.boost > 0) c.flames.scale.set(1, 1, 0.8 + Math.random() * 0.7);
      // Sparks at the back wheels: white while charging, gold once it's worth letting go.
      const charge = abs(p.charge);
      c.spark.visible = charge > 0.12;
      if (c.spark.visible) {
        c.spark.material = charge >= Race.PHYS.chargeMin ? sparkGold : sparkWhite;
        c.spark.position.set(Math.random() < 0.5 ? -0.8 : 0.8, 0.14 + Math.random() * 0.1, -1.5 - Math.random() * 0.3);
        c.spark.scale.setScalar(0.5 + Math.random() * 0.5 + charge * 0.4);
      }
      // Rubber on the road: each mark reaches from the last spot to this one, so the line has no gaps.
      if (marks) {
        const at = drifting(c, p.x, p.z, p.h, charge);
        if (at && c.mark && hypot(at[0][0] - c.mark[0][0], at[0][1] - c.mark[0][1]) < 4) {
          if (hypot(at[0][0] - c.mark[0][0], at[0][1] - c.mark[0][1]) > 0.6) {
            at.forEach(([x, z], i) => {
              const [a, b] = c.mark![i], d = hypot(x - a, z - b);
              markM.compose(markAt.set((x + a) / 2, c.y + 0.03, (z + b) / 2), markQ.setFromAxisAngle(UP, Math.atan2(x - a, z - b)), markSize.set(1, 1, d + 0.04));
              marks.setMatrixAt(nextMark++ % MARKS, markM);
            });
            marks.instanceMatrix.needsUpdate = true;
            c.mark = at;
          }
        } else c.mark = at;
      }
      // What the tyres throw up.
      c.due -= dt;
      const drift = charge > 0.08, loose = p.v > 14 && (P.wet || place === "dunes" || track.surface[c.near] === "dirt" || track.surface[c.near] === "sand");
      if ((drift || loose) && c.due <= 0) {
        c.due = drift ? 0.035 : 0.07;
        const s = sin(p.h), k = cos(p.h);
        for (const side of drift ? [0.8, -0.8] : [Math.random() < 0.5 ? 0.8 : -0.8]) {
          const q = smoke[nextPuff++ % PUFFS], back = 1.5 + Math.random() * 0.8, off = side + (Math.random() - 0.5) * 0.5;
          Object.assign(q, { x: p.x + k * off - s * back, y: c.y + 0.2 + Math.random() * 0.2, z: p.z - s * off - k * back, vx: s * p.v * 0.2, vz: k * p.v * 0.2, age: 0, life: drift ? 0.9 : 0.6, big: drift ? 1 : 0.45, dark: drift ? 0.32 : 0.16, turn: Math.random() * 6 });
        }
      }
    }
    wheels.done();
    ghostWheels?.done();
    smoke.forEach((q, i) => {
      q.age += dt;
      const k = q.age / q.life;
      if (k >= 1) return puffLook.setX(i, 0);
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      puffAt.setXYZW(i, q.x, q.y + k * 0.8 * q.big, q.z, (0.3 + k * 1.2) * q.big);
      puffLook.setXY(i, (1 - k) * (1 - k) * q.dark, q.turn + k * 0.6);
    });
    puffAt.needsUpdate = puffLook.needsUpdate = true;
  }

  // The real cars come as files. The plain ones above stand in if they can't be fetched.
  const garage = (async () => {
    const kit = await loadKit(high), still = () => !over;
    await Promise.all(o.racers.map((r, i) => sculpt(cars[i], { ...looks(r, i), fine: high || (!low && r.id === o.follow()), ghost: r.ghost ? ghostly : undefined }, kit, still)));
    if (over) return;
    wheels.fit(kit, o.racers.map((r) => r.model));
    const g = o.racers.find((r) => r.ghost);
    if (g) ghostWheels?.fit(kit, [g.model]);
    for (const c of cars) light(c.flames, c);
    canvas.dataset.cars = "sculpted";
  })().catch(() => { canvas.dataset.cars = "plain"; });

  /**
   * The first time a thing is drawn, the browser has to prepare it, and doing
   * that for the whole scene at once freezes the page for a second or more.
   * So draw things one after another, very small and out of sight, and let the
   * countdown tick in between.
   */
  async function prepare() {
    // The cars themselves, as long as there is time before the start.
    canvas.style.visibility = "hidden";
    await Promise.race([garage, new Promise<void>((done) => setTimeout(done, max(300, min(6000, o.toGo() - 1700))))]);
    if (over) return;
    const breath = () => new Promise<void>((done) => setTimeout(done, 0)), until = performance.now() + max(300, min(1500, o.toGo() - 900)); // the view must be there well before GO
    canvas.style.visibility = "hidden";
    for (const c of cars) c.group.visible = true;
    moveCamera(0);
    gl.compile(scene, cam);
    await breath();
    const things = scene.children.filter((x) => !(x as THREE.Light).isLight && x !== sun.target), shown = things.map((x) => x.visible);
    for (const x of things) x.visible = false;
    const to = comp ? comp.readBuffer : null;
    gl.setRenderTarget(to);
    if (to) to.viewport.set(0, 0, 8, 8);
    else gl.setViewport(0, 0, 8, 8);
    let since = performance.now();
    for (let i = 0; i < things.length && performance.now() < until && !over; i++) {
      things[i].visible = true;
      gl.render(scene, cam);
      things[i].visible = false;
      if (performance.now() - since < 9) continue;
      await breath();
      since = performance.now();
      gl.setRenderTarget(to);
    }
    if (over) return;
    things.forEach((x, i) => (x.visible = shown[i]));
    gl.setRenderTarget(null);
    size();
    canvas.style.visibility = "";
  }

  function moveCamera(dt: number) {
    const id = watched(), p = id ? store.pose(id) : null, car = cars.find((c) => c.id === id);
    if (p && car) {
      const fx = sin(p.h), fz = cos(p.h), fast = min(1, abs(p.v) / Race.PHYS.maxSpeed), back = 6.9 + fast * 1.7;
      // Behind on a hill means lower or higher: follow the road under the camera and under what it looks at.
      const g = car.y, tip = long ? track.climb[car.near] * (fx * tan[car.near].x + fz * tan[car.near].z) : 0, gBack = g - tip * back * 0.75, gFore = long ? Y[(car.near + (fx * tan[car.near].x + fz * tan[car.near].z > 0 ? 3 : N - 3)) % N] : 0;
      wantEye.set(p.x - fx * back, gBack + 2.7 + fast * 0.35, p.z - fz * back);
      wantAim.set(p.x + fx * 6, gFore + 1.1, p.z + fz * 6);
      if (!o.calm) {
        // Look a little way into the next bend, dip when braking.
        spotAt = Race.nearestIndex(track, p.x, p.z, spotAt, 30);
        const ahead = tan[(spotAt + 11) % N], into = max(-0.7, min(0.7, angleDiff(Math.atan2(ahead.x, ahead.z), p.h))) * fast * 0.26;
        wantAim.set(p.x + sin(p.h + into) * 6, gFore + 1.1 - car.braking * 0.28 * fast, p.z + cos(p.h + into) * 6);
        wantEye.y -= car.braking * 0.3 * fast;
        // Finished: go slowly round to the front of the car.
        if (o.over()) {
          round += dt;
          const e = min(1, round / 5), a = p.h + PI + e * e * (3 - 2 * e) * 2.5;
          wantEye.set(p.x + sin(a) * 7, g + 2.1, p.z + cos(a) * 7);
          wantAim.set(p.x, g + 0.7, p.z);
        }
      }
      eye.lerp(wantEye, started ? 1 - Math.exp(-dt * 6) : 1);
      aim.lerp(wantAim, started ? 1 - Math.exp(-dt * 10) : 1);
      started = true;
      cam.position.copy(eye);
      cam.lookAt(aim);
      if (!o.calm) {
        // Lean into a drift, and shake for a moment after a knock.
        lean += (Math.sign(p.charge) * min(0.05, abs(p.charge) * 0.06) - lean) * min(1, dt * 5);
        cam.rotateZ(lean);
        if (shake > 0.01) {
          cam.position.y += sin(time * 97) * shake * 0.1;
          cam.rotateZ(sin(time * 83) * shake * 0.014);
          shake *= Math.exp(-dt * 24);
        }
        const tow = p.tow > 0.25 ? min(1, (p.tow - 0.25) / 0.75) : 0;
        wispMat.opacity += (tow * 0.5 - wispMat.opacity) * min(1, dt * 6);
        wisps.visible = wispMat.opacity > 0.01;
        if (wisps.visible) {
          wisps.position.copy(car.group.position);
          wisps.rotation.copy(car.group.rotation);
          wisp.forEach((w, i) => {
            w.at = (w.at + dt * w.speed) % 1;
            wisps.setMatrixAt(i, markM.makeScale(1, 1, w.long).setPosition(w.x, w.y, 5.5 - w.at * 11));
          });
          wisps.instanceMatrix.needsUpdate = true;
        }
      }
      // A boost pushes the view wider for a moment.
      const fov = (narrow ? 66 : 57) + (p.boost > 0 && !o.calm ? 10 : 0);
      if (abs(cam.fov - fov) > 0.1) {
        cam.fov += (fov - cam.fov) * min(1, dt * 5);
        cam.updateProjectionMatrix();
      }
      sun.target.position.set(p.x + fx * 14, g, p.z + fz * 14);
    } else if (!started) {
      // Nobody on the track yet: look at the start.
      const a = beside(track.start - 12, 0);
      cam.position.set(a.x, a.y + 5, a.z);
      cam.lookAt(S0.x, S0.y + 2, S0.z);
      sun.target.position.set(S0.x, S0.y, S0.z);
    }
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 120);
  }

  function draw() {
    gl.info.reset();
    // The mirror lies at street level, so it means nothing down in an underpass.
    const level0 = !long || cam.position.y > 2.2;
    if (mirror?.on) shared.uMirOn.value = level0 ? 1 : 0;
    if (mirror?.on && level0) {
      const m = mirror.cam;
      m.copy(cam, false);
      m.position.set(cam.position.x, -cam.position.y, cam.position.z);
      m.up.set(0, -1, 0);
      m.lookAt(aim.x, -aim.y, aim.z);
      m.updateMatrixWorld();
      m.projectionMatrix.copy(cam.projectionMatrix);
      mirror.at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
      for (const g of flats) g.visible = false;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(mirror.to);
      gl.clear();
      gl.render(scene, m);
      gl.setRenderTarget(null);
      gl.shadowMap.autoUpdate = true;
      for (const g of flats) g.visible = true;
    }
    if (comp) comp.render();
    else gl.render(scene, cam);
  }

  /**
   * Things to give up on a phone that can't keep up, the least missed first.
   * A picture a little less sharp costs less than anything else that shows.
   */
  const soften = (to: number) => () => {
    if (sharp <= to + 0.01) return false;
    sharp = max(to, sharp * 0.84);
    gl.setPixelRatio(sharp);
    size();
    return true;
  };
  const steps: Array<() => boolean> = [
    () => {
      if (!mirror?.on) return false;
      mirror.on = false;
      shared.uMirOn.value = 0;
      return true;
    },
    soften(1.1),
    () => {
      if (!tufts.visible || !tufts.children.length) return false;
      tufts.visible = false;
      return true;
    },
    soften(low ? 0.7 : 0.85),
    soften(o.software ? 0.4 : 0.65),
  ];
  /** Give the phone less to do. False when there is nothing left to give up. */
  function lighten(): boolean {
    return steps.some((give) => give());
  }

  /**
   * Before the lights go green: draw a few pictures at full size, wait until
   * the graphics chip has really finished each one, and give things up until
   * one fits in `budget` ms. So a race starts at the best quality this device
   * can hold, instead of finding out while you drive.
   */
  let cost = 0;
  async function tune(budget: number) {
    const g = gl.getContext(), dot = new Uint8Array(4);
    const one = () => {
      const t = performance.now();
      draw();
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, dot);
      return performance.now() - t;
    };
    for (let tries = 0; tries < 6 && !over && o.toGo() > 700; tries++) {
      one();
      cost = min(one(), one());
      if (cost <= budget || !lighten()) return;
      await new Promise<void>((done) => setTimeout(done, 0));
    }
  }

  return {
    canvas,
    level,
    scene,
    /** A new size empties the canvas, so it is filled again at once: no blank picture in between. */
    lighten() {
      if (!lighten()) return false;
      draw();
      return true;
    },
    tune,
    prepare,
    /** Draw one picture, `dt` seconds after the last. */
    frame(dt: number) {
      time += dt;
      if (pictures++ % 12 === 0)
        for (const d of detail) {
          const away = hypot(d.x - cam.position.x, d.z - cam.position.z), near = away < d.reach;
          d.near.visible = near && away < d.gone;
          if (d.far) d.far.visible = !near && away < d.gone;
        }
      if (!o.calm) shared.uT.value = time;
      for (const f of every) f(time, dt);
      moveCars(dt);
      bump();
      moveBits(dt);
      moveCamera(dt);
      draw();
    },
    info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, sharp, cost }),
    dispose() {
      over = true;
      watch.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      scene.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
        (x as Partial<THREE.InstancedMesh>).isInstancedMesh && (x as THREE.InstancedMesh).dispose();
      });
      puffMat.uniforms.map.value.dispose();
      shared.uNoise.value.dispose();
      skyMap.dispose();
      env?.dispose();
      mirror?.to.dispose();
      comp?.dispose();
      gl.dispose();
      gl.forceContextLoss();
      canvas.remove();
    },
  };
}
export type World = ReturnType<typeof createWorld>;
