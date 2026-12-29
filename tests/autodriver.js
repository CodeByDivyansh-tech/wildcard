// Test helper, run inside a page: a person who can drive. It listens to the
// race pictures the server sends this browser and presses the arrow keys.
// Nothing here touches the app: it reads the same WebSocket the app reads.
(() => {
  const dec = new TextDecoder();
  function unpack(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let i = 0;
    const str = (n) => { const s = dec.decode(b.subarray(i, i + n)); i += n; return s; };
    const arr = (n) => { const a = []; while (n--) a.push(read()); return a; };
    const map = (n) => { const o = {}; while (n--) { const k = read(); o[k] = read(); } return o; };
    const num = (m, n) => { const x = v[m](i); i += n; return x; };
    function read() {
      const c = b[i++];
      if (c < 0x80) return c;
      if (c < 0x90) return map(c & 15);
      if (c < 0xa0) return arr(c & 15);
      if (c < 0xc0) return str(c & 31);
      if (c >= 0xe0) return c - 256;
      switch (c) {
        case 0xc0: case 0xc1: return null;
        case 0xc2: return false;
        case 0xc3: return true;
        case 0xca: return num("getFloat32", 4);
        case 0xcb: return num("getFloat64", 8);
        case 0xcc: return num("getUint8", 1);
        case 0xcd: return num("getUint16", 2);
        case 0xce: return num("getUint32", 4);
        case 0xcf: return Number(num("getBigUint64", 8));
        case 0xd0: return num("getInt8", 1);
        case 0xd1: return num("getInt16", 2);
        case 0xd2: return num("getInt32", 4);
        case 0xd3: return Number(num("getBigInt64", 8));
        case 0xd4: i += 2; return undefined; // "undefined", as msgpackr writes it
        case 0xd9: return str(num("getUint8", 1));
        case 0xda: return str(num("getUint16", 2));
        case 0xdb: return str(num("getUint32", 4));
        case 0xdc: return arr(num("getUint16", 2));
        case 0xdd: return arr(num("getUint32", 4));
        case 0xde: return map(num("getUint16", 2));
        case 0xdf: return map(num("getUint32", 4));
        default: throw new Error("msgpack " + c);
      }
    }
    const type = read(); // after the first byte: the message's name, then its body
    return { type, data: i < b.length ? read() : undefined };
  }
  const held = {};
  const press = (code, on) => {
    if (!!held[code] === on) return;
    held[code] = on;
    window.dispatchEvent(new KeyboardEvent(on ? "keydown" : "keyup", { code, bubbles: true }));
  };
  function drive(car) {
    const T = window.__track?.[window.__room.match?.track];
    if (!T) return;
    const N = T.pts.length;
    const [x, z, h, v, , , idx] = car;
    const at = (idx + Math.round(5 + Math.max(0, v) * 0.22)) % N, tgt = { ...T.pts[at] };
    // Something stands on the road ahead: aim for the wider side of it.
    const o = (T.hazards ?? []).find((q) => { const gap = (q.idx - idx + N) % N; return gap < 22 || gap > N - 3; });
    if (o) {
      const left = T.half[o.idx] + o.side - o.r, right = T.half[o.idx] - o.side - o.r, side = right > left ? o.side + o.r + right / 2 : o.side - o.r - left / 2;
      tgt.x -= T.tan[at].z * side;
      tgt.z += T.tan[at].x * side;
    }
    let d = Math.atan2(tgt.x - x, tgt.z - z) - h;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const a = T.tan[(idx + 4) % N], b = T.tan[(idx + 16) % N];
    const bend = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z)));
    const safe = T.maxSpeed * 0.8 * (1 - Math.min(0.55, bend * 0.9));
    const s = -d * 2.4; // a bigger heading is a turn to the left, as seen from behind the car
    press("ArrowRight", s > 0.22);
    press("ArrowLeft", s < -0.22);
    const drift = Math.abs(car[7]) > 0 ? bend > 0.15 : bend > 0.35;
    press("Space", drift && v < safe + 4);
    press("ArrowUp", v < safe);
    press("ArrowDown", v > safe + 6);
  }
  window.__room = null;
  const Real = window.WebSocket;
  window.WebSocket = class extends Real {
    constructor(...a) {
      super(...a);
      this.addEventListener("message", (e) => {
        if (!(e.data instanceof ArrayBuffer)) return;
        const b = new Uint8Array(e.data);
        if (b[0] !== 13) return;
        let m;
        try { m = unpack(b.subarray(1)); } catch { return; }
        if (m.type === "state") {
          // A new match starts with nothing pressed, as in the app.
          if (m.data.matchNo !== window.__room?.matchNo) for (const k of Object.keys(held)) press(k, false);
          window.__room = m.data;
        }
        if (m.type === "race.snap" && window.__room) {
          const me = window.__room.players.find((p) => p.isYou);
          const car = me && m.data.cars[me.id];
          if (car) window.__car = car;
          if (car && window.__track) drive((window.__last = car));
        }
      });
    }
  };
})();
