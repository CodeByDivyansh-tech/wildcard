import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { engine, sfx } from "../../lib/sound";
import * as art from "./art";
import { advance, carromSpots, disc, moving, rackSpots, type Disc, type Tray } from "./discs";

/**
 * The Table: the 3D scene on the homepage. One dark table with five real
 * Wildcard games on it. Tap one and it plays a small real moment: the kart
 * drives a lap, the striker breaks, the balls scatter, the die rolls.
 *
 * It only draws when something is moving, so an idle homepage costs nothing.
 * Everything is built in code; the only pictures it loads are the game covers
 * the site already uses.
 */
export type Thing = "race" | "carrom" | "pool" | "ludo" | "party";
export type Quality = "full" | "light";

export interface TableOptions {
  quality: Quality;
  /** The three games standing behind the Wild card, as cover pictures. */
  hand: Array<{ name: string; cover: string }>;
  /** Called once if the device can't keep up. */
  onSlow?: () => void;
}

export interface TableScene {
  act(thing: Thing, opts?: { sound?: boolean; hand?: TableOptions["hand"] }): { rolled?: number };
  hover(thing: Thing | null): void;
  /** Lean the view a little: -1..1 on both axes. */
  tilt(x: number, y: number): void;
  resize(w: number, h: number): void;
  setActive(on: boolean): void;
  setQuality(q: Quality): void;
  /** Where a game is on the picture, in percent: left, top, right, bottom. */
  bounds(thing: Thing): [number, number, number, number];
  stats(): { triangles: number; calls: number };
  dispose(): void;
}

/** The scene is always this shape, so the still picture and the 3D view line up. */
export const ASPECT = 1.3;

const R = 10, TRACK_IN = 7.35, TRACK_OUT = 9.35, TRACK_MID = (TRACK_IN + TRACK_OUT) / 2;
const PARKED = 0.92; // the kart's resting place, as an angle round the table
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export async function createTable(canvas: HTMLCanvasElement, opts: TableOptions): Promise<TableScene> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pm.fromScene(room, 0.05);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.3;
  room.dispose();
  pm.dispose();

  const camera = new THREE.PerspectiveCamera(30.4, ASPECT, 1, 80);
  const HOME = new THREE.Vector3(0, 21.8, 25.4), LOOK = new THREE.Vector3(0, 0.1, 0.78);

  // One warm lamp over the table, a cool fill so the far side isn't black.
  const lamp = new THREE.SpotLight("#ffdca6", 1750, 60, 0.53, 1, 2);
  lamp.position.set(-5, 19, 3);
  lamp.shadow.mapSize.set(1536, 1536);
  lamp.shadow.camera.near = 8;
  lamp.shadow.camera.far = 34;
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.radius = 5;
  scene.add(lamp, lamp.target, new THREE.HemisphereLight("#a9c4dc", "#1b1d22", 0.42));

  /* ---------- helpers ---------- */
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, roughness = 0.5, metalness = 0) => {
    const key = `${color}|${roughness}|${metalness}`;
    let m = mats.get(key);
    if (!m) mats.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness })));
    return m;
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  const round = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, r);
  const things = {} as Record<Thing, THREE.Group>;
  const place = (id: Thing, x: number, z: number, turn = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    scene.add(g);
    return (things[id] = g);
  };

  /* ---------- the table ---------- */
  const top = mesh(new THREE.CircleGeometry(R - 0.3, 96), new THREE.MeshStandardMaterial({ map: art.tableTop(1536, R - 0.3, TRACK_IN, TRACK_OUT), roughness: 0.92 }));
  top.rotation.x = -Math.PI / 2;
  top.castShadow = false;
  scene.add(top);
  const rim = new THREE.LatheGeometry(
    [[9.66, -0.1], [9.68, 0.2], [9.8, 0.36], [10.1, 0.4], [10.42, 0.3], [10.55, 0], [10.5, -0.5], [10.2, -0.95], [9.4, -1.1]].map(([x, y]) => new THREE.Vector2(x, y)),
    96,
  );
  scene.add(mesh(rim, new THREE.MeshStandardMaterial({ color: "#6b3f26", roughness: 0.42, side: THREE.DoubleSide })));
  const line = mesh(new THREE.PlaneGeometry(0.62, TRACK_OUT - TRACK_IN - 0.5), new THREE.MeshStandardMaterial({ map: art.startLine(), roughness: 0.9 }));
  line.castShadow = false;
  line.rotation.set(-Math.PI / 2, 0, -(PARKED + 0.19) - Math.PI / 2);
  line.position.set(Math.cos(PARKED + 0.19) * TRACK_MID, 0.012, Math.sin(PARKED + 0.19) * TRACK_MID);
  scene.add(line);

  /* ---------- Kerb Rush ---------- */
  const kart = place("race", 0, 0);
  const body = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  {
    const paint = mat("#ff765e", 0.34, 0.1), dark = mat("#22252b", 0.6), light = mat("#f5f3ed", 0.45);
    body.add(mesh(round(1.6, 0.42, 2.6, 0.14), paint, 0, 0.6), mesh(round(1.2, 0.3, 0.6, 0.12), paint, 0, 0.6, 1.45));
    body.add(mesh(round(1.02, 0.42, 1.05, 0.14), dark, 0, 0.98, -0.2), mesh(round(1.72, 0.1, 0.44, 0.04), light, 0, 1.34, -1.25));
    body.add(mesh(round(0.09, 0.46, 0.3, 0.03), dark, -0.6, 1.06, -1.25), mesh(round(0.09, 0.46, 0.3, 0.03), dark, 0.6, 1.06, -1.25));
    body.add(mesh(new THREE.SphereGeometry(0.33, 20, 14), light, 0, 1.3, -0.1), mesh(round(0.5, 0.16, 0.2, 0.06), dark, 0, 1.33, 0.16));
    const tyre = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 20).rotateZ(Math.PI / 2), hub = round(0.38, 0.44, 0.13, 0.04);
    for (const [x, z] of [[-0.92, 0.9], [0.92, 0.9], [-0.92, -0.9], [0.92, -0.9]]) {
      const w = new THREE.Group();
      w.position.set(x, 0.42, z);
      w.add(mesh(tyre, mat("#191b1f", 0.85)), mesh(hub, mat("#aeb4bb", 0.3, 0.6)));
      wheels.push(w);
      body.add(w);
    }
    body.scale.setScalar(0.74);
    kart.add(body);
  }
  const drive = (a: number) => {
    kart.position.set(Math.cos(a) * TRACK_MID, 0.01, Math.sin(a) * TRACK_MID);
    kart.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
  };
  drive(PARKED);

  /* ---------- Carrom ---------- */
  const carrom = place("carrom", -4.05, 0.15, 0.2);
  const cTray: Tray = { hw: 2.2, hh: 2.2, pockets: [[-2.06, -2.06], [2.06, -2.06], [-2.06, 2.06], [2.06, 2.06]], pocketR: 0.25, friction: 5.2, bounce: 0.72 };
  const frame = (g: THREE.Group, w: number, h: number, base: number, rail: number, high: number, m: THREE.Material) => {
    g.add(mesh(round(w + rail * 2, base, h + rail * 2, 0.06), m, 0, base / 2));
    for (const s of [-1, 1]) {
      g.add(mesh(round(w + rail * 2, high, rail, 0.07), m, 0, high / 2, (s * (h + rail)) / 2));
      g.add(mesh(round(rail, high, h + rail * 1.4, 0.07), m, (s * (w + rail)) / 2, high / 2));
    }
  };
  frame(carrom, 4.4, 4.4, 0.28, 0.34, 0.56, mat("#5a2f1c", 0.4));
  const cTop = mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshStandardMaterial({ map: art.carromBoard(768), roughness: 0.38 }), 0, 0.29);
  cTop.rotation.x = -Math.PI / 2;
  carrom.add(cTop);
  const hole = mat("#0c0d10", 1);
  const holes = (g: THREE.Group, t: Tray, r: number, y: number) =>
    t.pockets.forEach(([x, z]) => {
      const h = mesh(new THREE.CircleGeometry(r, 24), hole, x, y, z);
      h.rotation.x = -Math.PI / 2;
      h.castShadow = false;
      g.add(h);
    });
  holes(carrom, cTray, 0.25, 0.3);
  const CR = 0.15;
  const coinGeo = new THREE.LatheGeometry([[0, 0.05], [CR * 0.5, 0.05], [CR * 0.6, 0.075], [CR * 0.92, 0.075], [CR, 0.05], [CR, -0.05], [CR * 0.92, -0.07], [0, -0.07]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 16);
  const coinMats = [mat("#d8312b", 0.35), mat("#f3e6c6", 0.4), mat("#26211f", 0.4)];
  const coins = carromSpots(CR).map((_, i) => mesh(coinGeo, coinMats[i === 0 ? 0 : (i > 6 ? i - 7 : i) % 2 ? 1 : 2]));
  const striker = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.13, 28), mat("#fbfaf5", 0.18));
  const mark = mesh(new THREE.TorusGeometry(0.12, 0.018, 8, 24).rotateX(Math.PI / 2), mat("#0b6b70", 0.4), 0, 0.066);
  striker.add(mark);
  carrom.add(...coins, striker);

  /* ---------- 8 Ball Pool ---------- */
  const pool = place("pool", 3.95, -0.35, -0.24);
  const PW = 5.4, PH = 2.85, BR = 0.135;
  const pTray: Tray = { hw: PW / 2, hh: PH / 2, pockets: [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]].map(([x, z]) => [(x * PW) / 2, z * (PH / 2 + (x ? 0 : 0.06))]), pocketR: 0.23, friction: 1.9, bounce: 0.78 };
  frame(pool, PW, PH, 0.34, 0.36, 0.62, mat("#6a3320", 0.36));
  const cloth = mesh(new THREE.PlaneGeometry(PW, PH), mat("#2a8a5b", 0.95), 0, 0.35);
  cloth.rotation.x = -Math.PI / 2;
  pool.add(cloth);
  for (const s of [-1, 1]) {
    for (const h of [-1, 1]) pool.add(mesh(round(PW / 2 - 0.5, 0.2, 0.12, 0.05), mat("#1f7049", 0.9), (h * PW) / 4, 0.44, s * (PH / 2 + 0.03)));
    pool.add(mesh(round(0.12, 0.2, PH - 0.55, 0.05), mat("#1f7049", 0.9), s * (PW / 2 + 0.03), 0.44));
  }
  holes(pool, pTray, 0.235, 0.36);
  const cap = new THREE.CylinderGeometry(0.235, 0.235, 0.02, 20);
  pTray.pockets.forEach(([x, z]) => pool.add(mesh(cap, hole, x * 1.02, 0.62, z * 1.05)));
  const ballGeo = new THREE.SphereGeometry(BR, 18, 12);
  const RACK = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 6, 13, 14, 7, 15];
  const balls = [0, ...RACK].map((n) => mesh(ballGeo, new THREE.MeshStandardMaterial({ map: art.ball(n), roughness: 0.12 })));
  balls.forEach((b, i) => b.rotation.set(0.5, i * 1.3, 0));
  pool.add(...balls);
  const cue = new THREE.Group();
  {
    const stick = mesh(new THREE.CylinderGeometry(0.035, 0.065, 4.2, 12).rotateZ(Math.PI / 2), mat("#d9b67c", 0.35), -2.1);
    const butt = mesh(new THREE.CylinderGeometry(0.058, 0.07, 1.3, 12).rotateZ(Math.PI / 2), mat("#2b211a", 0.3), -3.6);
    const tip = mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 12).rotateZ(Math.PI / 2), mat("#3d6fa8", 0.8), 0.02);
    cue.add(stick, butt, tip);
    cue.visible = false;
    pool.add(cue);
  }

  /* ---------- Ludo ---------- */
  const ludo = place("ludo", 0.15, 4.35, -0.12);
  const LU = 4.0;
  ludo.add(mesh(round(LU + 0.3, 0.2, LU + 0.3, 0.08), mat("#f3f1ea", 0.5), 0, 0.1));
  const lTop = mesh(new THREE.PlaneGeometry(LU, LU), new THREE.MeshStandardMaterial({ map: art.ludoBoard(600), roughness: 0.55 }), 0, 0.206);
  lTop.rotation.x = -Math.PI / 2;
  ludo.add(lTop);
  const tokenGeo = new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.18, 0.05], [0.13, 0.12], [0.075, 0.24], [0.07, 0.3], [0.12, 0.33], [0.13, 0.4], [0.1, 0.48], [0, 0.52]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const cellAt = (n: number) => ((n + 0.5) / 15 - 0.5) * LU;
  [[2.1, 2.1], [3.9, 3.9], [11.1, 2.1], [12.9, 3.9], [2.1, 12.9], [11.1, 12.9], [12.9, 11.1], [6, 2], [8, 11]].forEach(([x, z], i) =>
    ludo.add(mesh(tokenGeo, mat(art.SEATS[[0, 0, 1, 1, 3, 2, 2, 1, 3][i]], 0.22), cellAt(x), 0.21, cellAt(z))),
  );
  const DIE = 0.62, DIE_AT = new THREE.Vector3(cellAt(4.2), 0.21 + DIE / 2, cellAt(9.8));
  const die = new THREE.Group();
  {
    die.add(mesh(round(1, 1, 1, 0.17), mat("#fbfaf5", 0.25)));
    const pip = new THREE.CircleGeometry(0.1, 16), P: Record<number, number[][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    ([[1, -Math.PI / 2, 0], [6, Math.PI / 2, 0], [2, 0, 0], [5, 0, Math.PI], [3, 0, Math.PI / 2], [4, 0, -Math.PI / 2]] as const).forEach(([n, rx, ry]) => {
      const f = new THREE.Group();
      f.rotation.set(rx, ry, 0);
      for (const [x, y] of P[n]) {
        const p = mesh(pip, mat(n === 1 ? "#d8312b" : "#1b1d22", 0.5), x * 0.24, y * 0.24, 0.502);
        p.scale.setScalar(n === 1 ? 1.45 : 1);
        p.castShadow = false;
        f.add(p);
      }
      die.add(f);
    });
    die.scale.setScalar(DIE);
    die.position.copy(DIE_AT);
    ludo.add(die);
  }
  const UP: Record<number, THREE.Vector3> = { 1: new THREE.Vector3(0, 1, 0), 6: new THREE.Vector3(0, -1, 0), 2: new THREE.Vector3(0, 0, 1), 5: new THREE.Vector3(0, 0, -1), 3: new THREE.Vector3(1, 0, 0), 4: new THREE.Vector3(-1, 0, 0) };
  const facing = (n: number, yaw: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(UP[n], new THREE.Vector3(0, 1, 0)));
  die.quaternion.copy(facing(6, 0.5));

  /* ---------- Game Party: the Wild card with tonight's hand behind it ---------- */
  const party = place("party", 0, -4.1);
  const CW = 2.35, CH = 3.29;
  const cardShape = (() => {
    const s = new THREE.Shape(), w = CW / 2, h = CH / 2, r = 0.24;
    s.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
    return s;
  })();
  const faceGeo = new THREE.ShapeGeometry(cardShape, 6);
  {
    const p = faceGeo.attributes.position, uv = faceGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / CW + 0.5, p.getY(i) / CH + 0.5);
  }
  const edgeGeo = new THREE.ExtrudeGeometry(cardShape, { depth: 0.05, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.025);
  const back = new THREE.MeshStandardMaterial({ map: art.cardBack(), roughness: 0.5 });
  const makeCard = (front: THREE.Material) => {
    const g = new THREE.Group();
    const f = mesh(faceGeo, front, 0, 0, 0.027), b = mesh(faceGeo, back, 0, 0, -0.027);
    b.rotation.y = Math.PI;
    f.castShadow = b.castShadow = false;
    g.add(mesh(edgeGeo, mat("#ffffff", 0.6)), f, b);
    return g;
  };
  const stand = new THREE.Group(); // leans back so the cards face you
  stand.position.set(0, 0.34, 0);
  stand.rotation.x = -0.42;
  party.add(stand, mesh(round(3.3, 0.36, 0.95, 0.14), mat("#6b3f26", 0.4), 0, 0.18, 0.12));
  const wild = makeCard(new THREE.MeshStandardMaterial({ map: art.wildFace(), roughness: 0.45 }));
  wild.position.set(0, CH / 2, 0.16);
  stand.add(wild);
  const covers = opts.hand.map(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.5 }));
  const FAN = [0.74, -0.74, 0];
  const fan = covers.map((m, i) => {
    const pivot = new THREE.Group(), c = makeCard(m);
    c.position.set(0, CH / 2 + (i === 2 ? 1.75 : 0.95), 0);
    c.scale.setScalar(0.92);
    pivot.position.set(0, -0.1, -0.02 - i * 0.07);
    pivot.add(c);
    stand.add(pivot);
    return pivot;
  });
  const spread = (k: number) => fan.forEach((p, i) => {
    p.rotation.z = FAN[i] * k;
    p.children[0].position.y = CH / 2 + (i === 2 ? 1.75 : 0.95) * k;
  });
  spread(1);
  const setHand = async (hand: TableOptions["hand"]) => {
    await Promise.all(
      hand.slice(0, 3).map(async (g, i) => {
        const el = document.createElement("canvas");
        el.width = 336;
        el.height = 470;
        const c = el.getContext("2d")!;
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, 336, 470);
        try {
          const img = new Image();
          img.src = g.cover;
          await img.decode();
          c.save();
          c.beginPath();
          c.roundRect(16, 16, 304, 380, 22);
          c.clip();
          c.drawImage(img, 16, 16, 304, 380);
          c.restore();
        } catch {
          /* no picture: the name is still on the card */
        }
        c.fillStyle = art.INK;
        c.font = '800 38px "Anek Latin Variable", system-ui, sans-serif';
        c.textAlign = "center";
        c.fillText(g.name, 168, 445, 300);
        const t = new THREE.CanvasTexture(el);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        covers[i].map?.dispose();
        covers[i].map = t;
        covers[i].needsUpdate = true;
      }),
    );
  };
  await setHand(opts.hand);

  // Without real shadows (the light version), a soft patch still sets each game down on the table.
  const patches = new THREE.Group();
  {
    const m = new THREE.MeshBasicMaterial({ map: art.softShadow(), transparent: true, opacity: 0.62, depthWrite: false });
    for (const [g, pw, ph] of [[carrom, 8.2, 8.2], [pool, 9.8, 5.7], [ludo, 6.9, 6.9], [party, 5.6, 2.4]] as const) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m);
      p.position.set(g.position.x + 0.16, 0.015, g.position.z + 0.1);
      p.rotation.set(-Math.PI / 2, 0, g.rotation.y);
      patches.add(p);
    }
    const under = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.7), m);
    under.rotation.x = -Math.PI / 2;
    under.position.y = 0.01;
    kart.add(under);
    patches.userData.under = under;
    scene.add(patches);
  }

  /** Join the parts that never move on their own into one mesh per material: far fewer draws for a phone. */
  const bake = (g: THREE.Object3D) => {
    const by = new Map<THREE.Material, THREE.Mesh[]>();
    for (const o of g.children) if (o instanceof THREE.Mesh && !moves.has(o) && !Array.isArray(o.material)) by.set(o.material, [...(by.get(o.material) ?? []), o]);
    for (const [m, list] of by) {
      if (list.length < 2) continue;
      const joined = mergeGeometries(list.map((o) => {
        o.updateMatrix();
        const x = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const k of Object.keys(x.attributes)) if (!["position", "normal", "uv"].includes(k)) x.deleteAttribute(k);
        return x.applyMatrix4(o.matrix);
      }));
      if (!joined) continue;
      const one = mesh(joined, m);
      one.castShadow = list[0].castShadow;
      g.remove(...list);
      g.add(one);
    }
  };
  const moves = new Set<THREE.Object3D>([...coins, striker, ...balls]);
  // The die's pips sit on six turned faces: flatten them first.
  die.updateMatrixWorld(true);
  for (const f of die.children.filter((o) => !(o instanceof THREE.Mesh))) {
    f.updateMatrix();
    for (const p of [...f.children]) {
      p.updateMatrix();
      p.applyMatrix4(f.matrix);
      die.add(p);
    }
    die.remove(f);
  }
  for (const g of [body, carrom, pool, ludo, party, die, ...wheels]) bake(g);

  /* ---------- the loop: draws only while something moves ---------- */
  let active = true, dead = false, raf = 0, last = 0, quality = opts.quality;
  let w = 0, h = 0;
  const jobs = new Map<string, (dt: number) => boolean>(); // returns true while it has more to do
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  const lift: Record<string, number> = {};
  let hovered: Thing | null = null;
  const slow: number[] = [];

  const aim = () => {
    camera.position.set(HOME.x + lean.x * 2.6, HOME.y - lean.y * 1.4, HOME.z);
    camera.lookAt(LOOK);
  };
  const draw = () => renderer.render(scene, camera);
  const wake = () => {
    if (!raf && active && !dead) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
  };
  function tick(now: number) {
    raf = 0;
    if (dead || !active) return;
    const gap = last ? now - last : 0;
    const dt = last ? Math.min(gap / 1000, 0.05) : 1 / 60;
    last = now;
    if (gap && jobs.size) {
      slow.push(gap);
      if (slow.length === 40) {
        const mid = [...slow].sort((a, b) => a - b)[20];
        slow.length = 0;
        if (mid > 30) opts.onSlow?.();
        if (dead) return;
      }
    }
    for (const [k, run] of jobs) if (!run(dt)) jobs.delete(k);
    let busy = jobs.size > 0;
    const near = Math.min(1, dt * 7);
    lean.x += (lean.tx - lean.x) * near;
    lean.y += (lean.ty - lean.y) * near;
    if (Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > 0.002) busy = true;
    for (const id of Object.keys(things) as Thing[]) {
      const want = hovered === id ? 0.22 : 0, is = lift[id] ?? 0;
      lift[id] = Math.abs(want - is) < 0.004 ? want : is + (want - is) * Math.min(1, dt * 14);
      things[id].position.y = lift[id] + (id === "race" ? 0.01 : 0);
      if (lift[id] !== want) busy = true;
    }
    aim();
    draw();
    if (busy) raf = requestAnimationFrame(tick);
  }
  const timed = (secs: number, step: (t: number) => void, end?: () => void) => {
    let t = 0;
    return (dt: number) => {
      t = Math.min(1, t + dt / secs);
      step(t);
      if (t === 1) end?.();
      return t < 1;
    };
  };

  /* ---------- what each game does ---------- */
  const put = (ds: Disc[], ms: THREE.Mesh[], y: number) => ds.forEach((d, i) => ms[i].position.set(d.x, d.down ? -2 : y, d.z));
  const cY = 0.37, pY = 0.35 + BR;
  const carromStart = () => [...carromSpots(CR).map(([x, z]) => disc(x, z, CR)), disc(0.55, 1.49, 0.21, 2.6)];
  const poolStart = () => [disc(-PW / 4, 0, BR), ...rackSpots(BR, PW / 5).map(([x, z]) => disc(x, z, BR))];
  let cDiscs = carromStart(), pDiscs = poolStart();
  put(cDiscs, [...coins, striker], cY);
  put(pDiscs, balls, pY);

  /** Slide everything back to its opening place, then strike. */
  const reset = (ms: THREE.Mesh[], fresh: Disc[], y: number, secs: number) => {
    const from = ms.map((m) => m.position.clone());
    const same = from.every((p, i) => Math.hypot(p.x - fresh[i].x, p.z - fresh[i].z) < 0.01);
    if (same) return () => false;
    return timed(secs, (t) => fresh.forEach((d, i) => {
      const k = ease(t), sunk = from[i].y < 0;
      ms[i].position.set(sunk ? d.x : from[i].x + (d.x - from[i].x) * k, sunk ? y + (1 - out(t)) * 1.4 : y, sunk ? d.z : from[i].z + (d.z - from[i].z) * k);
    }));
  };
  const chain = (...steps: Array<() => (dt: number) => boolean>) => {
    let run = steps.shift()!();
    return (dt: number) => {
      if (run(dt)) return true;
      const next = steps.shift();
      if (!next) return false;
      run = next();
      return true;
    };
  };
  const roll = (b: THREE.Mesh, dx: number, dz: number) => {
    const far = Math.hypot(dx, dz);
    if (far > 1e-5) b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / far, 0, -dx / far), far / BR));
  };

  const acts: Record<Thing, (sound: boolean, hand?: TableOptions["hand"]) => { rolled?: number }> = {
    race(sound) {
      if (jobs.has("race")) return {};
      if (sound) engine.start();
      let prev = 0;
      jobs.set("race", timed(3.6, (t) => {
        const k = ease(t) * 0.45 + t * t * (3 - 2 * t) * 0.55, a = PARKED + k * Math.PI * 2, v = k - prev;
        prev = k;
        drive(a);
        wheels.forEach((o) => (o.rotation.x += (v * Math.PI * 2 * TRACK_MID) / 0.31));
        const s = clamp01(Math.sin(Math.PI * t) * 1.15);
        body.rotation.z = -0.07 * s;
        body.rotation.x = t < 0.12 ? -0.09 * Math.sin((t / 0.12) * Math.PI) : 0;
        body.rotation.y = 0.16 * s;
        if (sound) engine.set(s, t < 0.6);
      }, () => { if (sound) engine.stop(); }));
      return {};
    },
    carrom(sound) {
      cDiscs = carromStart();
      const all = [...coins, striker], s = cDiscs[19], tx = (Math.random() - 0.5) * 0.12;
      jobs.set("carrom", chain(
        () => reset(all, cDiscs, cY, 0.4),
        () => timed(0.22, (t) => { striker.position.z = s.z + 0.16 * out(t); }),
        () => {
          const d = Math.hypot(tx - s.x, -s.z), v = 17;
          s.vx = ((tx - s.x) / d) * v;
          s.vz = (-s.z / d) * v;
          if (sound) sfx.strike(1);
          return (dt) => {
            const r = advance(cDiscs, cTray, dt);
            put(cDiscs, all, cY);
            if (sound && r.hit > 1.2) sfx.click(r.hit / 9);
            if (sound && r.pocketed) sfx.drop();
            return moving(cDiscs);
          };
        },
      ));
      return {};
    },
    pool(sound) {
      pDiscs = poolStart();
      const c = pDiscs[0], aimZ = (Math.random() - 0.5) * 0.16;
      jobs.set("pool", chain(
        () => reset(balls, pDiscs, pY, 0.45),
        () => {
          cue.visible = true;
          cue.rotation.set(0, Math.atan2(-aimZ, PW / 5 - c.x), 0.07);
          return timed(0.42, (t) => cue.position.set(c.x - BR - 0.06 - (t < 0.7 ? out(t / 0.7) : 1 - ((t - 0.7) / 0.3) ** 2) * 0.75, pY + 0.03, 0));
        },
        () => {
          const d = Math.hypot(PW / 5 - c.x, aimZ), v = 17.5;
          c.vx = ((PW / 5 - c.x) / d) * v;
          c.vz = (aimZ / d) * v;
          if (sound) sfx.strike(1);
          let t = 0;
          return (dt) => {
            t += dt;
            if (t > 0.12) cue.visible = false;
            const was = pDiscs.map((x) => [x.x, x.z]);
            const r = advance(pDiscs, pTray, dt);
            pDiscs.forEach((x, i) => roll(balls[i], x.x - was[i][0], x.z - was[i][1]));
            put(pDiscs, balls, pY);
            if (sound && r.hit > 0.8) sfx.click(r.hit / 9);
            if (sound && r.pocketed) sfx.drop();
            return moving(pDiscs) || t < 0.2;
          };
        },
      ));
      return {};
    },
    ludo(sound) {
      const rolled = 1 + Math.floor(Math.random() * 6);
      const end = facing(rolled, Math.random() * 0.9 - 0.2);
      const axis = new THREE.Vector3(1, 0.35, -0.8).normalize(), spin = new THREE.Quaternion();
      if (sound) sfx.dice();
      jobs.set("ludo", timed(0.95, (t) => {
        const hop = t < 0.62 ? Math.sin((t / 0.62) * Math.PI) * 2.5 : t < 0.87 ? Math.sin(((t - 0.62) / 0.25) * Math.PI) * 0.42 : 0;
        die.position.set(DIE_AT.x, DIE_AT.y + hop, DIE_AT.z);
        die.quaternion.copy(spin.setFromAxisAngle(axis, (1 - out(clamp01(t / 0.9))) * 13)).multiply(end);
      }));
      return { rolled };
    },
    party(sound, hand) {
      if (sound) sfx.flip();
      let swapped = !hand;
      const was = wild.rotation.y;
      jobs.set("party", chain(
        () => timed(0.34, (t) => {
          spread(1 - ease(t));
          wild.rotation.y = was + ease(t) * Math.PI;
        }, () => { if (hand) void setHand(hand).then(() => { swapped = true; }); }),
        () => () => !swapped,
        () => {
          if (sound) sfx.deal();
          return timed(0.5, (t) => {
            const k = out(t);
            spread(k + Math.sin(t * Math.PI) * 0.1);
            wild.rotation.y = was + Math.PI + k * Math.PI;
          }, () => { wild.rotation.y = 0; });
        },
      ));
      return {};
    },
  };

  const setQuality = (q: Quality) => {
    quality = q;
    patches.visible = (patches.userData.under as THREE.Mesh).visible = q === "light";
    renderer.shadowMap.enabled = lamp.castShadow = q === "full";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === "full" ? 1.75 : 1.2));
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) x.needsUpdate = true;
    });
    if (w) renderer.setSize(w, h, false);
    slow.length = 0;
  };
  setQuality(quality);

  return {
    act(thing, o = {}) {
      const r = acts[thing](o.sound ?? true, o.hand);
      wake();
      return r;
    },
    hover(thing) {
      hovered = thing;
      wake();
    },
    tilt(x, y) {
      lean.tx = x;
      lean.ty = y;
      wake();
    },
    resize(nw, nh) {
      w = nw;
      h = nh;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      aim();
      draw();
    },
    setActive(on) {
      active = on;
      if (!on) engine.stop();
      if (on) wake();
    },
    setQuality(q) {
      setQuality(q);
      draw();
    },
    bounds(thing) {
      const p = new THREE.Vector3(), b = [Infinity, Infinity, -Infinity, -Infinity];
      scene.updateMatrixWorld(true);
      things[thing].traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g || !o.visible || !o.parent?.visible || ((o as THREE.Mesh).material as THREE.Material).transparent) return;
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i += 3) {
          p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(camera);
          b[0] = Math.min(b[0], (p.x + 1) * 50);
          b[2] = Math.max(b[2], (p.x + 1) * 50);
          b[1] = Math.min(b[1], (1 - p.y) * 50);
          b[3] = Math.max(b[3], (1 - p.y) * 50);
        }
      });
      return b as [number, number, number, number];
    },
    stats: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      engine.stop();
      scene.traverse((o) => {
        const x = o as THREE.Mesh;
        x.geometry?.dispose();
        for (const m of Array.isArray(x.material) ? x.material : x.material ? [x.material] : []) {
          (m as THREE.MeshStandardMaterial).map?.dispose();
          m.dispose();
        }
      });
      env.dispose();
      renderer.dispose();
    },
  };
}
