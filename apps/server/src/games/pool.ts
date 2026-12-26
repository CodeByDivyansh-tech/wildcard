import { randomInt } from "node:crypto";
import { Pool, type PoolMatch } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, participants } from "./util";

export const POOL_TURN_SECONDS = 45;

/**
 * 8 Ball Pool for 2 (singles) or 4 (doubles: partners alternate). Phones only
 * send a shot intention: aim, power, cue-tip offset and, with ball in hand,
 * where the cue ball goes. The server validates it, runs the physics (shared,
 * deterministic code), applies the 8-ball rules and broadcasts the result.
 * Every phone replays the same shot from the same start to animate it, then
 * snaps to the server's state, so nobody can move balls or change the score.
 */
export class PoolGame implements GameController {
  private m!: PoolMatch;
  private cancel: Array<() => void> = [];
  private fouls: Record<number, number> = {};
  private potted: Record<number, number> = {};
  private bestRun: { seat: number; n: number } = { seat: -1, n: 0 };
  private run = { seat: -1, n: 0 };

  constructor(private ctx: GameContext) {}

  start() {
    const people = participants(this.ctx.data, 4);
    const seats = people.length >= 4 ? people.slice(0, 4) : people.slice(0, 2);
    this.m = { kind: "pool", state: Pool.newPool(seats.map((p) => p.id), randomInt(1, 2 ** 31)), turnDeadline: 0, startedAt: this.ctx.now() };
    this.ctx.data.match = this.m;
    this.next(900);
  }

  private player(seat: number): SPlayer | undefined {
    return this.ctx.data.players.find((p) => p.id === this.m.state.seats[seat]);
  }

  private automatic(seat: number) {
    const p = this.player(seat);
    return !p || p.isBot || p.left;
  }

  action(playerId: string, msg: { type: string; shot?: unknown; turnNo?: unknown }) {
    if (msg.type !== "pool.shot") return;
    const seat = this.m.state.seats.indexOf(playerId);
    const reject = (reason: string) => this.ctx.event({ type: "rejected", reason }, playerId);
    if (seat < 0) return reject("You're watching this match");
    if (this.automatic(seat)) return;
    this.shoot(seat, msg.shot as Pool.Shot, msg.turnNo as number, reject);
  }

  private shoot(seat: number, shot: Pool.Shot, turnNo: number, reject?: (r: string) => void) {
    const res = Pool.applyShot(this.m.state, seat, shot, turnNo);
    if (!res.ok) {
      const text: Partial<Record<Pool.PoolError, string>> = {
        not_your_turn: "Wait for your turn",
        bad_placement: "The cue ball can't go there",
        bad_shot: "That shot isn't possible",
      };
      if (text[res.error]) reject?.(text[res.error]!);
      return false;
    }
    const next = res.state;
    const last = next.last!;
    if (last.foul) this.fouls[seat] = (this.fouls[seat] ?? 0) + 1;
    const own = last.pocketed.filter((id) => id !== 0 && id !== 8).length;
    if (!last.foul && own) this.potted[seat] = (this.potted[seat] ?? 0) + own;
    // Longest run of consecutive potting visits, for the results screen.
    if (last.again) {
      this.run = this.run.seat === seat ? { seat, n: this.run.n + own } : { seat, n: own };
      if (this.run.n > this.bestRun.n) this.bestRun = { ...this.run };
    } else this.run = { seat: -1, n: 0 };
    this.m.state = next;
    // Let the shot play out on every screen before the next turn starts.
    const anim = Math.min(9000, res.sim.steps * Pool.DT * 1000) + 600;
    if (next.winner !== null) {
      this.clear();
      this.m.turnDeadline = 0;
      this.ctx.dirty();
      this.cancel.push(this.ctx.later(this.ctx.fast ? 100 : anim + 1600, () => this.end()));
      return true;
    }
    this.next(this.ctx.fast ? 20 : anim);
    return true;
  }

  private next(delay: number) {
    this.clear();
    const s = this.m.state;
    const ms = this.ctx.fast ? 12_000 : POOL_TURN_SECONDS * 1000;
    this.m.turnDeadline = this.ctx.now() + delay + ms;
    this.ctx.dirty();
    const turnNo = s.turnNo;
    const auto = (level: Pool.Level) => {
      if (this.m.state.turnNo !== turnNo || this.m.state.winner !== null) return;
      const seat = this.m.state.turn;
      if (!this.shoot(seat, Pool.botShot(this.m.state, level), turnNo)) {
        // Never get stuck: a soft hit toward the centre from where the cue ball is.
        const c = this.m.state.balls[0];
        const cue = this.m.state.ballInHand ? { x: Pool.HEAD_X - 100, y: Pool.W / 2 } : undefined;
        this.shoot(seat, { dx: Pool.L / 2 - (cue?.x ?? c.x), dy: Pool.W / 2 - (cue?.y ?? c.y) + 1, power: 0.4, a: 0, b: 0, cue }, turnNo);
      }
    };
    if (this.automatic(s.turn)) {
      const level = this.player(s.turn)?.botLevel ?? "medium";
      this.cancel.push(this.ctx.later(delay + (this.ctx.fast ? 20 : 1200 + Math.random() * 1200), () => auto(level)));
    } else
      this.cancel.push(
        this.ctx.later(delay + ms, () => {
          const p = this.player(this.m.state.turn);
          if (p) this.ctx.event({ type: "ludo.auto", name: p.name });
          auto("easy");
        }),
      );
  }

  presence(playerId: string) {
    const seat = this.m.state.seats.indexOf(playerId);
    if (seat >= 0 && seat === this.m.state.turn && this.automatic(seat) && this.m.state.winner === null) this.next(300);
  }

  private end() {
    const s = this.m.state;
    const team = s.winner;
    const groupName = (t: number) => (s.groups[t] === "solids" ? "Solids" : s.groups[t] === "stripes" ? "Stripes" : "Open table");
    const left = (t: number) => (s.groups[t] ? Pool.ballsLeft(s, s.groups[t]!) : 7);
    const names = (t: number) =>
      s.seats
        .map((_, i) => i)
        .filter((i) => s.teams[i] === t)
        .map((i) => this.player(i)?.name ?? "—")
        .join(" & ");
    const top = Object.entries(this.potted).sort((a, b) => b[1] - a[1])[0];
    this.ctx.finish({
      game: "pool",
      draw: team === "draw",
      placings: s.seats.map((id, seat) => {
        const t = s.teams[seat];
        const place = team === "draw" ? 1 : t === team ? 1 : 2;
        return { playerId: id, place, detail: `${groupName(t)} · ${7 - left(t)}/7 pocketed${t === team ? " · won" : ""}` };
      }),
      stats: [
        { label: "Winner", value: team === "draw" ? "Draw" : names(team as number) },
        { label: "How", value: s.ending ?? "—" },
        { label: "Shots", value: String(s.shotNo) },
        { label: "Best run", value: this.bestRun.n ? `${this.bestRun.n} · ${this.player(this.bestRun.seat)?.name ?? "—"}` : "—" },
        { label: "Most pocketed", value: top ? `${top[1]} · ${this.player(Number(top[0]))?.name ?? "—"}` : "None" },
        { label: "Fouls", value: String(Object.values(this.fouls).reduce((a, b) => a + b, 0)) },
        { label: "Match time", value: fmt(this.ctx.now() - this.m.startedAt) },
      ],
      durationMs: this.ctx.now() - this.m.startedAt,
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
