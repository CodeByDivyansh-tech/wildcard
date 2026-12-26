import { Carrom, type CarromMatch } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, participants } from "./util";

export const CARROM_TURN_SECONDS = 30;

/**
 * Carrom for 2 (white v black) or 4 (partners sit opposite). Phones only send
 * where they place the striker, the aim and the power. The server runs the
 * physics (shared, deterministic code), applies the rules and sends the result.
 * Every phone replays the same shot from the same start to animate it.
 */
export class CarromGame implements GameController {
  private m!: CarromMatch;
  private cancel: Array<() => void> = [];
  private fouls: Record<number, number> = {};
  private pocketedBy: Record<number, number> = {};

  constructor(private ctx: GameContext) {}

  start() {
    const people = participants(this.ctx.data, 4);
    const seats = people.length >= 4 ? people.slice(0, 4) : people.slice(0, 2);
    this.m = { kind: "carrom", state: Carrom.newCarrom(seats.map((p) => p.id)), turnDeadline: 0, startedAt: this.ctx.now() };
    this.ctx.data.match = this.m;
    this.next(800);
  }

  private player(seat: number): SPlayer | undefined {
    return this.ctx.data.players.find((p) => p.id === this.m.state.seats[seat]);
  }

  private automatic(seat: number) {
    const p = this.player(seat);
    return !p || p.isBot || p.left;
  }

  action(playerId: string, msg: { type: string; shot?: unknown; turnNo?: unknown }) {
    if (msg.type !== "carrom.shot") return;
    const seat = this.m.state.seats.indexOf(playerId);
    const reject = (reason: string) => this.ctx.event({ type: "rejected", reason }, playerId);
    if (seat < 0) return reject("You're watching this match");
    if (this.automatic(seat)) return;
    this.shoot(seat, msg.shot as Carrom.Shot, msg.turnNo as number, reject);
  }

  private shoot(seat: number, shot: Carrom.Shot, turnNo: number, reject?: (r: string) => void) {
    const prev = this.m.state;
    const res = Carrom.applyShot(prev, seat, shot, turnNo);
    if (!res.ok) {
      const text: Partial<Record<Carrom.CarromError, string>> = {
        not_your_turn: "Wait for your turn",
        striker_blocked: "A coin is in the way: move the striker",
        bad_shot: "Aim forward, away from your baseline",
      };
      if (text[res.error]) reject?.(text[res.error]!);
      return false;
    }
    const next = res.state;
    const last = next.last!;
    if (last.foul) this.fouls[seat] = (this.fouls[seat] ?? 0) + 1;
    const team = prev.teams[seat];
    const mine = last.foul ? 0 : Math.max(0, Carrom.coinsLeft(prev, team) - Carrom.coinsLeft(next, team));
    if (mine) this.pocketedBy[seat] = (this.pocketedBy[seat] ?? 0) + mine;
    this.m.state = next;
    // Let the shot play out on every screen before the next turn.
    const sim = Carrom.simulate(Carrom.discsFromStart(last.start), next.sides[seat], last.shot);
    const anim = Math.min(6000, sim.steps * Carrom.DT * 1000) + 700;
    if (next.winner !== null) {
      this.clear();
      this.m.turnDeadline = 0;
      this.ctx.dirty();
      this.cancel.push(this.ctx.later(this.ctx.fast ? 100 : anim + 1500, () => this.end()));
      return true;
    }
    this.next(this.ctx.fast ? 20 : anim);
    return true;
  }

  private next(delay: number) {
    this.clear();
    const s = this.m.state;
    const ms = this.ctx.fast ? 10_000 : CARROM_TURN_SECONDS * 1000;
    this.m.turnDeadline = this.ctx.now() + delay + ms;
    this.ctx.dirty();
    const turnNo = s.turnNo;
    const auto = (level: "easy" | "medium" | "hard") => {
      if (this.m.state.turnNo !== turnNo || this.m.state.winner !== null) return;
      const seat = this.m.state.turn;
      if (!this.shoot(seat, Carrom.botShot(this.m.state, level), turnNo)) {
        // Shouldn't happen, but never get stuck: try a plain centre shot.
        this.shoot(seat, { pos: 0, angle: 0, power: 0.6 }, turnNo);
      }
    };
    if (this.automatic(s.turn)) {
      const level = this.player(s.turn)?.botLevel ?? "medium";
      this.cancel.push(this.ctx.later(delay + (this.ctx.fast ? 20 : 1100 + Math.random() * 900), () => auto(level)));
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
    const left = (t: number) => Carrom.coinsLeft(s, t);
    const names = (t: number) =>
      s.seats
        .map((_, i) => i)
        .filter((i) => s.teams[i] === t)
        .map((i) => this.player(i)?.name ?? "—")
        .join(" & ");
    const pot = Object.entries(this.pocketedBy).sort((a, b) => b[1] - a[1])[0];
    this.ctx.finish({
      game: "carrom",
      draw: team === "draw",
      placings: s.seats.map((id, seat) => {
        const t = s.teams[seat];
        const place = team === "draw" ? 1 : t === team ? 1 : 2;
        return { playerId: id, place, detail: `${t === 0 ? "White" : "Black"} · ${9 - left(t)}/9 pocketed${s.queen.owner === t ? " + queen" : ""}` };
      }),
      stats: [
        { label: "Winner", value: team === "draw" ? "Draw" : `${team === 0 ? "White" : "Black"} · ${names(team as number)}` },
        { label: "Shots", value: String(s.shotNo) },
        { label: "Queen", value: s.queen.owner === null ? "Not covered" : `${s.queen.owner === 0 ? "White" : "Black"}` },
        { label: "Most pocketed", value: pot ? `${pot[1]} · ${this.player(Number(pot[0]))?.name ?? "—"}` : "None" },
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
