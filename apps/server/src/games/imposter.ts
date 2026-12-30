import { randomInt } from "node:crypto";
import { Imposter, type ImposterMatch, type RoomState } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, inGame, nextRound } from "./util";

const REVEAL_MS = 7000;
const RESULT_MS = 6000;

/**
 * Imposter for 3–12. Everyone except the imposter(s) gets the secret word;
 * imposters only get the category. Each round: everyone gives a one-word clue,
 * the group talks, then votes someone out.
 *
 * Secrecy: roles and the word live only in this controller. The public match
 * state never holds them until the game is over; each player's own role comes
 * through `secretFor`, which the room puts only in that player's state message.
 */
export class ImposterGame implements GameController {
  private m!: ImposterMatch;
  private word!: Imposter.WordEntry;
  private imposters = new Set<string>();
  private pendingClues: Record<string, string> = {};
  private votes: Record<string, string> = {};
  private usedClues = new Set<string>();
  private caught: Record<string, number> = {}; // civilian → votes cast against an imposter
  private cancel: Array<() => void> = [];

  constructor(private ctx: GameContext) {}

  start() {
    const people = inGame(this.ctx.data);
    const ids = people.map((p) => p.id);
    // Shuffle clue order so the host isn't always first.
    for (let i = ids.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const round = nextRound(this.ctx.data, "imposter");
    const category = Imposter.nextCategory(this.ctx.data.seen, round, () => randomInt(2 ** 32) / 2 ** 32);
    // After every category has had its turn, all of them are new again.
    if (this.ctx.data.seen.has(`cat:${category}`)) for (const c of Object.keys(Imposter.IMPOSTER_WORDS)) this.ctx.data.seen.delete(`cat:${c}`);
    this.ctx.data.seen.add(`cat:${category}`);
    const words = Imposter.IMPOSTER_WORDS[category];
    // Words this room has had come back only when the category has run out of new ones.
    const seen = this.ctx.data.seen;
    const fresh = words.filter((w) => !seen.has(`word:${w.word}`));
    this.word = (fresh.length ? fresh : words)[randomInt((fresh.length ? fresh : words).length)];
    seen.add(`word:${this.word.word}`);
    const count = this.ctx.data.settings.imposters === 2 && ids.length >= 6 ? 2 : 1;
    const pool = [...ids];
    while (this.imposters.size < count) this.imposters.add(pool.splice(randomInt(pool.length), 1)[0]);
    this.m = {
      kind: "imposter",
      phase: "reveal",
      round: 1,
      deadline: this.ctx.now() + this.ms(REVEAL_MS),
      category,
      players: ids,
      alive: [...ids],
      imposterCount: count,
      clues: [],
      done: [],
      tally: null,
      lastOut: null,
      eliminated: [],
      winner: null,
      reveal: null,
      startedAt: this.ctx.now(),
    };
    this.ctx.data.match = this.m;
    this.ctx.dirty();
    this.after(REVEAL_MS, () => this.cluePhase());
  }

  private ms(normal: number) {
    return this.ctx.fast ? Math.min(normal, 600) : normal;
  }

  private after(ms: number, fn: () => void) {
    this.cancel.push(this.ctx.later(this.ms(ms), fn));
  }

  private clear() {
    for (const c of this.cancel) c();
    this.cancel = [];
  }

  private player(id: string): SPlayer | undefined {
    return this.ctx.data.players.find((p) => p.id === id);
  }

  private automatic(id: string) {
    const p = this.player(id);
    return !p || p.isBot || p.left;
  }

  /** Who still needs to act this phase: alive, and either a computer or someone online. */
  private expected() {
    return this.m.alive.filter((id) => {
      const p = this.player(id);
      return this.automatic(id) || p?.connection === "online";
    });
  }

  secretFor(playerId: string): RoomState["secret"] {
    if (!this.m || !this.m.players.includes(playerId)) return null;
    const imp = this.imposters.has(playerId);
    return { game: "imposter", role: imp ? "imposter" : "civilian", word: imp ? null : this.word.word, category: this.m.category };
  }

  /* ---------------- clues ---------------- */

  private cluePhase() {
    this.clear();
    this.pendingClues = {};
    Object.assign(this.m, { phase: "clues", done: [], tally: null, deadline: this.ctx.now() + this.ms(Imposter.CLUE_MS) });
    this.ctx.dirty();
    for (const id of this.m.alive.filter((x) => this.automatic(x))) this.after(1500 + Math.random() * 6000, () => this.clue(id, this.botClue(id)));
    this.after(Imposter.CLUE_MS, () => this.closeClues());
  }

  private botClue(id: string): string {
    const pick = (list: string[]) => {
      const fresh = list.filter((c) => !this.usedClues.has(c.toLowerCase()));
      return (fresh.length ? fresh : list)[randomInt((fresh.length ? fresh : list).length)];
    };
    return this.imposters.has(id) ? pick(Imposter.BLUFFS[this.m.category]) : pick(this.word.clues);
  }

  private clue(id: string, raw: unknown) {
    if (this.m.phase !== "clues" || !this.m.alive.includes(id) || id in this.pendingClues) return;
    const text = Imposter.cleanClue(raw);
    if (!text) return this.ctx.event({ type: "rejected", reason: "Type a short clue (letters and numbers)" }, id);
    if (!this.imposters.has(id) && text.toLowerCase().includes(this.word.word.toLowerCase()))
      return this.ctx.event({ type: "rejected", reason: "Don't say the word itself!" }, id);
    this.pendingClues[id] = text;
    this.usedClues.add(text.toLowerCase());
    this.m.done.push(id);
    this.ctx.dirty();
    if (this.expected().every((x) => x in this.pendingClues)) this.closeClues();
  }

  private closeClues() {
    if (this.m.phase !== "clues") return;
    this.clear();
    const round: Record<string, string> = {};
    for (const id of this.m.alive) round[id] = this.pendingClues[id] ?? "…";
    this.m.clues.push(round);
    Object.assign(this.m, { phase: "discuss", done: [], deadline: this.ctx.now() + this.ms(Imposter.DISCUSS_MS) });
    this.ctx.dirty();
    this.after(Imposter.DISCUSS_MS, () => this.votePhase());
  }

  /* ---------------- votes ---------------- */

  private votePhase() {
    if (this.m.phase !== "discuss") return;
    this.clear();
    this.votes = {};
    Object.assign(this.m, { phase: "vote", done: [], deadline: this.ctx.now() + this.ms(Imposter.VOTE_MS) });
    this.ctx.dirty();
    for (const id of this.m.alive.filter((x) => this.automatic(x))) this.after(1200 + Math.random() * 5000, () => this.vote(id, this.botVote(id)));
    this.after(Imposter.VOTE_MS, () => this.closeVotes());
  }

  /** Computers vote for whoever's clue fits the word least (they can't read minds either). */
  private botVote(id: string): string {
    const others = this.m.alive.filter((x) => x !== id);
    const clues = this.m.clues[this.m.clues.length - 1] ?? {};
    const level = this.player(id)?.botLevel ?? "medium";
    if (this.imposters.has(id)) {
      const civilians = others.filter((x) => !this.imposters.has(x));
      return civilians[randomInt(civilians.length)] ?? "skip";
    }
    const known = new Set(this.word.clues.map((c) => c.toLowerCase()));
    const bluffs = new Set(Imposter.BLUFFS[this.m.category].map((c) => c.toLowerCase()));
    const suspicion = (x: string) => {
      const c = (clues[x] ?? "…").toLowerCase();
      return (known.has(c) ? 0 : 1) + (bluffs.has(c) ? 1 : 0) + (c === "…" ? 0.5 : 0) + Math.random() * 0.6;
    };
    const sharp = { easy: 0.35, medium: 0.6, hard: 0.85 }[level];
    if (Math.random() > sharp) return others[randomInt(others.length)];
    return others.sort((a, b) => suspicion(b) - suspicion(a))[0] ?? "skip";
  }

  private vote(id: string, target: string) {
    if (this.m.phase !== "vote" || !this.m.alive.includes(id) || id in this.votes) return;
    if (target !== "skip" && (!this.m.alive.includes(target) || target === id)) return this.ctx.event({ type: "rejected", reason: "Pick another player" }, id);
    this.votes[id] = target;
    this.m.done.push(id);
    this.ctx.dirty();
    if (this.expected().every((x) => x in this.votes)) this.closeVotes();
  }

  private closeVotes() {
    if (this.m.phase !== "vote") return;
    this.clear();
    for (const [voter, target] of Object.entries(this.votes))
      if (this.imposters.has(target) && !this.imposters.has(voter)) this.caught[voter] = (this.caught[voter] ?? 0) + 1;
    const { out, counts } = Imposter.tallyVotes(this.votes);
    const imp = out ? this.imposters.has(out) : null;
    if (out) {
      this.m.alive = this.m.alive.filter((x) => x !== out);
      this.m.eliminated.push({ id: out, round: this.m.round, imposter: !!imp });
    }
    Object.assign(this.m, { phase: "result", tally: counts, lastOut: { id: out, imposter: imp }, done: [], deadline: this.ctx.now() + this.ms(RESULT_MS) });
    this.ctx.dirty();
    this.after(RESULT_MS, () => this.afterResult());
  }

  private afterResult() {
    const alive = this.m.alive;
    const impAlive = alive.filter((x) => this.imposters.has(x)).length;
    const civAlive = alive.length - impAlive;
    if (impAlive === 0) return this.finishGame("civilians");
    if (impAlive >= civAlive || this.m.round >= Imposter.MAX_ROUNDS) return this.finishGame("imposters");
    this.m.round += 1;
    this.cluePhase();
  }

  action(playerId: string, msg: { type: string; text?: unknown; target?: unknown }) {
    if (msg.type === "imposter.clue") this.clue(playerId, msg.text);
    else if (msg.type === "imposter.vote") this.vote(playerId, String(msg.target));
    else if (msg.type === "imposter.next") {
      // The host can end the discussion early once everyone's ready to vote.
      if (this.player(playerId)?.isHost && this.m.phase === "discuss") this.votePhase();
      else if (this.player(playerId)?.isHost && this.m.phase === "reveal") this.cluePhase();
    }
  }

  presence(playerId: string) {
    if (!this.m.alive.includes(playerId)) return;
    // If someone left for good mid-phase, the server acts for them.
    if (this.automatic(playerId)) {
      if (this.m.phase === "clues" && !(playerId in this.pendingClues)) this.clue(playerId, this.botClue(playerId));
      if (this.m.phase === "vote" && !(playerId in this.votes)) this.vote(playerId, this.botVote(playerId));
    } else if (this.m.phase === "clues" && this.expected().every((x) => x in this.pendingClues)) this.closeClues();
    else if (this.m.phase === "vote" && this.expected().every((x) => x in this.votes)) this.closeVotes();
  }

  private finishGame(winner: "civilians" | "imposters") {
    this.clear();
    Object.assign(this.m, { phase: "over", winner, reveal: { imposters: [...this.imposters], word: this.word.word }, deadline: 0 });
    this.ctx.dirty();
    this.after(this.ctx.fast ? 100 : 4500, () => this.end());
  }

  private end() {
    const winner = this.m.winner!;
    const won = (id: string) => (this.imposters.has(id) ? winner === "imposters" : winner === "civilians");
    const name = (id: string) => this.player(id)?.name ?? "—";
    const achievements: Record<string, string[]> = {};
    for (const id of this.m.players) {
      if (this.imposters.has(id) && winner === "imposters") achievements[id] = ["imposter"];
      if (!this.imposters.has(id) && winner === "civilians" && this.caught[id]) achievements[id] = ["detective"];
    }
    this.ctx.finish(
      {
        game: "imposter",
        placings: this.m.players.map((id) => {
          const out = this.m.eliminated.find((e) => e.id === id);
          return {
            playerId: id,
            place: won(id) ? 1 : 2,
            detail: `${this.imposters.has(id) ? "Imposter" : "Civilian"}${out ? ` · voted out in round ${out.round}` : ""}`,
          };
        }),
        stats: [
          { label: "Winners", value: winner === "civilians" ? "Civilians" : this.m.imposterCount > 1 ? "Imposters" : "Imposter" },
          { label: "Secret word", value: `${this.word.word} (${this.m.category})` },
          { label: this.m.imposterCount > 1 ? "Imposters" : "Imposter", value: [...this.imposters].map(name).join(" & ") },
          { label: "Rounds", value: String(this.m.round) },
          { label: "Match time", value: fmt(this.ctx.now() - this.m.startedAt) },
        ],
        durationMs: this.ctx.now() - this.m.startedAt,
      },
      achievements,
    );
  }

  dispose() {
    this.clear();
  }
}
