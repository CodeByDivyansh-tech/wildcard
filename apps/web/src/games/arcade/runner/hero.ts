import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { RunState } from "@toli/shared/games/runner";
import { loadMan, type Man } from "./man";

/**
 * The runner. His body is a skinned mesh with its own clothes (man.ts); how he
 * moves is decided here. Poses are blended, never switched. A plain figure of
 * rounded shapes stands in for him if his files can't be fetched.
 */
const C = { skin: "#9a6240", hair: "#1d1512", hoodie: "#e8703a", hoodDark: "#b84f22", trouser: "#2b3a52", shoe: "#f1ede4", sole: "#d8452e", bag: "#1f7f78", strap: "#145450", scarf: "#f0e4c8", scarfDark: "#d9c79c", sock: "#f4f1ea" };

type Part = [THREE.BufferGeometry, string];
const tint = ([g, color]: Part) => {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  const plain = g.index ? g.toNonIndexed() : g;
  plain.setAttribute("color", new THREE.BufferAttribute(a.length === plain.attributes.position.count * 3 ? a : fill(c, plain.attributes.position.count), 3));
  plain.deleteAttribute("uv");
  return plain;
};
const fill = (c: THREE.Color, n: number) => {
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  return a;
};
const made = (parts: Part[]) => mergeGeometries(parts.map(tint))!;
/** A limb from the joint down, thinner towards its end. */
const limb = (top: number, bottom: number, len: number) => {
  const g = new THREE.CapsuleGeometry(top, len, 4, 10).translate(0, -len / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, -p.getY(i) / len)), s = 1 + (bottom / top - 1) * k;
    p.setX(i, p.getX(i) * s);
    p.setZ(i, p.getZ(i) * s);
  }
  return g;
};
const ball = (r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);

/**
 * One stride of a real runner, in radians, from the moment the foot lands:
 * thigh forward, knee bent, foot (toes up is less than nought).
 */
const STRIDE = [
  // when, thigh, knee, foot
  [0, 0.52, 0.3, -0.06], [0.07, 0.42, 0.62, -0.22], [0.16, 0.18, 0.7, -0.34], [0.27, -0.2, 0.42, -0.1], [0.35, -0.42, 0.34, 0.42],
  [0.44, -0.36, 0.95, 0.5], [0.55, 0.02, 1.72, 0.34], [0.66, 0.55, 1.95, 0.16], [0.77, 0.95, 1.55, 0.02], [0.87, 0.94, 0.9, -0.08], [0.95, 0.7, 0.42, -0.1],
];
/** Smooth all the way round: a curve through the four nearest moments. */
function gait(at: number, what: 1 | 2 | 3) {
  const n = STRIDE.length, t = ((at % 1) + 1) % 1;
  let i = n - 1;
  while (STRIDE[i][0] > t) i--;
  const key = (k: number) => STRIDE[((k % n) + n) % n], when = (k: number) => key(k)[0] + Math.floor(k / n);
  const span = when(i + 1) - when(i), u = (t - when(i)) / span, a = key(i)[what], b = key(i + 1)[what];
  const ma = ((b - key(i - 1)[what]) / (when(i + 1) - when(i - 1))) * span, mb = ((key(i + 2)[what] - a) / (when(i + 2) - when(i))) * span;
  return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * ma + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * mb;
}
const THIGH = 0.41, SHIN = 0.447;

interface Pose {
  hipY: number;
  lean: number;
  twist: number;
  roll: number;
  head: number;
  arms: [number, number];
  spread: number;
  elbows: [number, number];
  legs: [number, number];
  knees: [number, number];
  feet: [number, number];
}

export type HeroMaterial = (part: "plain" | "body" | "hair", p: THREE.MeshStandardMaterialParameters) => THREE.Material;
export function makeHero(material: HeroMaterial, level: "low" | "medium" | "high", ready?: () => void) {
  const shadows = level !== "low", mat = material("plain", { vertexColors: true, roughness: 0.85 });
  const group = new THREE.Group(), plain = new THREE.Group();
  group.add(plain);
  plain.visible = false;
  let man: Man | null = null, gone = false, waited = 0, failed = false;
  loadMan(level, material).then((m) => {
    if (gone) return m.free();
    man = m;
    plain.visible = false;
    group.add(m.group);
    ready?.();
  }, () => { failed = true; });
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number, g: THREE.BufferGeometry) => {
    const j = new THREE.Group(), m = new THREE.Mesh(g, mat);
    j.position.set(x, y, z);
    m.castShadow = shadows;
    j.add(m);
    parent.add(j);
    return j;
  };
  const hips = joint(plain, 0, 0.92, 0, made([[ball(0.155, 0, 0.02, 0, 1.08, 0.8, 0.86), C.trouser]]));
  const chest = joint(hips, 0, 0.06, 0, made([
    [limb(0.165, 0.15, 0.3).rotateX(Math.PI).scale(1.12, 1, 0.84), C.hoodie],
    [ball(0.17, 0, 0.36, 0, 1.16, 0.72, 0.84), C.hoodie],
    [new THREE.TorusGeometry(0.105, 0.05, 8, 16).rotateX(1.25).translate(0, 0.5, -0.045), C.hoodDark],
    [ball(0.12, 0, 0.44, -0.12, 1, 0.85, 0.55), C.hoodDark],
    [new THREE.TorusGeometry(0.082, 0.036, 8, 16).rotateX(1.45).translate(0, 0.545, 0.005), C.scarf],
    [new THREE.BoxGeometry(0.3, 0.035, 0.2).translate(0, 0.02, 0), C.hoodDark],
    // Backpack
    [new THREE.CapsuleGeometry(0.115, 0.17, 5, 12).scale(1.12, 1, 0.72).translate(0, 0.24, -0.215), C.bag],
    [new THREE.CapsuleGeometry(0.075, 0.06, 4, 10).rotateZ(Math.PI / 2).scale(1, 1, 0.6).translate(0, 0.16, -0.3), C.strap],
    [new THREE.TorusGeometry(0.15, 0.018, 6, 14).scale(0.55, 1.05, 1).rotateY(0).translate(0.095, 0.3, 0.02), C.strap],
    [new THREE.TorusGeometry(0.15, 0.018, 6, 14).scale(0.55, 1.05, 1).translate(-0.095, 0.3, 0.02), C.strap],
  ]));
  // The scarf's loose end: four short pieces, each following the one before.
  const tail: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) tail.push(joint(tail[i - 1] ?? chest, i ? 0 : 0.05, i ? -0.13 : 0.53, i ? 0 : -0.075, made([[new THREE.BoxGeometry(0.105 - i * 0.008, 0.14, 0.022).translate(0, -0.065, 0), i % 2 ? C.scarfDark : C.scarf]])));
  const head = joint(chest, 0, 0.54, 0.01, made([
    [new THREE.CylinderGeometry(0.05, 0.06, 0.1, 10).translate(0, 0.01, 0), C.skin],
    [ball(0.108, 0, 0.15, 0.012, 0.92, 1.1, 1), C.skin],
    [ball(0.022, 0.1, 0.14, 0.0), C.skin],
    [ball(0.022, -0.1, 0.14, 0.0), C.skin],
    // Hair: a full crop with a tuft that catches the wind.
    [ball(0.118, 0, 0.19, -0.018, 0.98, 0.92, 1.02), C.hair],
    [ball(0.06, 0.02, 0.29, 0.02, 1.3, 0.6, 1.3), C.hair],
    [ball(0.05, -0.04, 0.27, -0.06, 1.1, 0.8, 1.1), C.hair],
  ]));
  const arm = (s: number) => {
    const upper = joint(chest, s * 0.215, 0.41, 0, made([[ball(0.072), C.hoodie], [limb(0.062, 0.05, 0.25), C.hoodie]]));
    const fore = joint(upper, 0, -0.27, 0, made([[limb(0.05, 0.042, 0.13), C.hoodie], [new THREE.CylinderGeometry(0.047, 0.047, 0.035, 10).translate(0, -0.165, 0), C.hoodDark], [limb(0.036, 0.03, 0.07).translate(0, -0.15, 0), C.skin], [ball(0.044, 0, -0.27, 0.005, 0.8, 1.15, 1), C.skin]]));
    return { upper, fore };
  };
  const leg = (s: number) => {
    const thigh = joint(hips, s * 0.09, -0.02, 0, made([[limb(0.092, 0.066, 0.4), C.trouser]]));
    const shin = joint(thigh, 0, -0.42, 0, made([
      [limb(0.066, 0.05, 0.3), C.trouser],
      [new THREE.CylinderGeometry(0.04, 0.04, 0.08, 10).translate(0, -0.37, 0), C.sock],
      [new THREE.CapsuleGeometry(0.052, 0.13, 5, 10).rotateX(Math.PI / 2).scale(0.95, 0.85, 1).translate(0, -0.43, 0.055), C.shoe],
      [new THREE.BoxGeometry(0.1, 0.028, 0.25).translate(0, -0.475, 0.055), C.sole],
    ]));
    return { thigh, shin };
  };
  // The player's left is +x, because we look along +z.
  const arms = [arm(1), arm(-1)], legs = [leg(1), leg(-1)];

  const now: Pose = { hipY: 0.92, lean: 0.1, twist: 0, roll: 0, head: 0, arms: [0, 0], spread: 0.12, elbows: [1.4, 1.4], legs: [0, 0], knees: [0.2, 0.2], feet: [0, 0] };
  let stride = 0, wasAir = false, squash = 0, flying = 0;

  /** Move towards the pose this moment asks for. `dt` in seconds. */
  function animate(s: RunState, dt: number, running: boolean, calm: boolean) {
    const v = running ? s.speed : 0;
    stride += dt * (running ? 7.2 + v * 0.42 : 1.6);
    const turn = stride / (Math.PI * 2), a = Math.sin(stride), fast = Math.min(1, v / 24);
    let to: Pose, quick = 16;
    if (s.crashed) {
      to = s.crashCell === "gap"
        ? { hipY: 0.95, lean: -0.3, twist: 0, roll: 0, head: -0.4, arms: [-2.6, -2.4], spread: 0.7, elbows: [0.3, 0.3], legs: [0.6, -0.4], knees: [0.7, 0.9], feet: [0.4, 0.4] }
        : { hipY: 0.17, lean: -1.2, twist: 0.12, roll: 0.12, head: 0.55, arms: [0.95, 1.15], spread: 0.55, elbows: [0.35, 0.45], legs: [1.45, 1.2], knees: [0.45, 1.05], feet: [0.1, 0.25] };
      quick = 9;
    } else if (s.power.kite > 0) to = { hipY: 0.9, lean: 0.5, twist: a * 0.06, roll: 0, head: -0.3, arms: [-2.7, -2.7], spread: 0.2, elbows: [0.14, 0.14], legs: [-0.4 + a * 0.12, -0.65 - a * 0.12], knees: [0.55, 0.9], feet: [0.55, 0.6] };
    else if (s.slide > 0 && !s.air) to = { hipY: 0.17, lean: -0.62, twist: 0.2, roll: 0.1, head: 0.55, arms: [0.95, -0.85], spread: 0.3, elbows: [0.35, 1.0], legs: [1.72, 2.1], knees: [0.12, 1.75], feet: [-0.15, 0.1] };
    else if (s.air) {
      const up = s.vy > 0;
      to = { hipY: 0.98, lean: up ? 0.24 : 0.12, twist: up ? 0.1 : 0, roll: 0, head: up ? 0.05 : 0.2, arms: up ? [0.75, -1.05] : [-0.35, -0.2], spread: up ? 0.3 : 0.62, elbows: up ? [1.3, 1.25] : [0.8, 0.9], legs: up ? [1.28, -0.5] : [0.72, 0.2], knees: up ? [1.35, 0.75] : [0.45, 0.4], feet: up ? [0.05, 0.6] : [0.12, 0.3] };
      quick = 14;
    } else if (!running) to = { hipY: 0.918 + a * 0.003, lean: 0.03, twist: 0, roll: 0, head: 0.02 + a * 0.01, arms: [0.03, -0.02], spread: 0.17 + a * 0.004, elbows: [0.26, 0.3], legs: [0.05, -0.03], knees: [0.05, 0.04], feet: [0, -0.01] };
    else {
      // The faster he goes the longer his step.
      const reach = 0.74 + fast * 0.26, trip = s.stumble > 130 ? 1 : 0, L = turn, R = turn + 0.5;
      const leg = (t: number) => gait(t, 1) * reach + 0.02, knee = (t: number) => gait(t, 2) * (0.8 + fast * 0.2), foot = (t: number) => gait(t, 3);
      const down = (t: number) => { const h = leg(t) - now.lean * 0.12; return THIGH * Math.cos(h) + SHIN * Math.cos(h - knee(t)); };
      // His hips ride on whichever foot is lower, and he leaves the ground twice a stride.
      const off = Math.max(0, Math.sin(((turn * 2) % 1) * Math.PI * 2 - 4.4)) * (0.02 + 0.035 * fast);
      const swing = Math.cos(turn * Math.PI * 2 + 0.8);
      to = {
        hipY: Math.max(down(L), down(R)) + 0.066 + off,
        lean: 0.13 + fast * 0.1 + trip * 0.4,
        twist: swing * -0.13, roll: 0, head: -0.05 - fast * 0.05,
        arms: [0.22 + swing * 0.72 * reach, 0.22 - swing * 0.72 * reach],
        spread: 0.17 + trip * 0.6,
        elbows: [1.62 - swing * 0.34, 1.62 + swing * 0.34],
        legs: [leg(L), leg(R)], knees: [knee(L), knee(R)], feet: [foot(L), foot(R)],
      };
      quick = 34;
    }
    if (wasAir && !s.air && !s.crashed) squash = 1;
    wasAir = s.air;
    squash *= Math.exp(-dt * 11);
    const k = calm ? 1 : 1 - Math.exp(-dt * quick), mix = (p: number, q: number) => p + (q - p) * k;
    now.hipY = mix(now.hipY, to.hipY - squash * 0.16);
    for (const f of ["lean", "twist", "roll", "head", "spread"] as const) now[f] = mix(now[f], to[f]);
    for (const f of ["arms", "elbows", "legs", "knees", "feet"] as const) for (const i of [0, 1] as const) now[f][i] = mix(now[f][i], to[f][i]);

    const wind = calm ? 0.4 : s.crashed ? 0.08 : Math.min(1, v / 20) + (s.air ? 0.25 : 0);
    if (man) return move(man, s, wind, calm);
    waited += dt;
    plain.visible = failed || waited > 1.2; // a slow line: play now, he takes over when he is here
    hips.position.y = now.hipY;
    hips.rotation.set(now.lean * 0.45, now.twist * 0.7, now.roll);
    chest.rotation.set(now.lean * 0.55, -now.twist * 1.7, 0);
    head.rotation.set(-now.lean * 0.7 - now.head, now.twist, 0);
    // Standing still it hangs; at speed it streams out behind, higher the faster, and flaps.
    tail.forEach((t, i) => {
      t.rotation.x = (i ? 0.1 : 1.15 * wind + 0.12 - now.lean * 0.9) + (calm ? 0 : Math.sin(stride * 1.7 - i * 1.1) * (0.08 + i * 0.07) * wind);
      t.rotation.z = calm ? 0 : Math.sin(stride * 1.1 - i * 0.9) * 0.12 * wind;
    });
    [1, -1].forEach((side, i) => {
      arms[i].upper.rotation.set(now.arms[i], 0, side * now.spread);
      arms[i].fore.rotation.x = -now.elbows[i];
      legs[i].thigh.rotation.x = -now.legs[i] - now.lean * 0.45;
      legs[i].shin.rotation.x = now.knees[i];
    });
  }
  /** The same pose, on his real skeleton. */
  function move(m: Man, s: RunState, wind: number, calm: boolean) {
    const b = m.bone, h = m.rest.hips, sit = THREE.MathUtils.clamp((0.5 - now.hipY) / 0.3, 0, 1);
    flying += ((s.power.kite > 0 ? 1 : 0) - flying) * 0.2;
    b.hips.position.set(h.x, h.y + now.hipY - 0.92, h.z);
    b.hips.rotation.set(now.lean * 0.3, now.twist * 0.7, now.roll);
    b.spine.rotation.set(now.lean * 0.3, -now.twist * 0.7, 0);
    b.chest.rotation.set(now.lean * 0.4, -now.twist * 1.1, -now.roll * 0.6);
    b.neck.rotation.set(-now.lean * 0.3 - now.head * 0.4, now.twist * 0.5, 0);
    b.head.rotation.set(-now.lean * 0.45 - now.head * 0.6, now.twist * 0.5, 0);
    for (const [i, side, n] of [[0, 1, "L"], [1, -1, "R"]] as const) {
      const bent = Math.min(1, now.elbows[i] / 1.5);
      b[`arm${n}`].rotation.set(now.arms[i], -side * 0.3 * bent, side * (now.spread - 0.17), "YXZ");
      b[`fore${n}`].rotation.set(-Math.max(0, now.elbows[i] - 0.2), 0, -side * 0.12 * bent);
      b[`hand${n}`].rotation.set(sit * -0.7, 0, 0);
      // Feet fall close to the line he runs along.
      b[`thigh${n}`].rotation.set(-now.legs[i] - now.lean * 0.12, 0, -side * 0.05);
      b[`shin${n}`].rotation.x = now.knees[i];
      b[`foot${n}`].rotation.x = now.feet[i];
      const under = now.knees[i] - now.legs[i] + now.feet[i]; // how far the sole is tipped on its toes
      b[`toe${n}`].rotation.x = -THREE.MathUtils.clamp(under - 0.25, 0, 0.55) * (now.knees[i] < 0.8 ? 1 : 0.3);
      // The front of the jacket gives way to the thigh and is blown back beside it.
      const lift = Math.max(0, now.legs[i]), flap = b[`flap${n}`];
      flap.rotation.x = -lift * 0.62 * (1 - sit * 0.6) + wind * 0.12 + (calm ? 0 : Math.sin(stride * 2.3 + i * 2) * 0.05 * wind);
      flap.rotation.z = side * (wind * 0.2 + (calm ? 0 : Math.sin(stride * 3.1 + i) * 0.07 * wind));
    }
    b.flapB.rotation.x = 0.06 + wind * 0.42 + (calm ? 0 : Math.sin(stride * 2.9) * 0.11 * wind) - sit * 0.3 + flying * 0.1;
  }
  return { group, animate, /** Is he himself yet, not the stand-in? */ here: () => !!man, free: () => { gone = true; man?.free(); }, /** 0 to 1 round one double step: for footfalls. */ stride: () => (stride / (Math.PI * 2)) % 1 };
}
export type Hero = ReturnType<typeof makeHero>;
