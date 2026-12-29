import { Race } from "@toli/shared";
import type { RaceSnapshot } from "../../room/types";

const { DT } = Race;
const STEP_MS = DT * 1000;
/** After a longer gap than this (a hidden tab, a very slow moment) time carries on from now instead of racing to catch up. */
const MAX_GAP = 250;
/** Other cars are drawn up to this far ahead of the server's news, to stand level with ours, ms. More would be guessing. */
const MAX_LEAD = 200;
/** If news stops coming, other cars stop moving after this long, ms. */
const MAX_AHEAD = 450;
/** For someone watching: drawn this far behind the newest news, ms. */
const WATCH_DELAY = 110;

export interface Pose {
  x: number;
  z: number;
  h: number;
  v: number;
  /** Drift charge (signed) and boost left, for the car's lean, sparks and flames. */
  charge: number;
  boost: number;
  /** Seconds spent in another car's slipstream. */
  tow: number;
}

/** Two cars touching: who, and how hard, m/s. */
export interface Hit {
  no: number;
  a: string;
  b: string;
  v: number;
}

type Offset = { x: number; z: number; h: number };
interface Step {
  q: number;
  input: Race.CarInput;
  reset: boolean;
  /** Our car after this step. */
  after: Race.Car;
  /** When it was taken, ms. */
  at: number;
}

/**
 * Everything the race view needs, outside React so it can update on every
 * frame without re-rendering anything. `frame()` moves it all on to now:
 *  - your car: driven from your own controls straight away, in the same exact
 *    steps the server will take, and drawn between two steps so it glides at
 *    any screen speed. The server plays every one of those steps too, so it
 *    normally agrees; after a bump it doesn't, and we follow the server;
 *  - other cars: drawn where they are by now, not where they were when the
 *    news left the server, so cars touch when they look like they touch.
 */
export class RaceStore {
  snaps: RaceSnapshot[] = [];
  pred: Race.Car | null = null;
  /** The player's controls for the next step, or null when they can't drive (countdown, finished). */
  controls: () => Race.CarInput | null = () => null;
  /** Called for every step taken, to send its control to the server. */
  onStep: (input: Race.CarInput, q: number, reset: boolean) => void = () => {};
  /** Called for a step in which the player couldn't drive. */
  onIdle: () => void = () => {};
  /** A time trial: the referee is on this device and answers every step at once, so there is no delay to make up for. */
  local = false;
  /** The newest bumps. Whoever shows them remembers the last number it saw. */
  hits: Hit[] = [];
  private hitNo = 0;
  /** From taking a step to hearing that the server has taken it too, ms. */
  delay = 0;

  private prev: Race.Car | null = null;
  private history: Step[] = [];
  /** The newest step the server has confirmed, and our car after it. */
  private agreed: { q: number; car: Race.Car } | null = null;
  // Starts higher after every reload, so the server never takes a new control for an old one.
  private q = Math.floor(Date.now() / 20) % 2 ** 31;
  private resetNext = false;
  private last: number | null = null;
  /** Time since the last step, ms. */
  private acc = 0;
  /** The moment being drawn. */
  private at = 0;
  private wasDriving = false;
  private poses = new Map<string, Pose>();
  /** What's still visibly different from the true position, blended away over a few frames. */
  private offsets = new Map<string, Offset>();
  /** Server race time minus our clock, following the messages that travel fastest. */
  private clock: number | null = null;
  private lead: number | null = null;

  constructor(
    readonly me: string | null,
    readonly track: Race.Track = Race.TRACK,
    /** What our own car can do: the same numbers the server uses for it. */
    readonly spec: Race.CarSpec = Race.STOCK,
  ) {}

  latest(): RaceSnapshot | null {
    return this.snaps[this.snaps.length - 1] ?? null;
  }

  onSnapshot(s: RaceSnapshot, now = performance.now()) {
    const before = this.latest();
    if (before && s.t <= before.t) return;
    const seen = s.t - now;
    this.clock = this.clock === null || Math.abs(seen - this.clock) > 1500 ? seen : Math.max(seen, this.clock - 0.2);
    this.snaps.push(s);
    if (this.snaps.length > 20) this.snaps.shift();
    for (const [a, b, v] of s.bumps ?? []) this.hits.push({ no: ++this.hitNo, a, b, v });
    if (this.hits.length > 24) this.hits.splice(0, this.hits.length - 24);
    if (this.me && s.cars[this.me]) this.reconcile(Race.unsnap(s.cars[this.me]), s.acks[this.me] ?? -1);
    if (this.local) return; // between two steps of our own: `frame` draws it
    // How far our car is ahead of this news: the steps the server hasn't taken yet.
    const lead = this.pred && this.controls() ? this.history.length * STEP_MS + this.acc + s.t - ((this.last ?? now) + this.clock) : 0;
    this.lead = this.lead === null ? Math.min(MAX_LEAD, lead) : this.lead + (Math.min(MAX_LEAD, lead) - this.lead) * 0.06;
    this.place(true);
  }

  private reconcile(server: Race.Car, ack: number) {
    server.off = Race.isOff(this.track, server.x, server.z, server.idx);
    if (!this.pred) {
      this.pred = server;
      this.prev = { ...server };
      this.agreed = { q: ack, car: { ...server } };
      return;
    }
    const at = this.history.find((h) => h.q === ack);
    if (at) {
      this.agreed = { q: ack, car: at.after };
      const took = performance.now() - at.at;
      this.delay += (took - this.delay) * (this.delay ? 0.08 : 1);
    }
    this.history = this.history.filter((h) => h.q > ack);
    if (this.agreed && this.agreed.q === ack && same(this.agreed.car, server)) return void (this.pred.tow = server.tow);
    // The server saw something we couldn't (a bump, a gap in the connection): start from its answer, then replay our newer steps.
    const car = { ...server };
    let prev = { ...server };
    this.agreed = { q: ack, car: { ...server } };
    for (const h of this.history) {
      prev = { ...car };
      if (h.reset) Race.respawn(car, this.track);
      Race.stepCar(car, h.input, DT, this.track, undefined, this.spec);
      h.after = { ...car };
    }
    this.pred = car;
    this.prev = prev;
  }

  /** Put our car back on the road with the next step. */
  reset() {
    this.resetNext = true;
  }

  /**
   * Bring every car to `now`, the time of the picture being drawn: the number
   * requestAnimationFrame gives, not the clock, which would add a shake.
   */
  frame(now: number) {
    const dt = this.advance(now);
    const k = Math.exp((-dt / 1000) * 9);
    for (const o of this.offsets.values()) {
      o.x *= k;
      o.z *= k;
      o.h *= k;
    }
    this.place(false);
  }

  private advance(now: number): number {
    const dt = this.last === null ? 0 : Math.max(0, Math.min(MAX_GAP, now - this.last));
    this.last = Math.max(now, this.last ?? now);
    this.acc += dt;
    while (this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.step();
    }
    this.at = this.last;
    return dt;
  }

  private step() {
    const input = this.controls();
    if (!input || !this.pred) return this.onIdle();
    const reset = this.resetNext;
    this.resetNext = false;
    this.q += 1;
    this.prev = { ...this.pred };
    if (reset) {
      Race.respawn(this.pred, this.track);
      this.prev = { ...this.pred };
    }
    Race.stepCar(this.pred, input, DT, this.track, undefined, this.spec);
    this.history.push({ q: this.q, input, reset, after: { ...this.pred }, at: performance.now() });
    if (this.history.length > 90) this.history.shift();
    this.onStep(input, this.q, reset);
  }

  /** Work out where every car is now. After news from the server, what changed is blended in rather than jumped to. */
  private place(news: boolean) {
    const s = this.latest();
    if (!s) return;
    const driving = !!(this.pred && this.controls());
    if (driving !== this.wasDriving) news = true;
    this.wasDriving = driving;
    for (const id of Object.keys(s.cars)) {
      const to = id === this.me && driving ? this.mine() : this.other(id);
      if (!to) continue;
      const was = this.poses.get(id);
      let o = this.offsets.get(id);
      if (!o) this.offsets.set(id, (o = { x: 0, z: 0, h: 0 }));
      if (news && was) {
        o.x = was.x - to.x;
        o.z = was.z - to.z;
        o.h = angleDiff(was.h, to.h);
        if (Math.hypot(o.x, o.z) > 9) o.x = o.z = o.h = 0; // a reset: jump
      }
      this.poses.set(id, { ...to, x: to.x + o.x, z: to.z + o.z, h: to.h + o.h });
    }
  }

  /** Our car, between its last two steps. */
  private mine(): Pose {
    const a = this.prev!, b = this.pred!;
    const f = Math.min(1, this.acc / STEP_MS);
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: a.h + angleDiff(b.h, a.h) * f, v: a.v + (b.v - a.v) * f, charge: b.charge, boost: b.boost, tow: b.tow };
  }

  private other(id: string): Pose | null {
    const n = this.snaps.length;
    const s = this.snaps[n - 1];
    const c = s.cars[id];
    if (!c) return null;
    if (this.local) {
      const p = this.snaps[Math.max(0, n - 2)].cars[id] ?? c, f = Math.min(1, this.acc / STEP_MS);
      return { x: p[0] + (c[0] - p[0]) * f, z: p[1] + (c[1] - p[1]) * f, h: p[2] + angleDiff(c[2], p[2]) * f, v: p[3] + (c[3] - p[3]) * f, charge: c[7], boost: c[8], tow: 0 };
    }
    const t = this.at + this.clock! + (this.lead ?? 0) - (this.wasDriving ? 0 : WATCH_DELAY);
    if (t < s.t) {
      let i = n - 1;
      while (i > 0 && this.snaps[i].t > t) i--;
      const a = this.snaps[i], b = this.snaps[Math.min(i + 1, n - 1)];
      const p = a.cars[id] ?? c, q = b.cars[id] ?? c;
      const f = a === b ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
      return { x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, h: p[2] + angleDiff(q[2], p[2]) * f, v: p[3] + (q[3] - p[3]) * f, charge: q[7], boost: q[8], tow: q[9] };
    }
    // Carry on the way it was going: same speed, same turn.
    const ahead = Math.min(MAX_AHEAD, t - s.t) / 1000;
    const before = this.snaps[Math.max(0, n - 3)];
    const p = before.cars[id];
    const gap = (s.t - before.t) / 1000;
    const jumped = !p || gap <= 0 || Math.hypot(c[0] - p[0], c[1] - p[1]) > 60 * gap + 1;
    const turn = jumped ? 0 : Math.max(-3, Math.min(3, angleDiff(c[2], p[2]) / gap));
    const speedUp = jumped ? 0 : Math.max(-20, Math.min(20, (c[3] - p[3]) / gap));
    const mid = c[2] + (turn * ahead) / 2, dist = (c[3] + (speedUp * ahead) / 2) * ahead;
    return { x: c[0] + Math.sin(mid) * dist, z: c[1] + Math.cos(mid) * dist, h: c[2] + turn * ahead, v: c[3] + speedUp * ahead, charge: c[7], boost: c[8], tow: c[9] };
  }

  /** Where to draw car `id` in this frame. */
  pose(id: string): Pose | null {
    return this.poses.get(id) ?? null;
  }
}

function same(a: Race.Car, b: Race.Car) {
  return Math.hypot(a.x - b.x, a.z - b.z) < 0.06 && Math.abs(angleDiff(a.h, b.h)) < 0.004 && Math.abs(a.v - b.v) < 0.06 && Math.abs(a.charge - b.charge) < 0.02 && Math.abs(a.boost - b.boost) < 0.02 && a.lap === b.lap && a.next === b.next && (a.tow >= Race.PHYS.towTime) === (b.tow >= Race.PHYS.towTime);
}

export function angleDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
