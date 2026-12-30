import { Race, type RaceMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmtTime, participants } from "./util";

const SNAP_EVERY = 2; // 30 Hz / 2 = 15 snapshots a second (clients interpolate between them)
const CAR_RADIUS = 1.7;
/** Slower touches than this are not worth telling anyone about, m/s. */
const BUMP_MIN = 2.2;
const BUMP_AGAIN_MS = 350;
const STEP_MS = 1000 / Race.TICK_HZ;
/** After this many steps without a word from a phone, its car rolls on by itself. */
const QUIET_STEPS = 15;
/** A phone can be at most this many steps behind; older controls are dropped. */
const MAX_QUEUE = 30;
/** The lights wait at most this long for phones that are still loading or held upright, ms. */
const MAX_WAIT = 10_000;
/** Once the last one is ready there is still this much of the countdown left, ms. */
const READY_LEFT = 3200;

interface Driver {
  /** Numbered controls waiting for their step. Each one moves the car exactly once, as it did on the phone. */
  queue: Array<{ q: number; input: Race.CarInput; reset: boolean }>;
  /** The last control. Used every step for a client that doesn't number them. */
  held: Race.CarInput;
  numbered: boolean;
  lastQ: number;
  /** Steps this car may still take: one is earned per server step, so nobody can drive faster than time. */
  budget: number;
  quiet: number;
  reset: boolean;
}

/**
 * Kerb Rush, run on the server. Phones send only their controls
 * (throttle, brake, steer), one numbered control for each 1/30 s. The server moves every car, checks checkpoints in
 * order, counts laps, works out positions and decides the finishing order.
 */
export class RaceGame implements GameController {
  private m!: RaceMatch;
  private cars = new Map<string, Race.Car>();
  private drivers = new Map<string, Driver>();
  private acks = new Map<string, number>();
  private lapStart = new Map<string, number>();
  private bestLap = new Map<string, number>();
  private wobble = new Map<string, number>();
  private track!: Race.Track;
  /** What each car can do. Fixed when the race starts. */
  private specs = new Map<string, Race.CarSpec>();
  private stopTick: (() => void) | null = null;
  private tickNo = 0;
  private bumps: Array<[string, string, number]> = [];
  private lastBump = new Map<string, number>();
  /** When step 0 was, so steps follow real time even if the timer is late. */
  private t0 = 0;

  constructor(private ctx: GameContext) {}

  start() {
    const racers = participants(this.ctx.data, 8).map((p) => p.id);
    // Grid: shuffled, so nobody always starts on pole.
    for (let i = racers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [racers[i], racers[j]] = [racers[j], racers[i]];
    }
    // "Random" goes round all the circuits before repeating one.
    const { raceTrack } = this.ctx.data.settings;
    const seen = this.ctx.data.seen;
    let track = raceTrack === "random" ? undefined : raceTrack;
    if (!track) {
      let left = Race.TRACK_IDS.filter((t) => !seen.has(`track:${t}`));
      if (!left.length) {
        for (const t of Race.TRACK_IDS) seen.delete(`track:${t}`);
        left = Race.TRACK_IDS.filter((t) => t !== this.ctx.data.lastTrack);
      }
      // A new place before the same place the other way round.
      const last = this.ctx.data.lastTrack as Race.TrackId | undefined;
      const elsewhere = left.filter((t) => !last || Race.placeOf(t) !== Race.placeOf(last));
      if (elsewhere.length) left = elsewhere;
      // And a place that still has both directions to go before one that has only the way back,
      // or the same place could be all that is left at the end.
      const both = left.filter((t) => Race.TRACK_IDS.every((o) => Race.placeOf(o) !== Race.placeOf(t) || !seen.has(`track:${o}`)));
      if (both.length) left = both;
      track = left[Math.floor(Math.random() * left.length)];
    }
    seen.add(`track:${track}`);
    // A map the host picked is for this race. The next one goes somewhere else, unless the host picks again.
    this.ctx.data.settings.raceTrack = "random";
    this.ctx.data.lastTrack = track;
    this.track = Race.TRACKS[track];
    racers.forEach((id, i) => {
      this.cars.set(id, Race.gridSlot(i, this.track));
      this.specs.set(id, Race.SPECS[this.ctx.data.players.find((p) => p.id === id)?.car?.model ?? "sprinter"] ?? Race.STOCK);
      this.drivers.set(id, { queue: [], held: Race.NO_INPUT, numbered: false, lastQ: -1, budget: 0, quiet: 0, reset: false });
    });
    const now = this.ctx.now();
    const countdown = this.ctx.fast ? 1200 : 3800;
    this.m = {
      kind: "race",
      track,
      laps: Race.lapsOn(track, this.ctx.data.settings.raceLaps),
      stage: "countdown",
      goAt: now + countdown,
      grid: racers,
      finishers: [],
      lapTimes: {},
      endsAt: null,
      startedAt: now,
    };
    this.ctx.data.match = this.m;
    this.ctx.dirty();
    if (!this.ctx.fast) {
      const people = racers.filter((id) => !this.isAuto(id));
      if (people.length) this.m.waitingFor = people;
    }
    this.t0 = now;
    this.stopTick = this.ctx.every(STEP_MS / 2, () => this.catchUp());
  }

  /** Controls from a phone, sanitised. Ignored for anyone not racing. */
  input(playerId: string, raw: unknown) {
    const d = this.drivers.get(playerId);
    if (!d || this.isAuto(playerId)) return;
    const input = Race.sanitizeInput(raw);
    const q = (raw as { q?: unknown } | null)?.q;
    d.quiet = 0;
    d.held = input;
    d.numbered = typeof q === "number" && Number.isSafeInteger(q);
    if (typeof q !== "number" || !d.numbered) return;
    if (q <= d.lastQ || this.m.stage !== "racing") return;
    d.lastQ = q;
    d.queue.push({ q, input, reset: d.reset });
    d.reset = false;
    if (d.queue.length > MAX_QUEUE) d.queue.shift();
  }

  action(playerId: string, msg: { type: string }) {
    if (msg.type === "race.ready") {
      if (this.m.waitingFor?.includes(playerId)) this.m.waitingFor = this.m.waitingFor.filter((id) => id !== playerId);
      return;
    }
    if (msg.type !== "race.reset") return;
    const car = this.cars.get(playerId), d = this.drivers.get(playerId);
    if (!car || !d || this.m.stage !== "racing" || this.finished(playerId)) return;
    // Together with the control that follows it, at the same moment as on the phone.
    if (d.numbered) d.reset = true;
    else Race.respawn(car, this.track);
  }

  presence(playerId: string) {
    const p = this.ctx.data.players.find((x) => x.id === playerId);
    const d = this.drivers.get(playerId);
    if (!d || !p || p.connection === "online") return;
    d.queue = [];
    d.held = { t: 0, b: 1, s: 0, d: 0 }; // stop, don't drive blind
    d.numbered = true;
    d.quiet = QUIET_STEPS;
  }

  private isAuto(id: string) {
    const p = this.ctx.data.players.find((x) => x.id === id);
    return !p || p.isBot || p.left;
  }

  private finished(id: string) {
    return this.m.finishers.some((f) => f.id === id);
  }

  /** Run every step that is due. A busy server runs two together instead of slowing the race down. */
  private catchUp() {
    const due = Math.floor((this.ctx.now() - this.t0) / STEP_MS);
    if (due - this.tickNo > Race.TICK_HZ) this.t0 += (due - this.tickNo - 1) * STEP_MS; // stopped for over a second: carry on from here
    for (let n = Math.min(Race.TICK_HZ, due - this.tickNo); n > 0 && this.stopTick; n--) this.tick();
  }

  /** Hold the lights for phones that aren't ready, then let them go green. */
  private countdown(now: number) {
    const w = this.m.waitingFor;
    if (w) {
      const left = w.filter((id) => this.ctx.data.players.some((p) => p.id === id && p.connection === "online" && !p.left));
      if (!left.length || now - this.m.startedAt > MAX_WAIT) {
        delete this.m.waitingFor;
        this.m.goAt = Math.max(this.m.goAt, now + (this.m.goAt - now > READY_LEFT ? 0 : READY_LEFT));
        this.ctx.dirty();
      } else {
        const fewer = left.length < w.length;
        this.m.waitingFor = left;
        // Moved on in whole seconds, so waiting costs a message a second and not thirty.
        const late = this.m.goAt - now < READY_LEFT;
        if (late) this.m.goAt = now + READY_LEFT + 1000;
        if (late || fewer) this.ctx.dirty();
      }
    }
    if (now < this.m.goAt) return;
    this.m.stage = "racing";
    for (const id of this.cars.keys()) this.lapStart.set(id, now);
    this.ctx.dirty();
  }

  private tick() {
    this.tickNo += 1;
    const now = this.ctx.now();
    if (this.m.stage === "countdown") this.countdown(now);
    if (this.m.stage === "racing") {
      Race.updateTows(this.cars.values(), Race.DT);
      for (const [id, car] of this.cars) this.drive(id, car, now);
      this.collide(now);
      if (this.m.endsAt && now >= this.m.endsAt) return this.end();
      if (now - this.m.goAt > this.m.laps * Math.max(150_000, (this.track.length / 11) * 1000)) return this.end(); // safety cap
    }
    if (this.tickNo % SNAP_EVERY === 0) {
      const cars: Record<string, Race.CarSnap> = {};
      for (const [id, car] of this.cars) cars[id] = Race.snap(car);
      const snap: Race.RaceSnapshot = { t: Math.round(this.t0 + this.tickNo * STEP_MS), cars, order: Race.standings(this.cars, this.m.finishers.map((f) => f.id), this.track), acks: Object.fromEntries(this.acks) };
      if (this.bumps.length) snap.bumps = this.bumps.splice(0);
      this.ctx.broadcast("race.snap", snap);
    }
  }

  /** One server step for one car. */
  private drive(id: string, car: Race.Car, now: number) {
    const spec = this.specs.get(id) ?? Race.STOCK;
    const step = (input: Race.CarInput, maxSpeed?: number) => {
      if (Race.stepCar(car, input, Race.DT, this.track, maxSpeed, spec) && !this.finished(id)) this.lap(id, car, now);
    };
    const d = this.drivers.get(id)!;
    if (this.finished(id)) return step({ t: 0, b: car.v > 0.5 ? 1 : 0, s: 0 });
    if (this.isAuto(id)) {
      const level = this.ctx.data.players.find((p) => p.id === id)?.botLevel ?? "medium";
      if (this.tickNo % 45 === 0) this.wobble.set(id, (Math.random() - 0.5) * (level === "easy" ? 0.5 : level === "medium" ? 0.25 : 0.08));
      const input = Race.botInput(car, level, this.track, this.wobble.get(id) ?? 0, Race.passingLine(car, this.cars.values(), this.track), spec);
      step(input, Race.PHYS.maxSpeed * Race.BOT_PACE[level]);
      if (car.offFor > 2.5) Race.respawn(car, this.track);
      return;
    }
    d.budget = Math.min(QUIET_STEPS, d.budget + 1);
    if (!d.numbered) return step(d.held);
    d.quiet += 1;
    // One control per step; two when a few have piled up after a slow moment.
    let left = Math.min(d.queue.length > 3 ? 2 : 1, d.budget);
    if (!d.queue.length && d.quiet > QUIET_STEPS) step({ t: 0, b: d.held.b && car.v > 0.5 ? 1 : 0, s: 0 });
    while (left-- > 0 && d.queue.length && !this.finished(id)) {
      const c = d.queue.shift()!;
      d.budget -= 1;
      if (c.reset) Race.respawn(car, this.track);
      step(c.input);
      this.acks.set(id, c.q);
    }
  }

  private lap(id: string, car: Race.Car, now: number) {
    const lapMs = now - (this.lapStart.get(id) ?? this.m.goAt);
    this.lapStart.set(id, now);
    if (lapMs < (this.bestLap.get(id) ?? Infinity)) this.bestLap.set(id, lapMs);
    this.m.lapTimes[id] = { last: lapMs, best: this.bestLap.get(id)! };
    if (car.lap < this.m.laps) return this.ctx.dirty();
    this.m.finishers.push({ id, ms: now - this.m.goAt });
    // First across the line starts a short clock for everyone else.
    if (this.m.endsAt === null) this.m.endsAt = now + (this.ctx.fast ? 4000 : 25_000);
    if (this.m.finishers.length === this.cars.size) this.m.endsAt = now + 1200;
    this.ctx.dirty();
  }

  /** Cars bump: push apart along the line between them and trade a little speed. */
  private collide(now: number) {
    const ids = [...this.cars.keys()], list = [...this.cars.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d === 0 || d >= CAR_RADIUS * 2) continue;
        const push = CAR_RADIUS * 2 - d;
        // A steadier car gives way less.
        const ha = this.specs.get(ids[i])?.hold ?? 1, hb = this.specs.get(ids[j])?.hold ?? 1, wa = hb / (ha + hb), wb = ha / (ha + hb);
        const nx = dx / d, nz = dz / d;
        // How fast they were closing, before they are pushed apart.
        const hit = (Math.sin(a.h) * a.v - Math.sin(b.h) * b.v) * nx + (Math.cos(a.h) * a.v - Math.cos(b.h) * b.v) * nz;
        const pair = `${ids[i]}|${ids[j]}`;
        if (hit > BUMP_MIN && now - (this.lastBump.get(pair) ?? -1e9) > BUMP_AGAIN_MS) {
          this.lastBump.set(pair, now);
          this.bumps.push([ids[i], ids[j], Math.round(hit * 10) / 10]);
        }
        a.x -= nx * push * wa;
        a.z -= nz * push * wa;
        b.x += nx * push * wb;
        b.z += nz * push * wb;
        const avg = (a.v + b.v) / 2;
        a.v += (avg - a.v) * 0.3 * wa;
        b.v += (avg - b.v) * 0.3 * wb;
      }
  }

  private end() {
    if (this.m.stage === "finished") return;
    this.m.stage = "finished";
    this.stopTick?.();
    this.stopTick = null;
    const finishedIds = this.m.finishers.map((f) => f.id);
    const order = Race.standings(this.cars, finishedIds, this.track);
    const best = [...this.bestLap.entries()].sort((a, b) => a[1] - b[1])[0];
    const nameOf = (id: string) => this.ctx.data.players.find((p) => p.id === id)?.name ?? "—";
    this.ctx.dirty();
    this.ctx.later(this.ctx.fast ? 100 : 1500, () =>
      this.ctx.finish({
        game: "race",
        placings: order.map((id, i) => {
          const f = this.m.finishers.find((x) => x.id === id);
          const car = this.cars.get(id)!;
          return { playerId: id, place: i + 1, detail: f ? fmtTime(f.ms) : `DNF · lap ${Math.min(car.lap + 1, this.m.laps)}/${this.m.laps}` };
        }),
        stats: [
          { label: "Circuit", value: `${Race.TRACK_NAMES[this.m.track]}, ${this.m.laps} lap${this.m.laps > 1 ? "s" : ""}` },
          { label: "Winning time", value: this.m.finishers[0] ? fmtTime(this.m.finishers[0].ms) : "—" },
          { label: "Fastest lap", value: best ? `${fmtTime(best[1])} · ${nameOf(best[0])}` : "—" },
        ],
        durationMs: this.ctx.now() - this.m.startedAt,
      }),
    );
  }

  dispose() {
    this.stopTick?.();
    this.stopTick = null;
  }
}
