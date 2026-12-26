import type { ClashMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmt, inGame } from "./util";

const BOT_REACTION = { easy: [300, 560], medium: [250, 450], hard: [215, 360] } as const;

/**
 * Quick Clash reaction rounds. The server decides when "go" happens and
 * measures each tap itself. A phone may report its own measured reaction
 * (more accurate on a slow network), but the server only accepts it if it is
 * humanly possible and no later than what the server saw.
 */
export class ClashGame implements GameController {
  private m!: ClashMatch;
  private goAt = 0;
  constructor(private ctx: GameContext) {}

  start() {
    const ids = inGame(this.ctx.data).map((p) => p.id);
    this.m = {
      kind: "clash",
      round: 1,
      rounds: 3,
      stage: "armed",
      times: Object.fromEntries(ids.map((id) => [id, null])),
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      bestMs: {},
      startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.arm();
  }

  private arm() {
    const round = this.m.round;
    this.m.stage = "armed";
    for (const id of Object.keys(this.m.times)) this.m.times[id] = null;
    this.ctx.dirty();
    const wait = this.ctx.fast ? 300 : 1600 + Math.random() * 1800;
    for (const p of this.ctx.data.players.filter((x) => (x.isBot || x.left) && x.id in this.m.times)) {
      const [lo, hi] = BOT_REACTION[p.botLevel ?? "medium"];
      if (p.isBot && p.botLevel === "easy" && Math.random() < 0.1) this.ctx.later(wait * 0.6, () => this.tap(p.id, round));
      else if (p.isBot) this.ctx.later(wait + lo + Math.random() * (hi - lo), () => this.tap(p.id, round));
    }
    this.ctx.later(wait, () => {
      if (this.m.round !== round) return;
      this.m.stage = "go";
      this.goAt = this.ctx.now();
      this.ctx.dirty();
      this.ctx.later(this.ctx.fast ? 900 : 2200, () => this.reveal(round));
    });
  }

  action(playerId: string, msg: { type: string; round?: unknown; ms?: unknown }) {
    if (msg.type === "clash.tap") this.tap(playerId, msg.round as number, msg.ms as number | undefined);
  }

  private tap(id: string, round: number, claimed?: number) {
    if (round !== this.m.round || this.m.stage === "reveal" || !(id in this.m.times)) return;
    if (this.m.times[id] !== null) return; // one tap per round
    if (this.m.stage === "armed") this.m.times[id] = "early";
    else {
      const seen = this.ctx.now() - this.goAt;
      const plausible = typeof claimed === "number" && claimed >= 100 && claimed <= seen + 30;
      this.m.times[id] = Math.round(plausible ? claimed : seen);
    }
    this.ctx.dirty();
    if (this.m.stage === "go" && Object.values(this.m.times).every((t) => t !== null)) this.reveal(round);
  }

  private reveal(round: number) {
    if (this.m.round !== round || this.m.stage === "reveal") return;
    this.m.stage = "reveal";
    const valid = Object.entries(this.m.times).filter(([, t]) => typeof t === "number") as Array<[string, number]>;
    valid.sort((a, b) => a[1] - b[1]);
    valid.forEach(([id, t], i) => {
      this.m.scores[id] += [3, 2, 1][i] ?? 0;
      this.m.bestMs[id] = Math.min(this.m.bestMs[id] ?? Infinity, t);
    });
    this.ctx.dirty();
    this.ctx.later(this.ctx.fast ? 400 : 2600, () => {
      if (this.m.round < this.m.rounds) {
        this.m.round += 1;
        this.arm();
      } else this.end();
    });
  }

  private end() {
    const m = this.m;
    const ranked = Object.keys(m.scores).sort((a, b) => m.scores[b] - m.scores[a] || (m.bestMs[a] ?? 9e9) - (m.bestMs[b] ?? 9e9));
    // Level on points and on best time (or nobody tapped in time) is a tie, not first and second.
    const level = (a: string, b: string) => m.scores[a] === m.scores[b] && m.bestMs[a] === m.bestMs[b];
    const places: number[] = [];
    ranked.forEach((id, i) => places.push(i && level(id, ranked[i - 1]) ? places[i - 1] : i + 1));
    const fastest = Object.entries(m.bestMs).sort((a, b) => a[1] - b[1])[0];
    const fastName = fastest ? this.ctx.data.players.find((p) => p.id === fastest[0])?.name : null;
    this.ctx.finish({
      game: "clash",
      placings: ranked.map((id, i) => ({ playerId: id, place: places[i], detail: `${m.scores[id]} pts${m.bestMs[id] ? ` · best ${m.bestMs[id]} ms` : ""}` })),
      stats: [
        { label: "Rounds", value: String(m.rounds) },
        { label: "Fastest tap", value: fastest ? `${fastest[1]} ms · ${fastName}` : "—" },
        { label: "Match time", value: fmt(this.ctx.now() - m.startedAt) },
      ],
      durationMs: this.ctx.now() - m.startedAt,
    });
  }

  dispose() {}
}
