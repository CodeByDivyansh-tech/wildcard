import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DECK_H, RAMP, THEMES, type Cell, type Power, type RunEvent, type RunState } from "@toli/shared/games/runner";
import type { Level } from "../../race/scene/quality";
import { glow, leaves, puff, ribbedSteel, seeded, setSharpness, sign, speckle, surface } from "../../race/scene/surfaces";
import { makeHero } from "./hero";

export interface RunnerWorldOptions {
  host: HTMLElement;
  level: Level;
  /** No graphics chip: draw far fewer dots. */
  software: boolean;
  /** Less movement on screen, please. */
  calm: () => boolean;
  /** Blur at the edges of the picture at speed (High only). Can be switched off in the settings. */
  blur: () => boolean;
  onLost: () => void;
}

const { sin, cos, abs, min, max, floor, PI } = Math;
const V3 = THREE.Vector3;
export const LANE_W = 2.6;
/** Where a lane is, seen from behind: lane 0 on the left. */
const laneX = (lane: number) => (1 - lane) * LANE_W;
/** Half the roof, from the middle to the wall at its edge. */
const EDGE = 7.4;
const STREET = -24;
const AHEAD = 150;
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
const painted = (g: THREE.BufferGeometry, color: string) => {
  const plain = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = plain.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  plain.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return plain;
};
/** Always the same "random" number for the same place. */
const hash = (n: number) => {
  const x = sin(n * 127.1 + 11.7) * 43758.5453;
  return x - floor(x);
};
const PLAIN = "#ffffff";

/**
 * The town changes at every clock tower: the old town, the waterside, the new
 * quarter, the market, and round again. Only what stands beside the run changes.
 */
const QUARTER = 500;
const quarterAt = (z: number) => (((floor(z / QUARTER) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
const OLD = 0, WATER = 1, NEW = 2, MARKET = 3;
/** In the waterside the river runs on this side of the run. */
const riverSide = (z: number) => (floor(z / QUARTER) % 8 < 4 ? 1 : -1);

/** The light over a three-minute run: early morning to night. */
interface Hour {
  at: number; // seconds
  sun: [number, number]; // height, direction, degrees
  sunColor: string;
  sunPower: number;
  sky: [string, string, string]; // top, middle, horizon
  ground: string;
  fill: number;
  haze: string;
  /** The haze round the sun, and the sun on glass and water. */
  glow: string;
  night: number;
  exposure: number;
}
const HOURS: Hour[] = [
  { at: 0, sun: [20, 58], sunColor: "#ffdcae", sunPower: 3.7, sky: ["#3f78b4", "#93bbd6", "#f1dcc0"], ground: "#8d7c6c", fill: 1.75, haze: "#d9d3c6", glow: "#ffe3ba", night: 0, exposure: 0.82 },
  { at: 45, sun: [52, 40], sunColor: "#fff3df", sunPower: 4.0, sky: ["#2f6fb6", "#83b4da", "#d5e0e0"], ground: "#8c8478", fill: 1.85, haze: "#c8d5da", glow: "#f1f0e4", night: 0, exposure: 0.74 },
  { at: 95, sun: [15, -52], sunColor: "#ffbf7a", sunPower: 4.3, sky: ["#38618f", "#a9a7a6", "#f3b87a"], ground: "#8a6a54", fill: 1.55, haze: "#e0b48c", glow: "#ffd08a", night: 0.12, exposure: 0.86 },
  { at: 132, sun: [5, -64], sunColor: "#ff8f5c", sunPower: 1.7, sky: ["#1d2f55", "#5d5a7a", "#d98464"], ground: "#4a4048", fill: 1.5, haze: "#8c6a70", glow: "#f08f66", night: 0.75, exposure: 1.2 },
  { at: 165, sun: [38, 30], sunColor: "#a9c1ea", sunPower: 0.85, sky: ["#080f22", "#16243f", "#33415c"], ground: "#1d2230", fill: 1.35, haze: "#26314a", glow: "#3b4c70", night: 1, exposure: 1.42 },
];

/** Many copies of one thing. Fill it, then `done`; what isn't filled isn't drawn. */
class Stock {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new V3();
  private s = new V3();
  private c = new THREE.Color();
  constructor(scene: THREE.Object3D, g: THREE.BufferGeometry, mat: THREE.Material, private size: number, o: { cast?: boolean; receive?: boolean; order?: number } = {}) {
    this.mesh = new THREE.InstancedMesh(g, mat, size);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = !!o.cast;
    this.mesh.receiveShadow = o.receive ?? true;
    this.mesh.renderOrder = o.order ?? 0;
    this.mesh.setColorAt(0, this.c.set(PLAIN));
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  put(x: number, y: number, z: number, turn = 0, sx = 1, sy = sx, sz = sx, color: string | THREE.Color = PLAIN, tilt = 0) {
    if (this.n >= this.size) return;
    this.mesh.setMatrixAt(this.n, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(tilt, turn, 0, "YXZ")), this.s.set(sx, sy, sz)));
    this.mesh.setColorAt(this.n++, this.c.set(color as string));
  }
  done() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.n = 0;
  }
}

/**
 * The rooftops in 3D. It only draws: where everything is, and what happens,
 * comes from the rules. Buildings, props and obstacles are laid out again
 * every few metres; in between nothing but the runner, coins, light and
 * camera changes, so a phone has little to do for each picture.
 */
export function createRunnerWorld(o: RunnerWorldOptions) {
  const { level } = o, high = level === "high", low = level === "low";
  setSharpness(high ? 8 : low ? 1 : 2);
  const TONE = THREE.ShaderChunk as unknown as Record<string, string>;
  if (!TONE.plainTone) TONE.plainTone = TONE.tonemapping_pars_fragment;
  TONE.tonemapping_pars_fragment = TONE.plainTone.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    `vec3 CustomToneMapping( vec3 color ) {
      color = AgXToneMapping( color * 1.42 );
      float l = dot( color, vec3( .2126, .7152, .0722 ) );
      color = max( vec3( 0. ), ( mix( vec3( l ), color, 1.1 ) - .18 ) * 1.07 + .18 );
      return clamp( color * mix( vec3( .97, .99, 1.04 ), vec3( 1.02, 1., .95 ), smoothstep( .1, .7, l ) ), 0., 1. );
    }`,
  );
  const gl = new THREE.WebGLRenderer({ antialias: !o.software, powerPreference: "high-performance" });
  let sharp = min(window.devicePixelRatio || 1, o.software ? 0.6 : low ? 1 : high ? 2 : 1.5);
  gl.setPixelRatio(sharp);
  gl.toneMapping = THREE.CustomToneMapping;
  gl.shadowMap.enabled = !low;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.info.autoReset = false;
  gl.debug.checkShaderErrors = false;
  const canvas = gl.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%";
  o.host.replaceChildren(canvas);

  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.2, 900);
  const fog = new THREE.FogExp2("#d9d3c6", 0.0062);
  scene.fog = fog;
  const sun = new THREE.DirectionalLight("#ffffff", 3), hemi = new THREE.HemisphereLight("#ffffff", "#8d7c6c", 1.2);
  scene.add(sun, sun.target, hemi);
  if (!low) {
    const s = sun.shadow;
    sun.castShadow = true;
    s.mapSize.setScalar(high ? 2048 : 1024);
    Object.assign(s.camera, { left: -17, right: 17, top: 24, bottom: -14, near: 1, far: 120 });
    s.bias = -0.0014;
    s.normalBias = 0.05;
    s.radius = 3;
  }
  const shared = { uNoise: { value: speckle() }, uNight: { value: 0 }, uT: { value: 0 }, uClock: { value: 0 }, uSkyC: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunD: { value: new V3() }, uMir: { value: null as THREE.Texture | null }, uMirM: { value: new THREE.Matrix4() }, uMirOn: { value: 0 } };

  /** Matt on phones, a full physical material on High. */
  function std(p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    if (high) return new THREE.MeshStandardMaterial(p);
    const { roughness: _r, metalness: _m, envMapIntensity: _e, ...rest } = p;
    return new THREE.MeshLambertMaterial(rest) as unknown as THREE.MeshStandardMaterial;
  }
  /** A material that knows where in the world it is, so big surfaces need no texture coordinates and never repeat in step. */
  function placed(name: string, m: THREE.MeshStandardMaterial, code: { color?: string; light?: string; move?: string; bump?: THREE.Texture; bumpScale?: number; /** Has a picture of its own, laid on the usual way. */ keep?: boolean; /** Bends with a skeleton. */ skin?: boolean; /** How much of the street's haze lies here, 0 to 1. */ clear?: string }) {
    m.customProgramCacheKey = () => `run-${name}-${level}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uBump: { value: code.bump ?? null } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec3 vN; varying vec3 vO; flat varying float vOwn; flat varying float vTop; flat varying float vZone; flat varying vec3 vSize; uniform float uT;").replace(
        code.skin ? "#include <skinning_vertex>" : "#include <begin_vertex>",
        `${code.skin ? "#include <skinning_vertex>" : "#include <begin_vertex>"}
        ${code.move ?? ""}
        { mat4 at = modelMatrix;
        #ifdef USE_INSTANCING
        at = at * instanceMatrix;
        #endif
        vW = (at * vec4(transformed, 1.)).xyz; vTop = at[3].y; vZone = mod(floor(at[3].z / 500.), 4.); vSize = vec3(length(at[0].xyz), length(at[1].xyz), length(at[2].xyz)); vN = normalize(mat3(at) * ${code.skin ? "objectNormal" : "normal"}); vO = position; vOwn = floor(at[3].x * 1.7 + at[3].z * 2.3) * .137 + 60.; }`,
      );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec3 vN; varying vec3 vO; flat varying float vOwn; flat varying float vTop; flat varying float vZone; flat varying vec3 vSize; uniform sampler2D uNoise; uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirOn; uniform sampler2D uBump; uniform float uNight; uniform float uT; uniform float uClock; uniform vec3 uSkyC; uniform vec3 uGlow; uniform vec3 uSunD;\nfloat rnd(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }")
        .replace("#include <map_fragment>", `${code.keep ? "#include <map_fragment>\n" : ""}vec2 face = abs(vN.y) > .5 ? vW.xz : abs(vN.x) > .5 ? vW.zy : vW.xy;\n${code.color ?? ""}`)
        .replace("#include <normal_fragment_maps>", code.bump && !low ? `if (vN.y > .5) { vec3 nb = texture2D(uBump, face * ${(code.bumpScale ?? 0.4).toFixed(3)}).xyz * 2. - 1.; normal = normalize(normal + mat3(viewMatrix) * vec3(nb.x, 0., -nb.y) * .55); }` : code.skin ? "#include <normal_fragment_maps>" : "")
        .replace("#include <emissivemap_fragment>", code.light ?? "#include <emissivemap_fragment>")
        .replace("#include <fog_fragment>", `#ifdef USE_FOG
          float thick = 1. - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          thick = max(thick, smoothstep(-3., -22., vW.y) * .78 * (1. - exp(-vFogDepth * .05))${code.clear ? ` * ${code.clear}` : ""});
          float toSun = pow(max(0., dot(normalize(vW - cameraPosition), uSunD)), 5.);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uGlow, toSun * .7), thick);
          #endif`);
    };
    return m;
  }

  /* ---- roofs ---- */
  const terrace = surface("concrete", ["#a8694e", "#bf8463", "#d8ab8c"], 256), slab = surface("concrete", ["#8f8b84", "#aaa59b", "#cbc6ba"], 256), lawn = surface("grass", ["#46642c", "#6c8a3c", "#a2ac58"], 256), tin = ribbedSteel();
  const EDGE_DARK = `float rim = ${EDGE.toFixed(1)} - abs(vW.x), along = (vO.z + .5) * vSize.z, ends = min(along, vSize.z - along);
      diffuseColor.rgb *= .74 + .5 * (spots.r * .55 + spots.g * .45);
      // Dust and moss gather where rain leaves them: along the walls.
      float moss = smoothstep(1.5, .1, rim + spots.b * 1.3 - .5) * smoothstep(.35, .6, fine.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .29, .13), moss * .6);
      diffuseColor.rgb *= .5 + .5 * smoothstep(0., 1.1, rim); diffuseColor.rgb *= .7 + .3 * smoothstep(0., .8, ends);`;
  /** Two faint worn lines show where the lanes are, whatever the roof is made of. */
  const LANES = (c: string) => `float ln = min(abs(vW.x - 1.3), abs(vW.x + 1.3)); diffuseColor.rgb = mix(diffuseColor.rgb, ${c}, (1. - smoothstep(.035, .075, ln)) * .34 * (.5 + .7 * fine.r));`;
  /** A chalk pattern painted where a jump over the street comes down. */
  const RANGOLI = `vec2 rg = vec2(vW.x, along - 6.5); float rr = length(rg) / 2.5, ra = atan(rg.y, rg.x);
      if (rr < 1.05) {
        float petal = abs(sin(ra * 6.)), wear = smoothstep(.25, .55, fine.b + .12), px = fwidth(rr) + .012;
        float a1 = 1. - smoothstep(.022, .022 + px, abs(rr - 1.)), a2 = 1. - smoothstep(.03, .03 + px, abs(rr - (.62 + .3 * petal))), a3 = 1. - smoothstep(.03, .03 + px, abs(rr - (.28 + .2 * abs(cos(ra * 6.))))), a4 = 1. - smoothstep(.1, .1 + px, rr);
        vec3 ink = mix(vec3(.93, .90, .82), mix(vec3(.80, .22, .30), vec3(.10, .50, .55), step(.5, fract(ra * .9549 + .25))), max(a2, 0.) * .75);
        float fillIn = smoothstep(.62 + .3 * petal, .60 + .3 * petal, rr) * smoothstep(.48, .5, rr);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .52, .16), fillIn * .34 * wear);
        diffuseColor.rgb = mix(diffuseColor.rgb, ink, clamp(a1 + a2 + a3 + a4, 0., 1.) * .72 * wear);
      }`;
  /** Rain left in the hollows, holding a piece of sky. */
  const PUDDLES = low ? undefined : `if (vN.y > .5) {
      vec3 eye = normalize(cameraPosition - vW); float facing = 1. - max(0., eye.y), shine = .06 + .94 * facing * facing * facing;
      totalEmissiveRadiance += wet * shine * (uSkyC * .85 + uGlow * uGlow * pow(max(0., dot(reflect(-eye, vec3(0., 1., 0.)), uSunD)), 24.) * 1.3);
      ${high ? "if (uMirOn > .5 && wet > .02) { vec4 mp = uMirM * vec4(vW.x, 0., vW.z, 1.); vec2 mu = mp.xy / mp.w + (texture2D(uNoise, vW.xz * .22 + uT * .01).rg - .5) * .012; vec3 seenIn = texture2D(uMir, mu).rgb; totalEmissiveRadiance = mix(totalEmissiveRadiance, seenIn * (.35 + .6 * facing), wet * .8); }" : ""}
      diffuseColor.rgb *= 1. - .45 * wet; }`;
  const top = (name: string, t: { map: THREE.Texture; normalMap: THREE.Texture }, scale: number, extra: string, line: string, damp = 0.72) =>
    placed(name, std({ map: t.map, roughness: 0.9 }), {
      bump: t.normalMap,
      bumpScale: scale,
      color: `diffuseColor.rgb *= texture2D(map, face * ${scale}).rgb; float wet = 0.;\nif (vN.y > .5) {\nvec3 spots = texture2D(uNoise, vW.xz * .011).rgb, fine = texture2D(uNoise, vW.xz * .09).rgb;\n${extra}\n${EDGE_DARK}\n${LANES(line)}\n${low ? "" : RANGOLI}\nwet = smoothstep(${damp.toFixed(2)}, ${(damp + 0.05).toFixed(2)}, spots.r * .8 + fine.r * .2) * (1. - moss); } else diffuseColor.rgb *= .8;`,
      light: PUDDLES,
    });
  const roofMat = {
    tiles: top("tiles", terrace, 0.23, `vec2 tg = vec2(face.x, face.y) / 1.3, cell = floor(tg), tq = abs(fract(tg) - .5); float pick = rnd(cell);
      diffuseColor.rgb *= mix(vec3(.80, .74, .72), vec3(1.16, 1.06, .98), pick); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.82, .9, .98), step(.86, pick) * .7);
      float gap = max(tq.x, tq.y), gw = fwidth(tg.y) + .008; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .045, .035), smoothstep(.5 - gw - .014, .5 - .010, gap) * .75);`, "vec3(.95, .82, .68)", 2),
    tin: top("tin", { map: tin.map, normalMap: tin.normalMap }, 0.18, `vec3 rs = fine.brg; diffuseColor.rgb *= vec3(.62, .70, .74);
      float sheet = floor(vW.z / 6. + .5), seam = smoothstep(.03, .0, abs(fract(vW.z / 6.) - .5)); diffuseColor.rgb *= .86 + .26 * rnd(vec2(sheet, floor(vW.x / 3.7)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .20, .09), smoothstep(.56, .74, rs.r * .6 + rs.g * .4 + seam * .12) * .8); diffuseColor.rgb *= 1. - .45 * seam;`, "vec3(.86, .9, .92)", 0.6),
    garden: top("garden", lawn, 0.2, "float path = 1. - smoothstep(4.1, 4.25, abs(vW.x)); vec2 b = vec2(vW.x, vW.z * 3.2); float plank = rnd(floor(b.yy)); vec3 wood = mix(vec3(.34, .22, .13), vec3(.52, .36, .22), plank) * (.8 + .3 * rnd(vec2(floor(b.y), 3.))); wood *= .72 + .28 * smoothstep(.0, .09, abs(fract(b.y) - .5) * -1. + .5); diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .4 * fine.r), wood, path); diffuseColor.rgb *= 1. - .5 * smoothstep(.22, .0, abs(abs(vW.x) - 4.3));", "vec3(.82, .72, .56)", 2),
    works: top("works", slab, 0.15, "vec2 pg = vW.xz / vec2(3.9, 4.4); vec2 pq = abs(fract(pg) - .5); diffuseColor.rgb *= .82 + .16 * rnd(floor(pg)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .19, .18), smoothstep(.485, .5, max(pq.x, pq.y)) * .7); float crack = abs(fine.b - .5); diffuseColor.rgb *= 1. - .4 * smoothstep(.012, .0, crack);", "vec3(.92, .88, .78)", 0.57),
  };
  /**
   * The town's walls. Three kinds of building, picked by where it stands: old
   * ones with shutters, blocks with balconies, and newer ones with long
   * windows. Everything is drawn by its own size on screen, so far windows
   * melt together instead of flickering.
   */
  const wallMat = placed("wall", std({ roughness: 0.9 }), {
    color: `
      float side = 1. - step(.5, abs(vN.y)), lit = 0., glassy = 0.;
      vec3 grime = texture2D(uNoise, face * vec2(.03, .012)).rgb;
      diffuseColor.rgb *= .74 + .4 * (grime.r * .5 + grime.g * .5);
      float own = fract(vOwn), own2 = fract(vOwn * 7.31), own3 = fract(vOwn * 3.77), fromTop = vTop - vW.y;
      // Which kinds of building stand here: shutters in the old town, glass in the new quarter, balconies by the water.
      own2 = vZone < .5 ? own2 * .8 : vZone < 1.5 ? .18 + own2 * .55 : vZone < 2.5 ? .6 + own2 * .4 : own2 * .74;
      if (side > .5) {
        vec2 g = vec2(face.x / (2.7 + own * 1.4), (vW.y + 40.) / 3.3), id = floor(g), q = fract(g), aa = clamp(fwidth(g) * .8, .004, .5);
        float seen = 1. - smoothstep(.22, .5, max(aa.x, aa.y));
        #define IN(a, b, x, w) (smoothstep((a) - (w), (a) + (w), x) * (1. - smoothstep((b) - (w), (b) + (w), x)))
        if (seen < .02) { diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.12, .14, .16), uSkyC, .25 * (1. - uNight * .7)), .3); lit = .16; } else {
        float olden = step(own2, .4), balcony = step(.4, own2) * step(own2, .74), modern = step(.74, own2);
        float hw = olden * .17 + balcony * .25 + modern * .455, y0 = olden * .24 + balcony * .07 + modern * .34, y1 = olden * .8 + balcony * .76 + modern * .8;
        float body = smoothstep(.75, .95, fromTop);
        float pane = IN(.5 - hw, .5 + hw, q.x, aa.x) * IN(y0, y1, q.y, aa.y) * body;
        float frame = IN(.455 - hw, .545 + hw, q.x, aa.x) * IN(y0 - .045, y1 + .045, q.y, aa.y) * body - pane;
        // What rain has washed down from every sill.
        float streak = IN(.5 - hw, .5 + hw, q.x, .05) * smoothstep(y0 - .3, y0 - .03, q.y) * step(q.y, y0) * grime.b;
        diffuseColor.rgb *= 1. - .3 * streak * seen;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.88, .85, .78), diffuseColor.rgb * .6, modern), frame * .85);
        // Shutters, folded back beside the old windows.
        float wing = (IN(.5 - hw - .17, .5 - hw - .025, q.x, aa.x) + IN(.5 + hw + .025, .5 + hw + .17, q.x, aa.x)) * IN(y0, y1, q.y, aa.y) * olden * body;
        vec3 paintC = own3 < .35 ? vec3(.13, .33, .33) : own3 < .7 ? vec3(.30, .38, .24) : vec3(.36, .22, .16);
        diffuseColor.rgb = mix(diffuseColor.rgb, paintC * (.75 + .4 * mix(.5, step(.45, fract(q.y * 17.)), seen)), wing);
        // Behind the glass: a dark room, a curtain, and on the glass a piece of sky.
        float who = rnd(id + floor(vOwn)), drawn = step(.45, who) * step(abs(q.x - .5), hw) * step(.5 * hw * fract(who * 9.), abs(q.x - .5));
        vec3 room = mix(vec3(.055, .07, .085), mix(vec3(.62, .55, .45), vec3(.42, .46, .50), fract(who * 5.)), drawn * .75);
        float shadeIn = max(smoothstep(y1 - .13, y1 - .02, q.y), smoothstep(.5 - hw + .07, .5 - hw, q.x) * .7);
        glassy = pane * (1. - drawn * .6) * (.28 + .5 * q.y);
        room = mix(room, uSkyC, glassy * (1. - uNight * .7) * .8) * (1. - .6 * shadeIn * seen);
        float bar = (modern > .5 ? smoothstep(.025 + aa.x, .0, abs(fract(q.x * 3.) - .5) * .33) : smoothstep(.018 + aa.x, .0, abs(q.x - .5))) + smoothstep(.016 + aa.y, .0, abs(q.y - mix(y0, y1, .66))) * (1. - modern);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(room, vec3(.74, .71, .65), clamp(bar, 0., 1.) * .8 * seen), pane);
        lit = pane * step(.5, fract(who * 13.)) * (1. - .5 * drawn) * (1. - bar * .7);
        // Balconies: a slab, its shadow on the wall below, and thin bars.
        float slab = IN(.07, .93, q.x, aa.x) * step(q.y, .075) * balcony * body, below = IN(.07, .93, q.x, .03) * smoothstep(.72, 1., q.y) * balcony * body;
        diffuseColor.rgb *= 1. - .5 * below;
        float rail = IN(.07, .93, q.x, aa.x) * IN(.075, .37, q.y, aa.y) * balcony * body, rod = mix(.38, step(.62, fract(q.x * 15.)), smoothstep(.5, .2, aa.x * 15.));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .15, .16), max(rail * rod, rail * step(.345, q.y)) * .85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .79, .72), slab);
        lit *= 1. - rail * rod * .7;
        // A floor line, a pipe down the wall, and the ledge at the top with its shadow.
        diffuseColor.rgb *= 1. - .2 * smoothstep(.03 + aa.y, .0, abs(q.y - .985)) * olden;
        float pipe = smoothstep(.02 + aa.x, .012, abs(q.x - .03)) * step(.8, rnd(vec2(id.x, floor(vOwn)))) * body;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .29, .27), pipe * .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .82, .74) * (.85 + .2 * grime.g), 1. - smoothstep(.3, .36, fromTop));
        diffuseColor.rgb *= 1. - .42 * smoothstep(.34, .38, fromTop) * (1. - smoothstep(.4, .95, fromTop));
        }
      } else {
        // A flat roof with a low wall round it.
        vec2 inn = (.5 - abs(vO.xz)) * vSize.xz; float rim = min(inn.x, inn.y);
        vec3 deckC = own3 < .4 ? vec3(.50, .33, .26) : own3 < .75 ? vec3(.47, .45, .42) : vec3(.36, .42, .40);
        diffuseColor.rgb = mix(diffuseColor.rgb, deckC * (.75 + .5 * texture2D(uNoise, vW.xz * .02).g), smoothstep(.28, .34, rim));
        diffuseColor.rgb *= 1. - .5 * smoothstep(.3, .36, rim) * (1. - smoothstep(.36, 1.3, rim));
      }
      diffuseColor.rgb *= mix(.4, 1., smoothstep(${STREET.toFixed(1)}, -2., vW.y));`,
    light: `totalEmissiveRadiance += mix(vec3(1., .36, .05), vec3(1., .62, .26), rnd(floor(vec2(face.x, vW.y) * .3))) * lit * uNight * .5;
      totalEmissiveRadiance += uGlow * uGlow * glassy * pow(max(0., dot(reflect(normalize(vW - cameraPosition), normalize(vN)), uSunD)), 40.) * 1.6 * (1. - uNight);`,
  });
  const plaster = placed("plaster", std({ roughness: 0.92 }), { color: "vec3 gr = texture2D(uNoise, face * .045).rgb; diffuseColor.rgb *= .8 + .32 * (gr.r * .5 + gr.g * .5); diffuseColor.rgb *= mix(.72, 1., smoothstep(0., .5, vO.y + .5));" });

  const roofs = Object.fromEntries(THEMES.map((t) => [t, new Stock(scene, box(1, 1, 1).translate(0, -0.5, 0), roofMat[t], 4, { order: 1 })])) as Record<(typeof THEMES)[number], Stock>;
  const walls = new Stock(scene, box(1, 1, 1).translate(0, -0.5, 0), wallMat, low ? 200 : 300, { order: 2, receive: false });
  const rims = new Stock(scene, box(1, 1, 1).translate(0, 0.5, 0), plaster, 40, { cast: high });
  const caps = new Stock(scene, box(1, 1, 1).translate(0, 0.5, 0), std({ color: "#d9d2c4", roughness: 0.8 }), 40);

  /** Paint that has stood outside: uneven, dirty at the foot, streaked by rain, and with a little sky along its edges. */
  const WORN = `vec3 wr = texture2D(uNoise, vec2((vW.x + vW.z) * .14, vW.y * .06)).rgb; diffuseColor.rgb *= .8 + .34 * wr.r;
      diffuseColor.rgb *= 1. - .3 * smoothstep(.5, .72, wr.g) * (1. - abs(vN.y));
      diffuseColor.rgb *= mix(.5, 1., smoothstep(0., .75, vO.y)); if (vN.y > .6) diffuseColor.rgb *= 1.1;`;
  const EDGE_SKY = "{ float ed = 1. - abs(dot(normalize(cameraPosition - vW), normalize(vN))); totalEmissiveRadiance += uSkyC * ed * ed * ed * .22 * diffuseColor.rgb * 2.; }";
  const many = placed("many", std({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { color: WORN, light: low ? undefined : EDGE_SKY });

  /* ---- the town's skyline: tiled roofs, domes, masts, and a clock tower at every 500 metres ---- */
  const gableG = (() => {
    const g = new THREE.BufferGeometry(), a = 0.56, b = 0.54;
    // Two slopes with an overhang, and the two ends.
    const p = [[-a, 0, b], [a, 0, b], [a, 1, 0], [-a, 0, b], [a, 1, 0], [-a, 1, 0], [a, 0, -b], [-a, 0, -b], [-a, 1, 0], [a, 0, -b], [-a, 1, 0], [a, 1, 0], [0.5, 0, -0.5], [0.5, 0.94, 0], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 0.94, 0], [-0.5, 0, -0.5]];
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
    g.computeVertexNormals();
    return g;
  })();
  const gables = new Stock(scene, gableG, placed("gable", std({ roughness: 0.9, side: THREE.DoubleSide }), {
    color: `if (abs(vN.x) < .5) { float row = (1. - vO.y) * length(vec2(vSize.y, vSize.z * .5)) * 2.6, col = vW.x * 3.2 + floor(row) * .5; vec2 fw = clamp(vec2(fwidth(col), fwidth(row)), 0., 1.); float seenT = 1. - smoothstep(.3, .8, max(fw.x, fw.y));
      diffuseColor.rgb *= mix(.9, .72 + .5 * rnd(vec2(floor(col), floor(row))), seenT) * (1. - .45 * seenT * smoothstep(.72, 1., fract(row))) * (.8 + .4 * texture2D(uNoise, vW.xz * .03).r); } else diffuseColor.rgb = vec3(.74, .68, .58);`,
  }), 46);
  const domeG = join([painted(put(new THREE.CylinderGeometry(1, 1.04, 0.7, 18), 0, 0.35), "#e6dcc6"), ...[0, 1, 2, 3, 4, 5].map((k) => painted(put(box(0.24, 0.46, 0.06), sin(k * 1.047) * 1.01, 0.36, cos(k * 1.047) * 1.01, 0, k * 1.047), "#3a4348")), painted(put(new THREE.CylinderGeometry(1.1, 1.1, 0.1, 18), 0, 0.74), "#f0e8d6"), painted(put(new THREE.SphereGeometry(1.02, 18, 9, 0, PI * 2, 0, PI / 2).scale(1, 1.12, 1), 0, 0.78), "#4f8f86"), painted(put(new THREE.CylinderGeometry(0.14, 0.18, 0.3, 10), 0, 2.02), "#f0e8d6"), painted(put(new THREE.ConeGeometry(0.17, 0.5, 10), 0, 2.4), "#d9a441")]);
  const domes = new Stock(scene, domeG, many, 8);
  const mastG = join([painted(put(new THREE.CylinderGeometry(0.05, 0.12, 9, 5), 0, 4.5), "#7b6f6c"), ...[3, 5, 7].map((y) => painted(put(box(1.5 - y * 0.13, 0.07, 0.07), 0, y), "#8b807c"))]);
  const masts = new Stock(scene, mastG, many, 24);
  const panelG = join([-1.05, 0, 1.05].flatMap((x) => [painted(put(box(0.98, 0.05, 1.7), x, 0.75, 0, 0.5), "#c9ced0"), painted(put(box(0.92, 0.052, 1.62), x, 0.757, 0, 0.5), "#17263f")]).concat([-1.3, 1.3].map((x) => painted(put(box(0.06, 1.1, 0.06), x, 0.55, -0.55), "#7d868b"))));
  const panels = new Stock(scene, panelG, many, 16);
  /** The clock tower. Its hands are drawn by the shader and show the time of day in the run. */
  const towerG = join([
    painted(put(box(6, 30, 6), 0, -15), "#c98d63"),
    ...[-3, 3].flatMap((x) => [-3, 3].map((z) => painted(put(box(0.7, 30, 0.7), x, -15, z), "#e9dcc2"))),
    ...[-24, -16, -8.2, -0.2].map((y) => painted(put(box(6.9, 0.5, 6.9), 0, y), "#efe4cd")),
    ...[-20, -12].flatMap((y) => [-1.5, 1.5].map((x) => painted(put(box(0.9, 3.4, 0.1), x, y, -3.02), "#2c3338"))),
    painted(put(box(5.2, 3.2, 5.2), 0, 1.8), "#d59d72"), ...[-1.4, 0, 1.4].map((x) => painted(put(box(0.8, 2.2, 0.1), x, 1.7, -2.62), "#262c30")),
    painted(put(box(6, 0.4, 6), 0, 3.5), "#efe4cd"), painted(put(new THREE.ConeGeometry(4.1, 5.4, 4), 0, 6.3, 0, 0, PI / 4), "#3f7f78"), painted(put(new THREE.CylinderGeometry(0.06, 0.1, 2.4, 6), 0, 10), "#d9a441"),
  ]);
  const towers = new Stock(scene, towerG, many, 2);
  const faces = new Stock(scene, new THREE.CircleGeometry(2.25, 36).rotateY(PI), placed("clock", std({ roughness: 0.6 }), {
    color: `vec2 c = vec2(-vO.x, vO.y) / 2.25; float cr = length(c), px = fwidth(cr) + .01, ca = atan(c.x, c.y);
      vec3 dial = vec3(.97, .93, .84); float ink = 1. - smoothstep(.05, .05 + px, abs(cr - .93));
      ink = max(ink, step(.74, cr) * step(cr, .86) * (1. - smoothstep(.05, .05 + px * 2., abs(fract(ca * 1.90986 + .5) - .5) * .5236 * cr)));
      float h1 = (uClock / 12.) * 6.28318, h2 = fract(uClock) * 6.28318; vec2 d1 = vec2(sin(h1), cos(h1)), d2 = vec2(sin(h2), cos(h2));
      ink = max(ink, (1. - smoothstep(.055, .055 + px, abs(dot(c, vec2(d1.y, -d1.x))))) * step(-.08, dot(c, d1)) * step(dot(c, d1), .5));
      ink = max(ink, (1. - smoothstep(.035, .035 + px, abs(dot(c, vec2(d2.y, -d2.x))))) * step(-.1, dot(c, d2)) * step(dot(c, d2), .74));
      diffuseColor.rgb = mix(dial, vec3(.10, .12, .13), ink);`,
    light: "totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .82, .5) * uNight * .75;",
  }), 2, { receive: false });
  /** Little flags on a string across the way: a street to jump is coming. */
  const flagG = (() => {
    const parts: THREE.BufferGeometry[] = [], n = 22, hue = ["#e8533a", "#f4f0e4", "#1f9e8f", "#f2b632", "#f4f0e4", "#3d7fb0"];
    const sagAt = (u: number) => 4.75 - 1.0 * (1 - (u * 2 - 1) ** 2);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, x = (u - 0.5) * EDGE * 2, y = sagAt(u), g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute([x - 0.25, y, 0, x + 0.25, y, 0, x, y - 0.52, 0], 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0.2, -1, 0, 0.2, -1, 0, 0.2, -1], 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
      parts.push(painted(g, hue[k % hue.length]));
      const u1 = (k + 1) / n, u0 = k / n, y0 = sagAt(u0), y1 = sagAt(u1), w = (EDGE * 2) / n;
      parts.push(painted(put(box(Math.hypot(w, y1 - y0) + 0.01, 0.025, 0.025), x, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, w)), "#e9e4d8"));
    }
    for (const x of [-EDGE, EDGE]) parts.push(painted(put(new THREE.CylinderGeometry(0.05, 0.07, 4.9, 6), x, 2.45), "#6b5846"));
    return join(parts);
  })();
  const flags = new Stock(scene, flagG, placed("flags", std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), {
    move: `float fl = step(abs(position.x), ${(EDGE - 0.1).toFixed(1)}) * step(.2, abs(normal.y)) * step(abs(normal.y), .25); transformed.z += fl * sin(uT * 4. + position.x * 1.7) * .16 * fract(position.y * 1.9);`,
    light: "totalEmissiveRadiance += diffuseColor.rgb * uGlow * pow(max(0., dot(normalize(vW - cameraPosition), uSunD)), 3.) * .5;",
  }), 8);

  /* ---- things on the roofs, beside the run ---- */
  const ribs = (n: number, r: number, h: number) => Array.from({ length: n }, (_, i) => put(new THREE.TorusGeometry(r, 0.03, 5, 18), 0, h * ((i + 0.7) / n), 0, PI / 2));
  const tankG = join([
    painted(join([put(new THREE.CylinderGeometry(0.86, 0.9, 1.55, 20), 0, 1.45), ...ribs(5, 0.89, 1.55).map((g) => g.translate(0, 0.68, 0)), put(new THREE.CylinderGeometry(0.3, 0.86, 0.32, 20), 0, 2.38), put(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 14), 0, 2.58)]), "#33393c"),
    painted(join([...[[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].map(([x, z]) => put(box(0.1, 0.66, 0.1), x, 0.33, z)), put(box(1.6, 0.09, 1.6), 0, 0.66)]), "#7c6a58"),
    painted(put(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 8), 0.95, 0.85, 0.2), "#9aa1a4"),
  ]);
  const potG = join([painted(put(new THREE.CylinderGeometry(0.27, 0.19, 0.42, 14), 0, 0.21), "#b0603a"), painted(put(new THREE.TorusGeometry(0.265, 0.035, 6, 16), 0, 0.42, 0, PI / 2), "#c5734a"), painted(put(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 14), 0, 0.4), "#3c2a1c")]);
  const dishG = join([painted(put(new THREE.SphereGeometry(0.62, 18, 8, 0, PI * 2, 0, 0.95), 0, 1.35, 0.1, -2.1), "#c9ccce"), painted(put(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 8), 0, 0.55), "#6d7478"), painted(put(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), 0, 1.4, 0.42, 1.2), "#4a5054")]);
  const ventG = join([painted(put(new THREE.CylinderGeometry(0.26, 0.26, 0.9, 14), 0, 0.45), "#9aa3a8"), painted(put(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 16), 0, 1.12), "#7d868b"), painted(put(new THREE.ConeGeometry(0.46, 0.22, 16), 0, 1.28), "#8b949a"), ...[0, 1, 2, 3].map((k) => painted(put(box(0.04, 0.3, 0.04), cos(k * 1.57) * 0.24, 1, sin(k * 1.57) * 0.24), "#6d7478"))]);
  const unitG = join([painted(put(box(1.5, 0.95, 0.75), 0, 0.6), "#c8c9c4"), painted(put(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 18), 0.32, 0.6, -0.39, PI / 2), "#3b4043"), painted(put(new THREE.TorusGeometry(0.34, 0.03, 6, 18), 0.32, 0.6, -0.41), "#8c908f"), ...[-0.55, 0.55].map((x) => painted(put(box(0.1, 0.14, 0.7), x, 0.06), "#6b5c4c"))]);
  const sacksG = join([[-0.35, 0.14, 0], [0.35, 0.14, 0.05], [0, 0.4, 0.02], [-0.3, 0.14, 0.62], [0.36, 0.14, 0.6]].map(([x, y, z], k) => painted(put(new THREE.CapsuleGeometry(0.15, 0.36, 4, 10).scale(1, 1, 1.5), x, y, z, 0, k * 0.2, PI / 2), k % 2 ? "#b7a98f" : "#a89a80")));
  const bedG = join([painted(put(box(1.5, 0.5, 2.6), 0, 0.25), "#7a5638"), painted(put(box(1.36, 0.04, 2.46), 0, 0.5), "#33241a")]);
  const barsG = join([-0.3, -0.1, 0.1, 0.3].flatMap((x) => [-0.2, 0.2].map((z) => painted(put(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 5), x, 0.75, z), "#8a4a2c"))).concat([painted(put(box(0.8, 0.6, 0.6), 0, 0.3), "#a19c92")]));
  const tanks = new Stock(scene, tankG, many, 14, { cast: !low }), pots = new Stock(scene, potG, many, 40), dishes = new Stock(scene, dishG, many, 12, { cast: !low }), vents = new Stock(scene, ventG, many, 24, { cast: !low });
  const units = new Stock(scene, unitG, many, 16, { cast: high }), sacks = new Stock(scene, sacksG, many, 16), beds = new Stock(scene, bedG, many, 24), bars = new Stock(scene, barsG, many, 24);
  /** Light comes through a leaf from behind, warmer than it went in. */
  const leafMat = placed("leaf", std({ map: leaves(["#4d7a2e", "#5f8c38", "#769f45", "#3f6a28"]), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), {
    keep: true,
    move: "transformed.x += sin(uT * 1.6 + instanceMatrix[3].z * .7 + position.y * 2.) * .03 * position.y;",
    color: "diffuseColor.rgb *= .62 + .5 * smoothstep(-.6, 1., vO.y);",
    light: low ? undefined : "{ float behind = pow(max(0., dot(normalize(vW - cameraPosition), uSunD)), 3.); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 1., .45) * (behind * 1.5 + .12) * uGlow * (1. - uNight * .9); }",
  });
  /** Leaves on soft cards, lit as one round bush. */
  const bushG = (() => {
    const r = seeded(9), parts: THREE.BufferGeometry[] = [], n = low ? 9 : 18;
    for (let k = 0; k < n; k++) {
      const a = r() * 6.28, d = r() * 0.42, g = put(new THREE.PlaneGeometry(0.85, 0.85), cos(a) * d, 0.42 + r() * 0.55, sin(a) * d, r() * 6, r() * 6, r() * 6), p = g.attributes.position, nn = g.attributes.normal, v = new V3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i) - 0.35, p.getZ(i)).normalize();
        nn.setXYZ(i, v.x, max(0.15, v.y), v.z);
      }
      parts.push(g);
    }
    return join(parts);
  })();
  const bushes = new Stock(scene, bushG, leafMat, 60);
  /** Trees that grow up between the houses: only their crowns reach the roofs. */
  const crownG = (() => {
    const r = seeded(31), parts: THREE.BufferGeometry[] = [], n = low ? 16 : high ? 60 : 34, v = new V3();
    for (let k = 0; k < n; k++) {
      const a = r() * 6.28, b = Math.acos(r() * 1.7 - 0.7), d = 0.75 + r() * 0.3, g = put(new THREE.PlaneGeometry(1.05, 1.05), sin(b) * cos(a) * d, cos(b) * d * 0.72, sin(b) * sin(a) * d, r() * 6, r() * 6, r() * 6), p = g.attributes.position, nn = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i) + 0.25, p.getZ(i)).normalize();
        nn.setXYZ(i, v.x, max(0.05, v.y), v.z);
      }
      parts.push(g);
    }
    return join(parts);
  })();
  const crowns = new Stock(scene, crownG, leafMat, 24, { receive: false });

  /* ---- what belongs to one part of town only ---- */
  /** Pools on the roofs of the new quarter: tiles below, light netted by the ripples, sky on top. */
  const poolG = join([painted(put(box(6.6, 0.5, 0.5), 0, 0.25, -5.2), "#e9e6de"), painted(put(box(6.6, 0.5, 0.5), 0, 0.25, 5.2), "#e9e6de"), painted(put(box(0.5, 0.5, 10.9), -3.3, 0.25), "#e9e6de"), painted(put(box(0.5, 0.5, 10.9), 3.3, 0.25), "#e9e6de"), ...[-1, 1].map((x) => painted(put(new THREE.TorusGeometry(0.34, 0.035, 5, 10, PI), 2.6 + x * 0.28, 0.5, -4.9, 0, PI / 2), "#c9ced0"))]);
  const poolRims = new Stock(scene, poolG, many, 8);
  const poolWater = new Stock(scene, new THREE.PlaneGeometry(6.2, 10).rotateX(-PI / 2), placed("pool", std({ roughness: 0.2 }), {
    color: `vec2 wa = texture2D(uNoise, vO.xz * .05 + uT * vec2(.011, .007)).rg - .5, wb = texture2D(uNoise, vO.zx * .083 - uT * vec2(.009, .013)).rg - .5, bent = vO.xz + (wa + wb) * .9;
      vec2 tl = abs(fract(bent * 1.6) - .5); float deep = smoothstep(-5., 4.5, vO.z), seenP = 1. - smoothstep(.2, .7, fwidth(bent.x * 1.6));
      vec3 floorC = mix(vec3(.26, .72, .74), vec3(.05, .36, .50), deep) * (1. - .22 * seenP * smoothstep(.43, .5, max(tl.x, tl.y)));
      // Where the ripples focus the sun on the bottom, a net of light.
      float n1 = texture2D(uNoise, bent * .11 + uT * .012).r - .5, n2 = texture2D(uNoise, bent * .14 - uT * .010).g - .5, net = smoothstep(.055, .0, min(abs(n1), abs(n2)));
      diffuseColor.rgb = floorC * (1. + net * ${low ? "0." : "1.1"} * (1. - deep * .55) * (1. - uNight));
      vec3 nw = normalize(vec3((wa.x + wb.x) * .8, 1., (wa.y + wb.y) * .8)), eyeP = normalize(cameraPosition - vW); float facingP = pow(1. - max(0., dot(eyeP, nw)), 4.);`,
    light: "totalEmissiveRadiance += uSkyC * (.05 + .7 * facingP) + uGlow * uGlow * pow(max(0., dot(reflect(-eyeP, nw), uSunD)), 90.) * 3. + vec3(.10, .55, .62) * uNight * .55;",
  }), 8);
  const loungeG = join([painted(put(box(0.75, 0.1, 1.5), 0, 0.34, 0.1), "#f1ece0"), painted(put(box(0.75, 0.1, 0.8), 0, 0.6, -0.9, 0.75), "#f1ece0"), painted(put(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), 0.75, 1.15), "#8a7a66"), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => painted(put(new THREE.ConeGeometry(1.25, 0.45, 8, 1, true, k * 0.785, 0.785), 0.75, 2.25), k % 2 ? "#f4f0e4" : "#e2694a"))]);
  const lounges = new Stock(scene, loungeG, many, 16);
  /** A crane over the new quarter. */
  const craneG = join([painted(put(box(1.3, 62, 1.3), 0, 6), "#d9a02c"), painted(put(box(1, 1.2, 40), 0, 37.4, 11), "#d9a02c"), painted(put(box(1.4, 1.4, 11), 0, 37.4, -12), "#c08a1e"), painted(put(box(2, 3, 3.4), 0, 34.8, -14.5), "#6d7478"), painted(put(box(1.7, 2, 1.9), 1.2, 35.6, 1.2), "#e9e6de"), painted(put(box(0.7, 6, 0.7), 0, 40.5), "#d9a02c"), painted(put(box(0.09, 0.09, 32), 0, 40.4, 14.5, 0.17), "#4a5054"), painted(put(box(0.09, 0.09, 17), 0, 40.4, -8.6, -0.33), "#4a5054"), painted(put(box(0.07, 16, 0.07), 0, 29, 24), "#4a5054"), painted(put(box(2.6, 1.2, 1.2), 0, 20.5, 24), "#8d6b4a")]);
  const cranes = new Stock(scene, craneG, many, 3);
  /** Striped cloths stretched over the market's roofs. */
  const awningG = (() => {
    const g = new THREE.PlaneGeometry(6.4, 5.4, 16, 6).rotateX(-PI / 2).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 3.2, v = p.getZ(i) / 2.7;
      p.setY(i, 2.75 - (1 - u * u) * 0.5 - (1 - v * v) * 0.22 + v * 0.35);
    }
    g.computeVertexNormals();
    return g;
  })();
  const awnings = new Stock(scene, awningG, placed("awning", std({ roughness: 0.9, side: THREE.DoubleSide }), {
    move: "transformed.y += sin(uT * 2.2 + position.x * 1.3 + instanceMatrix[3].z) * .05 * (1. - abs(position.x) / 3.2);",
    color: "float band = step(.5, fract(vO.x / 1.6)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .89, .80), band) * (.82 + .3 * texture2D(uNoise, vO.xz * .2).r); diffuseColor.rgb *= .75 + .25 * smoothstep(3.2, 2.9, abs(vO.x));",
    light: "{ float behind = max(0., dot(normalize(vN) * sign(vN.y), uSunD)); if (!gl_FrontFacing) totalEmissiveRadiance += diffuseColor.rgb * uGlow * behind * .55; totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .7, .4) * uNight * .3; }",
  }), 20);
  const awningPoles = new Stock(scene, join([[-3.1, -2.6, 2.3], [3.1, -2.6, 2.3], [-3.1, 2.6, 3.0], [3.1, 2.6, 3.0]].map(([x, z, h]) => painted(put(new THREE.CylinderGeometry(0.05, 0.06, h, 6), x, h / 2, z), "#6b5846"))), many, 20);
  const stallG = join([painted(put(box(3.6, 0.8, 1.1), 0, 0.4), "#8a5f3c"), ...[-1.2, -0.4, 0.4, 1.2].map((x, k) => painted(put(box(0.7, 0.24, 0.9), x, 0.92, 0, -0.16), ["#d8572f", "#e3b12f", "#6d9a3a", "#c23b4a"][k])), ...Array.from({ length: 20 }, (_, k) => painted(put(new THREE.IcosahedronGeometry(0.12, 0), -1.42 + (k % 10) * 0.316, 1.06, (k < 10 ? 0.2 : -0.16)), ["#e8703f", "#f0c446", "#86b04a", "#d9505e"][floor((k % 10) / 2.5)]))]);
  const stalls = new Stock(scene, stallG, many, 14);
  /** Painted signs that stand on the market's roofs. Lamps light them at night. */
  const signs = ([["TEA HOUSE", "#1d5a52", "#f6e7c4"], ["SPICES", "#a83a24", "#ffe3ad"], ["BOOKS", "#27405f", "#f3ead2"]] as const).map(([text, back, ink], k) => {
    const map = sign(text, back, ink, 512, 128, "#d9a441");
    return { map, stock: new Stock(scene, join([put(new THREE.PlaneGeometry(7.6, 1.9), 0, 2.3, -0.08, 0, PI)]), placed(`sign${k}`, std({ map, roughness: 0.8 }), { keep: true, color: "diffuseColor.rgb *= .84 + .24 * texture2D(uNoise, vO.xy * .12).r;", light: "totalEmissiveRadiance += diffuseColor.rgb * uNight * .75;" }), 5) };
  });
  const signLegs = new Stock(scene, join([painted(put(box(7.8, 2.1, 0.1), 0, 2.3), "#4a4038"), ...[-3, 0, 3].flatMap((x) => [painted(put(box(0.12, 3.2, 0.12), x, 1.6, 0.1), "#5a4d42"), painted(put(box(0.1, 3, 0.1), x, 1.3, 0.75, 0.45), "#5a4d42")])]), many, 12);
  /** Boats on the river, and the stone wall along it. */
  const boatG = join([painted(put(new THREE.CylinderGeometry(1.7, 1.15, 1.5, 12).scale(1, 1, 3.4), 0, 0.5), "#7a4a2c"), painted(put(box(2.5, 0.12, 9), 0, 1.24), "#b98a5a"), painted(put(new THREE.CylinderGeometry(1.35, 1.35, 5, 12, 1, true, 0, PI), 0, 1.5, 0.4, PI / 2, 0, 0).rotateZ(PI / 2).rotateZ(-PI / 2), "#d9b06a"), painted(put(new THREE.CylinderGeometry(0.05, 0.08, 6.5, 6), 0, 4, -2.4), "#6b5038")]);
  const boats = new Stock(scene, boatG, many, 10);
  const quays = new Stock(scene, box(1, 1, 1).translate(0, -0.5, 0), plaster, 12);

  /* ---- obstacles. Yellow: jump. Purple: slide. Red: go round. Each colour also has its own shape. ---- */
  const YEL = "#f3b61f", PUR = "#8a55d6", RED = "#d8392b", INK = "#22252a";
  const stripes = (w: number, h: number, d: number, y: number, a: string, b: string, z = 0) => Array.from({ length: 6 }, (_, k) => painted(put(box(w / 6 + 0.002, h, d), -w / 2 + (w / 6) * (k + 0.5), y, z), k % 2 ? a : b));
  const lowG = [
    // Water pipes on brackets.
    join([painted(put(new THREE.CylinderGeometry(0.17, 0.17, 2.5, 16), 0, 0.72, 0, 0, 0, PI / 2), YEL), painted(put(new THREE.CylinderGeometry(0.13, 0.13, 2.5, 14), 0, 0.36, 0.05, 0, 0, PI / 2), "#e3a516"), ...[-0.85, 0, 0.85].map((x) => painted(put(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), x, 0.72, 0, 0, 0, PI / 2), INK)), ...[-1, 1].map((x) => painted(put(box(0.12, 0.7, 0.34), x, 0.35), "#5f6569"))]),
    // A planter box.
    join([painted(put(box(2.3, 0.62, 0.72), 0, 0.33), YEL), ...stripes(2.32, 0.12, 0.74, 0.56, INK, YEL), painted(put(box(2.12, 0.05, 0.56), 0, 0.64), "#39281b"), ...[-0.8, -0.35, 0.15, 0.6].map((x, k) => painted(put(new THREE.IcosahedronGeometry(0.17, 1), x, 0.74, (k % 2) * 0.1 - 0.05), k % 2 ? "#5f8c38" : "#4d7a2e"))]),
    // A striped board on trestles.
    join([...stripes(2.4, 0.3, 0.07, 0.7, INK, YEL), ...stripes(2.4, 0.18, 0.06, 0.34, YEL, "#f5efe0"), ...[-0.95, 0.95].flatMap((x) => [painted(put(box(0.08, 0.95, 0.08), x, 0.46, 0.2, -0.42), "#c98f12"), painted(put(box(0.08, 0.95, 0.08), x, 0.46, -0.2, 0.42), "#c98f12")])]),
  ];
  const cloth = (x0: number, w: number, h: number, sag: number, color: string) => {
    const g = new THREE.PlaneGeometry(w, h, 6, 5), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, sin(p.getX(i) * 5 + x0) * 0.06 * (0.6 - p.getY(i) / h));
    g.computeVertexNormals();
    return painted(put(g, x0 + w / 2, 2.5 - h / 2 - sag), color);
  };
  const posts = [-1.26, 1.26].map((x) => painted(put(new THREE.CylinderGeometry(0.045, 0.055, 2.6, 8), x, 1.3), "#6b5846"));
  const line = painted(put(new THREE.CylinderGeometry(0.012, 0.012, 2.52, 5), 0, 2.5, 0, 0, 0, PI / 2), "#e9e4d8");
  const pegs = [-1.12, -0.46, -0.3, 0.3, 0.46, 1.12].map((x) => painted(put(box(0.03, 0.1, 0.04), x, 2.49), "#d9b98a"));
  /** The cloths themselves are drawn apart, because they move in the wind. */
  const washG = join([cloth(-1.18, 0.78, 1.32, 0.02, PUR), cloth(-0.36, 0.72, 1.36, 0.04, "#a77be6"), cloth(0.4, 0.78, 1.3, 0.02, "#7442c2")]);
  const linenG = join([cloth(-1.18, 0.78, 1.32, 0.02, "#f4efe4"), cloth(-0.36, 0.72, 1.02, 0.04, "#c9dbe0"), cloth(0.4, 0.78, 1.3, 0.02, "#eec9a4"), line.clone(), ...posts.map((g) => g.clone())]);
  const WIND = "float hang = max(0., 2.5 - position.y) * step(abs(position.x), 1.2), gust = sin(uT * 3.1 + position.x * 3. + instanceMatrix[3].z) * .7 + sin(uT * 5.3 + position.x * 7.) * .3; transformed.z += hang * (.11 * gust + .07);";
  const WEAVE = "vec3 wv = texture2D(uNoise, vO.xy * .6).rgb; diffuseColor.rgb *= .86 + .22 * wv.r; diffuseColor.rgb *= .84 + .16 * sin(vO.x * 16. + vO.y * 1.5);";
  const washMat = placed("wash", std({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), { move: WIND, color: WEAVE, light: "totalEmissiveRadiance += diffuseColor.rgb * uGlow * pow(max(0., dot(normalize(vW - cameraPosition), uSunD)), 3.) * .5;" });
  const highG = [
    // Washing on a line, all of it purple.
    join([...posts, line, ...pegs]),
    // An air duct across the way.
    join([painted(put(box(2.6, 0.78, 0.8), 0, 1.72), PUR), ...[-1.05, -0.35, 0.35, 1.05].map((x) => painted(put(box(0.07, 0.86, 0.88), x, 1.72), "#5d34a6")), ...stripes(2.6, 0.12, 0.84, 1.29, INK, "#c9a8f5"), ...[-1.2, 1.2].map((x) => painted(put(box(0.1, 1.3, 0.5), x, 0.65), "#6b7276"))]),
    // An awning on poles, low at the front.
    join([...posts, painted(put(box(2.62, 0.07, 1.5), 0, 2.02, 0, -0.32), PUR), ...Array.from({ length: 7 }, (_, k) => painted(put(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 12, 1, false, 0, PI), -1.12 + k * 0.373, 1.8, -0.72, PI / 2, 0, PI / 2 + PI), k % 2 ? "#c9a8f5" : "#7442c2")), painted(put(box(2.62, 0.52, 0.05), 0, 1.52, -0.73), "#7a48c9")]),
  ];
  const blockG = [
    // A stair hut: brick red with a door.
    join([painted(put(box(2.3, 2.5, 1.7), 0, 1.25), "#c23c2c"), painted(put(box(2.46, 0.14, 1.86), 0, 2.55), "#eee3d2"), painted(put(box(0.95, 1.8, 0.08), 0, 0.92, -0.87), "#7d1f17"), painted(put(box(1.1, 0.1, 0.12), 0, 1.86, -0.88), "#eee3d2"), painted(put(new THREE.SphereGeometry(0.05, 8, 6), 0.33, 0.92, -0.94), "#e9c25a")]),
    // A water tank on a red frame.
    join([painted(put(new THREE.CylinderGeometry(1.02, 1.05, 1.5, 22), 0, 1.65), RED), ...[0.98, 1.4, 1.85, 2.3].map((y) => painted(put(new THREE.TorusGeometry(1.05, 0.045, 6, 22), 0, y, 0, PI / 2), "#a3271c")), painted(put(new THREE.CylinderGeometry(0.3, 1.02, 0.3, 22), 0, 2.55), "#b63024"), painted(put(box(2.1, 0.12, 2.1), 0, 0.84), "#5a2a22"), ...[[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]].map(([x, z]) => painted(put(box(0.16, 0.8, 0.16), x, 0.4, z), "#7a342a"))]),
    // Stacked crates with red covers.
    join([painted(put(box(2.25, 1.2, 1.6), 0, 0.6), RED), painted(put(box(2.0, 1.15, 1.45), 0.06, 1.8, 0.03, 0, 0.06), "#bf3326"), ...[-0.75, 0.75].map((x) => painted(put(box(0.12, 1.24, 1.66), x, 0.6), "#f0e3d0")), ...[-0.65, 0.7].map((x) => painted(put(box(0.1, 1.18, 1.5), x, 1.8, 0.03, 0, 0.06), "#f0e3d0"))]),
  ];
  const solid = placed("solid", std({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { color: WORN, light: low ? undefined : EDGE_SKY });
  const made = { low: lowG, high: highG, block: blockG };
  const things = Object.fromEntries((["low", "high", "block"] as const).map((k) => [k, made[k].map((g) => new Stock(scene, g, solid, 16, { cast: !low }))])) as Record<Exclude<Cell, "none">, Stock[]>;
  const wash = new Stock(scene, washG, washMat, 16, { cast: !low }), linen = new Stock(scene, linenG, washMat, 14, { cast: false });
  // Soft dark under everything that stands on a roof: it is what makes a thing stand instead of float.
  const under = new Stock(scene, new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glow(0.35, 1.2), color: "#000000", transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 150, { receive: false, order: 3 });

  /* ---- raised roofs ---- */
  const deckMat = placed("deck", std({ roughness: 0.85 }), {
    color: `vec3 gr = texture2D(uNoise, face * .05).rgb; float up = step(.5, vN.y);
      vec3 tile = vec3(.60, .70, .68) * (.84 + .3 * rnd(floor(face * 1.1))) * (.7 + .3 * smoothstep(0., .06, min(fract(face.x * 1.1), fract(face.y * 1.1))));
      diffuseColor.rgb = mix(vec3(.80, .76, .68), tile, up) * (.78 + .36 * (gr.r * .5 + gr.g * .5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .50, .47), (1. - up) * step(1.72, vW.y));
      diffuseColor.rgb *= mix(.66, 1., smoothstep(0., .8, vW.y) + up);`,
  });
  const decks = new Stock(scene, box(1, 1, 1).translate(0, -0.5, 0.5), deckMat, 10, { cast: !low });
  const rampG = (() => {
    const s = new THREE.Shape([[0, 0], [RAMP, 0], [RAMP, DECK_H], [0, 0.02]].map(([a, b]) => new THREE.Vector2(a, b)));
    return new THREE.ExtrudeGeometry(s, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2).rotateY(-PI / 2);
  })();
  const ramps = new Stock(scene, rampG, placed("ramp", std({ roughness: 0.8 }), {
    color: `float board = rnd(floor(vec2(vO.z * 2.6, 0.))); diffuseColor.rgb = mix(vec3(.42, .29, .18), vec3(.60, .44, .28), board) * (.74 + .26 * smoothstep(0., .1, fract(vO.z * 2.6)));
      float chev = fract((vO.z + abs(vO.x) * .9) / 1.6); if (vN.y > .3) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .66, .60), step(.62, chev) * step(abs(vO.x), 1.));`,
  }), 8, { cast: !low });
  const fronts = new Stock(scene, join(stripes(2.42, DECK_H, 0.06, DECK_H / 2, RED, "#f0e3d0")), solid, 6);

  /* ---- coins and things to take ---- */
  const coinMat = std({ color: "#f2b632", metalness: 0.6, roughness: 0.3, emissive: "#b06a08", emissiveIntensity: 0.45 });
  const coinG = join([put(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 20), 0, 0, 0, PI / 2), put(new THREE.TorusGeometry(0.29, 0.045, 6, 20))]);
  const coins = new Stock(scene, coinG, coinMat, 90, { cast: high, receive: false });
  const gifts: Record<Power, THREE.BufferGeometry> = {
    kite: join([painted(put(new THREE.OctahedronGeometry(0.5, 0).scale(1, 1.25, 0.09)), "#e5533d"), painted(put(new THREE.OctahedronGeometry(0.3, 0).scale(1, 1.25, 0.2)), "#ffd45c"), ...[0, 1, 2].map((k) => painted(put(box(0.16, 0.07, 0.03), sin(k * 2) * 0.09, -0.75 - k * 0.2, 0, 0, 0, k), "#2f8fb8"))]),
    magnet: join([painted(put(new THREE.TorusGeometry(0.32, 0.12, 10, 18, PI), 0, 0.05), "#d8392b"), ...[-0.32, 0.32].flatMap((x) => [painted(put(new THREE.CylinderGeometry(0.12, 0.12, 0.26, 12), x, -0.08), "#d8392b"), painted(put(new THREE.CylinderGeometry(0.122, 0.122, 0.17, 12), x, -0.29), "#e9ecee")])]),
    umbrella: join([painted(put(new THREE.SphereGeometry(0.55, 16, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.72, 1), 0, 0.05), "#1f9e8f"), painted(put(new THREE.CylinderGeometry(0.022, 0.022, 0.85, 8), 0, -0.25), "#e8e2d4"), painted(put(new THREE.TorusGeometry(0.09, 0.022, 6, 10, PI), -0.09, -0.67, 0, 0, 0, PI), "#e8e2d4")]),
    double: join([painted(put(new THREE.OctahedronGeometry(0.42, 0), -0.14, 0.1), "#7be08a"), painted(put(new THREE.OctahedronGeometry(0.3, 0), 0.28, -0.16), "#3fbf6a")]),
  };
  const gift = Object.fromEntries((Object.keys(gifts) as Power[]).map((k) => [k, new Stock(scene, gifts[k], std({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.08 }), 4, { receive: false })])) as Record<Power, Stock>;
  const soft = glow();
  const halo = new Stock(scene, new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 8, { receive: false, order: 6 });

  /* ---- night: strings of lamps over the garden roofs ---- */
  const bulbs = new Stock(scene, new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: "#ffd9a0" }), 130, { receive: false });
  const glows = low ? null : new Stock(scene, new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: soft, color: "#ffb765", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), 130, { receive: false, order: 6 });

  /* ---- the street, far below ---- */
  const street = new THREE.Mesh(new THREE.PlaneGeometry(700, 900).rotateX(-PI / 2), placed("street", std({ color: "#3d3b3a", roughness: 0.95 }), {
    // In the waterside a river runs along one side: ripples that lean the sky's light this way and that, a path of sun, foam along the wall.
    clear: "(1. - river * .75)",
    color: `diffuseColor.rgb *= .7 + .6 * texture2D(uNoise, vW.xz * .01).g;
      float part = floor(vW.z / 500.), away = vW.x * (mod(part, 8.) < 4. ? 1. : -1.) - 17., river = step(abs(mod(part, 4.) - 1.), .5) * step(0., away);
      vec3 shineW = vec3(0.);
      if (river > .5) {
        vec2 wa = texture2D(uNoise, vW.xz * vec2(.021, .013) + uT * vec2(.006, .011)).rg - .5, wb = texture2D(uNoise, vW.zx * .047 - uT * vec2(.012, .005)).rg - .5;
        float farOff = exp(-vFogDepth * .006); vec3 nw = normalize(vec3((wa.x + wb.x) * 1.5 * farOff, 1., (wa.y + wb.y) * 1.5 * farOff)), eye = normalize(cameraPosition - vW);
        float facing = pow(1. - max(0., dot(eye, nw)), 3.), foam = smoothstep(5., 0., away + wa.x * 14. + sin(uT * .8 + vW.z * .11) * 1.2);
        diffuseColor.rgb = mix(vec3(.030, .115, .125), vec3(.07, .22, .21), smoothstep(-.3, .4, wa.x + wb.y)) + foam * .3;
        shineW = uSkyC * (.10 + .75 * facing) * (1. - foam * .6) + uGlow * uGlow * pow(max(0., dot(reflect(-eye, nw), uSunD)), 70.) * 3.;
      }`,
    light: "totalEmissiveRadiance += shineW; if (river < .5) { float lane = abs(abs(vW.x) - 11.5); vec2 c = vec2(vW.x, vW.z * .12 + uT * (vW.x > 0. ? .55 : -.55)); float car = step(.7, rnd(floor(vec2(vW.x * .3, c.y)))) * smoothstep(.4, .5, fract(c.y)) * smoothstep(.62, .5, fract(c.y)); totalEmissiveRadiance += vec3(1., .75, .45) * car * uNight * .5; }",
  }));
  street.position.y = STREET;
  scene.add(street);

  /* ---- sky: a dome whose colours, sun, clouds and stars follow the hour ---- */
  const skyU = { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSun: { value: new V3() }, uNight: shared.uNight, uNoise: shared.uNoise, uT: shared.uT };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 14), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }",
    fragmentShader: `varying vec3 vD; uniform vec3 uTop, uMid, uLow, uSunC, uSun; uniform float uNight, uT; uniform sampler2D uNoise;
      void main() {
        vec3 d = normalize(vD); float e = max(0., d.y), s = max(0., dot(d, uSun));
        vec3 c = e < .16 ? mix(uLow, uMid, pow(e / .16, .8)) : mix(uMid, uTop, pow((e - .16) / .84, .65));
        c += uSunC * (pow(s, 10.) * .22 + pow(s, 120.) * .5 * (1. - uNight * .6));
        c = mix(c, uSunC * 2.4, smoothstep(.99955, .9998, s) * (1. - uNight * .25));
        vec2 k = d.xz / (d.y + .24) * .11 + uT * .0004;
        // Hills beyond the town, two rows of them.
        float az = atan(d.x, d.z);
        if (d.y < .13) for (int i = 0; i < 2; i++) {
          float f = float(i), at = az * (.09 + f * .05) + f * .4, big = 1. - abs(texture2D(uNoise, vec2(at, .31 + f * .2)).r * 2. - 1.), fine = 1. - abs(texture2D(uNoise, vec2(at * 4., .7 + f * .2)).g * 2. - 1.);
          // Worn ridges: sharp above, and the small gullies fade out where the big slope is already low.
          float hill = (.075 - f * .028) * (.3 + big * .85 + fine * .3 * big);
          vec3 hc = mix(uLow * .82 + uMid * .12, uMid * .45 + uLow * .22, .35 + f * .3) + uSunC * pow(s, 6.) * .12;
          c = mix(c, hc, smoothstep(hill + .0015, hill - .0015, d.y) * (.72 + f * .2));
        }
        vec3 puffs = texture2D(uNoise, k * .6 + .3).rgb; float n = d.y < .03 ? 0. : texture2D(uNoise, k * .22).r * .5 + puffs.r * .26 + puffs.g * .14 + texture2D(uNoise, k * 2.1).g * .1;
        // How much cloud lies between this spot and the sun: that side is lit, the other in its own shadow.
        vec2 to = normalize(uSun.xz + .001) * .011; float ahead = texture2D(uNoise, (k + to * 1.6) * .22).r * .5 + texture2D(uNoise, (k + to) * .6 + .3).r * .26, own = texture2D(uNoise, k * .22).r * .5 + puffs.r * .26, lit = clamp(.55 + (own - ahead) * 5., 0., 1.);
        float cl = smoothstep(.5, .78, n) * smoothstep(.03, .22, d.y) * .85;
        vec3 light = mix(uMid * 1.05 + .1, uSunC * 1.05, .45 + .4 * s);
        vec3 shade = mix(uMid * .72 + uLow * .1, light * 1.12, lit);
        c = mix(c, mix(shade, uMid * .62 + uLow * .08, smoothstep(.66, .95, n) * .7), cl * (1. - uNight * .55));
        c += uSunC * pow(s, 24.) * cl * (1. - smoothstep(.5, .8, n)) * .5; // thin edges glow in front of the sun
        if (uNight > .05) c += step(.9965, fract(sin(dot(floor(d.xz / (d.y + .4) * 130.), vec2(12.99, 78.23))) * 43758.55)) * uNight * uNight * (1. - cl) * smoothstep(.08, .3, d.y) * .8;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = 5;
  dome.frustumCulled = false;
  scene.add(dome);

  /* ---- birds that sit on the edge walls and go up when you come near ---- */
  const birdG = join([put(new THREE.ConeGeometry(0.09, 0.42, 6), 0, 0, 0, PI / 2), put(new THREE.PlaneGeometry(0.5, 0.26), 0.27, 0.03, 0, -PI / 2), put(new THREE.PlaneGeometry(0.5, 0.26), -0.27, 0.03, 0, -PI / 2)]);
  const birdMat = std({ color: "#767c86", roughness: 0.9, side: THREE.DoubleSide });
  birdMat.onBeforeCompile = (s) => {
    s.uniforms.uT = shared.uT;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += abs(position.x) * sin(uT * 26. + instanceMatrix[3].x * 9.) * .9 * step(1.5, instanceMatrix[3].y);");
  };
  birdMat.customProgramCacheKey = () => "run-bird";
  const birds = new Stock(scene, birdG, birdMat, 24, { receive: false });

  /* ---- the runner, a soft spot under the feet, dust and sparkle ---- */
  const RIM = "{ float ed = 1. - max(0., dot(normalize(cameraPosition - vW), normalize(vN))); ed *= ed * ed; totalEmissiveRadiance += (uSkyC * .10 + uGlow * uGlow * .16 * (1. - uNight * .7)) * ed; }";
  const hero = makeHero((part, p) => placed(`hero-${part}`, std(p), { keep: part !== "plain", skin: part !== "plain", light: low ? undefined : part === "plain" ? RIM : RIM.replace("+= (", "+= .3 * ("), }), level);
  scene.add(hero.group);
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glow(0.2, 1.4), color: "#000000", transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  spot.renderOrder = 4;
  scene.add(spot);
  // A paper kite: two colours, two bamboo sticks and a tail.
  const paper = (r: number, lift: number) => new THREE.OctahedronGeometry(r, 0).scale(1, 0.72, 0.04).translate(0, 0, lift);
  const wing = new THREE.Mesh(
    join([painted(paper(1.15, 0), "#e5533d"), painted(paper(0.62, -0.03), "#ffd45c"), painted(put(box(2.2, 0.03, 0.05), 0, 0, -0.05), "#7a5230"), painted(put(box(0.03, 1.6, 0.05), 0, 0, -0.05), "#7a5230"), ...[0, 1, 2, 3].map((k) => painted(put(box(0.2, 0.08, 0.03), sin(k * 2) * 0.08, -0.95 - k * 0.2, 0, 0, 0, k), "#2f8fb8"))]).rotateX(-1.25),
    std({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissive: "#5a160c", emissiveIntensity: 0.5 }),
  );
  const guard = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 12), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: "varying vec3 n; varying vec3 v; void main() { gl_FragColor = vec4(vec3(.25, .95, .85) * pow(1. - abs(dot(normalize(n), normalize(v))), 3.) * .7, 1.); }", // brighter towards its edge, like a soap bubble
  }));
  wing.visible = guard.visible = false;
  scene.add(wing, guard);

  const DUST = low ? 24 : 70;
  const dust = Array.from({ length: DUST }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, age: 9, life: 1, size: 1, a: 0, gold: 0 }));
  let nextDust = 0;
  const dustG = new THREE.InstancedBufferGeometry(), dustAt = new THREE.InstancedBufferAttribute(new Float32Array(DUST * 4), 4), dustLook = new THREE.InstancedBufferAttribute(new Float32Array(DUST * 2), 2);
  dustG.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  dustG.setIndex([0, 1, 2, 0, 2, 3]);
  dustG.setAttribute("aAt", dustAt.setUsage(THREE.DynamicDrawUsage));
  dustG.setAttribute("aLook", dustLook.setUsage(THREE.DynamicDrawUsage));
  dustG.instanceCount = DUST;
  const dustU = { map: { value: puff() }, color: { value: new THREE.Color("#d8c9b4") } };
  const dustM = new THREE.Mesh(dustG, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: dustU,
    vertexShader: "attribute vec4 aAt; attribute vec2 aLook; varying vec2 u; varying vec2 l; void main() { u = position.xy * .5 + .5; l = aLook; gl_Position = projectionMatrix * (viewMatrix * vec4(aAt.xyz, 1.) + vec4(position.xy * aAt.w, 0., 0.)); }",
    fragmentShader: "uniform sampler2D map; uniform vec3 color; varying vec2 u; varying vec2 l; void main() { float r = length(u - .5) * 2.; float a = mix(texture2D(map, u).a, pow(max(0., 1. - r), 2.) * 1.6, l.y) * l.x; if (a < .01) discard; gl_FragColor = vec4(mix(color, vec3(1.6, 1.15, .4), l.y), a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
  }));
  dustM.frustumCulled = false;
  dustM.renderOrder = 7;
  scene.add(dustM);
  function throwDust(x: number, y: number, z: number, n: number, k: { size?: number; up?: number; wide?: number; fwd?: number; a?: number; gold?: boolean; life?: number }) {
    for (let i = 0; i < n; i++) {
      const w = k.wide ?? 1;
      Object.assign(dust[nextDust++ % DUST], { x: x + (Math.random() - 0.5) * 0.4, y: y + Math.random() * 0.12, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 3 * w, vy: (k.up ?? 0.7) * (0.4 + Math.random()), vz: (k.fwd ?? 0) + (Math.random() - 0.5) * 1.5 * w, g: k.gold ? 9 : -0.3, age: 0, life: (k.life ?? 0.55) * (0.7 + Math.random() * 0.6), size: (k.size ?? 0.3) * (0.7 + Math.random() * 0.6), a: k.a ?? 0.4, gold: k.gold ? 1 : 0 });
    }
  }

  /* ================================================================== */
  /* Laying out what is near                                             */
  /* ================================================================== */

  let laid = NaN, laidFor: RunState | null = null;
  const pastel = ["#d8b48c", "#c98f6b", "#b9c0b4", "#d9cfb8", "#a9b7bd", "#cf9f8c", "#c9b27c", "#9fa8a0", "#dbc6ae", "#b88672"].map((c) => new THREE.Color(c));
  const paints = (list: string[]) => list.map((c) => new THREE.Color(c));
  /** What the walls of each quarter are painted. */
  const TONES = { [OLD]: pastel, [WATER]: paints(["#e9e4d8", "#c6d8dc", "#dfe5df", "#aac6cf", "#efe6d2", "#d9b9a4", "#8fb3bd"]), [NEW]: paints(["#8c9ca4", "#b9c0c2", "#677a86", "#a8a49b", "#c9cbc8", "#566a77", "#9fb0b4"]), [MARKET]: paints(["#d9895a", "#c4634a", "#dba84f", "#b67a6c", "#90a786", "#cf7b66", "#e0b184", "#8a6a86"]) } as const;
  const CLOTH = paints(["#c8402f", "#1f7f78", "#d99a2b", "#3d6a9a", "#9a4a78"]);
  const tileC = ["#b5563a", "#9c4a34", "#7f5a4a"].map((c) => new THREE.Color(c));
  function layOut(s: RunState) {
    const from = s.dist - 14, to = s.dist + AHEAD;
    for (const r of s.roofs) {
      if (r.z1 < from || r.z0 > to) continue;
      const len = r.z1 - r.z0, mid = (r.z0 + r.z1) / 2, k = r.n * 31 + 7, tones = TONES[quarterAt(mid)], tone = tones[floor(hash(k) * tones.length)];
      roofs[r.theme].put(0, 0, mid, 0, EDGE * 2, 0.3, len);
      walls.put(0, -0.3, mid, 0, EDGE * 2 - 0.1, -STREET, len - 0.1, tone);
      // The wall round the edge: along both sides, and low at the ends where you jump.
      for (const side of [1, -1]) {
        rims.put(side * EDGE, 0, mid, 0, 0.26, 0.85, len, tone);
        caps.put(side * EDGE, 0.85, mid, 0, 0.42, 0.09, len);
        for (const z of [r.z0 + 0.13, r.z1 - 0.13]) rims.put(side * (EDGE + 3.95) * 0.5, 0, z, 0, EDGE - 3.95, 0.85, 0.26, tone);
      }
      if (r.n > 0) caps.put(0, 0.001, r.z0 + 0.16, 0, 7.9, 0.02, 0.32, "#f3efe4");
      caps.put(0, 0.001, r.z1 - 0.2, 0, 7.9, 0.02, 0.4, "#f3b61f"); // a yellow edge: jump here too
      /* what stands beside the run, on both sides */
      for (let i = 0; r.z0 + 5 + i * 4.6 < r.z1 - 3; i++) {
        const z = r.z0 + 5 + i * 4.6;
        if (z < from || z > to) continue;
        for (const side of [1, -1]) {
          const h = hash(k * 17 + i * 5 + side), x = side * (5.35 + hash(h * 91) * 0.9), turn = hash(h * 57) * 0.7 - 0.35;
          const what = (st: Stock, size: number, shade: number, spin = turn) => {
            st.put(x, 0, z, spin, size);
            under.put(x, 0.02, z, 0, shade * size, 1, shade * size);
          };
          if (r.theme === "tiles") {
            if (h < 0.24) what(tanks, 0.92, 3, 0);
            else if (h < 0.4) what(dishes, 1, 1.4, side * 0.6 + PI);
            else if (h < 0.75)
              for (let p = 0; p < 3; p++) {
                const px = side * (6.6 - (p % 2) * 0.45), pz = z + p * 0.75 - 0.75, sz = 0.8 + hash(h * 7 + p) * 0.5;
                pots.put(px, 0, pz, 0, sz);
                bushes.put(px, 0.22 * sz, pz, h * 9 + p, 0.62 * sz, 0.7 * sz, 0.62 * sz);
                under.put(px, 0.02, pz, 0, 0.95 * sz, 1, 0.95 * sz);
              }
            else if (h < 0.86) what(units, 1, 2, side > 0 ? PI / 2 : -PI / 2);
          } else if (r.theme === "tin") {
            if (h < 0.4) what(vents, 0.9 + hash(h) * 0.5, 1.3);
            else if (h < 0.62) what(units, 1.05, 2, side > 0 ? PI / 2 : -PI / 2);
            else if (h < 0.75) what(tanks, 0.85, 3, 0);
          } else if (r.theme === "garden") {
            if (h < 0.72) {
              beds.put(side * 5.9, 0, z, 0, 1);
              under.put(side * 5.9, 0.02, z, 0, 2.3, 1, 3.6);
              for (let p = 0; p < 3; p++) bushes.put(side * 5.9 + (hash(h + p) - 0.5) * 0.5, 0.38, z - 0.85 + p * 0.85, h * 20 + p, 0.85 + hash(h * 3 + p) * 0.5);
            } else what(pots, 1.5, 0.9);
            // A string of lamps from post to post.
            if (z < s.dist + 90)
              for (let b = 0; b < 6; b++) {
                const u = b / 6, bz = z + u * 4.6, by = 2.75 - sin(u * PI) * 0.3;
                bulbs.put(side * 4.35, by, bz);
                glows?.put(side * 4.35, by, bz);
              }
            caps.put(side * 4.35, 0, z, 0, 0.09, 2.8, 0.09, "#6b5846");
          } else if (h < 0.3) what(sacks, 1, 1.7);
          else if (h < 0.7) what(bars, 1.15, 1.2);
          else if (h < 0.8) what(tanks, 0.85, 3, 0);
        }
      }
    }
    /* what is in the way */
    for (const w of s.rows) {
      if (w.z < from || w.z > to) continue;
      w.cells.forEach((c, lane) => {
        if (c === "none") return;
        const same = w.cells.every((q) => q === c);
        const kind = (w.look + (same ? 0 : lane)) % 3;
        things[c][kind].put(laneX(lane), 0, w.z + (c === "block" ? 0.85 : 0));
        if (c === "high" && kind === 0) wash.put(laneX(lane), 0, w.z);
        under.put(laneX(lane), 0.02, w.z + (c === "block" ? 0.85 : 0), 0, c === "block" ? 3.6 : 3.1, 1, c === "block" ? 3 : c === "low" ? 1.5 : 0.9);
      });
    }
    for (const d of s.decks) {
      if (d.z1 < from || d.z0 > to) continue;
      const a = d.z0 + (d.ramp ? RAMP : 0);
      decks.put(laneX(d.lane), DECK_H, a, 0, 2.42, DECK_H, d.z1 - a);
      if (d.ramp) ramps.put(laneX(d.lane), 0, d.z0);
      else fronts.put(laneX(d.lane), 0, d.z0 - 0.02);
      under.put(laneX(d.lane), 0.02, (d.z0 + d.z1) / 2, 0, 3.7, 1, d.z1 - d.z0 + 1.4);
    }
    /* the town: lower roofs next door, taller blocks behind, towers in the haze. Each quarter has its own. */
    const S = 17, first = floor((s.dist - 30) / S);
    for (let i = first; i < first + (low ? 15 : 19); i++) {
      const q = quarterAt(i * S), tones = TONES[q], river = q === WATER ? riverSide(i * S) : 0;
      for (const side of [1, -1]) {
        const h = hash(i * 7 + side * 3.3), h2 = hash(i * 13 + side * 9.1), h3 = hash(i * 19 + side * 5.7), near = i < first + 11;
        if (side === river) {
          // The far bank, small and pale; boats between.
          const bx = side * (150 + h * 14), bt = -9 + h2 * 13, bw = 15 + h * 8;
          walls.put(bx, bt, i * S + h * 5, 0, 16, bt - STREET, bw, tones[floor(h * tones.length)]);
          if (h3 < 0.55) gables.put(bx, bt, i * S + h * 5, PI / 2, bw, 3.4, 16, tileC[floor(h2 * 3)]);
          else if (h3 > 0.86 && !low) domes.put(bx, bt, i * S + h * 5, 0, 5);
          if (i % 3 === 0) boats.put(side * (34 + h * 70), STREET + 0.1, i * S + h2 * 16, (h3 - 0.5) * 0.7 + (h > 0.5 ? PI : 0), 1.1 + h2 * 0.5);
          if (h3 > 0.35 && near) crowns.put(side * (EDGE + 4.2), -5.4 + h * 1.6, i * S + h2 * 8, h * 6, 3.3 + h2 * 1.2);
          continue;
        }
        const w = 11 + h * 6, d = 11 + h * 4.5, x = side * (EDGE + 5 + w / 2), z = i * S + h2 * 3;
        const topY = q === NEW ? (h3 < 0.5 ? -1.1 - h2 * 0.7 : -3.2 - h2 * 4.5) : q === MARKET ? -2.8 - h2 * 3.6 : -3.5 - h2 * 9;
        walls.put(x, topY, z, 0, w, topY - STREET, d, tones[floor(h * tones.length)]);
        const y = topY + 0.02, ix = side * (EDGE + 7.2 + h2 * 2);
        if (q === NEW) {
          if (h3 < 0.5) {
            poolRims.put(x, y, z);
            poolWater.put(x, y + 0.36, z);
            if (near) for (const pz of [-3.2, 0.4]) lounges.put(x - side * 4.5, y, z + pz, side > 0 ? PI / 2 : -PI / 2, 1);
          } else if (near) {
            walls.put(x + side * 1.5, topY + 3.2, z, 0, 5.5, 3.2, 6, tones[floor(h3 * tones.length)]);
            if (!low) units.put(ix, y, z - 3.4, side * 1.57, 1.3);
            if (h > 0.4) panels.put(ix, y, z + 3, side * 0.5, 1.15);
          }
        } else if (q === MARKET && near) {
          awnings.put(x - side * 1.2, y, z - 1, side * PI * 0.5, 1, 1, 1, CLOTH[floor(h * CLOTH.length)]);
          awningPoles.put(x - side * 1.2, y, z - 1, side * PI * 0.5);
          stalls.put(x - side * 2.4, y, z - 1, side * PI * 0.5);
          if (h3 > 0.55) {
            const at = [x + side * 0.5, topY, z + 4.6, side * 0.42] as const;
            signs[floor(h2 * signs.length)].stock.put(...at);
            signLegs.put(...at);
          }
        } else if (h3 < 0.34) gables.put(x, topY, z, h3 < 0.17 ? 0 : PI / 2, h3 < 0.17 ? w : d, 2.6 + h * 1.6, h3 < 0.17 ? d : w, tileC[floor(h2 * 3)]);
        else if (!low && near) {
          // A room on the roof, and what people keep up there.
          if (h3 < 0.62) walls.put(x + side * 2, topY + 2.7, z + d * 0.22, 0, 4.2, 2.7, 3.6, tones[floor(h3 * tones.length)]);
          if (h > 0.66) panels.put(ix, y, z - 1.5, side * 0.5, 1.15);
          else if (h > 0.36) tanks.put(ix, y, z, 0, 1);
          else linen.put(ix, y, z - 1, side * 0.4 + PI / 2, 1.1);
          if (h2 > 0.5) for (let b = 0; b < 3; b++) bushes.put(ix + side * (1.8 + b * 0.9), y, z - d * 0.32 + b * 0.4, h * 9 + b, 1 + hash(h2 * 9 + b) * 0.7);
        }
        // Trees in the lane between, their crowns just over the wall.
        if (near && q !== NEW && hash(i * 23 + side) > (q === MARKET ? 0.72 : 0.5)) crowns.put(side * (EDGE + 2.6 + h * 0.7), -1.5 + h2 * 1.5, i * S + 7 + h3 * 5, h * 6, 2.5 + h3 * 1.1, 2.2 + h * 0.9);
        const far = 20 + h2 * 20, ty = (q === NEW ? 9 : 2) + hash(i * 3 + side) * (q === NEW ? 26 : 13) - 4, fx = side * (EDGE + 24 + far / 2), fz = i * S + h * 9, fw = 13 + h * 8;
        walls.put(fx, ty, fz, 0, fw, ty - STREET, 13, tones[floor(h2 * tones.length)]);
        if (q === NEW) {
          if (h2 > 0.35) walls.put(fx, ty + 5, fz, 0, fw * 0.62, 5.2, 8.5, tones[floor(h3 * tones.length)]);
          if (!low && h3 > 0.6) masts.put(fx, ty + (h2 > 0.35 ? 4.9 : 0), fz, h * 3, 0.8);
        } else if (h2 < 0.36) gables.put(fx, ty, fz, 0, fw, 3.4 + h * 2, 13, tileC[floor(h * 3)]);
        else if (h2 < 0.68) {
          walls.put(fx + side * 1.5, ty + 3.4, fz, 0, fw * 0.55, 3.6, 8, tones[floor(h3 * tones.length)]);
          if (!low && h3 > 0.5) masts.put(fx, ty + 3.3, fz, h * 3, 0.7);
        } else if (h2 > 0.93 && !low) domes.put(fx, ty, fz, 0, 4.2);
        if (i % 2 === 0) {
          // Towers step in as they rise, and end in a mast.
          const tw = 14 + h * 14, tt = (q === NEW ? 30 : 16) + h2 * 38, tx = side * (78 + h * 60), tz = i * S + h2 * 20, c = tones[floor(h * tones.length)];
          walls.put(tx, tt * 0.72, tz, 0, tw, tt * 0.72 - STREET, tw, c);
          walls.put(tx, tt, tz, 0, tw * 0.7, tt * 0.3, tw * 0.7, c);
          if (h3 > 0.4) {
            walls.put(tx, tt + 4, tz, 0, tw * 0.36, 4.2, tw * 0.36, c);
            if (!low) masts.put(tx, tt + 3.9, tz, 0, 1.2);
          }
        }
        if (q === NEW && i % 9 === 4 && side === 1) cranes.put(side * (46 + h * 8), 0, i * S + 6, side * 2.2 + h);
      }
      // The wall along the river.
      if (river) quays.put(river * 16.4, STREET + 3.4, i * S, 0, 1.6, 3.4, S);
    }
    // And at the end of the view.
    for (let i = 0; i < 12; i++) {
      const base = floor(s.dist / 60) * 60, h = hash(i * 5 + floor(s.dist / 240)), x = (i - 5.5) * 27, t = 8 + h * 42 + abs(x) * 0.08, z = base + 300 + h * 40, tones = TONES[quarterAt(z)], c = tones[floor(h * tones.length)];
      walls.put(x, t * 0.75, z, 0, 17 + h * 10, t * 0.75 - STREET, 16, c);
      walls.put(x, t, z, 0, 10 + h * 7, t * 0.27, 11, c);
    }
    // Each 500 metres has its clock tower, now on one side, now on the other. You see it long before you pass it.
    for (let m = max(1, floor((s.dist - 20) / 500)); m * 500 < s.dist + 340; m++) {
      const side = m % 2 ? 1 : -1, x = side * 21;
      if (m * 500 < s.dist - 20) continue;
      towers.put(x, 11, m * 500);
      faces.put(x, 7.0, m * 500 - 3.06);
    }
    for (const g of s.gaps) if (g.z > from && g.z < to) flags.put(0, 0, g.z - 1.1);
    for (const st of [...Object.values(roofs), walls, rims, caps, tanks, pots, dishes, vents, units, sacks, beds, bars, bushes, gables, domes, masts, panels, towers, faces, flags, wash, linen, crowns, poolRims, poolWater, lounges, cranes, awnings, awningPoles, stalls, ...signs.map((x) => x.stock), signLegs, boats, quays, ...Object.values(things).flat(), under, decks, ramps, fronts, bulbs]) st.done();
    glows?.done();
    laid = floor(s.dist / 5);
    laidFor = s;
  }

  /* ================================================================== */
  /* The light of the hour                                               */
  /* ================================================================== */

  const A = new THREE.Color(), B = new THREE.Color(), sunDir = new V3();
  const mix = (a: string, b: string, k: number, into: THREE.Color) => into.copy(A.set(a)).lerp(B.set(b), k);
  function light(seconds: number) {
    let i = 0;
    while (i < HOURS.length - 2 && HOURS[i + 1].at < seconds) i++;
    const a = HOURS[i], b = HOURS[i + 1], raw = min(1, max(0, (seconds - a.at) / (b.at - a.at))), k = raw * raw * (3 - 2 * raw), num = (x: number, y: number) => x + (y - x) * k;
    // The sun goes down in the west and the moon is already up in the east: fade one out before the other comes in.
    const swap = i === HOURS.length - 2, moon = swap && raw > 0.5, dim = swap ? abs(raw - 0.5) * 2 : 1, [e, z] = swap ? (moon ? b.sun : a.sun) : [num(a.sun[0], b.sun[0]), num(a.sun[1], b.sun[1])];
    const el = (e * PI) / 180, az = (z * PI) / 180;
    sunDir.set(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    sun.color.set(swap ? (moon ? b : a).sunColor : PLAIN);
    if (!swap) mix(a.sunColor, b.sunColor, k, sun.color);
    sun.intensity = (swap ? (moon ? b : a).sunPower : num(a.sunPower, b.sunPower)) * dim;
    mix(a.sky[0], b.sky[0], k, skyU.uTop.value);
    mix(a.sky[1], b.sky[1], k, skyU.uMid.value);
    mix(a.sky[2], b.sky[2], k, skyU.uLow.value);
    skyU.uSunC.value.copy(sun.color).multiplyScalar(dim);
    skyU.uSun.value.copy(sunDir);
    hemi.color.copy(skyU.uMid.value).lerp(A.set("#ffffff"), 0.45);
    mix(a.ground, b.ground, k, hemi.groundColor);
    hemi.intensity = num(a.fill, b.fill);
    mix(a.haze, b.haze, k, fog.color);
    shared.uNight.value = num(a.night, b.night);
    shared.uSkyC.value.copy(skyU.uMid.value);
    mix(a.glow, b.glow, k, shared.uGlow.value).convertLinearToSRGB(); // mixed in after the picture's own colour curve
    shared.uSunD.value.copy(sunDir);
    shared.uClock.value = 6.5 + (seconds / 180) * 14; // the town's clock: half past six to half past eight in the evening
    gl.toneMappingExposure = num(a.exposure, b.exposure);
    const n = shared.uNight.value;
    (bulbs.mesh.material as THREE.MeshBasicMaterial).color.set("#ffd9a0").multiplyScalar(0.55 + n * 1.6);
    if (glows) (glows.mesh.material as THREE.MeshBasicMaterial).opacity = n * 0.65;
    dustU.color.value.set("#d8c9b4").multiplyScalar(1 - n * 0.62);
  }

  /* ================================================================== */
  /* Every picture                                                       */
  /* ================================================================== */

  /** 1: the camera looks at the runner and the town, for the screens before and after a run. 0: behind the runner. */
  let show = 1, wantShow = 1, offAt = NaN, facing = 0, meet = true;
  let time = 0, over = false, narrow = false, camX = 0, camY = 0, shake = 0, dip = 0, seenTheRun: RunState | null = null, foot = 0;
  const seat = new V3(), look = new V3(), aside = new V3();
  const scared = new Map<number, number>();

  function react(s: RunState, events: RunEvent[]) {
    const x = heroX(s), z = s.dist;
    for (const e of events) {
      if (e === "land") {
        throwDust(x, s.y + 0.05, z, 7, { wide: 1.6, size: 0.34 });
        dip = 1;
      } else if (e === "jump") throwDust(x, s.y + 0.03, z - 0.2, 4, { size: 0.26 });
      else if (e === "slide") throwDust(x, s.y + 0.05, z + 0.3, 6, { size: 0.3, fwd: s.speed * 0.3 });
      else if (e === "coin") throwDust(x, s.y + 1.1, z + 0.5, 4, { gold: true, size: 0.1, up: 2.6, wide: 1.6, fwd: s.speed * 0.8, a: 1, life: 0.4 });
      else if (e === "power" || e === "saved") throwDust(x, s.y + 1, z + 0.4, 14, { gold: true, size: 0.13, up: 3.4, wide: 2.6, fwd: s.speed * 0.8, a: 1, life: 0.6 });
      else if (e === "stumble") {
        shake = 0.6;
        throwDust(x, s.y + 0.4, z + 0.4, 6, { size: 0.35 });
      }
    }
    if (s.crashed) {
      shake = 1;
      throwDust(x, s.y + 0.5, z + 0.5, 12, { size: 0.5, wide: 2.4 });
    }
  }
  /** Sideways place, sliding from lane to lane. */
  const heroX = (s: RunState) => {
    const t = min(1, s.laneT / 9), k = o.calm() ? 1 : 1 - (1 - t) ** 3;
    return laneX(s.fromLane) + (laneX(s.lane) - laneX(s.fromLane)) * k;
  };

  /** `s` is the run at this exact moment; `events` what happened since the last picture. */
  function frame(s: RunState, dt: number, running: boolean, base: RunState = s, events: RunEvent[] = []) {
    const calm = o.calm();
    time += dt;
    shared.uT.value = time % 1000;
    if (floor(s.dist / 5) !== laid || laidFor !== base) layOut2(s, base);
    react(s, events);
    light(s.tick / 60);
    const x = heroX(s), z = s.dist, v = running ? s.speed : 0;

    /* the runner */
    hero.group.position.set(x, s.y, z);
    // Before the start he stands and faces you; when it is time he turns and goes.
    meet = !!wantShow && !running && !s.crashed;
    const face = meet ? 2.28 : 0;
    facing = calm ? face : facing + (face - facing) * (1 - Math.exp(-dt * 7));
    hero.group.rotation.y = facing + (calm ? 0 : (laneX(s.lane) - x) * 0.26 * (s.crashed ? 0 : 1));
    hero.group.rotation.z = calm ? 0 : -(laneX(s.lane) - x) * 0.1;
    hero.animate(s, dt, running && !s.crashed, calm);
    hero.group.visible = !(s.safe > 0 && s.safe % 10 < 4 && !s.power.kite); // blinking: nothing can hit you
    let floorY = 0;
    for (const d of s.decks) if (d.lane === s.lane && z >= d.z0 && z <= d.z1) floorY = max(floorY, d.ramp ? DECK_H * min(1, (z - d.z0) / RAMP) : DECK_H);
    const gone = s.gaps.some((g) => z > g.z && z < g.z + g.len);
    spot.visible = !gone;
    const lift = max(0, s.y - floorY);
    spot.position.set(x, floorY + 0.025, z);
    spot.scale.setScalar(max(0.35, 1 - lift * 0.22));
    (spot.material as THREE.MeshBasicMaterial).opacity = 0.55 * max(0.25, 1 - lift * 0.25);
    wing.visible = s.power.kite > 0;
    if (wing.visible) {
      wing.position.set(x, s.y + 2.25 + sin(time * 5) * 0.05, z + 0.25);
      wing.rotation.z = -(laneX(s.lane) - x) * 0.3 + sin(time * 3) * 0.06;
    }
    guard.visible = s.power.umbrella;
    guard.position.set(x, s.y + 0.95, z);
    if (running && !s.air && s.slide === 0 && !low) {
      const f = floor(hero.stride() * 2);
      if (f !== foot) {
        foot = f;
        if (v > 14) throwDust(x + (f ? 0.1 : -0.1), s.y + 0.03, z - 0.25, 1, { size: 0.2, a: 0.22 });
      }
    }
    if (running && s.slide > 0 && !s.air && Math.random() < dt * 40) throwDust(x, s.y + 0.04, z + 0.4, 1, { size: 0.28, fwd: v * 0.4 });

    /* coins turn, gifts bob */
    const spin = time * 3.2;
    for (const c of s.coinList) {
      if (c.taken || c.z < z - 3) continue;
      if (c.z > z + 85) break;
      let cx = laneX(c.lane), cy = c.y, cz = c.z;
      if (s.power.magnet > 0 && c.z < z + 11) {
        const k = min(1, (z + 11 - c.z) / 9) ** 2;
        cx += (x - cx) * k;
        cy += (s.y + 1 - cy) * k;
        cz -= 0;
      }
      coins.put(cx, cy, cz, spin + c.z * 0.4);
    }
    coins.done();
    for (const p of s.pickups) {
      if (p.taken || p.z < z - 3 || p.z > z + 110) continue;
      const y = p.y + 0.35 + (calm ? 0 : sin(time * 2.6 + p.z) * 0.12);
      gift[p.kind].put(laneX(p.lane), y, p.z, time * 1.8);
      halo.put(laneX(p.lane), y, p.z + 0.2, 0, 1, 1, 1, { kite: "#ff9a6a", magnet: "#ff7a6a", umbrella: "#5ff0dc", double: "#8cf09a" }[p.kind]);
    }
    for (const g of Object.values(gift)) g.done();
    halo.done();

    /* birds */
    const nest = 31;
    for (let i = floor((z - 20) / nest); i * nest < z + 95; i++) {
      if (hash(i * 3.7) < 0.35) continue;
      const side = hash(i * 9.1) < 0.5 ? 1 : -1, bz = i * nest + 9;
      if (bz - z < 17 && !scared.has(i) && running) scared.set(i, time);
      const t0 = scared.get(i), up = t0 === undefined ? 0 : time - t0;
      if (up > 5) continue;
      for (let b = 0; b < 4; b++) {
        const q = hash(i * 5 + b), fly = max(0, up - q * 0.25);
        birds.put(side * (EDGE + fly * (2 + q * 3)), 1.05 + fly * (3.4 + q * 2.4), bz + b * 0.55 + fly * (9 + q * 5), side * fly * 0.4 + (fly ? 0 : q * 3), 1);
      }
    }
    birds.done();
    if (scared.size > 40) scared.clear();

    /* dust */
    dust.forEach((d, i) => {
      d.age += dt;
      const k = d.age / d.life;
      if (k >= 1) return dustLook.setXY(i, 0, 0);
      d.vy -= d.g * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      dustAt.setXYZW(i, d.x, d.y, d.z, d.size * (d.gold ? 1 - k * 0.6 : 0.6 + k * 1.3));
      dustLook.setXY(i, (1 - k) * d.a, d.gold);
    });
    dustAt.needsUpdate = dustLook.needsUpdate = true;

    /* the camera: behind and above, following most of the way to the side, a little up with you */
    if (seenTheRun !== base) {
      seenTheRun = base;
      camX = x * 0.7;
      camY = s.y;
      scared.clear();
    }
    const ease = (r: number) => (calm ? 1 : 1 - Math.exp(-dt * r));
    camX += (x * 0.72 - camX) * ease(9);
    camY += (s.y * (s.power.kite ? 0.8 : 0.55) - camY) * ease(s.y > camY ? 5 : 7);
    dip *= Math.exp(-dt * 10);
    shake *= Math.exp(-dt * 7);
    const back = narrow ? 5.9 : 5.3, hop = calm ? 0 : dip * 0.11;
    seat.set(camX, 3.15 + camY - hop, z - back);
    look.set(camX * 0.86 + x * 0.1, 1.15 + camY * 0.92 - hop * 0.5, z + 5.2);
    if (!calm && shake > 0.01) {
      seat.x += sin(time * 71) * shake * 0.12;
      seat.y += sin(time * 93) * shake * 0.1;
    }
    show = calm ? wantShow : show + (wantShow - show) * (1 - Math.exp(-dt * 3.2));
    if (abs(show - wantShow) < 0.002) show = wantShow;
    if (show > 0) {
      // Low and to one side, drifting slowly, with the way ahead in view.
      const k = show * show * (3 - 2 * show), a = 0.62 + (calm ? 0 : sin(time * 0.22) * 0.16), R = meet ? (narrow ? 3.5 : 3.1) : narrow ? 4.3 : 4.0;
      seat.lerp(aside.set(x + sin(a) * R, s.y + 1.5 + (calm ? 0 : sin(time * 0.31) * 0.06), z - cos(a) * R), k);
      look.lerp(meet ? aside.set(x - (narrow ? 0.12 : 0.3), s.y + 1.1, z + (narrow ? 0.5 : 1.4)) : aside.set(x - 0.5, s.y + 1.35, z + 2.2), k);
    }
    // Leave room for the words: the picture moves up on a tall screen and to the right on a wide one.
    if (offAt !== show) {
      offAt = show;
      const w = o.host.clientWidth || 1, h = o.host.clientHeight || 1;
      if (show) cam.setViewOffset(w, h, narrow ? 0 : -w * 0.17 * show, narrow ? h * 0.27 * show : 0, w, h);
      else cam.clearViewOffset();
    }
    cam.position.copy(seat);
    cam.lookAt(look);
    if (!calm) cam.rotateZ((x - camX) * 0.008);
    const fov = (narrow ? 70 : 58) - (meet ? 14 : 0) + (calm ? 0 : min(1, max(0, (v - 12) / 14)) * 8 + (s.power.kite ? 4 : 0));
    if (abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * ease(3);
      cam.updateProjectionMatrix();
    }
    // From nothing at a jog to full at top speed, coming and going gently.
    fast += ((running && !s.crashed ? min(1, max(0, (v - 13) / 13)) : 0) - fast) * ease(4);
    dome.position.copy(cam.position);
    street.position.z = z + 200;
    // Move the shadow's window in whole steps of its own dots, or edges would crawl.
    const g = 0.4;
    sun.target.position.set(0, 0, floor((z + 7) / g) * g);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 55);
    draw();
  }
  function layOut2(s: RunState, base: RunState) {
    layOut(s);
    laidFor = base;
  }
  /* ---- High only: what stands on the roof seen again in the puddles, and speed at the edges of the picture ---- */
  const mirror = high && !o.software ? { to: new THREE.WebGLRenderTarget(384, 384, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera(), plane: new THREE.Plane(), clip: new THREE.Vector4(), on: true } : null;
  shared.uMir.value = mirror?.to.texture ?? null;
  const flats = [...Object.values(roofs).map((x) => x.mesh), under.mesh, spot, caps.mesh];
  function reflectInPuddles() {
    if (!mirror?.on || show > 0.5) return void (shared.uMirOn.value = 0);
    const m = mirror.cam;
    m.copy(cam, false);
    m.clearViewOffset();
    m.position.set(cam.position.x, -cam.position.y, cam.position.z);
    m.up.set(0, -1, 0);
    m.lookAt(look.x, -look.y, look.z);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(cam.projectionMatrix);
    shared.uMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // Nothing below the roof may show: bend the near side of the view to lie on the roof (Lengyel's oblique near plane).
    const pl = mirror.plane.set(new V3(0, 1, 0), 0).applyMatrix4(m.matrixWorldInverse), c = mirror.clip.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = m.projectionMatrix.elements;
    const qx = (Math.sign(c.x) + e[8]) / e[0], qy = (Math.sign(c.y) + e[9]) / e[5], qw = (1 + e[10]) / e[14];
    c.multiplyScalar(2 / (c.x * qx + c.y * qy - c.z + c.w * qw));
    e[2] = c.x;
    e[6] = c.y;
    e[10] = c.z + 1;
    e[14] = c.w;
    for (const f of flats) f.visible = false;
    shared.uMirOn.value = 0;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(mirror.to);
    gl.clear();
    gl.render(scene, m);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = true;
    for (const f of flats) f.visible = true;
    shared.uMirOn.value = 1;
  }
  /**
   * The finished picture is copied and laid over itself once: stretched
   * outwards at the edges while running fast, never over the runner or the
   * way ahead, and with a little light spilling from what is bright.
   */
  const lens = high && !o.software ? (() => {
    const copy = new THREE.FramebufferTexture(4, 4);
    copy.minFilter = THREE.LinearMipmapLinearFilter;
    copy.magFilter = THREE.LinearFilter;
    copy.generateMipmaps = true;
    const u = { map: { value: copy }, uFast: { value: 0 }, uAt: { value: new THREE.Vector2(0.5, 0.6) }, uWide: { value: 1 } };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: u, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: `varying vec2 v; uniform sampler2D map; uniform float uFast, uWide; uniform vec2 uAt;
        void main() {
          vec2 from = v - uAt; float r = length(from * vec2(uWide, 1.)), k = uFast * smoothstep(.36, 1., r) * .042;
          vec3 c = texture2D(map, v).rgb;
          if (k > .0004) { for (int i = 1; i < 9; i++) c += texture2D(map, v - from * k * float(i) / 8.).rgb; c /= 9.; }
          vec3 spill = max(vec3(0.), textureLod(map, v, 3.5).rgb - .80) + max(vec3(0.), textureLod(map, v, 5.).rgb - .74);
          gl_FragColor = vec4(c + spill * .35 * (1. - c), 1.);
        }`,
    }));
    quad.frustumCulled = false;
    const own = new THREE.Scene(), eye = new THREE.Camera(), dot = new THREE.Vector2();
    own.add(quad);
    return {
      on: true,
      draw(fast: number) {
        gl.getDrawingBufferSize(dot);
        if (copy.image.width !== dot.x || copy.image.height !== dot.y) {
          copy.dispose();
          copy.image.width = dot.x;
          copy.image.height = dot.y;
          copy.needsUpdate = true;
        }
        gl.copyFramebufferToTexture(copy);
        u.uFast.value = fast;
        u.uWide.value = dot.x / dot.y;
        const keep = gl.autoClear;
        gl.autoClear = false;
        gl.render(own, eye);
        gl.autoClear = keep;
      },
      dispose() {
        copy.dispose();
        quad.geometry.dispose();
        quad.material.dispose();
      },
    };
  })() : null;
  let fast = 0;
  function draw() {
    gl.info.reset();
    reflectInPuddles();
    gl.render(scene, cam);
    if (lens?.on) lens.draw(o.blur() && !o.calm() ? fast : 0);
  }

  const size = () => {
    const w = o.host.clientWidth || 1, h = o.host.clientHeight || 1;
    gl.setSize(w, h, false);
    mirror?.to.setSize(floor(w * sharp * 0.4), floor(h * sharp * 0.4));
    cam.aspect = w / h;
    narrow = w < h;
    offAt = NaN;
    cam.fov = narrow ? 70 : 58;
    cam.updateProjectionMatrix();
  };
  size();
  const watch = new ResizeObserver(size);
  watch.observe(o.host);
  const lost = (e: Event) => {
    e.preventDefault();
    o.onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  const soften = (to: number) => () => {
    if (sharp <= to + 0.01) return false;
    sharp = max(to, sharp * 0.84);
    gl.setPixelRatio(sharp);
    size();
    return true;
  };
  // The least missed goes first.
  const steps = [() => {
    if (!mirror?.on) return false;
    mirror.on = false;
    return true;
  }, soften(1.1), soften(low ? 0.7 : 0.85), () => {
    if (!lens?.on) return false;
    lens.on = false;
    return true;
  }, soften(o.software ? 0.4 : 0.65)];
  const lighten = () => steps.some((f) => f());
  let cost = 0;

  return {
    canvas,
    scene,
    frame,
    /** A new size empties the canvas, so it is filled again at once: no blank picture in between. */
    lighten() {
      if (!lighten()) return false;
      draw();
      return true;
    },
    /** Before and after a run the camera steps aside; `now` skips the walk there. */
    stepAside(yes: boolean, now = false) {
      wantShow = yes ? 1 : 0;
      if (now) show = wantShow;
    },
    /** Compile everything while nobody is running yet, a little at a time. */
    async prepare(s: RunState) {
      const breath = () => new Promise<void>((done) => setTimeout(done, 0));
      canvas.style.visibility = "hidden";
      frame(s, 0, false);
      gl.compile(scene, cam);
      await breath();
      if (over) return;
      frame(s, 0, false);
      canvas.style.visibility = "";
    },
    /** Give things up until one picture fits in `budget` ms. */
    async tune(budget: number) {
      const g = gl.getContext(), dot = new Uint8Array(4), one = () => {
        const t = performance.now();
        draw();
        g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, dot);
        return performance.now() - t;
      };
      for (let tries = 0; tries < 6 && !over; tries++) {
        one();
        cost = min(one(), one());
        if (cost <= budget || !lighten()) return;
        await new Promise<void>((done) => setTimeout(done, 0));
      }
    },
    info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, sharp, cost, hero: hero.here() }),
    dispose() {
      over = true;
      hero.free();
      watch.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      scene.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
        if ((x as THREE.InstancedMesh).isInstancedMesh) (x as THREE.InstancedMesh).dispose();
      });
      signs.forEach((x) => x.map.dispose());
      for (const t of [terrace, slab, lawn, tin]) {
        t.map.dispose();
        t.normalMap.dispose();
      }
      shared.uNoise.value.dispose();
      dustU.map.value.dispose();
      mirror?.to.dispose();
      lens?.dispose();
      TONE.tonemapping_pars_fragment = TONE.plainTone;
      gl.dispose();
      gl.forceContextLoss();
      canvas.remove();
    },
  };
}
export type RunnerWorld = ReturnType<typeof createRunnerWorld>;
