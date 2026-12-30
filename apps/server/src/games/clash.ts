import { randomInt } from "node:crypto";
import { Clash, type ClashMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmt, inGame, nextRound } from "./util";

const BOT_REACTION = { easy: [300, 560], medium: [250, 450], hard: [215, 360] } as const;
/** Computer players in the "spot it first" rounds: how often they're right, and how long they take. */
const BOT_SPOT = { easy: [0.6, 2600, 5200], medium: [0.78, 1900, 4000], hard: [0.92, 1300, 2900] } as const;
const BOT_CLOCK = { easy: 1100, medium: 600, hard: 260 } as const; // how far off, at most
const rand = () => randomInt(2 ** 32) / 2 ** 32;

/**
 * Quick Clash: three of ten mini-challenges, harder each time a room plays again. The server builds each puzzle,
 * decides when it starts, checks the answers and times them. A phone may
 * report its own measured time (more accurate on a slow network), but the
 * server only accepts it if it is humanly possible and fits what it saw.
 */
export class ClashGame implements GameController {
  private m!: ClashMatch;
  private goAt = 0;
  /** The right answer. Sent only with the round's result. */
  private answer = -1;
  constructor(private ctx: GameContext) {}

  start() {
    const ids = inGame(this.ctx.data).map((p) => p.id);
    const seen = this.ctx.data.seen;
    const level = nextRound(this.ctx.data, "clash");
    const modes = Clash.pickModes(rand, new Set([...seen].filter((x) => x.startsWith("clash:")).map((x) => x.slice(6))));
    // After every challenge has been played once, all of them are new again.
    for (const m of modes) seen.add(`clash:${m}`);
    if (Object.keys(Clash.CLASH_MODES).every((m) => seen.has(`clash:${m}`))) for (const m of Object.keys(Clash.CLASH_MODES)) if (!modes.includes(m as Clash.ClashMode)) seen.delete(`clash:${m}`);
    this.m = {
      kind: "clash",
      round: 1,
      rounds: Clash.ROUNDS,
      modes,
      mode: modes[0],
      level,
      goAt: 0,
      puzzle: null,
      answer: null,
      picks: {},
      stage: "armed",
      times: Object.fromEntries(ids.map((id) => [id, null])),
      points: {},
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      bestMs: {},
      startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.arm();
  }

  private get level() {
    return this.m.level ?? 1;
  }

  private arm() {
    const { round, modes } = this.m;
    const mode = modes[round - 1];
    const { puzzle, answer } = Clash.makePuzzle(mode, rand, this.level);
    this.answer = answer;
    // The puzzle itself is only sent when the round starts, so nobody can read ahead.
    Object.assign(this.m, { mode, puzzle: null, answer: null, picks: {}, points: {}, stage: "armed", fake: false });
    for (const id of Object.keys(this.m.times)) this.m.times[id] = null;
    this.ctx.dirty();
    const wait = this.ctx.fast ? 300 : mode === "tap" ? 2200 + Math.random() * 2000 : 2800;
    for (const p of this.ctx.data.players.filter((x) => x.isBot && x.id in this.m.times)) this.bot(p.id, p.botLevel ?? "medium", mode, wait, round);
    // From the second match on, the light may go orange first. Anyone who taps then was too early.
    if (mode === "tap" && this.level > 1 && !this.ctx.fast)
      for (const at of this.level > 2 ? [0.35, 0.68] : [0.55]) {
        this.fake(round, wait * at, true);
        this.fake(round, wait * at + 380, false);
      }
    this.ctx.later(wait, () => {
      if (this.m.round !== round) return;
      this.m.stage = "go";
      this.m.fake = false;
      this.m.puzzle = puzzle;
      this.goAt = this.m.goAt = this.ctx.now();
      this.ctx.dirty();
      this.ctx.later(this.ctx.fast ? 900 : Clash.modeInfo(mode, this.level).ms, () => this.reveal(round));
    });
  }

  private fake(round: number, at: number, on: boolean) {
    this.ctx.later(at, () => {
      if (this.m.round !== round || this.m.stage !== "armed") return;
      this.m.fake = on;
      this.ctx.dirty();
    });
  }

  private bot(id: string, level: "easy" | "medium" | "hard", mode: Clash.ClashMode, wait: number, round: number) {
    if (mode === "tap") {
      const [lo, hi] = BOT_REACTION[level];
      if (level === "easy" && Math.random() < 0.1) this.ctx.later(wait * 0.6, () => this.tap(id, round));
      else this.ctx.later(wait + lo + Math.random() * (hi - lo), () => this.tap(id, round));
    } else if (mode === "clock") {
      const at = this.ctx.fast ? 300 + Math.random() * 300 : Clash.clockTarget(this.level) + (Math.random() * 2 - 1) * BOT_CLOCK[level];
      this.ctx.later(wait + at, () => this.tap(id, round));
    } else {
      const [right, lo, hi] = BOT_SPOT[level];
      const at = this.ctx.fast ? 100 + Math.random() * 400 : lo + Math.random() * (hi - lo);
      this.ctx.later(wait + at, () => this.pick(id, round, Math.random() < right ? this.answer : this.answer === 0 ? 1 : 0));
    }
  }

  action(playerId: string, msg: { type: string; round?: unknown; ms?: unknown; choice?: unknown }) {
    if (msg.type === "clash.tap") this.tap(playerId, msg.round as number, msg.ms as number | undefined);
    if (msg.type === "clash.pick") this.pick(playerId, msg.round as number, msg.choice as number, msg.ms as number | undefined);
  }

  /** The phone's own time if it fits what the server saw; otherwise the server's. */
  private time(claimed: number | undefined, fastest: number) {
    const seen = this.ctx.now() - this.goAt;
    const fits = typeof claimed === "number" && claimed >= fastest && claimed <= seen + 30 && claimed >= seen - 1500;
    return Math.round(fits ? claimed : seen);
  }

  private open(id: string, round: number) {
    return round === this.m.round && this.m.stage !== "reveal" && this.m.times[id] === null;
  }

  private tap(id: string, round: number, claimed?: number) {
    if (!this.open(id, round) || (this.m.mode !== "tap" && this.m.mode !== "clock")) return;
    if (this.m.stage === "armed") {
      if (this.m.mode !== "tap") return; // reading the instructions is not a false start
      this.m.times[id] = "early";
    } else this.m.times[id] = this.time(claimed, 100);
    this.after(round);
  }

  private pick(id: string, round: number, choice: number, claimed?: number) {
    if (!this.open(id, round) || this.m.stage !== "go" || this.answer < 0) return;
    this.m.times[id] = choice === this.answer ? this.time(claimed, 200) : "wrong";
    this.chosen[id] = choice;
    this.after(round);
  }
  /** What each person chose, shown when the round closes. */
  private chosen: Record<string, number> = {};

  private after(round: number) {
    this.ctx.dirty();
    const waiting = Object.keys(this.m.times).some((id) => {
      if (this.m.times[id] !== null) return false;
      const p = this.ctx.data.players.find((x) => x.id === id);
      return !!p && !p.left && (p.isBot || p.connection === "online");
    });
    if (this.m.stage === "go" && !waiting) this.reveal(round);
  }

  private reveal(round: number) {
    const m = this.m;
    if (m.round !== round || m.stage === "reveal") return;
    m.stage = "reveal";
    m.answer = this.answer < 0 ? null : this.answer;
    m.picks = this.chosen;
    this.chosen = {};
    const target = m.puzzle?.targetMs;
    const valid = Object.entries(m.times).filter((e): e is [string, number] => typeof e[1] === "number");
    valid.sort((a, b) => Clash.score(m.mode, a[1], target) - Clash.score(m.mode, b[1], target));
    valid.forEach(([id, t], i) => {
      m.points[id] = Clash.PLACE_POINTS[i] ?? 0;
      m.scores[id] += m.points[id];
      if (m.mode === "tap") m.bestMs[id] = t;
    });
    this.ctx.dirty();
    this.ctx.later(this.ctx.fast ? 400 : 3600, () => {
      if (m.round < m.rounds) {
        m.round += 1;
        this.arm();
      } else this.end();
    });
  }

  private end() {
    const m = this.m;
    const ranked = Object.keys(m.scores).sort((a, b) => m.scores[b] - m.scores[a] || (m.bestMs[a] ?? 9e9) - (m.bestMs[b] ?? 9e9));
    // Level on points and on reaction time (or no reaction round) is a tie, not first and second.
    const level = (a: string, b: string) => m.scores[a] === m.scores[b] && m.bestMs[a] === m.bestMs[b];
    const places: number[] = [];
    ranked.forEach((id, i) => places.push(i && level(id, ranked[i - 1]) ? places[i - 1] : i + 1));
    const fastest = Object.entries(m.bestMs).sort((a, b) => a[1] - b[1])[0];
    const fastName = fastest ? this.ctx.data.players.find((p) => p.id === fastest[0])?.name : null;
    this.ctx.finish({
      game: "clash",
      placings: ranked.map((id, i) => ({ playerId: id, place: places[i], detail: `${m.scores[id]} pts${m.bestMs[id] ? ` · best ${m.bestMs[id]} ms` : ""}` })),
      stats: [
        { label: "Challenges", value: m.modes.map((x) => Clash.modeInfo(x, this.level).name).join(", ") },
        ...(fastest ? [{ label: "Fastest tap", value: `${fastest[1]} ms · ${fastName}` }] : []),
        { label: "Match time", value: fmt(this.ctx.now() - m.startedAt) },
      ],
      durationMs: this.ctx.now() - m.startedAt,
    });
  }

  dispose() {}
}
