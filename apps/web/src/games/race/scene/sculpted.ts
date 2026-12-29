import * as THREE from "three";
import type { CarModel } from "@toli/shared";

/**
 * The finished cars: sculpted by us offline and kept as small files in /cars.
 * A file holds half a car (the other half is its mirror image), its glass,
 * lamps, driver's place and number plates. Loaded once, kept for the next race.
 */
interface Head {
  wheels: Array<[x: number, z: number, size: number]>;
  exhaust: Array<[number, number, number]>;
  /** Where the driver sits: x, floor, z. Nobody, if he is part of the body already. */
  driver: [number, number, number] | null;
  parts: Record<string, Record<string, [at: number, count: number, type: string]>>;
}
type Raw = Record<string, Int16Array | Int8Array | Uint8Array | Uint16Array>;
const KIND: Record<string, { new (b: ArrayBuffer, at: number, n: number): Int16Array | Int8Array | Uint8Array | Uint16Array }> = { i2: Int16Array, i1: Int8Array, u1: Uint8Array, u2: Uint16Array };

export function readCar(buf: ArrayBuffer): { head: Head; part: (name: string) => Raw | null } {
  const v = new DataView(buf);
  if (v.getUint32(0, true) !== 0x31524143) throw new Error("not a car file");
  const n = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, n))) as Head;
  return {
    head,
    part: (name) => {
      const p = head.parts[name];
      return p ? Object.fromEntries(Object.entries(p).map(([k, [at, count, type]]) => [k, new KIND[type](buf, 12 + n + at, count)])) : null;
    },
  };
}

/** `mirror`: add the other half. `shrink`: small things are kept larger than life, for exactness. */
function solid(r: Raw, index: "i" | "f", mirror: boolean, shrink = 1) {
  const n = r.p.length / 4, k = mirror ? 2 : 1, idx = r[index] ?? r.i, m = idx.length;
  const pos = new Float32Array(n * 3 * k), nor = new Int8Array(n * 4 * k), out = new Uint16Array(m * k), g = new THREE.BufferGeometry();
  for (let h = 0; h < k; h++) {
    const s = h ? -1 : 1, o = h * n;
    for (let i = 0; i < n; i++) {
      for (let a = 0; a < 3; a++) {
        pos[(o + i) * 3 + a] = ((r.p[i * 4 + a] / 32767) * 2.5 * (a ? 1 : s)) / shrink;
        nor[(o + i) * 4 + a] = r.n[i * 4 + a] * (a ? 1 : s);
      }
    }
    // A mirror image turns inside out: walk its triangles the other way.
    for (let i = 0; i < m; i += 3) {
      out[h * m + i] = idx[i] + o;
      out[h * m + i + 1] = idx[i + (h ? 2 : 1)] + o;
      out[h * m + i + 2] = idx[i + (h ? 1 : 2)] + o;
    }
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  const twice = <T extends Uint8Array | Uint16Array>(a: T, make: (n: number) => T) => { const t = make(a.length * k); for (let h = 0; h < k; h++) t.set(a, h * a.length); return t; };
  if (r.uv) g.setAttribute("uv", new THREE.BufferAttribute(twice(r.uv as Uint16Array, (x) => new Uint16Array(x)), 2, true));
  if (r.c) g.setAttribute("color", new THREE.BufferAttribute(twice(r.c as Uint8Array, (x) => new Uint8Array(x)), 4, true));
  g.setIndex(new THREE.BufferAttribute(out, 1));
  return g;
}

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
const file = (url: string) => once(url, (r) => r.arrayBuffer());
const picture = (url: string) => once(url, async (r) => createImageBitmap(await r.blob(), { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
function texture(im: ImageBitmap, colour: boolean, sharp: number) {
  const t = new THREE.Texture(im as unknown as HTMLImageElement);
  t.flipY = false;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = sharp;
  t.needsUpdate = true;
  return t;
}

export interface Sculpt {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry | null;
  lamps: THREE.BufferGeometry | null;
  tail: THREE.BufferGeometry;
  plates: THREE.BufferGeometry;
  /** Red: how light the paint is (gaps and corners are dark). Green: bare parts. Blue: 1 where there is paint. */
  skin: THREE.Texture;
  relief: THREE.Texture | null;
  head: Head;
}
const BASE = "/cars/";
/** `fine`: the whole model with every edge, for your own car and strong machines. */
export async function loadCar(model: CarModel, fine: boolean, relief: boolean): Promise<Sculpt> {
  const [buf, skin, bumps] = await Promise.all([file(`${BASE}${model}.car`), picture(`${BASE}${model}${fine ? "" : "-s"}.webp`), relief ? picture(`${BASE}${model}-n.webp`) : null]);
  const { head, part } = readCar(buf), get = (name: string, mirror: boolean, index: "i" | "f" = "i") => { const r = part(name); return r ? solid(r, index, mirror) : null; };
  return { head, body: get("body", true, fine ? "i" : "f")!, glass: get("glass", true), lamps: get("lamps", true), tail: get("tail", true)!, plates: get("plates", false)!, skin: texture(skin, false, fine ? 8 : 2), relief: bumps && texture(bumps, false, 4) };
}
export interface Kit { tyre: THREE.BufferGeometry; rims: THREE.BufferGeometry[]; driver: THREE.BufferGeometry; tread: THREE.Texture }
export async function loadKit(fine: boolean): Promise<Kit> {
  const [buf, tread] = await Promise.all([file(`${BASE}wheels.car`), picture(`${BASE}tyre.webp`)]);
  const { part } = readCar(buf), f = fine ? "i" : "f", t = texture(tread, true, fine ? 8 : 2);
  t.wrapS = THREE.RepeatWrapping;
  const tyre = solid(part(fine ? "tyre" : "tyreLight")!, "i", false, 4);
  // Four turns of the picture round a tyre: whole numbers don't fit in the file.
  const uv = tyre.attributes.uv, a = new Float32Array(uv.count * 2);
  for (let i = 0; i < uv.count; i++) a.set([uv.getX(i) * 4 * 4.00025 / 4, uv.getY(i) * 4.00025], i * 2);
  tyre.setAttribute("uv", new THREE.BufferAttribute(a, 2));
  return { tyre, rims: [0, 1, 2].map((k) => solid(part(`rim${k}`)!, f, false, 4)), driver: solid(part("driver")!, f, false), tread: t };
}
