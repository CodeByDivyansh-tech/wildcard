import { Race, type RaceMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmtTime, participants } from "./util";

const TICK_HZ = 30;
const SNAP_EVERY = 2; // 30 Hz / 2 = 15 snapshots a second (clients interpolate between them)
const CAR_RADIUS = 1.7;

/**
 * Kerb Rush, run on the server. Phones send only their controls
 * (throttle, brake, steer). The server moves every car, checks checkpoints in
 * order, counts laps, works out positions and decides the finishing order.
 */
export class RaceGame implements GameController {
  private m!: RaceMatch;
  private cars = new Map<string, Race.Car>();
  private inputs = new Map<string, Race.CarInput>();
  private acks = new Map<string, number>();
  private lapStart = new Map<string, number>();
  private bestLap = new Map<string, number>();
  private wobble = new Map<string, number>();
  private track!: Race.Track;
  private stopTick: (() => void) | null = null;
  private tickNo = 0;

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
      track = left[Math.floor(Math.random() * left.length)];
    }
    seen.add(`track:${track}`);
    this.ctx.data.lastTrack = track;
    this.track = Race.TRACKS[track];
    racers.forEach((id, i) => {
      this.cars.set(id, Race.gridSlot(i, this.track));
      this.inputs.set(id, Race.NO_INPUT);
    });
    const now = this.ctx.now();
    const countdown = this.ctx.fast ? 1200 : 3800;
    this.m = {
      kind: "race",
      track,
      laps: this.ctx.data.settings.raceLaps,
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
    this.ctx.later(countdown, () => {
      this.m.stage = "racing";
      for (const id of racers) this.lapStart.set(id, this.ctx.now());
      this.ctx.dirty();
    });
    this.stopTick = this.ctx.every(1000 / TICK_HZ, () => this.tick());
  }

  /** Controls from a phone: sanitised, latest one wins. Ignored for anyone not racing. */
  input(playerId: string, raw: unknown) {
    if (!this.cars.has(playerId) || this.isAuto(playerId)) return;
    this.inputs.set(playerId, Race.sanitizeInput(raw));
    const q = (raw as { q?: unknown } | null)?.q;
    if (typeof q === "number" && Number.isInteger(q) && q > (this.acks.get(playerId) ?? -1)) this.acks.set(playerId, q);
  }

  action(playerId: string, msg: { type: string }) {
    if (msg.type !== "race.reset") return;
    const car = this.cars.get(playerId);
    if (car && this.m.stage === "racing" && !this.finished(playerId)) Race.respawn(car, this.track);
  }

  presence(playerId: string) {
    const p = this.ctx.data.players.find((x) => x.id === playerId);
    if (p && p.connection !== "online") this.inputs.set(playerId, { t: 0, b: 1, s: 0, d: 0 }); // stop, don't drive blind
  }

  private isAuto(id: string) {
    const p = this.ctx.data.players.find((x) => x.id === id);
    return !p || p.isBot || p.left;
  }

  private finished(id: string) {
    return this.m.finishers.some((f) => f.id === id);
  }

  private tick() {
    this.tickNo += 1;
    const dt = 1 / TICK_HZ;
    const now = this.ctx.now();
    if (this.m.stage === "racing") {
      for (const [id, car] of this.cars) {
        let input = this.inputs.get(id) ?? Race.NO_INPUT;
        let maxSpeed = Race.PHYS.maxSpeed;
        if (this.finished(id)) input = { t: 0, b: 1, s: 0 };
        else if (this.isAuto(id)) {
          const level = this.ctx.data.players.find((p) => p.id === id)?.botLevel ?? "medium";
          if (this.tickNo % 45 === 0) this.wobble.set(id, (Math.random() - 0.5) * (level === "easy" ? 0.5 : level === "medium" ? 0.25 : 0.08));
          input = Race.botInput(car, level, this.track, this.wobble.get(id) ?? 0);
          maxSpeed *= Race.BOT_PACE[level];
          if (car.offFor > 2.5) Race.respawn(car, this.track);
        }
        const lapDone = Race.stepCar(car, input, dt, this.track, maxSpeed);
        if (lapDone && !this.finished(id)) this.lap(id, car, now);
      }
      this.collide();
      if (this.m.endsAt && now >= this.m.endsAt) return this.end();
      if (now - this.m.goAt > this.m.laps * 150_000) return this.end(); // safety cap
    }
    if (this.tickNo % SNAP_EVERY === 0) {
      const cars: Record<string, Race.CarSnap> = {};
      for (const [id, car] of this.cars) cars[id] = Race.snap(car);
      const snap: Race.RaceSnapshot = { t: now, cars, order: Race.standings(this.cars, this.m.finishers.map((f) => f.id), this.track), acks: Object.fromEntries(this.acks) };
      this.ctx.broadcast("race.snap", snap);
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
  private collide() {
    const list = [...this.cars.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d === 0 || d >= CAR_RADIUS * 2) continue;
        const push = (CAR_RADIUS * 2 - d) / 2;
        const nx = dx / d, nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const avg = (a.v + b.v) / 2;
        a.v = a.v * 0.85 + avg * 0.15;
        b.v = b.v * 0.85 + avg * 0.15;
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
