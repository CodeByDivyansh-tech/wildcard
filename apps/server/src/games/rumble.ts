import { Rumble, type RumbleMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { nextRound, participants } from "./util";

const TICK_MS = 1000 / 30; // two steps of the rules at a time
const SNAP_EVERY = 2; // 15 times a second
/** All the scrap is sent again this often, for a phone that has just come back. */
const FULL_EVERY = 45;
/** After this many ticks without a word from a phone, its truck rolls on by itself. */
const QUIET = 15;
const MAX_QUEUE = 20;
/** A round waits at most this long for phones that are still loading the place, ms. */
const MAX_WAIT = 14_000;
const READY_LEFT = 3200;

interface Driver {
  queue: Array<{ q: number; c: Rumble.Controls }>;
  held: Rumble.Controls;
  lastQ: number;
  ack: number;
  quiet: number;
}
const REST: Rumble.Controls = { steer: 0, go: 0, ram: false };

/**
 * Rust Rumble, run on the server. Phones send only their controls, one
 * numbered control for each 1/30 s. The server moves every truck, drops the
 * scrap, decides every hit and counts. Phones run the same rules ahead for
 * their own truck and follow the server when it saw something else.
 */
export class RumbleGame implements GameController {
  private m!: RumbleMatch;
  private s!: Rumble.State;
  private drivers = new Map<string, Driver>();
  private minds: Rumble.Mind[] = [];
  private tally: Rumble.Tally[] = [];
  private late: number[] = [];
  private stopTick: (() => void) | null = null;
  private t0 = 0;
  private tickNo = 0;
  private waitFrom = 0;
  /** Where each piece was when we last told everyone. */
  private told = new Map<number, [x: number, z: number]>();
  private full = true;
  private news: Rumble.Event[] = [];

  constructor(private ctx: GameContext) {}

  start() {
    const { data, fast } = this.ctx, people = participants(data, 8).map((p) => p.id), level = nextRound(data, "rumble");
    for (let i = people.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [people[i], people[j]] = [people[j], people[i]];
    }
    const extra = data.settings.rumbleFill ? Math.max(0, Rumble.FILL - people.length) : 0;
    const trucks = [...people, ...Array.from({ length: extra }, (_, i) => `cpu:${i}`)];
    // A Game Party plays one round, in another place each time; otherwise all three.
    const party = !!data.party && !data.party.finished, first = (level - 1) % 3;
    this.m = {
      kind: "rumble", trucks, seed: 1 + Math.floor(Math.random() * 1e6), level: Math.min(4, level), seconds: fast ? 9 : 75,
      places: party ? [first] : [0, 1, 2].map((i) => (i + first) % 3), round: 0, stage: "countdown", goAt: 0, until: null, scores: [], badges: [], startedAt: this.ctx.now(),
    };
    for (const id of people) this.drivers.set(id, { queue: [], held: REST, lastQ: -1, ack: -1, quiet: 0 });
    this.tally = trucks.map(() => ({ hits: 0, best: 0 }));
    data.match = this.m;
    this.setUp(0);
    this.stopTick = this.ctx.every(TICK_MS / 2, () => this.catchUp());
  }

  private setUp(round: number) {
    const { m } = this, now = this.ctx.now(), { fast, data } = this.ctx;
    this.s = Rumble.roundOf(m, round);
    this.minds = m.trucks.map((id, i) => {
      const level = data.players.find((p) => p.id === id)?.botLevel ?? data.settings.botLevel;
      return Rumble.newMind(Math.min(0.95, Rumble.SKILL[level] + round * 0.05 + ((i * 37) % 5) * 0.03 - 0.06), m.seed * 7 + i * 13 + round);
    });
    for (const d of this.drivers.values()) Object.assign(d, { queue: [], held: REST, quiet: 0 });
    this.told.clear();
    this.full = true;
    this.news = [];
    Object.assign(m, { round, stage: "countdown", until: null, goAt: now + (fast ? 900 : 4200) });
    this.waitFrom = now;
    if (!fast) {
      const people = m.trucks.filter((id) => this.drivers.has(id) && !this.isAuto(id));
      if (people.length) m.waitingFor = people;
    }
    this.t0 = now;
    this.tickNo = 0;
    this.ctx.dirty();
  }

  input(playerId: string, raw: unknown) {
    const d = this.drivers.get(playerId), q = (raw as { q?: unknown } | null)?.q;
    if (!d || this.isAuto(playerId) || typeof q !== "number" || !Number.isSafeInteger(q)) return;
    d.quiet = 0;
    if (q <= d.lastQ || this.m.stage !== "playing") return;
    d.lastQ = q;
    d.queue.push({ q, c: Rumble.sanitize(raw) });
    if (d.queue.length > MAX_QUEUE) d.queue.shift();
  }

  action(playerId: string, msg: { type: string; [k: string]: unknown }) {
    if (msg.type !== "rumble.ready" || msg.round !== this.m.round) return;
    this.full = true;
    if (this.m.waitingFor?.includes(playerId)) this.m.waitingFor = this.m.waitingFor.filter((id) => id !== playerId);
  }

  presence(playerId: string) {
    this.full = true;
    const p = this.ctx.data.players.find((x) => x.id === playerId), d = this.drivers.get(playerId);
    if (d && p && p.connection !== "online") Object.assign(d, { queue: [], held: REST, quiet: QUIET });
  }

  private isAuto(id: string) {
    const p = this.ctx.data.players.find((x) => x.id === id);
    return !p || p.isBot || p.left;
  }

  /** Runs every tick that is due. A busy server runs two together instead of slowing the round down. */
  private catchUp() {
    const due = Math.floor((this.ctx.now() - this.t0) / TICK_MS);
    if (due - this.tickNo > 30) this.t0 += (due - this.tickNo - 1) * TICK_MS;
    for (let n = Math.min(30, due - this.tickNo); n > 0 && this.stopTick; n--) this.tick();
  }

  private countdown(now: number) {
    const w = this.m.waitingFor;
    if (w) {
      const left = w.filter((id) => this.ctx.data.players.some((p) => p.id === id && p.connection === "online" && !p.left));
      if (!left.length || now - this.waitFrom > MAX_WAIT) {
        delete this.m.waitingFor;
        this.m.goAt = Math.max(this.m.goAt, now + READY_LEFT);
        this.ctx.dirty();
      } else {
        const fewer = left.length < w.length, soon = this.m.goAt - now < READY_LEFT;
        this.m.waitingFor = left;
        if (soon) this.m.goAt = now + READY_LEFT + 1000;
        if (soon || fewer) this.ctx.dirty();
      }
    }
    if (now < this.m.goAt) return;
    this.m.stage = "playing";
    this.ctx.dirty();
  }

  private tick() {
    this.tickNo += 1;
    if (this.m.stage === "countdown") this.countdown(this.ctx.now());
    if (this.m.stage === "playing") {
      const used = this.m.trucks.map((id) => this.control(id));
      for (let k = 0; k < 2 && !this.s.over; k++) {
        const now = used.map((c, i) => c ?? Rumble.drive(this.s, i, this.minds[i]));
        this.news.push(...Rumble.step(this.s, now));
        this.used = now;
      }
      if (this.s.over) {
        this.tell();
        return this.endRound();
      }
    }
    if (this.tickNo % SNAP_EVERY === 0 && this.m.stage !== "between") this.tell();
  }
  private used: Rumble.Controls[] = [];

  /** What this truck does now, or null for a computer. */
  private control(id: string): Rumble.Controls | null {
    const d = this.drivers.get(id);
    if (!d || this.isAuto(id)) return null;
    d.quiet += 1;
    // One control for each tick. When a few have piled up after a slow moment the oldest are skipped.
    while (d.queue.length > 5) d.ack = d.queue.shift()!.q;
    const next = d.queue.shift();
    if (next) {
      d.held = next.c;
      d.ack = next.q;
    } else if (d.quiet > QUIET) d.held = REST;
    return d.held;
  }

  private tell() {
    const { s, m } = this;
    const snap: Rumble.Snap = {
      round: m.round, n: this.tickNo, t: Math.round(s.t * 1000) / 1000, tr: s.trucks.map(Rumble.packTruck), marks: s.marks.map((k) => [k.x, k.z, k.at].map((v) => Math.round(v * 100) / 100)),
      s: [s.leader, s.rng, s.next, s.drops, Math.round(s.took * 100) / 100], acks: {}, c: m.trucks.map((_, i) => { const c = this.used[i] ?? REST; return [c.steer, c.go, c.ram ? 1 : 0]; }),
    };
    for (const [id, d] of this.drivers) if (d.ack >= 0) snap.acks[id] = d.ack;
    if (this.full || (this.tickNo / SNAP_EVERY) % FULL_EVERY === 0) {
      snap.all = s.bits.map(Rumble.packBit);
      this.told = new Map(s.bits.map((b) => [b.id, [b.x, b.z]]));
      this.full = false;
    } else {
      const add: number[][] = [], here = new Set<number>();
      for (const b of s.bits) {
        here.add(b.id);
        const was = this.told.get(b.id);
        if (was && Math.abs(was[0] - b.x) + Math.abs(was[1] - b.z) < 0.02) continue;
        this.told.set(b.id, [b.x, b.z]);
        add.push(Rumble.packBit(b));
      }
      const del = [...this.told.keys()].filter((id) => !here.has(id));
      for (const id of del) this.told.delete(id);
      if (add.length) snap.add = add;
      if (del.length) snap.del = del;
    }
    if (this.news.length) snap.ev = this.news.splice(0).map((e) => ("x" in e ? { ...e, x: Math.round(e.x * 10) / 10, z: Math.round(e.z * 10) / 10 } : e));
    this.ctx.broadcast("rumble.snap", snap);
  }

  private endRound() {
    const { m, s } = this, { fast } = this.ctx, late = Rumble.lateWinner(s);
    m.scores.push(s.trucks.map((c) => c.scrap));
    s.trucks.forEach((c, i) => {
      this.tally[i].hits += c.hits;
      this.tally[i].best = Math.max(this.tally[i].best, c.best);
    });
    if (late !== null) this.late.push(late);
    if (m.round + 1 < m.places.length) {
      m.stage = "between";
      m.until = this.ctx.now() + (fast ? 2000 : 7000);
      this.ctx.dirty();
      this.ctx.later(fast ? 2000 : 7000, () => this.setUp(m.round + 1));
      return;
    }
    this.end();
  }

  private end() {
    const { m } = this, { fast, data } = this.ctx;
    m.stage = "finished";
    m.badges = Rumble.badges(this.tally, this.late);
    this.stopTick?.();
    this.stopTick = null;
    this.ctx.dirty();
    const total = m.trucks.map((_, i) => m.scores.reduce((a, r) => a + r[i], 0));
    // Only people and computers with a seat are placed. Equal totals: more hits is better.
    const order = m.trucks.map((id, i) => ({ id, i })).filter((x) => this.drivers.has(x.id)).sort((a, b) => total[b.i] - total[a.i] || this.tally[b.i].hits - this.tally[a.i].hits);
    const nameOf = (i: number) => data.players.find((p) => p.id === m.trucks[i])?.name ?? Rumble.EXTRA_NAMES[Number(m.trucks[i].split(":")[1])] ?? "Computer", got = (id: Rumble.BadgeId) => m.badges.find((b) => b.id === id);
    const hits = got("hits"), steal = got("steal"), lateOne = got("late"), n = m.places.length;
    this.ctx.later(fast ? 100 : 3200, () =>
      this.ctx.finish({
        game: "rumble",
        placings: order.map((x, i) => ({ playerId: x.id, place: i + 1, detail: n > 1 ? `${total[x.i]} scrap · ${m.scores.map((r) => r[x.i]).join(" + ")}` : `${total[x.i]} scrap` })),
        stats: [
          { label: n > 1 ? "Places" : "Place", value: m.places.map((p) => Rumble.PLACES[p].name).join(", ") },
          { label: "Most hits", value: hits ? `${hits.n} · ${nameOf(hits.truck)}` : "—" },
          { label: "Biggest steal", value: steal ? `${steal.n} · ${nameOf(steal.truck)}` : "—" },
          ...(lateOne ? [{ label: "Won a round at the last second", value: nameOf(lateOne.truck) }] : []),
        ],
        durationMs: this.ctx.now() - m.startedAt,
      }),
    );
  }

  dispose() {
    this.stopTick?.();
    this.stopTick = null;
  }
}
