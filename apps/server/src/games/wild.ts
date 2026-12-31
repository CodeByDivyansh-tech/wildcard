import { randomInt } from "node:crypto";
import { Wild, type RoomState, type WildMatch } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, nextRound, participants } from "./util";

export const WILD_TURN_MS = 20000;
export const WILD_QUICK_MS = 8000;
/** Nobody waits for ever: after this long the smallest hand wins the round. */
export const WILD_ROUND_MS = 6 * 60000;
const HOUSE_MS = 4200, SHOW_MS = 9000, KEEP_EVENTS = 14;
const rng = () => randomInt(2 ** 32) / 2 ** 32;

/**
 * Wild for 2 to 8. The whole table lives here. The public match says how many
 * cards everyone holds, never which ones; each player's own hand reaches only
 * that player, through `secretFor`.
 */
export class WildGame implements GameController {
  private m!: WildMatch;
  private s!: Wild.WildState;
  private timers: Array<() => void> = [];
  private firsts: number[] = [];
  private caught = 0;
  private cards = 0;
  private eventNo = 0;
  private base = 0;
  private used: Wild.House[] = [];
  private endRound: (() => void) | null = null;

  constructor(private ctx: GameContext) {}

  start() {
    const people = participants(this.ctx.data, 8).map((p) => p.id);
    for (let i = people.length - 1; i > 0; i--) { const j = randomInt(i + 1); [people[i], people[j]] = [people[j], people[i]]; }
    const set = this.ctx.data.settings, party = !!this.ctx.data.party && !this.ctx.data.party.finished;
    // A rematch starts with one more house rule. A single round in a Game Party always has one.
    this.base = nextRound(this.ctx.data, "wild") - 1 + (party ? 1 : 0);
    this.firsts = people.map(() => 0);
    this.m = {
      kind: "wild", players: people, phase: "house", round: 0, rounds: party ? 1 : set.wildRounds, house: [], counts: [], top: 0, suit: 0, turn: 0, dir: 1, owed: 0, deck: 0,
      risk: null, said: [], turnNo: 0, deadline: 0, turnMs: 0, endsAt: 0, events: [], totals: people.map(() => 0), shown: null, points: null, first: null, startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.deal();
  }

  private ms = (n: number) => (this.ctx.fast ? Math.min(n, 250) : n);
  private player = (seat: number): SPlayer | undefined => this.ctx.data.players.find((p) => p.id === this.m.players[seat]);
  private automatic(seat: number) { const p = this.player(seat); return !p || p.isBot || p.left; }
  private level = (seat: number): Wild.Level => this.player(seat)?.botLevel ?? "medium";
  private after(ms: number, fn: () => void) { this.timers.push(this.ctx.later(ms, fn)); }
  private clear() { for (const t of this.timers) t(); this.timers = []; }

  private deal() {
    this.clear();
    this.endRound?.();
    this.m.round += 1;
    const house = this.ctx.data.settings.wildHouse ? Wild.houseFor(this.base + this.m.round - 1, rng, this.used) : [];
    this.used = [...this.used, ...house].slice(-4);
    this.s = Wild.newWild(this.m.players.length, (this.m.round - 1) % this.m.players.length, house, rng);
    Object.assign(this.m, { phase: "house", house, shown: null, points: null, first: null, events: [], deadline: this.ctx.now() + this.ms(HOUSE_MS) });
    this.sync();
    this.after(this.ms(HOUSE_MS), () => {
      this.m.phase = "play";
      this.m.endsAt = this.ctx.now() + WILD_ROUND_MS;
      this.endRound = this.ctx.later(WILD_ROUND_MS, () => this.finishRound());
      this.next();
    });
  }

  /** Copies what everybody may see into the public match. */
  private sync(events: Wild.WildEvent[] = []) {
    const s = this.s, fog = s.house.includes("fog");
    for (const e of events) { this.eventNo += 1; this.m.events.push({ ...e, id: this.eventNo } as WildMatch["events"][number]); if (e.what === "play") this.cards += 1; if (e.what === "caught") this.caught += 1; }
    this.m.events = this.m.events.slice(-KEEP_EVENTS);
    // In the fog only "Last card!" tells you anything.
    Object.assign(this.m, { counts: s.hands.map((h, i) => (fog && !(s.said[i] && h.length === 1) && s.risk !== i ? null : h.length)), top: s.pile[s.pile.length - 1], suit: s.suit, turn: s.turn, dir: s.dir, owed: s.owed, deck: s.deck.length, risk: s.risk, said: [...s.said], turnNo: s.turnNo });
    this.ctx.dirty();
  }

  secretFor(playerId: string): RoomState["secret"] {
    const seat = this.m?.players.indexOf(playerId) ?? -1;
    if (seat < 0 || !this.s) return null;
    return { game: "wild", hand: [...this.s.hands[seat]], can: this.m.phase === "play" ? Wild.playable(this.s, seat) : [], drawn: this.s.turn === seat ? this.s.drawn : null };
  }

  action(playerId: string, msg: { type: string; card?: unknown; suit?: unknown; to?: unknown; give?: unknown; turnNo?: unknown }) {
    const seat = this.m.players.indexOf(playerId);
    if (seat < 0) return this.ctx.event({ type: "rejected", reason: "You're watching this game" }, playerId);
    if (this.m.phase !== "play" || this.automatic(seat)) return;
    const no = msg.turnNo as number;
    let r: Wild.Done | null = null;
    if (msg.type === "wild.play") r = Wild.play(this.s, seat, msg.card as number, { suit: msg.suit as number, to: msg.to as number, give: msg.give as number }, rng, seat === this.s.turn ? no : undefined);
    else if (msg.type === "wild.draw") r = Wild.draw(this.s, seat, rng, no);
    else if (msg.type === "wild.keep") r = Wild.keep(this.s, seat, no);
    else if (msg.type === "wild.say") r = Wild.say(this.s, seat);
    else if (msg.type === "wild.catch") r = Wild.catchOut(this.s, seat, rng);
    if (!r) return;
    if (r.ok) return this.done(r.events, msg.type === "wild.say" || msg.type === "wild.catch");
    const why: Partial<Record<Wild.WildError, string>> = {
      not_your_turn: "Wait for your turn",
      no_match: "That card doesn't match the suit or the face",
      owed: "Answer with a Take card, or take the cards",
      only_drawn: "Play the card you just took, or keep it",
      suit: "Name a suit first",
      who: "Pick a player first",
      gift: "Pick a card to give away",
    };
    if (why[r.error]) this.ctx.event({ type: "rejected", reason: why[r.error]! }, playerId);
  }

  /** `aside`: "Last card!" and a catch don't change whose turn it is, so the clock keeps running. */
  private done(events: Wild.WildEvent[], aside = false) {
    this.sync(events);
    if (this.s.winner !== null || this.s.stuck > this.m.players.length) return this.finishRound();
    if (!aside) this.next();
  }

  private next() {
    this.clear();
    const s = this.s, turnNo = s.turnNo, seat = s.turn, limit = this.ctx.fast ? 9000 : s.house.includes("quick") ? WILD_QUICK_MS : WILD_TURN_MS;
    const same = (fn: () => void) => () => { if (this.m.phase === "play" && this.s.turnNo === turnNo && this.s.winner === null) fn(); };
    this.m.turnMs = limit;
    this.m.deadline = this.ctx.now() + limit;
    this.ctx.dirty();

    // Computers near someone who forgot to say "Last card!".
    if (s.risk !== null) {
      const risky = s.risk;
      if (this.automatic(risky) && rng() < Wild.MEMORY[this.level(risky)].says) this.after(this.ctx.fast ? 5 : 350 + rng() * 500, () => { const r = Wild.say(this.s, risky); if (r.ok) this.done(r.events, true); });
      const seer = this.m.players.map((_, i) => i).find((i) => i !== risky && this.automatic(i) && rng() < Wild.MEMORY[this.level(i)].catches);
      if (seer !== undefined) this.after(this.ctx.fast ? 120 : 2300 + rng() * 1200, same(() => { if (this.s.risk !== risky) return; const r = Wild.catchOut(this.s, seer, rng); if (r.ok) this.done(r.events, true); }));
    }
    if (this.automatic(seat)) {
      const think = this.ctx.fast ? 15 : (s.risk !== null && s.risk !== seat ? 3600 : s.drawn !== null ? 900 : 1300) + rng() * 900;
      return this.after(think, same(() => this.auto(seat)));
    }
    // Jump in: computers holding the same card, when it isn't their turn.
    if (s.house.includes("jump")) this.m.players.forEach((_, i) => {
      if (i === seat || !this.automatic(i) || rng() > 0.45) return;
      const c = Wild.playable(s, i)[0];
      if (c !== undefined) this.after(this.ctx.fast ? 40 : 1700 + rng() * 1500, same(() => { const ch = Wild.choose(this.s, i, this.level(i), rng); if (!ch) return; const r = Wild.play(this.s, i, ch.id, ch.extra, rng); if (r.ok) this.done(r.events); }));
    });
    this.after(limit, same(() => {
      const p = this.player(seat);
      if (p) this.ctx.event({ type: "wild.auto", name: p.name });
      const r = this.s.drawn !== null ? Wild.keep(this.s, seat) : Wild.draw(this.s, seat, rng);
      if (!r.ok) return;
      const more = this.s.turn === seat && this.s.drawn !== null ? Wild.keep(this.s, seat) : null;
      this.done([...r.events, ...(more?.ok ? more.events : [])]);
    }));
  }

  private auto(seat: number) {
    const c = Wild.choose(this.s, seat, this.level(seat), rng);
    const r = c ? Wild.play(this.s, seat, c.id, c.extra, rng) : this.s.drawn !== null ? Wild.keep(this.s, seat) : Wild.draw(this.s, seat, rng);
    if (r.ok) this.done(r.events);
  }

  private finishRound() {
    this.clear();
    this.endRound?.();
    this.endRound = null;
    const points = this.s.hands.map(Wild.scoreOf), best = Math.min(...points);
    const first = this.s.winner ?? points.indexOf(best);
    this.firsts[first] += 1;
    this.m.totals = this.m.totals.map((t, i) => t + points[i]);
    this.sync();
    const last = this.m.round >= this.m.rounds;
    Object.assign(this.m, { phase: last ? "over" : "round", shown: this.s.hands.map((h) => [...h]), points, first, counts: this.s.hands.map((h) => h.length), risk: null, deadline: this.ctx.now() + this.ms(last ? 5000 : SHOW_MS) });
    this.ctx.dirty();
    this.after(this.ms(last ? 5000 : SHOW_MS), () => (last ? this.end() : this.deal()));
  }

  private end() {
    const m = this.m, name = (i: number) => this.player(i)?.name ?? "—";
    // Fewest points wins; then whoever went out more often; then they share the place.
    const better = (a: number, b: number) => m.totals[a] - m.totals[b] || this.firsts[b] - this.firsts[a];
    const order = m.players.map((_, i) => i).sort(better);
    const place = (i: number) => 1 + order.filter((o) => better(o, i) < 0).length;
    const outs = Math.max(...this.firsts);
    this.ctx.finish({
      game: "wild",
      placings: order.map((i) => ({ playerId: m.players[i], place: place(i), detail: m.rounds === 1 && m.totals[i] === 0 ? "Went out first" : `${m.totals[i]} point${m.totals[i] === 1 ? "" : "s"}` })),
      stats: [
        ...(m.rounds > 1 ? [{ label: "Rounds won", value: `${outs} · ${name(this.firsts.indexOf(outs))}` }] : []),
        { label: "Cards played", value: String(this.cards) },
        { label: "Forgot “Last card!”", value: this.caught ? `Caught ${this.caught}×` : "Nobody was caught" },
        { label: "Match time", value: fmt(this.ctx.now() - m.startedAt) },
      ],
      durationMs: this.ctx.now() - m.startedAt,
      draw: order.filter((i) => place(i) === 1).length > 1,
    });
  }

  presence(playerId: string) {
    const seat = this.m.players.indexOf(playerId);
    if (seat >= 0 && this.m.phase === "play" && seat === this.s.turn && this.automatic(seat)) this.next();
  }

  dispose() {
    this.clear();
    this.endRound?.();
  }
}
