import { createHash, randomBytes } from "node:crypto";
import { Snakes, type SnakesMatch } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { rollFromSeed } from "./ludo";
import { fmt, participants, nextRound } from "./util";

export const SNAKES_TURN_SECONDS = 15;

/**
 * Snakes & Ladders for 2–6. Uses the same provably fair dice as Ludo: the
 * server commits to a secret seed before the game and reveals it at the end.
 */
export class SnakesGame implements GameController {
  private m!: SnakesMatch;
  private seed = randomBytes(32).toString("hex");
  private cancel: Array<() => void> = [];

  constructor(private ctx: GameContext) {}

  start() {
    const people = participants(this.ctx.data, 6);
    this.m = {
      kind: "snakes",
      state: Snakes.newSnakes(people.map((p) => p.id), (nextRound(this.ctx.data, "snakes") - 1) % Snakes.BOARDS.length),
      turnDeadline: 0,
      diceCommit: createHash("sha256").update(this.seed).digest("hex"),
      diceSeed: null,
      startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.next(700);
  }

  private player(seat: number): SPlayer | undefined {
    return this.ctx.data.players.find((p) => p.id === this.m.state.seats[seat]);
  }

  private automatic(seat: number) {
    const p = this.player(seat);
    return !p || p.isBot || p.left;
  }

  action(playerId: string, msg: { type: string; turnNo?: unknown; which?: unknown }) {
    if (msg.type !== "snakes.roll" && msg.type !== "snakes.choose") return;
    const seat = this.m.state.seats.indexOf(playerId);
    const reject = (reason: string) => this.ctx.event({ type: "rejected", reason }, playerId);
    if (seat < 0) return reject("You're watching this match");
    if (this.automatic(seat)) return;
    const res =
      msg.type === "snakes.roll"
        ? Snakes.applyRoll(this.m.state, seat, this.pair(), msg.turnNo as number)
        : Snakes.applyChoice(this.m.state, seat, msg.which as 0 | 1, msg.turnNo as number);
    if (!res.ok) {
      if (res.error === "not_your_turn") reject("Wait for your turn");
      return;
    }
    this.after(res.state);
  }

  /** The next two dice. Only the server can make these. */
  private pair(): [number, number] {
    const n = this.m.state.rollNo * 2;
    return [rollFromSeed(this.seed, n), rollFromSeed(this.seed, n + 1)];
  }

  private after(next: Snakes.SnakesState) {
    const moved = next.moveNo !== this.m.state.moveNo;
    this.m.state = next;
    // The dice tumble, then the choice; after a move, time to walk the counter and play the ladder or snake.
    const last = next.last;
    const walk = !moved || !last ? 700 : 300 + (last.landed - last.from) * 110 + (last.via ? 900 : 0) + (last.bounced ? 400 : 0);
    if (next.winner !== null) {
      this.clear();
      this.m.turnDeadline = 0;
      this.ctx.dirty();
      this.cancel.push(this.ctx.later(this.ctx.fast ? 120 : walk + 1400, () => this.end()));
      return;
    }
    this.next(this.ctx.fast ? 20 : walk);
  }

  /** Roll, or choose a die, for a computer or for someone who ran out of time. */
  private auto(turnNo: number, level: "easy" | "medium" | "hard") {
    const s = this.m.state;
    if (s.turnNo !== turnNo || s.winner !== null) return;
    const r = s.options ? Snakes.applyChoice(s, s.turn, Snakes.botChoice(s, level), turnNo) : Snakes.applyRoll(s, s.turn, this.pair(), turnNo);
    if (r.ok) this.after(r.state);
  }

  private next(delay: number) {
    this.clear();
    const s = this.m.state;
    const ms = this.ctx.fast ? 10_000 : SNAKES_TURN_SECONDS * 1000;
    this.m.turnDeadline = this.ctx.now() + delay + ms;
    this.ctx.dirty();
    const turnNo = s.turnNo;
    if (this.automatic(s.turn)) {
      const level = this.player(s.turn)?.botLevel ?? "medium";
      this.cancel.push(this.ctx.later(delay + (this.ctx.fast ? 20 : (s.options ? 500 : 450) + Math.random() * 500), () => this.auto(turnNo, level)));
    } else
      this.cancel.push(
        this.ctx.later(delay + ms, () => {
          const p = this.player(this.m.state.turn);
          if (p) this.ctx.event({ type: "ludo.auto", name: p.name });
          this.auto(turnNo, "medium");
        }),
      );
  }

  presence(playerId: string) {
    const seat = this.m.state.seats.indexOf(playerId);
    if (seat >= 0 && seat === this.m.state.turn && this.automatic(seat) && this.m.state.winner === null) this.next(300);
  }

  private end() {
    const s = this.m.state;
    this.m.diceSeed = this.seed;
    const name = (seat: number) => this.player(seat)?.name ?? "—";
    const most = (arr: number[]) => {
      const max = Math.max(...arr);
      return max > 0 ? `${max} · ${name(arr.indexOf(max))}` : "None";
    };
    this.ctx.finish({
      game: "snakes",
      placings: Snakes.ranking(s).map(({ seat, place }) => ({ playerId: s.seats[seat], place, detail: `Square ${s.pos[seat]}` })),
      stats: [
        { label: "Board", value: Snakes.boardOf(s).name },
        { label: "Turns", value: String(s.rollNo) },
        { label: "Most ladders", value: most(s.climbs) },
        { label: "Most snake bites", value: most(s.slides) },
        { label: "Match time", value: fmt(this.ctx.now() - this.m.startedAt) },
      ],
      durationMs: this.ctx.now() - this.m.startedAt,
      fairness: { commit: this.m.diceCommit, seed: this.seed, rolls: s.rollNo * 2 },
    });
  }

  private clear() {
    for (const c of this.cancel) c();
    this.cancel = [];
  }

  dispose() {
    this.clear();
  }
}
