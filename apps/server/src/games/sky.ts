import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Sky, type SkyMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { nextRound, participants } from "./util";

const TICK_MS = 1000 / 30; // two steps of the rules at a time
const SNAP_EVERY = 3; // 10 times a second
/** After this many ticks without a word from a phone its controls let go; after LOST a computer flies on. */
const QUIET = 12;
const LOST = 90;
const MAX_QUEUE = 20;
/** The start waits at most this long for phones that are still loading the river, ms. */
const MAX_WAIT = 20_000;
const READY_LEFT = 3600;
/** Once the first plane is home the others have this long, s. A race never lasts longer than LIMIT. */
const GRACE = 30;
const LIMIT = 330;

let ready = false;
/** The heights of the land, the same numbers the phones read from their picture. Read once, when the first race starts. */
function loadLand() {
  if (ready) return;
  const raw = gunzipSync(readFileSync(new URL("../../data/sky-land.bin.gz", import.meta.url))), n = Math.sqrt(raw.length / 2), h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = raw.readUInt16LE(i * 2) / 100 - 60;
  Sky.setLand(n, h, Sky.makeRiver(0));
  ready = true;
}

interface Pilot {
  queue: Array<{ q: number; c: Sky.Controls }>;
  held: Sky.Controls;
  lastQ: number;
  ack: number;
  quiet: number;
}
const REST: Sky.Controls = { x: 0, y: 0, boost: false, fire: false, rocket: false };

/**
 * Sky Rush, run on the server. Phones send only their controls, one numbered
 * control for each 1/30 s. The server flies every plane, every shark and every
 * rocket and decides every hit and the finish. Phones run the same rules
 * ahead for their own plane and follow the server when it saw something else.
 */
export class SkyGame implements GameController {
  private m!: SkyMatch;
  private s!: Sky.State;
  private pilots = new Map<string, Pilot>();
  private minds: Sky.Mind[] = [];
  private stopTick: (() => void) | null = null;
  private t0 = 0;
  private tickNo = 0;
  private waitFrom = 0;
  private news: Sky.Event[] = [];
  private used: Sky.Controls[] = [];

  constructor(private ctx: GameContext) {}

  start() {
    loadLand();
    const { data, fast } = this.ctx, people = participants(data, 8).map((p) => p.id), level = nextRound(data, "sky"), now = this.ctx.now();
    for (let i = people.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [people[i], people[j]] = [people[j], people[i]];
    }
    const extra = data.settings.skyFill ? Math.max(0, Sky.FILL - people.length) : 0, planes = [...people, ...Array.from({ length: extra }, (_, i) => `cpu:${i}`)];
    this.m = { kind: "sky", planes, seed: 1 + Math.floor(Math.random() * 1e6), level: Math.min(2, level - 1), armed: data.settings.skyMode === "armed", stage: "countdown", goAt: now + (fast ? 900 : 5200), startedAt: now };
    this.s = Sky.newRace(Sky.makeCourse(0, this.m.seed, this.m.level), planes.length, this.m.armed);
    this.minds = planes.map((id, i) => {
      const hard = data.players.find((p) => p.id === id)?.botLevel ?? data.settings.botLevel, skill = Math.min(0.97, Sky.SKILL[hard] + ((i * 37) % 5) * 0.045 - 0.09);
      if (this.isAuto(id)) this.s.flyers[i].engine = Sky.engineOf(skill, i);
      return Sky.newMind(skill, this.m.seed * 7 + i * 13);
    });
    this.used = planes.map(() => REST);
    for (const id of people) this.pilots.set(id, { queue: [], held: REST, lastQ: -1, ack: -1, quiet: 0 });
    this.waitFrom = now;
    const waiting = people.filter((id) => !this.isAuto(id));
    if (!fast && waiting.length) this.m.waitingFor = waiting;
    data.match = this.m;
    this.t0 = now;
    this.stopTick = this.ctx.every(TICK_MS / 2, () => this.catchUp());
  }

  input(playerId: string, raw: unknown) {
    const p = this.pilots.get(playerId), r = raw as { q?: unknown; c?: unknown } | null, q = r?.q;
    if (!p || this.isAuto(playerId) || typeof q !== "number" || !Number.isSafeInteger(q)) return;
    p.quiet = 0;
    if (q <= p.lastQ || this.m.stage !== "playing") return;
    p.lastQ = q;
    p.queue.push({ q, c: Sky.readControls(r!.c) });
    if (p.queue.length > MAX_QUEUE) p.queue.shift();
  }

  action(playerId: string, msg: { type: string; [k: string]: unknown }) {
    if (msg.type === "sky.ready" && this.m.waitingFor?.includes(playerId)) this.m.waitingFor = this.m.waitingFor.filter((id) => id !== playerId);
  }

  presence(playerId: string) {
    const p = this.ctx.data.players.find((x) => x.id === playerId), d = this.pilots.get(playerId);
    if (d && p && p.connection !== "online") Object.assign(d, { queue: [], held: REST, quiet: LOST });
  }

  private isAuto(id: string) {
    const p = this.ctx.data.players.find((x) => x.id === id);
    return !p || p.isBot || p.left;
  }

  /** Runs every tick that is due. A busy server runs two together instead of slowing the race down. */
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
    const { s, m } = this;
    if (m.stage === "countdown") this.countdown(this.ctx.now());
    if (m.stage === "playing") {
      const hands = m.planes.map((id, i) => (s.flyers[i].done ? null : this.control(id))), people = m.planes.flatMap((id, i) => (this.isAuto(id) ? [] : [i]));
      for (let k = 0; k < 2 && !s.over; k++) {
        if (people.length) Sky.tune(s, people, this.minds);
        this.used = hands.map((c, i) => c ?? Sky.fly(s, i, this.minds[i]));
        const was = s.order.length;
        this.news.push(...Sky.step(s, this.used));
        if (!was && s.order.length) s.end = s.t + GRACE;
        if (s.t > (this.ctx.fast ? 9 : LIMIT)) s.over = true;
      }
      if (s.over) {
        this.tell();
        return this.end();
      }
    }
    if (this.tickNo % SNAP_EVERY === 0) this.tell();
  }

  /** What this plane does now, or null when a computer flies it. */
  private control(id: string): Sky.Controls | null {
    const d = this.pilots.get(id);
    if (!d || this.isAuto(id)) return null;
    d.quiet += 1;
    // One control for each tick. When a few have piled up after a slow moment the oldest are skipped.
    while (d.queue.length > 5) d.ack = d.queue.shift()!.q;
    const next = d.queue.shift();
    if (next) {
      d.held = next.c;
      d.ack = next.q;
    } else if (d.quiet > LOST) return null;
    else if (d.quiet > QUIET) d.held = REST;
    return d.held;
  }

  private tell() {
    const snap: Sky.Snap = { n: this.tickNo, ...Sky.packState(this.s), acks: {}, c: this.used.map(Sky.packControls) }, r = (v: number) => Math.round(v * 10) / 10;
    for (const [id, d] of this.pilots) if (d.ack >= 0) snap.acks[id] = d.ack;
    if (this.news.length) snap.ev = this.news.splice(0).map((e) => ({ ...e, ...("x" in e ? { x: r(e.x), z: r(e.z) } : {}), ...("y" in e ? { y: r(e.y) } : {}) }) as Sky.Event);
    this.ctx.broadcast("sky.snap", snap);
  }

  private end() {
    const { m, s } = this, { fast, data } = this.ctx;
    m.stage = "finished";
    this.stopTick?.();
    this.stopTick = null;
    this.ctx.dirty();
    // Only people and computers with a seat are placed.
    const list = Sky.ranking(s).filter((f) => this.pilots.has(m.planes[f.id])), nameOf = (i: number) => data.players.find((p) => p.id === m.planes[i])?.name ?? Sky.EXTRA_NAMES[Number(m.planes[i].split(":")[1])] ?? "Computer";
    const most = (of: (f: Sky.Flyer) => number) => { const best = [...s.flyers].sort((a, b) => of(b) - of(a))[0]; return of(best) > 0 ? `${of(best)} · ${nameOf(best.id)}` : "—"; };
    this.ctx.later(fast ? 100 : 3200, () =>
      this.ctx.finish({
        game: "sky",
        placings: list.map((f, i) => ({ playerId: m.planes[f.id], place: i + 1, detail: f.done ? Sky.clock(f.done) : `${(Math.max(0, f.d) / 1000).toFixed(1)} km` })),
        stats: [
          { label: "River", value: `${s.course.info.name}${m.level ? `, level ${m.level + 1}` : ""}` },
          { label: "Most boost rings", value: most((f) => f.rings.length) },
          { label: "Most close passes", value: most((f) => f.closes) },
          ...(m.armed ? [{ label: "Most planes hit", value: most((f) => f.downed) }] : []),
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
