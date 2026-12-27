import { Race } from "@toli/shared";
import type { RaceSnapshot } from "../../room/types";

const DT = 1 / 30;
const INTERP_DELAY = 110; // ms behind the newest snapshot, so other cars move smoothly between updates

export interface Pose {
  x: number;
  z: number;
  h: number;
  v: number;
  /** Drift charge (signed) and boost left, for the car's lean, sparks and flames. */
  charge: number;
  boost: number;
}

/**
 * Everything the race view needs, outside React so it can update 60 times a
 * second without re-rendering anything:
 *  - other cars: drawn a little in the past, interpolated between server snapshots;
 *  - your car: predicted from your own controls straight away, then corrected
 *    by the server (replaying the controls the server hasn't seen yet).
 * The server's numbers always win; prediction only hides network delay.
 */
export class RaceStore {
  snaps: RaceSnapshot[] = [];
  me: string | null;
  pred: Race.Car | null = null;
  /** Visual correction still to blend away after the server disagreed with our prediction. */
  corr = { x: 0, z: 0, h: 0 };
  history: Array<{ q: number; input: Race.CarInput }> = [];
  q = 0;
  clockOffset = 0;
  lapEvents = 0;

  constructor(
    me: string | null,
    readonly track: Race.Track = Race.TRACK,
  ) {
    this.me = me;
  }

  latest(): RaceSnapshot | null {
    return this.snaps[this.snaps.length - 1] ?? null;
  }

  onSnapshot(s: RaceSnapshot) {
    const prev = this.latest();
    if (prev && s.t <= prev.t) return;
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
    if (!this.me || !s.cars[this.me]) return;

    const server = Race.unsnap(s.cars[this.me]);
    if (!this.pred) {
      this.pred = server;
      return;
    }
    const ack = s.acks[this.me] ?? -1;
    this.history = this.history.filter((hst) => hst.q > ack);
    // Replay what the server hasn't applied yet, starting from its answer.
    const replay: Race.Car = { ...server, off: this.pred.off, offFor: this.pred.offFor };
    for (const hst of this.history) Race.stepCar(replay, hst.input, DT, this.track);
    const before = this.pred;
    const err = Math.hypot(before.x - replay.x, before.z - replay.z);
    if (err > 8) {
      // Too far apart (a reset or a big bump): jump.
      this.corr = { x: 0, z: 0, h: 0 };
    } else {
      this.corr.x += before.x - replay.x;
      this.corr.z += before.z - replay.z;
      this.corr.h += angleDiff(before.h, replay.h);
    }
    // Laps and checkpoints are the server's call.
    replay.lap = server.lap;
    replay.next = server.next;
    this.pred = replay;
  }

  /** One local tick of your own car (30 Hz). Returns the sequence number sent with it. */
  stepLocal(input: Race.CarInput): number {
    this.q += 1;
    this.history.push({ q: this.q, input });
    if (this.history.length > 120) this.history.shift();
    if (this.pred) Race.stepCar(this.pred, input, DT, this.track);
    return this.q;
  }

  /** Decay the correction a little every frame. */
  settle(dt: number) {
    const k = Math.exp(-dt * 10);
    this.corr.x *= k;
    this.corr.z *= k;
    this.corr.h *= k;
  }

  /** Where to draw car `id` now. */
  pose(id: string): Pose | null {
    if (id === this.me && this.pred) {
      return { x: this.pred.x + this.corr.x, z: this.pred.z + this.corr.z, h: this.pred.h + this.corr.h, v: this.pred.v, charge: this.pred.charge, boost: this.pred.boost };
    }
    const n = this.snaps.length;
    if (!n) return null;
    const renderT = Date.now() + this.clockOffset - INTERP_DELAY;
    let a = this.snaps[0], b = this.snaps[0];
    for (let i = n - 1; i >= 0; i--) {
      if (this.snaps[i].t <= renderT) {
        a = this.snaps[i];
        b = this.snaps[Math.min(i + 1, n - 1)];
        break;
      }
    }
    const ca = a.cars[id], cb = b.cars[id];
    if (!ca) return cb ? { x: cb[0], z: cb[1], h: cb[2], v: cb[3], charge: cb[7], boost: cb[8] } : null;
    if (!cb || a === b) return { x: ca[0], z: ca[1], h: ca[2], v: ca[3], charge: ca[7], boost: ca[8] };
    const f = Math.max(0, Math.min(1, (renderT - a.t) / (b.t - a.t || 1)));
    return { x: ca[0] + (cb[0] - ca[0]) * f, z: ca[1] + (cb[1] - ca[1]) * f, h: ca[2] + angleDiff(cb[2], ca[2]) * f, v: ca[3] + (cb[3] - ca[3]) * f, charge: cb[7], boost: cb[8] };
  }

  ids(): string[] {
    const s = this.latest();
    return s ? Object.keys(s.cars) : [];
  }
}

export function angleDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
