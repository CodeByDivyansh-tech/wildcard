import { createHash, createHmac, randomBytes } from "node:crypto";
import { Ludo, type LudoMatch } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, participants } from "./util";

/** Seconds a person has to roll or to pick a token before the server plays for them. */
export const LUDO_TURN_SECONDS = 20;
/** Quick mode: two tokens, one already out, and shorter turns. About five minutes for four people. */
export const LUDO_QUICK_SECONDS = 12;

/**
 * Provably fair dice. Before the match the server picks a secret seed and
 * shows everyone its SHA-256. Roll n is HMAC-SHA256(seed, n) turned into 1..6
 * without bias. When the match ends the seed is revealed, so anyone can
 * recompute every roll and check that nothing was changed mid-game.
 */
export function rollFromSeed(seedHex: string, rollNo: number): number {
  for (let attempt = 0; ; attempt++) {
    const mac = createHmac("sha256", Buffer.from(seedHex, "hex")).update(`${rollNo}:${attempt}`).digest();
    for (const b of mac) if (b < 252) return (b % 6) + 1; // 252 = 6 * 42: no bias
  }
}

export class LudoGame implements GameController {
  private m!: LudoMatch;
  private seed = randomBytes(32).toString("hex");
  private cancelTimer: (() => void) | null = null;
  private cancelBot: (() => void) | null = null;
  private captures: Record<number, number> = {};
  private sixes = 0;

  constructor(private ctx: GameContext) {}

  start() {
    const people = participants(this.ctx.data, 4);
    const seats = Ludo.seatsFor(people.length);
    const seatPlayers: Array<string | null> = [null, null, null, null];
    seats.forEach((seat, i) => (seatPlayers[seat] = people[i].id));
    this.m = {
      kind: "ludo",
      seatPlayers,
      state: Ludo.newLudo(seats, this.ctx.data.settings.ludoTokens, this.ctx.data.settings.ludoTokens === 2),
      turnDeadline: 0,
      diceCommit: createHash("sha256").update(this.seed).digest("hex"),
      diceSeed: null,
      startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.nextStep(600);
  }

  private playerAt(seat: number): SPlayer | undefined {
    const id = this.m.seatPlayers[seat];
    return this.ctx.data.players.find((p) => p.id === id);
  }

  /** Is this seat played by the server right now (a computer, or someone who left)? */
  private automatic(seat: number): boolean {
    const p = this.playerAt(seat);
    return !p || p.isBot || p.left;
  }

  action(playerId: string, msg: { type: string; token?: unknown; turnNo?: unknown }) {
    const seat = this.m.seatPlayers.indexOf(playerId);
    const reject = (reason: string) => this.ctx.event({ type: "rejected", reason }, playerId);
    if (seat < 0) return reject("You're watching this match");
    if (this.automatic(seat)) return;
    if (msg.type === "ludo.roll") {
      const res = Ludo.applyRoll(this.m.state, seat, this.roll(), msg.turnNo as number);
      if (!res.ok) return this.explain(res.error, reject);
      this.afterRoll(res.state);
    } else if (msg.type === "ludo.move") {
      const res = Ludo.applyMove(this.m.state, seat, msg.token as number, msg.turnNo as number);
      if (!res.ok) return this.explain(res.error, reject);
      this.afterMove(res.state);
    }
  }

  private explain(error: Ludo.LudoError, reject: (r: string) => void) {
    const text: Partial<Record<Ludo.LudoError, string>> = {
      not_your_turn: "Wait for your turn",
      must_roll_first: "Roll the dice first",
      already_rolled: "Pick a token to move",
      illegal_move: "That token can't move with this roll",
    };
    if (text[error]) reject(text[error]!);
    // stale_turn (a double tap) and game_over are ignored quietly
  }

  /** The next die. Only the server can call this; the client never sends a number. */
  private roll(): number {
    return rollFromSeed(this.seed, this.m.state.rollNo);
  }

  private afterRoll(next: Ludo.LudoState) {
    if (next.dice === 6) this.sixes += 1;
    this.m.state = next;
    // A pass (no legal move) or a forfeit (three sixes) leaves the dice showing a moment.
    this.nextStep(next.lastEvent === "roll" ? 0 : 900);
  }

  private afterMove(next: Ludo.LudoState) {
    const mv = next.lastMove;
    if (mv && mv.captured.length) this.captures[mv.seat] = (this.captures[mv.seat] ?? 0) + mv.captured.length;
    this.m.state = next;
    if (next.winner !== null) {
      this.clearTimers();
      this.m.turnDeadline = 0;
      this.ctx.dirty();
      this.ctx.later(this.ctx.fast ? 150 : 1800, () => this.end());
      return;
    }
    // Leave time for the token to walk on everyone's screen (about 120 ms a square).
    const steps = mv ? (mv.from === Ludo.YARD ? 1 : mv.to - mv.from) : 1;
    this.nextStep(Math.min(1400, 200 + steps * 120));
  }

  /** Arm the turn timer, and let the computer act if this seat is automatic. */
  private nextStep(delay: number) {
    this.clearTimers();
    const s = this.m.state;
    if (s.winner !== null) return;
    const ms = this.ctx.fast ? 12000 : (this.m.state.tokensPerPlayer === 2 ? LUDO_QUICK_SECONDS : LUDO_TURN_SECONDS) * 1000;
    this.m.turnDeadline = this.ctx.now() + delay + ms;
    this.ctx.dirty();
    const turnNo = s.turnNo;

    if (this.automatic(s.turn)) {
      const level = this.playerAt(s.turn)?.botLevel ?? "medium";
      // A visible "thinking" pause, so computer turns never look instant.
      const think = this.ctx.fast ? 30 : s.awaitingMove ? 700 + Math.random() * 700 : 850 + Math.random() * 650;
      this.cancelBot = this.ctx.later(delay + think, () => {
        if (this.m.state.turnNo !== turnNo) return;
        this.autoAct(level);
      });
      return;
    }
    this.cancelTimer = this.ctx.later(delay + ms, () => {
      if (this.m.state.turnNo !== turnNo || this.m.state.winner !== null) return;
      const p = this.playerAt(this.m.state.turn);
      if (p) this.ctx.event({ type: "ludo.auto", name: p.name });
      this.autoAct("medium");
    });
  }

  private autoAct(level: Ludo.Difficulty) {
    const s = this.m.state;
    if (!s.awaitingMove) {
      const res = Ludo.applyRoll(s, s.turn, this.roll(), s.turnNo);
      if (res.ok) this.afterRoll(res.state);
    } else {
      const token = Ludo.botChoose(s, level);
      const res = Ludo.applyMove(s, s.turn, token, s.turnNo);
      if (res.ok) this.afterMove(res.state);
    }
  }

  presence(playerId: string) {
    // Someone left for good or went offline on their turn: nothing to undo; if they
    // left, the next step treats their seat as automatic.
    const seat = this.m.seatPlayers.indexOf(playerId);
    if (seat >= 0 && seat === this.m.state.turn && this.automatic(seat)) this.nextStep(300);
  }

  private end() {
    const s = this.m.state;
    this.m.diceSeed = this.seed;
    const ranking = Ludo.rankSeats(s);
    const name = (seat: number) => this.playerAt(seat)?.name ?? "—";
    const topCapture = Object.entries(this.captures).sort((a, b) => b[1] - a[1])[0];
    this.ctx.finish({
      game: "ludo",
      placings: ranking.map((seat, i) => {
        const home = s.tokens[seat].filter((p) => p === Ludo.HOME).length;
        return { playerId: this.m.seatPlayers[seat]!, place: i + 1, detail: `${home}/${s.tokensPerPlayer} home` };
      }),
      stats: [
        { label: "Dice rolls", value: String(s.rollNo) },
        { label: "Sixes", value: String(this.sixes) },
        { label: "Most captures", value: topCapture ? `${topCapture[1]} · ${name(Number(topCapture[0]))}` : "None" },
        { label: "Match time", value: fmt(this.ctx.now() - this.m.startedAt) },
      ],
      durationMs: this.ctx.now() - this.m.startedAt,
      fairness: { commit: this.m.diceCommit, seed: this.seed, rolls: s.rollNo },
    });
  }

  private clearTimers() {
    this.cancelTimer?.();
    this.cancelBot?.();
    this.cancelTimer = this.cancelBot = null;
  }

  dispose() {
    this.clearTimers();
  }
}
