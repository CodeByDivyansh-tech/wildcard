/* Draws the hall: everything that is seen, nothing that decides. */
import * as THREE from "three";
import { buildHall, buildBeam, buildHook, buildColumns, floorY as hallFloor, POOL, SUN, rnd, reseed, Bag, T, type Bags } from "./hall";
import { buildShip, buildYard, craneLegs, shipPosts, yardPosts } from "./places";
import { buildTruck, buildWheel, buildScrap, weld, WHEELS } from "./truck";
import { forget, U, HEAD, LIGHT, surf, leaves, sea as seaMaterial, SKY, SKY_IN, water as waterMaterial, material, setShading, TRUCKS } from "./shade";
export type PlaceId = "hall" | "yard" | "ship";
interface Setting { build: () => Bags; posts: (at: Array<[number, number]>) => Bags; light: [file: string, max: number, mean: number]; exposure: number; box: [number[], number[]] }
/** What makes each place look the way it does. The light files are worked out by tracing light round each place. */
const SETTINGS: Record<PlaceId, Setting> = {
  hall: { build: buildHall, posts: buildColumns, light: ["light-hall", 5.18359375, 1.3031139539805547], exposure: 1.38, box: [[-30, -0.4, -48], [30, 19, 48]] },
  yard: { build: buildYard, posts: yardPosts, light: ["light-yard", 5.29297, 4.48350], exposure: 0.62, box: [[-70, -0.4, -90], [70, 60, 90]] },
  ship: { build: buildShip, posts: shipPosts, light: ["light-ship", 5.36719, 4.44305], exposure: 0.62, box: [[-140, -9, -140], [140, 90, 140]] },
};
export interface PlaceLook { place: PlaceId; columns: Array<[number, number]>; mud: Array<[number, number, number]>; slope: boolean; hole: boolean }
const { sin, cos, PI, min, max, hypot } = Math;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const MAIN = 0, CAST = 1, STILL = 2, LEAF = 3;

export interface Pose { x: number; y: number; z: number; h: number; lean: number; dip: number; steer: number; roll: number; scrap: number; brake: boolean; show: boolean; power: number }
export interface Piece { x: number; y: number; z: number; a: number; b: number; id: number; s: number }
export interface Shot {
  trucks: Pose[]; pieces: Piece[]; colors: THREE.Color[]; leader: number; water: number; time: number;
  rings: Array<{ x: number; z: number; full: number }>; beam: number; hook: number; load: boolean;
  /** Your truck, so that nothing hides it; null in the menu. */
  me: Pose | null;
  gifts: Array<{ x: number; y: number; z: number; kind: number }>;
  /** How far the ship leans; how much of the storm is here, 0 to 1; scrap counts double. */
  lean: number; storm: number; gold: boolean;
}

/** `at`: where the pictures are kept. */
export async function makeLook(canvas: HTMLCanvasElement, progress: (t: string) => void, at = "/rumble/", hidden = () => false) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
  gl.toneMapping = THREE.NoToneMapping; gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.setPixelRatio(1); gl.autoClear = false;
  const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = true;
  const breathe = () => new Promise((r) => setTimeout(r, 0));

  /* ---------- pictures ---------- */
  progress("Loading…");
  const loader = new THREE.TextureLoader();
  const tx = async (f: string, srgb = false) => { const t = await loader.loadAsync(at + f + ".jpg"); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = min(6, gl.capabilities.getMaxAnisotropy()); t.flipY = true; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const pair = async (n: string) => ({ a: await tx(n + "_a", true), n: await tx(n + "_n") });
  const [floor, wall, rust, brick, wood, flake, caustic, ripple] = await Promise.all([pair("floor"), pair("wall"), pair("rust"), pair("brick"), pair("wood"), tx("flake"), tx("caustic"), tx("ripple")]);
  Object.assign(U.tF, { value: flake }); U.tCau.value = caustic; U.tRip.value = ripple; U.tRA.value = rust.a; U.tRN.value = rust.n;
  const lights = new Map<PlaceId, THREE.Data3DTexture>();
  /** The bounced light of a place: 492 small slices laid out on one picture. */
  async function lightOf(p: PlaceId) {
    const had = lights.get(p); if (had) return had;
    const img = await new THREE.ImageLoader().loadAsync(at + SETTINGS[p].light[0] + ".png"), c = document.createElement("canvas"); c.width = 624; c.height = 820; const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, 624, 820).data, o = new Uint8Array(52 * 20 * 492 * 4);
    for (let i = 0; i < 492; i++) for (let y = 0; y < 20; y++) { const s = (((i / 12) | 0) * 20 + y) * 624 * 4 + (i % 12) * 52 * 4; o.set(d.subarray(s, s + 208), (i * 20 + y) * 208); }
    const t = new THREE.Data3DTexture(o, 52, 20, 492); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; lights.set(p, t); return t;
  }
  { // Race numbers 1 to 8 on weathered plates.
    const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const g = c.getContext("2d")!;
    for (let i = 0; i < 8; i++) { const x = (i % 4) * 256, y = ((i / 4) | 0) * 128; g.fillStyle = "#ded5bd"; g.fillRect(x, y, 256, 128); g.fillStyle = "#1c1a18"; g.font = "800 112px 'Anek Latin',system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("0" + (i + 1), x + 128, y + 72); g.save(); g.beginPath(); g.rect(x, y, 256, 128); g.clip(); g.globalAlpha = 0.45; for (let j = 0; j < 150; j++) { g.fillStyle = ["#6b3d22", "#8f8672", "#3b2a1f"][j % 3]; g.beginPath(); g.arc(x + Math.random() * 256, y + Math.random() * 128, Math.random() ** 4 * 9 + 0.6, 0, 7); g.fill(); } g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; U.tNo.value = t;
  }

  /* ---------- the hall ---------- */
  const paint = (hex: string, cover: number, more = {}) => surf({ kind: "paint", paint: hex, cover, ...more });
  const M: Record<string, THREE.Material> = {
    floor: surf({ kind: "floor", ...floor }), wall: surf({ kind: "stone", ...wall, tile: 5, bump: 0.9, dust: 0.3 }), brick: surf({ kind: "stone", ...brick, tile: 2.4 }), rubble: surf({ kind: "stone", ...floor, tile: 1.7, dust: 0.5 }), wood: surf({ kind: "stone", ...wood, tile: 2, bump: 0.8, dust: 0.15 }),
    green: paint("#50605a", 0.4), yellow: paint("#b98a1e", 0.34), red: paint("#7c2a1c", 0.42), blue: paint("#2d4f63", 0.42), dark: paint("#1d1d1c", 0.36), white: paint("#c9c6ba", 0.2), rubber: paint("#191817", 0), corr: paint("#77756c", 0.62, { side: THREE.DoubleSide }), rust: surf({ kind: "rust" }), steel: surf({ kind: "steel" }),
    glass: material({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U, vertexShader: "varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }", fragmentShader: HEAD + "uniform sampler2D tF; varying vec3 vW; void main(){ float d=texture2D(tF,vec2(vW.x+vW.z,vW.y)/3.).g; gl_FragColor=vec4(enc(vec3(1.5,1.52,1.44)*(.7+.5*d)).rgb,.22+.3*d); }" }),
  };
  const moving: Record<string, THREE.Material> = { yellow: paint("#b98a1e", 0.34, { moves: true }), dark: paint("#1d1d1c", 0.36, { moves: true }), rust: surf({ kind: "rust", moves: true }) };
  const put = (b: Bags, to: THREE.Object3D, mats: Record<string, THREE.Material>, layer: number) => { for (const k in b) { const m = new THREE.Mesh(b[k].geo(), mats[k] ?? M.dark); if (k !== "glass") m.layers.enable(layer); if (k === "glass") m.renderOrder = 1; m.name = k; to.add(m); } };
  let where: PlaceId | null = null, slope = true; const floorY = (x: number) => (slope ? hallFloor(x) : 0.03);
  const stage = new THREE.Group(), hallOnly = new THREE.Group(); scene.add(stage, hallOnly);
  const posts = new THREE.Group(), beam = new THREE.Group(), hook = new THREE.Group(); scene.add(posts, beam); beam.add(hook);
  put(buildBeam(), beam, moving, CAST); put(buildHook(), hook, moving, CAST);
  const legs = new THREE.Group(); put(craneLegs(), legs, moving, CAST); beam.add(legs);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: "varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }", fragmentShader: HEAD + `${SKY_IN} varying vec3 d; ${SKY} void main(){ gl_FragColor=enc(skyC(normalize(d))); }` }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
  for (const s of [-1, 1]) { const y = new THREE.Mesh(new THREE.PlaneGeometry(200, 120).rotateX(-PI / 2), new THREE.ShaderMaterial({ uniforms: {}, vertexShader: "void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: HEAD + "void main(){ gl_FragColor=enc(vec3(1.25,1.08,.82)); }" })); y.position.set(0, -0.05, s * 108.5); hallOnly.add(y); }
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 90, 90).rotateX(-PI / 2), seaMaterial()); ocean.position.y = -9; ocean.frustumCulled = false; scene.add(ocean);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 96).rotateX(-PI / 2), waterMaterial()); water.renderOrder = 2; scene.add(water);

  /* ---------- lamps ---------- */
  { const at: Array<[number, number, number, number[], number]> = [[-22.2, 2.95, -3.9, [11, 0.55, 0.22], 0.07], [-13, 13.8, -30, [26, 21, 13.5], 0.1], [13, 13.8, -30, [26, 21, 13.5], 0.1], [-13, 13.8, 18, [14, 11, 7], 0.1], [13, 13.8, 18, [20, 16, 10], 0.1]];
    const lamp = (r: number, c: number[]) => new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.ShaderMaterial({ uniforms: { c: { value: V(c[0], c[1], c[2]) } }, vertexShader: "void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: HEAD + "uniform vec3 c; void main(){ gl_FragColor=enc(c); }" }));
    for (const [x, y, z, c, r] of at) { const m = lamp(r, c); m.position.set(x, y, z); hallOnly.add(m); }
    for (const s of [-1, 1]) { const m = lamp(0.09, [14, 5, 0.7]); m.position.set(s * 17, 13.2, 1.5); beam.add(m); }
  }

  /* ---------- leaves ---------- */
  const leafMap = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!; x.scale(0.5, 0.5); x.translate(128, 250); const g = x.createLinearGradient(0, 0, 0, -240); g.addColorStop(0, "#4a5a2a"); g.addColorStop(1, "#748248"); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-60, -20, -120, -60, -108, -120); x.bezierCurveTo(-80, -116, -70, -130, -74, -176); x.bezierCurveTo(-40, -168, -24, -190, 0, -244); x.bezierCurveTo(24, -190, 40, -168, 74, -176); x.bezierCurveTo(70, -130, 80, -116, 108, -120); x.bezierCurveTo(120, -60, 60, -20, 0, 0); x.fill(); x.strokeStyle = "rgba(196,214,140,.75)"; x.lineWidth = 6; for (const [a, b] of [[0, -232], [-96, -112], [96, -112], [-64, -160], [64, -160]]) { x.beginPath(); x.moveTo(0, -12); x.quadraticCurveTo(a * 0.3, b * 0.6, a, b); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const LG = (() => { const g = new THREE.PlaneGeometry(1, 1, 2, 1).translate(0, 0.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * 0.4); g.computeVertexNormals(); return g; })();
  const leaf = (() => {
    const L: Array<[THREE.Matrix4, THREE.Color]> = [], o = new THREE.Object3D(); reseed(9);
    const add = (x: number, y: number, z: number, s: number, hang = true) => { o.position.set(x, y, z); o.rotation.set(hang ? PI - 0.5 + (rnd() - 0.5) * 1.3 : -(0.3 + rnd()), rnd() * 6.283, (rnd() - 0.5) * 0.8, "YXZ"); o.scale.setScalar(s * (0.7 + rnd() * 0.6)); o.updateMatrix(); const k = rnd(); L.push([o.matrix.clone(), new THREE.Color(0.75 + k * 0.5, 0.85 + k * 0.3, 0.6 + rnd() * 0.5)]); };
    const vine = (x: number, y: number, z: number, l: number, d: number) => { const n = Math.round(l * d), a = rnd() * 6, b = rnd() * 6; for (let i = 0; i < n; i++) { const t = rnd(); add(x + sin(t * 5 + a) * 0.22 + (rnd() - 0.5) * (0.5 - 0.35 * t), y - t * l, z + cos(t * 4 + b) * 0.3 + (rnd() - 0.5) * (0.6 - 0.4 * t), 0.17); } };
    for (let i = 0; i < 30; i++) vine(-20.6 + rnd() * 0.3, 17.3 - rnd() * 0.3, -11 + rnd() * 22, 1.4 + rnd() * 3.6, 46);
    for (let i = 0; i < 22; i++) vine(-20.4 + rnd(), 13.6 - rnd() * 0.5, -10 + rnd() * 20, 1.2 + rnd() * 4.2, 42);
    for (let i = 0; i < 22; i++) vine(-15 + rnd() * 11, 18.6 + rnd() * 1.2, -10.5 + rnd() * 3.4, 1 + rnd() * 3.6, 36);
    for (let i = 0; i < 18; i++) vine(20.4 - rnd(), 13.4, 6 + rnd() * 18, 1 + rnd() * 3.5, 40);
    for (let i = 0; i < 26; i++) { const y = rnd(); vine(-21.2 + rnd() * 0.5, 1.9 + y * 11, 0.1 + (rnd() - 0.5) * 0.9, 1.6 + rnd(), 44); }
    const weed = (x: number, z: number, n: number, s: number) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, r = rnd() ** 0.7 * s * 1.2, X = x + cos(a) * r; add(X, hallFloor(X) + rnd() * s * 0.7 * max(0, 1 - r / s / 1.4), z + sin(a) * r, s * 0.42, false); } };
    for (let i = 0; i < 46; i++) { const e = (rnd() * 4) | 0, u = rnd(); weed(e === 0 ? POOL.x0 - 0.35 - rnd() * 0.2 : e === 1 ? POOL.x1 + 0.4 + rnd() * 0.3 : POOL.x0 + u * 12, e === 2 ? POOL.z0 - 0.35 : e === 3 ? POOL.z1 + 0.35 : POOL.z0 + u * 30, 18 + ((rnd() * 22) | 0), 0.2 + rnd() * 0.3); }
    for (let i = 0; i < 50; i++) weed((rnd() < 0.5 ? -1 : 1) * (19.75 + rnd() * 0.25), -33 + rnd() * 66, 20, 0.2 + rnd() * 0.35);
    for (let i = 0; i < 40; i++) weed((rnd() < 0.5 ? -1 : 1) * (21.4 + rnd() * 2.4), -30 + rnd() * 60, 22, 0.25 + rnd() * 0.45);
    // Shuffled, so that a phone can draw the first third and still have some everywhere.
    for (let i = L.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [L[i], L[j]] = [L[j], L[i]]; }
    const m = new THREE.InstancedMesh(LG, leaves(leafMap), L.length); L.forEach(([a, c], i) => { m.setMatrixAt(i, a); m.setColorAt(i, c); }); m.frustumCulled = false; m.layers.enable(LEAF); hallOnly.add(m); return m;
  })();
  const LEAVES = leaf.count;

  /* ---------- trucks: one shape, eight colours, two levels of detail ---------- */
  progress("Welding the trucks…"); await breathe();
  const many = surf({ kind: "many", dust: 0.45, mud: 1 }), loose = surf({ kind: "many", dust: 0.1, mud: 0 }); loose.uniforms.uGlint = { value: 0 };
  const flock = (g: THREE.BufferGeometry, n: number, mat: THREE.Material) => {
    const col = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), br = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(0.95), 1); col.setUsage(THREE.DynamicDrawUsage); br.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iCol", col); g.setAttribute("iBrake", br); const m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.layers.enable(CAST); scene.add(m); return { m, col, br };
  };
  const NEAR = 3, bodyHi = flock(weld(buildTruck(0, 11)), NEAR, many), bodyLo = flock(weld(buildTruck(0, 11, true)), TRUCKS, many), wheelHi = flock(weld(buildWheel()), NEAR * 4, many), wheelLo = flock(weld(buildWheel(true)), TRUCKS * 4, many);
  const scrap = [0, 1, 2].map((i) => flock(weld(buildScrap(i)), 140, loose));
  // The two gifts: a horseshoe magnet and a round shield. Drawn large, so that they can be seen from far away.
  const gifts = [1, 2].map((k) => {
    const B: Bags = {}, bag = (n: string) => (B[n] ??= new Bag()), I = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => T(x, y, z, rx, ry, rz);
    if (k === 1) { bag("red").add(new THREE.TorusGeometry(0.42, 0.15, 8, 18, PI), I(0, 0.1), null); for (const s of [-1, 1]) { bag("red").add(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 12), I(s * 0.42, -0.05), null); bag("steel").add(new THREE.CylinderGeometry(0.155, 0.155, 0.24, 12), I(s * 0.42, -0.31), null); } }
    else { bag("blue").add(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 28), I(0, 0, 0, PI / 2), null); bag("steel").add(new THREE.TorusGeometry(0.62, 0.07, 6, 30), I(), null); bag("steel").add(new THREE.SphereGeometry(0.2, 12, 8), I(0, 0, 0.04), null); for (let i = 0; i < 8; i++) { const a = (i * PI) / 4; bag("steel").add(new THREE.SphereGeometry(0.05, 6, 4), I(cos(a) * 0.46, sin(a) * 0.46, 0.06), null); } }
    const g = weld(B); return flock(g, 12, surf({ kind: "many", dust: 0, mud: 0 }));
  });
  /** The glass round a truck that has a shield. */
  const bubble = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 24, 14), material({ transparent: true, depthWrite: false, uniforms: { uT: U.uT }, vertexShader: "varying vec3 n,v; varying float y; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); n=normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)))); v=normalize(cameraPosition-w.xyz); y=position.y; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: HEAD + "uniform float uT; varying vec3 n,v; varying float y; void main(){ float f=pow(1.-abs(dot(normalize(n),normalize(v))),2.6); float a=f*.75+.05+.10*smoothstep(.93,1.,sin(y*9.-uT*4.)); gl_FragColor=vec4(enc(vec3(.75,1.25,1.7)).rgb,a); }" }), TRUCKS); bubble.frustumCulled = false; bubble.count = 0; bubble.renderOrder = 4; bubble.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(bubble);
  const flag = (() => { const g = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.9, 6).translate(0, 0.95, 0), new THREE.ShaderMaterial({ uniforms: {}, vertexShader: "void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: HEAD + "void main(){ gl_FragColor=enc(vec3(.06)); }" }));
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.44, 10, 1).translate(-0.42, 1.64, 0), material({ side: THREE.DoubleSide, uniforms: U, vertexShader: "uniform float uT; varying vec3 vW; varying float vS; void main(){ vec3 p=position; float k=-p.x; float a=k*6.5-uT*11.; p.z+=sin(a)*.10*k; vS=cos(a); vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }", fragmentShader: HEAD + LIGHT + "varying vec3 vW; varying float vS; void main(){ vec3 a=vec3(.80,.44,.04)*(.7+.5*texture2D(tF,vW.xy*.5).r); vec3 am=ambient(vW,vec3(0.,1.,0.))*.6+ambient(vW,vec3(0.,0.,1.))*.4; gl_FragColor=enc(a*(am*.5+SUNC*sunAt(vW,vec3(0.,1.,0.),gl_FragCoord.xy)*.16+.25)*(.86+.18*vS)); }" })); cloth.layers.enable(CAST); g.add(pole, cloth); g.visible = false; scene.add(g); return g; })();

  /* ---------- rings, sparks, dust, spray ---------- */
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-PI / 2), material({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uT: U.uT, uFull: { value: 0 } }, vertexShader: "varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: HEAD + "uniform float uT,uFull; varying vec2 p; void main(){ float r=length(p),a=atan(p.y,p.x); float w=fwidth(r); float line=smoothstep(3.5-w,3.5,r)*(1.-smoothstep(3.86,3.86+w,r))*step(.28,fract(a*2.2282+uT*.35)); float in1=(1.-smoothstep(3.3*uFull-w,3.3*uFull,r)); float al=max(line*.95,in1*.30); if(al<.01) discard; gl_FragColor=vec4(enc(vec3(2.6,1.45,.16)).rgb,al); }" })); m.renderOrder = 3; m.rotation.z = -0.0341; m.visible = false; scene.add(m); return m; });
  interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s: number; grow: number; kind: number }
  const PUFFS = 90, puffs: Puff[] = [], pg = new THREE.InstancedBufferGeometry(); pg.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1); pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  const pA = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4), pB = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4); pg.setAttribute("iA", pA); pg.setAttribute("iB", pB);
  const puffMesh = new THREE.Mesh(pg, material({ transparent: true, depthWrite: false, uniforms: U, vertexShader: "attribute vec4 iA,iB; varying vec2 q; varying vec4 b; varying vec3 vW; void main(){ q=position.xy; b=iB; vec4 v=viewMatrix*vec4(iA.xyz,1.); v.xy+=q*iA.w; vW=iA.xyz; gl_Position=projectionMatrix*v; }",
    fragmentShader: HEAD + LIGHT + "varying vec2 q; varying vec4 b; varying vec3 vW; void main(){ float r=dot(q,q); if(r>1.) discard; vec3 am=ambient(vW+vec3(0.,.4,0.),vec3(0.,1.,0.))*.318+SUNC*.05; if(b.y>.5){ float n=texture2D(tF,q*.16+b.zw).b; float a=smoothstep(.35,.8,n*(1.25-r))*b.x; gl_FragColor=vec4(enc(vec3(.75,.80,.78)*am*1.5).rgb,a); return; } float n=texture2D(tF,q*.11+b.zw).r; float a=(1.-r)*(1.-r)*smoothstep(.15,.85,n+.25*(1.-r))*b.x; gl_FragColor=vec4(enc(vec3(.52,.43,.32)*am).rgb,a); }" })); puffMesh.frustumCulled = false; puffMesh.renderOrder = 5; scene.add(puffMesh);
  interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number }
  const SPARKS = 160, sparks: Spark[] = [], sg = new THREE.InstancedBufferGeometry(); sg.index = pg.index; sg.setAttribute("position", pg.attributes.position); const sA = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4), sB = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3); sg.setAttribute("iA", sA); sg.setAttribute("iB", sB);
  const sparkMesh = new THREE.Mesh(sg, material({ transparent: true, depthWrite: false, uniforms: U, vertexShader: "attribute vec4 iA; attribute vec3 iB; varying float k; varying float e; void main(){ k=iA.w; e=position.y; vec3 v=iB*(.022); vec3 c=iA.xyz-v*(position.x*.5+.5); vec3 s=normalize(cross(v,cameraPosition-c)); float d=distance(c,cameraPosition); gl_Position=projectionMatrix*viewMatrix*vec4(c+s*position.y*(.006+d*.0011),1.); }", fragmentShader: HEAD + "varying float k,e; void main(){ gl_FragColor=vec4(enc(vec3(20.*k+2.,11.*k*k+.6,3.*k*k)).rgb,1.-e*e*.6); }" })); sparkMesh.frustumCulled = false; sparkMesh.renderOrder = 6; scene.add(sparkMesh);

  // Rain: long drops round the camera, only in the storm.
  const rg = new THREE.InstancedBufferGeometry(); rg.index = pg.index; rg.setAttribute("position", pg.attributes.position); { const a = new Float32Array(420 * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random(); rg.setAttribute("iP", new THREE.InstancedBufferAttribute(a, 3)); } rg.instanceCount = 420;
  const rain = new THREE.Mesh(rg, material({ transparent: true, depthWrite: false, uniforms: U, vertexShader: "attribute vec3 iP; uniform float uT; varying float e; void main(){ vec3 b=vec3(26.,15.,26.); vec3 p=mod(iP*b-vec3(uT*5.,uT*24.,uT*2.)-cameraPosition,b)-b*.5+cameraPosition; vec3 v=normalize(vec3(5.,24.,2.)); vec3 s=normalize(cross(v,cameraPosition-p)); e=position.x; gl_Position=projectionMatrix*viewMatrix*vec4(p+v*position.y*.42+s*position.x*.007,1.); }", fragmentShader: HEAD + "uniform float uStorm; varying float e; void main(){ gl_FragColor=vec4(enc(vec3(.9,.95,1.)).rgb,.30*uStorm*(1.-e*e)); }" })); rain.frustumCulled = false; rain.renderOrder = 7; rain.visible = false; scene.add(rain);

  /* ---------- buffers ---------- */
  const HF = THREE.HalfFloatType, U8 = THREE.UnsignedByteType;
  const rt = (w: number, h: number, o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(max(2, w | 0), max(2, h | 0), { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });
  const shadowMap = (n: number) => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: U8, depthTexture: d, depthBuffer: true }); };
  let q = -1, W = 0, H = 0, main: THREE.WebGLRenderTarget, mir: THREE.WebGLRenderTarget | null = null, ao: THREE.WebGLRenderTarget | null = null, vol: THREE.WebGLRenderTarget[] = [], glow: THREE.WebGLRenderTarget[] = [], still: THREE.WebGLRenderTarget | null = null, cast: THREE.WebGLRenderTarget | null = null, stale = true;
  const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const sunCam = (l: number, t: number) => { const c = new THREE.OrthographicCamera(-l, l, t, -t, 1, 170); c.position.copy(SUN).multiplyScalar(90); c.lookAt(0, 0, 0); c.updateMatrixWorld(true); c.updateProjectionMatrix(); return c; };
  const stillCam = sunCam(56, 46), castCam = sunCam(42, 34); U.uSM.value.multiplyMatrices(half, stillCam.projectionMatrix).multiply(stillCam.matrixWorldInverse); U.uDM.value.multiplyMatrices(half, castCam.projectionMatrix).multiply(castCam.matrixWorldInverse);
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 }), leafDepth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, map: leafMap, alphaTest: 0.5 });
  const shadow = (to: THREE.WebGLRenderTarget, c: THREE.Camera, layer: number, clear = true, m: THREE.Material = depth) => { c.layers.set(layer); scene.overrideMaterial = m; gl.setRenderTarget(to); if (clear) gl.clear(); gl.render(scene, c); scene.overrideMaterial = null; };

  /* ---------- passes over the whole picture ---------- */
  const fs = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fq = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))), fsS = new THREE.Scene(); fq.frustumCulled = false; fsS.add(fq);
  const pass = (f: string, u: Record<string, THREE.IUniform>) => material({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: "varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: "varying vec2 v;\n" + HEAD + f });
  const run = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { fq.material = m; gl.setRenderTarget(to); gl.render(fsS, fs); };
  const D: Record<string, THREE.IUniform> = { tD: { value: null }, uPV: { value: new THREE.Matrix4() }, uCam: { value: V(0, 0, 0) } };
  const WP = "uniform highp sampler2D tD; uniform mat4 uPV; uniform vec3 uCam; vec3 wp(vec2 q){ float z=texture2D(tD,q).r; vec4 p=uPV*vec4(q*2.-1.,z*2.-1.,1.); return p.xyz/p.w; }\n";
  const aoP = pass(WP + "uniform vec2 px; uniform float uF; void main(){ vec3 p=wp(v),a=wp(v+vec2(px.x,0.))-p,a2=p-wp(v-vec2(px.x,0.)),b=wp(v+vec2(0.,px.y))-p,b2=p-wp(v-vec2(0.,px.y)); vec3 dx=dot(a,a)<dot(a2,a2)?a:a2,dy=dot(b,b)<dot(b2,b2)?b:b2; vec3 n=normalize(cross(dx,dy)); float dist=length(p-uCam); if(dist>60.){ gl_FragColor=vec4(1.); return; } float R=.85,rad=min(R*uF/dist,.25),o=0.,j=grain(gl_FragCoord.xy); const int N=11; for(int i=0;i<N;i++){ float t=(float(i)+j)/float(N),an=(float(i)+j)*2.39996; vec2 s=v+vec2(cos(an)*px.x/px.y,sin(an))*sqrt(t)*rad; vec3 d=wp(s)-p; float l=length(d)+1e-4; o+=max(0.,dot(d/l,n)-.10)*smoothstep(R*1.6,R*.2,l); } gl_FragColor=vec4(vec3(clamp(1.-1.75*o/float(N),0.,1.)),1.); }", { ...D, px: { value: new THREE.Vector2() }, uF: { value: 1 } });
  const volP = pass(WP + LIGHT + `void main(){ vec3 e=wp(v),d=e-uCam; float L=min(length(d),72.); d=normalize(d); float mu=dot(d,uSun),g=.62,ph=(1.-g*g)/(12.566*pow(1.+g*g-2.*g*mu,1.5));
    #if Q>1
    const int N=26;
    #else
    const int N=12;
    #endif
    float dt=L/float(N),j=grain(gl_FragCoord.xy); vec3 c=vec3(0.); float T=1.; for(int i=0;i<N;i++){ float k=(float(i)+j)*dt; vec3 p=uCam+d*k; vec3 s=(uSM*vec4(p,1.)).xyz; float vis=texture(tSS,s-vec3(0.,0.,.0012)); if(uOpen<.5&&(abs(p.x)>30.||abs(p.z)>48.)) vis=0.; float du=texture2D(tF,p.xz/19.+p.y*.031+uT*.004).r*.6+texture2D(tF,p.zy/11.-uT*.006).b*.5; float den=(.0076+.0095*exp(-max(p.y,0.)*.42))*(.35+1.25*du*du)*smoothstep(2.,16.,k*1.3)*mix(1.,.30+uStorm*1.6,uOpen);
      vec3 g3=(p-G0)/1.235+.5; vec3 am=cube1(g3,2.);
      #if Q>1
      am=(am+cube1(g3,3.))*.5;
      #else
      am*=.8;
      #endif
      c+=T*den*dt*(vis*SUNC*ph*2.1+am*.0836); T*=exp(-den*dt); } gl_FragColor=vec4(sqrt(c*.25),T); }`, { ...U, ...D });
  const blurP = pass("uniform sampler2D t; uniform vec2 px; void main(){ vec4 c=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ float g=exp(-float(i*i)*.16); c+=texture2D(t,v+px*float(i))*g; w+=g; } gl_FragColor=c/w; }", { t: { value: null }, px: { value: new THREE.Vector2() } });
  const briP = pass("uniform sampler2D t; uniform vec2 px; void main(){ vec3 s=vec3(0.); for(int i=0;i<4;i++){ vec3 c=min(dec(texture2D(t,v+px*vec2(i%2==0?-1.:1.,i<2?-1.:1.)).rgb),vec3(30.)); float l=max(c.r,max(c.g,c.b)); s+=c*smoothstep(6.,10.,l); } gl_FragColor=vec4(s*.25,1.); }", { t: { value: null }, px: { value: new THREE.Vector2() } });
  const copyP = pass("uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,v); }", { t: { value: null } });
  const outP = pass(WP + `uniform sampler2D t,tA,tV,tB,tB2; uniform vec2 px; uniform vec3 uSun; uniform float uExp,uOpen,uStorm; vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; c=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
    void main(){ vec3 e=texture2D(t,v).rgb;
    #if Q==0
      /* smooth the worst steps */
      vec3 n=texture2D(t,v+vec2(0.,px.y)).rgb,s=texture2D(t,v-vec2(0.,px.y)).rgb,w=texture2D(t,v-vec2(px.x,0.)).rgb,o=texture2D(t,v+vec2(px.x,0.)).rgb; float ln=lum(n),ls=lum(s),lw=lum(w),lo=lum(o),lm=lum(e); float hi=max(max(ln,ls),max(lw,lo)),lw2=min(min(ln,ls),min(lw,lo)); if(max(hi,lm)-min(lw2,lm)>.10){ vec2 dir=vec2(ls-ln,lw-lo); dir/=max(abs(dir.x),abs(dir.y))+.0001; vec2 k=dir*px; e=(texture2D(t,v+k*.5).rgb+texture2D(t,v-k*.5).rgb)*.35+e*.3; }
    #endif
    vec3 c=dec(e);
    #if Q>1
      vec2 h=px*2.; float a=(texture2D(tA,v+vec2(-h.x,-h.y)).r+texture2D(tA,v+vec2(h.x,-h.y)).r+texture2D(tA,v+vec2(-h.x,h.y)).r+texture2D(tA,v+h).r)*.25; c*=mix(a,1.,smoothstep(1.2,5.,lum(c))*.6);
    #endif
    #if Q>0
      vec4 f=texture2D(tV,v); c=c*f.a+f.rgb*f.rgb*4.;
    #else
      { vec3 p=wp(v)-uCam; float L=min(length(p),80.); float mu=max(dot(normalize(p),uSun),0.); float T=exp(-max(L-8.,0.)*.011*mix(1.,.35+uStorm,uOpen)); c=c*T+vec3(.62,.52,.40)*(1.-T)*(.75+1.3*mu*mu); }
    #endif
    #if Q>1
      c+=(texture2D(tB,v).rgb+texture2D(tB2,v).rgb*.8)*.07;
    #endif
    c*=uExp; vec2 q=v-.5; c*=1.-dot(q,q)*.38; c=aces(c); float l=lum(c); c=mix(vec3(l),c,.97); c=mix(c,c*vec3(1.03,1.,.955)+vec3(.0,.003,.006),.8); c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(grain(gl_FragCoord.xy+17.)-.5)*.010; gl_FragColor=vec4(c,1.); }`,
    { ...D, t: { value: null }, tA: { value: null }, tV: { value: null }, tB: { value: null }, tB2: { value: null }, px: { value: new THREE.Vector2() }, uSun: U.uSun, uOpen: U.uOpen, uStorm: U.uStorm, uExp: { value: 1.38 } });

  /* ---------- quality and size ---------- */
  function resize(w: number, h: number) {
    W = max(2, Math.round(w)); H = max(2, Math.round(h)); gl.setSize(W, H, false);
    for (const t of [main, mir, ao, ...vol, ...glow]) { t?.depthTexture?.dispose(); t?.dispose(); }
    const dt = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); main = rt(W, H, { depthBuffer: true, depthTexture: dt, samples: q === 0 ? 0 : 4, type: q > 1 ? HF : U8 });
    D.tD.value = dt; outP.uniforms.t.value = main.texture; outP.uniforms.px.value.set(1 / W, 1 / H);
    mir = q > 1 ? rt(W * 0.5, H * 0.5, { depthBuffer: true }) : null; U.tMir.value = mir?.texture ?? null;
    ao = q > 1 ? rt(W / 2, H / 2, { type: U8 }) : null; outP.uniforms.tA.value = ao?.texture ?? null; aoP.uniforms.px.value.set(1 / W, 1 / H);
    const v = q > 1 ? 2 : 3; vol = q > 0 ? [rt(W / v, H / v, { type: U8 }), rt(W / v, H / v, { type: U8 })] : []; outP.uniforms.tV.value = vol[0]?.texture ?? null;
    glow = q > 1 ? [4, 4, 12, 12].map((k) => rt(W / k, H / k)) : []; outP.uniforms.tB.value = glow[0]?.texture ?? null; outP.uniforms.tB2.value = glow[2]?.texture ?? null; age = 0;
  }
  function setQuality(n: number) {
    if (n === q) return; q = n; setShading(n); for (const t of [still, cast]) { t?.depthTexture?.dispose(); t?.dispose(); }
    still = shadowMap([1536, 2048, 4096][n]); cast = shadowMap([1024, 1024, 2048][n]); U.tSS.value = still.depthTexture; U.tSD.value = cast.depthTexture; leaf.count = (LEAVES * [0.22, 0.5, 1][n]) | 0; stale = true; if (W) resize(W, H);
  }
  const envRT = new THREE.WebGLCubeRenderTarget(256, { type: HF, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), envCam = new THREE.CubeCamera(0.3, 200, envRT); envCam.position.set(-2, 3.2, 8);
  /** The hall's own shadow and its picture for reflections: once a round, not once a frame. */
  function prepare() {
    stale = false; const shown = [bodyHi, bodyLo, wheelHi, wheelLo, ...scrap, ...gifts].map((f) => f.m), counts = shown.map((m) => m.count); shown.forEach((m) => { m.count = 0; });
    shadow(still!, stillCam, STILL); leaf.material = leafDepth as never; shadowLeaf(); shadow(cast!, castCam, CAST);
    const hide = [water, puffMesh, sparkMesh, flag, rain, bubble, ...rings], was = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    U.uEnvOn.value = 0; U.uMe.value.w = 0; U.tEnv.value = null; envCam.update(gl, scene); U.tEnv.value = envRT.texture; U.uEnvOn.value = 1;
    hide.forEach((o, i) => { o.visible = was[i]; }); shown.forEach((m, i) => { m.count = counts[i]; });
  }
  const leafLook = leaf.material; function shadowLeaf() { stillCam.layers.set(LEAF); gl.setRenderTarget(still!); if (hallOnly.visible) gl.render(scene, stillCam); leaf.material = leafLook; }
  const empty = (g: THREE.Group) => { for (const m of g.children as THREE.Mesh[]) m.geometry.dispose(); g.clear(); };
  /** Takes the trucks to another place. The first time there its light has to be loaded. */
  async function setPlace(p: PlaceLook) {
    const S = SETTINGS[p.place];
    if (p.place !== where) {
      const light = await lightOf(p.place); if (hidden()) return; where = p.place;
      empty(stage); empty(posts); await breathe(); put(S.build(), stage, M, STILL);
      U.tG.value = light; U.uProbe.value = S.light[1]; U.uEnvMean.value = S.light[2]; outP.uniforms.uExp.value = S.exposure;
      U.uB0.value.set(...S.box[0]); U.uB1.value.set(...S.box[1]); U.uOpen.value = p.place === "hall" ? 0 : 1; U.uGround.value = ["hall", "yard", "ship"].indexOf(p.place); hallOnly.visible = p.place === "hall"; legs.visible = !hallOnly.visible; ocean.visible = p.place === "ship";
      U.uSunC.value.set(...((p.place === "hall" ? [11, 9.1, 6.7] : [11.5, 9.9, 7.9]) as [number, number, number]));
    } else empty(posts);
    slope = p.slope; U.uSlope.value = slope ? 1 : 0; if (p.hole) U.uDock.value.set(POOL.x0, POOL.x1, POOL.z0, POOL.z1); else U.uDock.value.set(9000, 9001, 9000, 9001); water.visible = p.hole;
    (U.uMuds.value as THREE.Vector3[]).forEach((v, i) => v.set(...(p.mud[i] ?? [9000, 9000, 1])));
    put(S.posts(p.columns), posts, M, STILL); (U.uPost.value as THREE.Vector2[]).forEach((v, i) => v.set(p.columns[i]?.[0] ?? 999, p.columns[i]?.[1] ?? 999)); stale = true;
  }

  /* ---------- one picture ---------- */
  const cam = new THREE.PerspectiveCamera(56, 1, 0.25, 260), mcam = new THREE.PerspectiveCamera(), o = new THREE.Object3D(), root = new THREE.Matrix4(), part = new THREE.Matrix4(), tilt = new THREE.Matrix4(), look = V(0, 0, 0); o.rotation.order = "YXZ"; let age = 0;
  const seat = (f: { m: THREE.InstancedMesh; col: THREE.InstancedBufferAttribute; br: THREE.InstancedBufferAttribute }, m: THREE.Matrix4, c: THREE.Color, id: number, br: number) => { const i = f.m.count; if (i >= f.m.instanceMatrix.count) return; f.m.setMatrixAt(i, m); f.col.setXYZW(i, c.r, c.g, c.b, id); f.br.setX(i, br); f.m.count++; };
  const grey = new THREE.Color("#8a8a80");
  /** Where the pieces lie that you carry. */
  const BED = Array.from({ length: 18 }, (_, i) => { const l = (i / 6) | 0, k = i % 6; return [((k % 3) - 1) * 0.5 + (l % 2) * 0.1, 0.93 + l * 0.2, -1.42 - ((k / 3) | 0) * 0.52, i * 2.1, (i % 5) * 0.12 - 0.24]; });
  function place(s: Shot) {
    const flocks = [bodyHi, bodyLo, wheelHi, wheelLo, ...scrap, ...gifts]; for (const f of flocks) f.m.count = 0; bubble.count = 0;
    const cars = U.uCar.value as THREE.Vector4[]; cars.forEach((c) => c.set(999, 999, 0, 1)); flag.visible = false;
    const near = s.trucks.map((t, i) => [hypot(t.x - cam.position.x, t.z - cam.position.z), i]).sort((a, b) => a[0] - b[0]);
    near.forEach(([d, i], n) => {
      const t = s.trucks[i]; if (!t.show) return; const hi = n < (q > 1 ? NEAR : 1) && d < 16, lie = slope && t.x < 7 ? -0.0341 : 0;
      tilt.makeRotationZ(lie); root.makeRotationY(t.h); root.premultiply(tilt); root.setPosition(t.x, t.y - 0.022, t.z);
      if (t.y > floorY(t.x) - 0.3) cars[i].set(t.x, t.z, sin(t.h), cos(t.h));
      if (s.me && i && d < 3.2) return;
      o.position.set(0, 0, 0); o.scale.setScalar(1); o.rotation.set(t.dip, 0, t.lean); o.updateMatrix(); const body = o.matrix.clone().premultiply(root); seat(hi ? bodyHi : bodyLo, body, s.colors[i], i, t.brake ? 2.4 : 0.95);
      WHEELS.forEach(([x, y, z], w) => { o.position.set(x, y, z); o.rotation.set(t.roll + w * 1.3, w < 2 ? t.steer : 0, 0); o.updateMatrix(); seat(hi ? wheelHi : wheelLo, part.multiplyMatrices(root, o.matrix), grey, i, 1); });
      for (let k = 0; k < min(BED.length, Math.ceil(t.scrap * 0.8)); k++) { const [x, y, z, a, b] = BED[k]; o.position.set(x, y, z); o.rotation.set(b, a, b * 1.4); o.scale.setScalar(0.82); o.updateMatrix(); seat(scrap[(k + i) % 3], part.multiplyMatrices(body, o.matrix), grey, k % 8, 1); }
      if (s.leader === i) { flag.visible = true; o.position.set(-0.72, 1.9, -0.72); o.scale.setScalar(1); o.rotation.set(-0.12, PI / 2, 0); o.updateMatrix(); part.multiplyMatrices(body, o.matrix); part.decompose(flag.position, flag.quaternion, flag.scale); }
    });
    s.trucks.forEach((t, i) => {
      if (!t.show || !t.power) return;
      if (t.power === 2) { if (s.me && i && near.find((n) => n[1] === i)![0] < 4.5) return; o.position.set(t.x, t.y + 1.05, t.z); o.rotation.set(0, t.h, 0); o.scale.set(1.75, 1.75, 3.1); o.updateMatrix(); bubble.setMatrixAt(bubble.count++, o.matrix); }
      else { o.position.set(t.x, t.y + 2.95 + sin(s.time * 3) * 0.08, t.z); o.rotation.set(PI, s.time * 2.4, 0); o.scale.setScalar(1.15); o.updateMatrix(); seat(gifts[0], o.matrix, grey, 0, 1); }
    });
    for (const g of s.gifts) { o.position.set(g.x, g.y + 1.05 + sin(s.time * 2.6 + g.x) * 0.12, g.z); o.rotation.set(g.kind === 1 ? PI : 0, s.time * 1.9, 0); o.scale.setScalar(1.35); o.updateMatrix(); seat(gifts[g.kind - 1], o.matrix, grey, 0, 1); }
    for (const p of s.pieces) { o.position.set(p.x, p.y, p.z); o.rotation.set(p.a, p.id * 2.3 + p.b, p.a * 0.7); o.scale.setScalar(p.s); o.updateMatrix(); seat(scrap[p.id % 3], o.matrix, grey, p.id % 8, 2); }
    bubble.instanceMatrix.needsUpdate = true; bubble.visible = bubble.count > 0;
    for (const f of flocks) { f.m.instanceMatrix.needsUpdate = f.col.needsUpdate = f.br.needsUpdate = true; }
    rings.forEach((m, i) => { const r = s.rings[i]; m.visible = !!r; if (r) { m.rotation.z = slope ? -0.0341 : 0; m.position.set(r.x, floorY(r.x) + 0.05, r.z); (m.material as THREE.ShaderMaterial).uniforms.uFull.value = r.full; } });
    beam.position.z = s.beam; hook.position.x = s.hook; water.position.y = s.water; U.uWY.value = s.water; U.uT.value = s.time; (loose.uniforms.uGlint as THREE.IUniform).value = s.gold ? 1 : 0; U.uRoll.value = s.lean; ocean.rotation.z = s.lean; U.uStorm.value = s.storm; rain.visible = s.storm > 0.02; const dark = 1 - 0.55 * s.storm; if (where === "ship") U.uSunC.value.set(11.5 * dark, 9.9 * dark, 7.9 * dark);
    if (s.me) U.uMe.value.set(s.me.x, s.me.y + 1.2, s.me.z, 1); else U.uMe.value.w = 0;
  }
  function fly(dt: number) {
    let n = 0; for (let i = puffs.length; i--; ) { const p = puffs[i]; if ((p.t += dt) > p.life) { puffs.splice(i, 1); continue; } const k = p.t / p.life; if (p.kind) p.vy -= 13 * dt; else { p.vx *= 1 - 2.2 * dt; p.vz *= 1 - 2.2 * dt; } p.x += p.vx * dt; p.y = max(0.1, p.y + p.vy * dt); p.z += p.vz * dt; if (n < PUFFS) { pA.setXYZW(n, p.x, p.y, p.z, p.s + p.grow * Math.sqrt(k)); pB.setXYZW(n++, (p.kind ? 0.9 : 0.5) * (1 - k) * min(1, k * 9), p.kind, (p.life * 7.3) % 1, (p.life * 3.1) % 1); } }
    pg.instanceCount = n; puffMesh.visible = n > 0; pA.needsUpdate = pB.needsUpdate = true;
    n = 0; for (let i = sparks.length; i--; ) { const p = sparks[i]; if ((p.t += dt) > p.life) { sparks.splice(i, 1); continue; } p.vy -= 13 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = floorY(p.x) + 0.02; if (p.y < f) { p.y = f; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; } if (n < SPARKS) { sA.setXYZW(n, p.x, p.y, p.z, 1 - p.t / p.life); sB.setXYZ(n++, p.vx, p.vy, p.vz); } }
    sg.instanceCount = n; sparkMesh.visible = n > 0; sA.needsUpdate = sB.needsUpdate = true;
  }
  function draw(s: Shot, dt: number) {
    if (!where) return;
    cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); place(s); fly(dt); scene.updateMatrixWorld(); if (stale) prepare();
    shadow(cast!, castCam, CAST);
    if (mir && age++ % 2 === 0) {
      const my = max(0.03, s.water); U.uMy.value = my; mcam.copy(cam, false); mcam.layers.set(MAIN); mcam.position.set(cam.position.x, 2 * my - cam.position.y, cam.position.z); cam.getWorldDirection(look); mcam.up.set(0, -1, 0); mcam.lookAt(mcam.position.x + look.x, mcam.position.y - look.y, mcam.position.z + look.z); mcam.updateMatrixWorld(true); mcam.updateProjectionMatrix();
      U.uMirM.value.multiplyMatrices(half, mcam.projectionMatrix).multiply(mcam.matrixWorldInverse); U.uMir.value = 1; const was = U.tMir.value, me = U.uMe.value.w; U.tMir.value = null; U.uMe.value.w = 0; const wv = water.visible; water.visible = false; const lc = leaf.count; leaf.count = lc >> 2; gl.setRenderTarget(mir); gl.clear(); gl.render(scene, mcam); leaf.count = lc; U.uMir.value = 0; U.tMir.value = was; U.uMe.value.w = me; water.visible = wv;
    }
    gl.setRenderTarget(main); gl.clear(); gl.render(scene, cam); info.calls = gl.info.render.calls; info.tris = gl.info.render.triangles;
    D.uPV.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); D.uCam.value.copy(cam.position);
    if (ao) { aoP.uniforms.uF.value = 0.5 / Math.tan((cam.fov * PI) / 360); run(aoP, ao); }
    if (vol.length) { run(volP, vol[0]); const b = blurP.uniforms; b.t.value = vol[0].texture; b.px.value.set(1.2 / vol[0].width, 0); run(blurP, vol[1]); b.t.value = vol[1].texture; b.px.value.set(0, 1.2 / vol[0].height); run(blurP, vol[0]); }
    if (glow.length) { const b = blurP.uniforms, one = (t: THREE.Texture, to: number, x: number, y: number) => { b.t.value = t; b.px.value.set(x, y); run(blurP, glow[to]); }; briP.uniforms.t.value = main.texture; briP.uniforms.px.value.set(1 / W, 1 / H); run(briP, glow[0]); one(glow[0].texture, 1, 1.2 / glow[0].width, 0); one(glow[1].texture, 0, 0, 1.2 / glow[0].height); copyP.uniforms.t.value = glow[0].texture; run(copyP, glow[2]); one(glow[2].texture, 3, 1.3 / glow[2].width, 0); one(glow[3].texture, 2, 0, 1.3 / glow[2].height); }
    run(outP, null);
  }
  const info = { calls: 0, tris: 0, leaves: LEAVES };
  /** Gives everything back to the browser. */
  function dispose() {
    for (const t of [main, mir, ao, ...vol, ...glow, still, cast]) { t?.depthTexture?.dispose(); t?.dispose(); }
    scene.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const k of [m.material].flat()) k.dispose(); } });
    for (const t of [floor, wall, rust, brick, wood]) { t.a.dispose(); t.n.dispose(); } for (const t of [flake, caustic, ripple, leafMap, ...lights.values()]) t.dispose(); (U.tNo.value as THREE.Texture).dispose(); envRT.dispose(); forget(); gl.dispose(); gl.forceContextLoss();
  }
  return {
    cam, info, draw, resize, setQuality, setPlace, dispose, get quality() { return q; }, renderer: gl,
    dust(x: number, z: number, n: number, v: number, s = 0.6) { for (let i = 0; i < n && puffs.length < PUFFS; i++) { const a = Math.random() * 6.283, k = v * (0.3 + Math.random() * 0.7); puffs.push({ x: x + cos(a) * 0.4, y: floorY(x) + 0.25, z: z + sin(a) * 0.4, vx: cos(a) * k, vy: 0.4 + Math.random() * 0.8, vz: sin(a) * k, t: 0, life: 0.7 + Math.random() * 0.9, s: s * 0.5, grow: s * (1.2 + Math.random()), kind: 0 }); } },
    spray(x: number, y: number, z: number, n: number, v: number) { for (let i = 0; i < n && puffs.length < PUFFS; i++) { const a = Math.random() * 6.283, k = v * Math.random(); puffs.push({ x: x + cos(a) * 0.8, y, z: z + sin(a) * 0.8, vx: cos(a) * k, vy: v * (0.5 + Math.random() * 0.8), vz: sin(a) * k, t: 0, life: 0.6 + Math.random() * 0.5, s: 0.25, grow: 0.7 + Math.random() * 0.6, kind: 1 }); } },
    spark(x: number, y: number, z: number, n: number) { for (let i = 0; i < n && sparks.length < SPARKS; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.2 - 0.15, v = 2.5 + Math.random() * 8; sparks.push({ x, y, z, vx: cos(a) * cos(e) * v, vy: sin(e) * v + 1.4, vz: sin(a) * cos(e) * v, t: 0, life: 0.18 + Math.random() * 0.5 }); } },
  };
}
export type Stage = Awaited<ReturnType<typeof makeLook>>;
