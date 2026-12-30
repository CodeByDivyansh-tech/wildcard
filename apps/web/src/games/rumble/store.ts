import { Rumble as R } from "@toli/shared";
import type { Spot } from "./play";

const STEP = 1000 / 30, MAX_GAP = 250;
/** If news stops coming, others stop moving after this many steps. */
const MAX_AHEAD = 14;
const wrap = (d: number) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const spot = (c: R.Truck): Spot => ({ x: c.x, z: c.z, h: c.h });

/**
 * The round as this phone sees it. The server sends where everything was a
 * moment ago; from there we play our own newer controls again with the same
 * rules, so our truck answers at once and everyone else stands where they are
 * by now. What was drawn differently is blended away over a few pictures.
 */
export class RumbleStore {
  s: R.State | null = null;
  /** The controls for the next step, or null when this player can't drive now. */
  controls: () => R.Controls | null = () => null;
  onStep: (c: R.Controls, q: number) => void = () => {};
  /** Something the server says has happened. */
  onEvent: (e: R.Event) => void = () => {};
  private bits = new Map<number, R.KnownBit>();
  private known = false;
  private others: R.Controls[] = [];
  private pending: Array<{ q: number; c: R.Controls; at: number }> = [];
  private before: Spot[] = [];
  private off: Spot[] = [];
  // Starts higher after a reload, so the server never takes a new control for an old one.
  private q = Math.floor(Date.now() / 20) % 2 ** 31;
  private last: number | null = null;
  private acc = 0;
  private ahead = 0;
  private newest = -1;
  /** From taking a step to hearing that the server has taken it too, ms. */
  delay = 0;

  constructor(readonly me: number) {}

  /** A new round, before anything has moved. */
  begin(s: R.State) {
    this.s = s; this.bits.clear(); this.known = false; this.pending = []; this.others = s.trucks.map(() => ({ steer: 0, go: 0, ram: false })); this.before = s.trucks.map(spot); this.off = s.trucks.map(() => ({ x: 0, z: 0, h: 0 })); this.acc = 0; this.ahead = 0; this.newest = -1;
  }

  onSnap(n: R.Snap, round: number) {
    if (!this.s || n.round !== round || n.n <= this.newest) return;
    this.newest = n.n;
    if (n.all) this.known = true;
    if (!this.known) return; // the first news must bring all the scrap
    const drawn = this.at(), { plan } = this.s, s = R.unpack(plan, n, this.bits), ack = n.acks[this.id] ?? -1;
    n.c.forEach((c, i) => (this.others[i] = { steer: c[0], go: c[1], ram: c[2] === 1 }));
    const done = this.pending.find((p) => p.q === ack); if (done) { const took = performance.now() - done.at; this.delay += (took - this.delay) * (this.delay ? 0.08 : 1); }
    this.pending = this.pending.filter((p) => p.q > ack);
    this.s = s; this.before = s.trucks.map(spot); this.ahead = 0;
    for (const p of this.pending) this.play(p.c);
    const now = this.at(false);
    drawn.forEach((d, i) => { const a = now[i]; if (!a) return; const far = Math.hypot(d.x - a.x, d.z - a.z) > 9; this.off[i] = far ? { x: 0, z: 0, h: 0 } : { x: d.x - a.x, z: d.z - a.z, h: wrap(d.h - a.h) }; });
    for (const e of n.ev ?? []) if (!(e.k === "ram" && e.id === this.me)) this.onEvent(e);
  }
  /** Our player id: the server names its answers by it. */
  id = "";

  /** One step of 1/30 s with these controls for our truck. */
  private play(c: R.Controls | null) {
    const s = this.s!; this.before = s.trucks.map(spot);
    const all = this.others.map((o, i) => (i === this.me && c ? c : o)); let mine: R.Event[] = [];
    for (let k = 0; k < 2; k++) mine = mine.concat(R.step(s, all));
    return mine;
  }

  /** Brings everything to `now`, the time of the picture being drawn. Returns the seconds since the last one. */
  frame(now: number, running: boolean): number {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(MAX_GAP, now - this.last)); this.last = Math.max(now, this.last ?? now);
    if (running && this.s && this.known) {
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP; const c = this.controls();
        if (c) { this.q += 1; this.pending.push({ q: this.q, c, at: performance.now() }); if (this.pending.length > 60) this.pending.shift(); this.onStep(c, this.q); }
        if (++this.ahead > MAX_AHEAD) { this.before = this.s.trucks.map(spot); continue; }
        for (const e of this.play(c)) if (e.k === "ram" && e.id === this.me) this.onEvent(e);
      }
    } else this.acc = 0;
    const k = Math.exp((-dt / 1000) * 9); for (const o of this.off) { o.x *= k; o.z *= k; o.h *= k; }
    return dt / 1000;
  }

  /** Where each truck is drawn: between two steps, with what is still being blended away. */
  at(blend = true): Spot[] {
    const k = this.acc / STEP; return (this.s?.trucks ?? []).map((c, i) => { const was = this.before[i], b = was && Math.hypot(was.x - c.x, was.z - c.z) < 4 ? was : c /* put back by the crane: no gliding there */, o = this.off[i], on = blend && o; if (c.down > 0) return spot(c); return { x: b.x + (c.x - b.x) * k + (on ? o.x : 0), z: b.z + (c.z - b.z) * k + (on ? o.z : 0), h: b.h + wrap(c.h - b.h) * k + (on ? o.h : 0) }; });
  }
}
