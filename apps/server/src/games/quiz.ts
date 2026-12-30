import { Quiz, type QuizMatch } from "@toli/shared";
import type { GameContext, GameController } from "../types";
import { fmt, inGame, nextRound } from "./util";

const BOT_RIGHT = { easy: 0.45, medium: 0.65, hard: 0.85 } as const;

/**
 * Quiz Battle for 2–12. The right answer stays on the server until the
 * question closes; phones only learn who has answered, not what. Points:
 * 500 for a right answer plus up to 500 for speed, timed by the server.
 */
export class QuizGame implements GameController {
  private m!: QuizMatch;
  private questions: Quiz.Question[] = [];
  /** Options in the order shown, and the index of the right one. Server only. */
  private correct = 0;
  private picks: Record<string, { choice: number | null; points: number; ms: number }> = {};
  private rightCount: Record<string, number> = {};
  private fastest: { id: string; ms: number } | null = null;
  private cancel: Array<() => void> = [];

  constructor(private ctx: GameContext) {}

  start() {
    const ids = inGame(this.ctx.data).map((p) => p.id);
    const { quizCategories, quizRounds } = this.ctx.data.settings;
    this.questions = Quiz.pickQuestions(quizCategories.length ? quizCategories : (Object.keys(Quiz.QUIZ_CATEGORIES) as Quiz.QuizCategory[]), quizRounds, Math.random, this.ctx.data.seen, nextRound(this.ctx.data, "quiz"));
    for (const q of this.questions) this.ctx.data.seen.add(q.id);
    this.m = {
      kind: "quiz",
      index: -1,
      total: this.questions.length,
      stage: "reveal",
      question: { id: "", cat: "gk", q: "", options: [] },
      deadline: 0,
      askedAt: 0,
      answered: [],
      double: false,
      correct: null,
      picks: null,
      scores: Object.fromEntries(ids.map((id) => [id, 0])),
      streaks: Object.fromEntries(ids.map((id) => [id, 0])),
      startedAt: this.ctx.now(),
    };
    for (const id of ids) this.rightCount[id] = 0;
    this.ctx.data.match = this.m;
    this.cancel.push(this.ctx.later(this.ctx.fast ? 50 : 900, () => this.ask(0)));
  }

  private limit() {
    return this.ctx.fast ? 1500 : Quiz.QUESTION_MS;
  }

  private ask(i: number) {
    const q = this.questions[i];
    const order = Quiz.shuffle([0, 1, 2, 3], Math.random);
    this.correct = order.indexOf(0); // a[0] is always the right answer in the bank
    this.picks = {};
    const now = this.ctx.now();
    Object.assign(this.m, {
      index: i,
      stage: "ask",
      question: { id: q.id, cat: q.cat, q: q.q, options: order.map((k) => q.a[k]), ...(q.hard ? { hard: true } : {}) },
      askedAt: now,
      deadline: now + this.limit(),
      answered: [],
      double: i === this.questions.length - 1 && i > 0,
      correct: null,
      picks: null,
    });
    this.ctx.dirty();
    // Computer players answer after a human-looking pause.
    for (const p of this.ctx.data.players.filter((x) => x.isBot && x.id in this.m.scores)) {
      const right = Math.random() < BOT_RIGHT[p.botLevel ?? "medium"] - (q.hard ? 0.15 : 0);
      const wait = this.ctx.fast ? 50 + Math.random() * 200 : 2500 + Math.random() * (this.limit() * 0.55);
      const choice = right ? this.correct : [0, 1, 2, 3].filter((k) => k !== this.correct)[Math.floor(Math.random() * 3)];
      this.cancel.push(this.ctx.later(wait, () => this.answer(p.id, i, choice)));
    }
    this.cancel.push(this.ctx.later(this.limit() + 150, () => this.reveal(i)));
  }

  action(playerId: string, msg: { type: string; index?: unknown; choice?: unknown }) {
    if (msg.type === "quiz.answer") this.answer(playerId, msg.index as number, msg.choice as number);
  }

  private answer(id: string, index: number, choice: number) {
    if (this.m.stage !== "ask" || index !== this.m.index || !(id in this.m.scores) || id in this.picks) return;
    const ms = Math.min(this.limit(), this.ctx.now() - this.m.askedAt);
    const right = choice === this.correct;
    const points = Quiz.answerPoints(right, ms, this.limit()) * (this.m.double ? 2 : 1);
    this.picks[id] = { choice, points, ms };
    this.m.answered.push(id);
    this.ctx.dirty();
    const everyone = Object.keys(this.m.scores).filter((pid) => {
      const p = this.ctx.data.players.find((x) => x.id === pid);
      return p && !p.left && (p.isBot || p.connection === "online");
    });
    if (everyone.every((pid) => pid in this.picks)) this.reveal(index);
  }

  private reveal(index: number) {
    if (this.m.stage !== "ask" || index !== this.m.index) return;
    for (const c of this.cancel) c();
    this.cancel = [];
    const picks: QuizMatch["picks"] = {};
    for (const id of Object.keys(this.m.scores)) {
      const p = this.picks[id] ?? { choice: null, points: 0, ms: 0 };
      picks[id] = p;
      this.m.scores[id] += p.points;
      this.m.streaks![id] = p.points > 0 ? (this.m.streaks![id] ?? 0) + 1 : 0;
      if (p.points > 0) {
        this.rightCount[id] = (this.rightCount[id] ?? 0) + 1;
        if (!this.fastest || p.ms < this.fastest.ms) this.fastest = { id, ms: p.ms };
      }
    }
    Object.assign(this.m, { stage: "reveal", correct: this.correct, picks, deadline: this.ctx.now() + (this.ctx.fast ? 300 : Quiz.REVEAL_MS) });
    this.ctx.dirty();
    this.cancel.push(
      this.ctx.later(this.ctx.fast ? 300 : Quiz.REVEAL_MS, () => {
        if (index + 1 < this.questions.length) this.ask(index + 1);
        else this.end();
      }),
    );
  }

  private end() {
    const s = this.m.scores;
    const ids = Object.keys(s).sort((a, b) => s[b] - s[a]);
    let place = 0;
    const name = (id: string) => this.ctx.data.players.find((p) => p.id === id)?.name ?? "—";
    this.ctx.finish({
      game: "quiz",
      placings: ids.map((id, i) => {
        if (i === 0 || s[id] !== s[ids[i - 1]]) place = i + 1; // equal scores share a place
        return { playerId: id, place, detail: `${s[id].toLocaleString("en-IN")} pts · ${this.rightCount[id] ?? 0}/${this.m.total} right` };
      }),
      stats: [
        { label: "Questions", value: String(this.m.total) },
        { label: "Fastest right answer", value: this.fastest ? `${(this.fastest.ms / 1000).toFixed(1)}s · ${name(this.fastest.id)}` : "—" },
        { label: "Match time", value: fmt(this.ctx.now() - this.m.startedAt) },
      ],
      durationMs: this.ctx.now() - this.m.startedAt,
    });
  }

  presence() {
    // Someone dropping out shouldn't make everyone wait for the timer.
    if (this.m.stage !== "ask") return;
    const waiting = Object.keys(this.m.scores).filter((pid) => {
      const p = this.ctx.data.players.find((x) => x.id === pid);
      return p && !p.left && (p.isBot || p.connection === "online") && !(pid in this.picks);
    });
    if (!waiting.length) this.reveal(this.m.index);
  }

  dispose() {
    for (const c of this.cancel) c();
  }
}
