import * as THREE from "three";

/**
 * The runner's body: one skinned mesh with its own clothes, and his hair and
 * beard as a second one. Shape, skeleton and pictures are our own files in
 * /runner, loaded once and kept for the next round.
 */
export const BONES = ["hips", "spine", "chest", "neck", "head", "armL", "foreL", "handL", "thighL", "shinL", "footL", "toeL", "armR", "foreR", "handR", "thighR", "shinR", "footR", "toeR", "flapB", "flapL", "flapR"] as const;
export type Bone = (typeof BONES)[number];

interface Shape { joints: { parent: number; at: THREE.Vector3 }[]; body: THREE.BufferGeometry; hair: THREE.BufferGeometry }

/** Positions are kept in 16 bits across a two metre box; the rest in 8. */
export function readMan(buf: ArrayBuffer): Shape {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x334e414d) throw new Error("not a runner file");
  const n = v.getUint32(4, true), joints: Shape["joints"] = [];
  let o = 8;
  for (let i = 0; i < n; i++, o += 16) joints.push({ parent: v.getInt32(o, true), at: new THREE.Vector3(v.getFloat32(o + 4, true), v.getFloat32(o + 8, true), v.getFloat32(o + 12, true)) });
  const mesh = () => {
    const count = v.getUint32(o, true), idx = v.getUint32(o + 4, true), g = new THREE.BufferGeometry();
    o += 8;
    const raw = new Uint16Array(buf, o, count * 4), pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) for (let a = 0; a < 3; a++) pos[i * 3 + a] = (raw[i * 4 + a] / 65535) * 2 - (a === 1 ? 0.1 : 1);
    o += count * 8;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, o, count * 4), 4, true));
    o += count * 4;
    g.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(buf, o, count * 2), 2, true));
    o += count * 4;
    g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint8Array(buf, o, count * 4), 4));
    o += count * 4;
    g.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array(buf, o, count * 4), 4, true));
    o += count * 4;
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o, idx), 1));
    o += (idx + (idx % 2)) * 2;
    return g;
  };
  return { joints, body: mesh(), hair: mesh() };
}

const cache = new Map<string, Promise<unknown>>();
const once = <T,>(url: string, get: () => Promise<T>) => {
  let p = cache.get(url) as Promise<T> | undefined;
  if (!p) {
    p = get();
    cache.set(url, p);
    p.catch(() => cache.delete(url)); // a lost connection may come back
  }
  return p;
};
const picture = (url: string) =>
  once(url, async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return createImageBitmap(await r.blob(), { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  });

export interface Man { group: THREE.Group; bone: Record<Bone, THREE.Bone>; rest: Record<Bone, THREE.Vector3>; free: () => void }

/** Files for one level: a phone gets the half-size pictures. */
export async function loadMan(level: "low" | "medium" | "high", material: (part: "body" | "hair", p: THREE.MeshStandardMaterialParameters) => THREE.Material, base = "/runner/"): Promise<Man> {
  const size = level === "high" ? "2k" : "1k", file = `${base}man${level === "high" ? "" : "-s"}.bin`; // fewer points on a phone
  const [buf, col, folds, shine, hairPic] = await Promise.all([
    once(file, async () => { const r = await fetch(file); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.arrayBuffer(); }),
    picture(`${base}man-${size}.webp`),
    level === "low" ? null : picture(`${base}man-folds-${size}.webp`),
    level === "high" ? picture(`${base}man-shine.webp`) : null,
    picture(`${base}man-hair.webp`),
  ]);
  const shape = readMan(buf), textures: THREE.Texture[] = [];
  const tex = (im: ImageBitmap, colour: boolean) => {
    const t = new THREE.Texture(im as unknown as HTMLImageElement);
    t.flipY = false;
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = level === "low" ? 1 : 4;
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };
  const skin = material("body", { map: tex(col, true), ...(folds ? { normalMap: tex(folds, false) } : {}), ...(shine ? { roughnessMap: tex(shine, false), roughness: 1 } : { roughness: 0.85 }), side: THREE.DoubleSide });
  const locks = material("hair", { map: tex(hairPic, true), alphaTest: 0.42, roughness: 0.78, side: THREE.DoubleSide });
  const bones = shape.joints.map((j, i) => {
    const b = new THREE.Bone(), up = shape.joints[j.parent];
    b.name = BONES[i];
    b.position.copy(j.at);
    if (up) b.position.sub(up.at);
    return b;
  });
  shape.joints.forEach((j, i) => { if (j.parent >= 0) bones[j.parent].add(bones[i]); });
  const group = new THREE.Group();
  group.add(bones[0]);
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const [g, m] of [[shape.body, skin], [shape.hair, locks]] as const) {
    const mesh = new THREE.SkinnedMesh(g, m);
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; // he is always in the picture
    mesh.castShadow = level !== "low" && m === skin;
    mesh.receiveShadow = level === "high";
    group.add(mesh);
  }
  const named = <T,>(f: (i: number) => T) => Object.fromEntries(BONES.map((b, i) => [b, f(i)])) as Record<Bone, T>;
  return {
    group, bone: named((i) => bones[i]), rest: named((i) => bones[i].position.clone()),
    free: () => { shape.body.dispose(); shape.hair.dispose(); textures.forEach((t) => t.dispose()); skin.dispose(); locks.dispose(); skeleton.dispose(); },
  };
}
