import { Four, type FourMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmt, participants } from "./util";

/** Four in a Row: two seats; the server validates every drop. */
export class FourGame implements GameController {
  private match!: FourMatch;
  constructor(private ctx: GameContext) {}

  start() {
    const two = participants(this.ctx.data, 2);
    const seats: [string, string] = [two[0].id, two[1].id];
    if (this.ctx.data.matchNo % 2 === 0) seats.reverse(); // alternate who starts
    this.match = { kind: "four", seats, state: Four.newGame(), startedAt: this.ctx.now() };
    this.ctx.data.match = this.match;
    this.maybeBot();
  }

  action(playerId: string, msg: { type: string; col?: unknown; turnNo?: unknown }) {
    if (msg.type !== "four.drop") return;
    const seat = this.match.seats.indexOf(playerId);
    if (seat < 0) return this.ctx.event({ type: "rejected", reason: "You're watching this match" }, playerId);
    const res = Four.applyMove(this.match.state, (seat + 1) as 1 | 2, msg.col as number, msg.turnNo as number);
    if (!res.ok) {
      if (res.error === "not_your_turn") this.ctx.event({ type: "rejected", reason: "Wait for your turn" }, playerId);
      if (res.error === "column_full") this.ctx.event({ type: "rejected", reason: "That column is full" }, playerId);
      return; // stale_turn: a double tap, ignored
    }
    this.apply(res.state);
  }

  private apply(next: Four.FourState) {
    this.match.state = next;
    this.ctx.dirty();
    if (next.winner) {
      this.ctx.later(this.ctx.fast ? 100 : 1100, () => this.end());
      return;
    }
    this.maybeBot();
  }

  private maybeBot() {
    const s = this.match.state;
    const id = this.match.seats[s.turn - 1];
    const p = this.ctx.data.players.find((x) => x.id === id);
    if (!p || !(p.isBot || p.left)) return;
    const turnNo = s.turnNo;
    this.ctx.later(this.ctx.fast ? 40 : 650 + Math.random() * 600, () => {
      const cur = this.match.state;
      if (cur.turnNo !== turnNo || cur.winner) return;
      const res = Four.applyMove(cur, cur.turn, Four.botMove(cur, cur.turn), turnNo);
      if (res.ok) this.apply(res.state);
    });
  }

  private end() {
    const m = this.match;
    const [a, b] = m.seats;
    const draw = m.state.winner === "draw";
    const winner = m.state.winner === 1 ? a : b;
    const loser = winner === a ? b : a;
    const line = m.state.line;
    const dir = !line ? "Board full" : line.every((c) => c[0] === line[0][0]) ? "Row" : line.every((c) => c[1] === line[0][1]) ? "Column" : "Diagonal";
    this.ctx.finish({
      game: "four",
      draw,
      placings: draw ? [{ playerId: a, place: 1, detail: "Draw" }, { playerId: b, place: 1, detail: "Draw" }] : [{ playerId: winner, place: 1, detail: "Connected four" }, { playerId: loser, place: 2 }],
      stats: [
        { label: "Moves", value: String(m.state.turnNo) },
        { label: "Match time", value: fmt(this.ctx.now() - m.startedAt) },
        { label: "Winning line", value: dir },
      ],
      durationMs: this.ctx.now() - m.startedAt,
    });
  }

  dispose() {}
}
