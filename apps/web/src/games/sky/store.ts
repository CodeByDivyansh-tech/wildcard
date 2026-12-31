import { Sky as R } from "@toli/shared";

const STEP = 1000 / 30, MAX_GAP = 250;
/** If news stops coming, others stop moving after this many steps. */
const MAX_AHEAD = 16;
/** Your own things you see at once, from the rules on this phone. Everything else waits for the server. */
const MINE = new Set<R.Event["k"]>(["gate", "miss", "ring", "close", "splash", "touch", "free", "pop", "blast", "guard", "shot"]);
export interface At { x: number; y: number; z: number; h: number; p: number }
const at = (f: R.Flyer): At => ({ x: f.x, y: f.y, z: f.z, h: f.h, p: f.p });
const still = (): At => ({ x: 0, y: 0, z: 0, h: 0, p: 0 });

/**
 * The race as this phone sees it. The server sends where everything was a
 * moment ago; from there we play our own newer controls again with the same
 * rules, so our plane answers at once. What was drawn differently is blended
 * away over a few pictures.
 */
export class SkyStore {
  s: R.State;
  /** The controls for the next step, or null when this player can't fly now. */
  controls: () => R.Controls | null = () => null;
  onStep: (c: R.Controls, q: number) => void = () => {};
  onEvent: (e: R.Event) => void = () => {};
  private others: R.Controls[];
  private pending: Array<{ q: number; c: R.Controls; at: number }> = [];
  private before: At[];
  private off: At[];
  // Starts higher after a reload, so the server never takes a new control for an old one.
  private q = Math.floor(Date.now() / 20) % 2 ** 31;
  private last: number | null = null;
  private acc = 0;
  private ahead = 0;
  private newest = -1;
  /** From taking a step to hearing that the server has taken it too, ms. */
  delay = 0;

  constructor(s: R.State, readonly me: number, readonly id: string) {
    this.s = s; this.others = s.flyers.map(() => R.readControls([])); this.before = s.flyers.map(at); this.off = s.flyers.map(still);
  }

  onSnap(n: R.Snap) {
    if (n.n <= this.newest || n.f.length !== this.s.flyers.length) return;
    this.newest = n.n;
    const drawn = this.at(), ack = n.acks[this.id] ?? -1;
    n.c.forEach((c, i) => (this.others[i] = R.readControls(c)));
    const done = this.pending.find((p) => p.q === ack); if (done) { const took = performance.now() - done.at; this.delay += (took - this.delay) * (this.delay ? 0.08 : 1); }
    this.pending = this.pending.filter((p) => p.q > ack);
    this.s = R.unpackState(this.s, n); this.before = this.s.flyers.map(at); this.ahead = 0;
    for (const p of this.pending) this.play(p.c);
    const now = this.at(false);
    drawn.forEach((d, i) => { const a = now[i], far = Math.hypot(d.x - a.x, d.y - a.y, d.z - a.z) > 14; this.off[i] = far ? still() : { x: d.x - a.x, y: d.y - a.y, z: d.z - a.z, h: R.turn(a.h, d.h), p: d.p - a.p }; });
    for (const e of n.ev ?? []) if (!(MINE.has(e.k) && "id" in e && e.id === this.me)) this.onEvent(e);
  }

  /** One step of 1/30 s with these controls for our plane. */
  private play(c: R.Controls | null) {
    this.before = this.s.flyers.map(at);
    const all = this.others.map((o, i) => (i === this.me && c ? c : o)), news: R.Event[] = [];
    for (let k = 0; k < 2; k++) { news.push(...R.step(this.s, all)); this.s.over = false; }
    return news;
  }

  /** Brings everything to `now`, the time of the picture being drawn. Returns the seconds since the last one. */
  frame(now: number, running: boolean): number {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(MAX_GAP, now - this.last)); this.last = Math.max(now, this.last ?? now);
    if (running) {
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP; const c = this.s.flyers[this.me]?.done ? null : this.controls();
        if (c) { this.q += 1; this.pending.push({ q: this.q, c, at: performance.now() }); if (this.pending.length > 60) this.pending.shift(); this.onStep(c, this.q); }
        if (++this.ahead > MAX_AHEAD) { this.before = this.s.flyers.map(at); continue; }
        for (const e of this.play(c)) if (MINE.has(e.k) && "id" in e && e.id === this.me) this.onEvent(e);
      }
    } else this.acc = 0;
    const k = Math.exp((-dt / 1000) * 8); for (const o of this.off) { o.x *= k; o.y *= k; o.z *= k; o.h *= k; o.p *= k; }
    return dt / 1000;
  }

  /** Where each plane is drawn: between two steps, with what is still being blended away. */
  at(blend = true): At[] {
    const k = this.acc / STEP; return this.s.flyers.map((f, i) => { const w = this.before[i], b = Math.hypot(w.x - f.x, w.z - f.z) < 14 ? w : at(f) /* put back over the river: no gliding there */, o = blend && f.down <= 0 ? this.off[i] : still(); return { x: b.x + (f.x - b.x) * k + o.x, y: b.y + (f.y - b.y) * k + o.y, z: b.z + (f.z - b.z) * k + o.z, h: b.h + R.turn(b.h, f.h) * k + o.h, p: b.p + (f.p - b.p) * k + o.p }; });
  }
}
