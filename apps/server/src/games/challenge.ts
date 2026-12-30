import { randomInt } from "node:crypto";
import { Challenge, FreeCell, Golf, Memory, Runner, Tiles, type ChallengeMatch, type RoomState } from "@toli/shared";
import type { GameContext, GameController, SPlayer } from "../types";
import { fmt, inGame, nextRound } from "./util";

type Game = Challenge.ChallengeGame;
type Level = "easy" | "medium" | "hard";

/**
 * An individual challenge round. Everyone gets the same challenge at the
 * same moment and plays it on their own device. Results only count once the
 * server has replayed them with the shared rules. Memory Match keeps its
 * cards on the server and reveals them one flip at a time. Computer players
 * play the same challenge on the server, through the same rules.
 */
export class ChallengeGameController implements GameController {
  private m!: ChallengeMatch;
  private spec!: Challenge.ChallengeSpec;
  private keys: Record<string, number[]> = {};
  private mem: Record<string, Memory.MemState> = {};
  private cancel: Array<() => void> = [];
  private ended = false;
  private endQueued = false;

  constructor(
    private ctx: GameContext,
    private game: Game,
  ) {}

  start() {
    const ids = inGame(this.ctx.data).map((p) => p.id);
    const seed = randomInt(1, 2 ** 31);
    const { seen } = this.ctx.data;
    const had = new Set(Golf.HOLES.map((_, i) => i).filter((i) => seen.has(`hole:${i}`)));
    this.spec = Challenge.makeSpec(this.game, seed, this.ctx.fast, nextRound(this.ctx.data, this.game), had);
    if (this.game === "golf") {
      // Once all eighteen have been played, all of them are new again.
      if (had.size + 3 > Golf.HOLES.length) for (const i of had) seen.delete(`hole:${i}`);
      for (const i of this.spec.holes ?? []) seen.add(`hole:${i}`);
    }
    const now = this.ctx.now();
    this.m = {
      kind: "challenge",
      game: this.game,
      // Memory's layout must stay secret: send everything but the seed.
      spec: this.game === "memory" ? { ...this.spec, seed: 0 } : this.spec,
      startedAt: now,
      deadline: now + this.spec.limitMs,
      players: Object.fromEntries(ids.map((id) => [id, { status: "playing" as const }])),
    };
    if (this.game === "memory") for (const id of ids) this.mem[id] = Memory.createMemory(seed, this.spec.pairs, this.spec.swapEvery);
    this.ctx.data.match = this.m;
    this.ctx.dirty();
    for (const p of this.ctx.data.players.filter((x) => x.isBot && ids.includes(x.id))) this.playBot(p);
    // A short grace after the deadline for results already on their way.
    this.cancel.push(this.ctx.later(this.spec.limitMs + 2500, () => this.end()));
  }

  private player(id: string): SPlayer | undefined {
    return this.ctx.data.players.find((p) => p.id === id);
  }

  /** The computer plays the challenge here, then "finishes" after a believable time. */
  private playBot(p: SPlayer) {
    const level: Level = p.botLevel ?? "medium";
    const spec = this.spec;
    let v: Challenge.Verified;
    let ms: number;
    switch (this.game) {
      case "runner": {
        const r = Runner.botRun(spec.seed, level, spec.maxTicks);
        ms = (r.ticks / Runner.TPS) * 1000;
        v = Challenge.verify(spec, { game: "runner", inputs: r.inputs }, ms);
        break;
      }
      case "freecell": {
        const moves = FreeCell.botPlay(spec.seed, level, Math.random, spec.cells);
        ms = Math.min(spec.limitMs - 1000, moves.length * ({ easy: 3200, medium: 2400, hard: 1700 }[level] + randomInt(0, 600)));
        v = Challenge.verify(spec, { game: "freecell", moves, cells: spec.cells }, ms);
        break;
      }
      case "tiles": {
        const picks = Tiles.botTiles(spec.seed, spec.kinds ?? 15, level, Math.random, spec.level);
        ms = Math.min(spec.limitMs - 1000, picks.length * ({ easy: 2600, medium: 1900, hard: 1400 }[level] + randomInt(0, 400)));
        v = Challenge.verify(spec, { game: "tiles", picks, level: spec.level }, ms);
        break;
      }
      case "golf": {
        const round = Golf.botGolf(spec.holes ?? [], level);
        const shots = round.shots.reduce((a, b) => a + b.length, 0);
        ms = Math.min(spec.limitMs - 1000, shots * ({ easy: 9000, medium: 7000, hard: 5500 }[level] + randomInt(0, 2000)));
        v = Challenge.verify(spec, { game: "golf", shots: round.shots }, ms);
        break;
      }
      case "memory": {
        const flips = Memory.botMemory(spec.seed, spec.pairs ?? 10, level, Math.random, spec.swapEvery);
        ms = Math.min(spec.limitMs - 1000, flips * ({ easy: 1500, medium: 1100, hard: 850 }[level] + randomInt(0, 300)));
        v = { ok: true, key: [1, spec.pairs ?? 10, -Math.round(ms), -flips], display: `All pairs in ${fmt(ms)} · ${flips} flips`, finished: true };
        break;
      }
    }
    if (this.ctx.fast) ms = 300 + randomInt(0, 600);
    this.cancel.push(this.ctx.later(Math.max(400, Math.min(ms, spec.limitMs - 500)), () => this.record(p.id, v, ms)));
  }

  private record(id: string, v: Challenge.Verified, ms: number) {
    const entry = this.m.players[id];
    if (!entry || entry.status !== "playing" || this.ended) return;
    this.keys[id] = v.key;
    this.m.players[id] = { status: "done", display: v.display, ms: Math.round(ms) };
    this.rerank();
    this.ctx.dirty();
    this.endIfAllIn();
  }

  /** Everyone has a result or is out: finish now instead of waiting for the clock. */
  private endIfAllIn() {
    if (this.ended || this.endQueued) return;
    if (Object.values(this.m.players).every((x) => x.status !== "playing")) {
      this.endQueued = true;
      this.cancel.push(this.ctx.later(this.ctx.fast ? 200 : 1800, () => this.end()));
    }
  }

  /** Places among everyone whose result is in, so players can see the standings as they form. */
  private rerank() {
    const inIds = Object.keys(this.m.players).filter((id) => this.m.players[id].status !== "playing");
    const ranked = inIds.sort((a, b) => Challenge.compareKeys(this.keys[b], this.keys[a]));
    let place = 1;
    ranked.forEach((id, i) => {
      if (i > 0 && Challenge.compareKeys(this.keys[id], this.keys[ranked[i - 1]]) !== 0) place = i + 1;
      this.m.players[id] = { ...this.m.players[id], place };
    });
  }

  action(playerId: string, msg: { type: string; sub?: unknown; i?: unknown }) {
    const entry = this.m.players[playerId];
    const reject = (reason: string) => this.ctx.event({ type: "rejected", reason }, playerId);
    if (!entry) return reject("You joined after this challenge started: you're watching");
    if (entry.status !== "playing") return;
    const elapsed = this.ctx.now() - this.m.startedAt;
    if (msg.type === "challenge.submit") {
      if (this.game === "memory") return;
      if (elapsed > this.spec.limitMs + 2500) return reject("Time was up before your result arrived");
      const v = Challenge.verify(this.spec, msg.sub as Challenge.Submission, elapsed);
      if (!v.ok) {
        // An invalid result doesn't count; the player is out of this round.
        this.m.players[playerId] = { status: "out", display: "Result didn't check out", detail: v.error };
        this.keys[playerId] = [-1];
        this.rerank();
        this.ctx.dirty();
        this.endIfAllIn();
        return reject(`Your result couldn't be verified (${v.error}), so it doesn't count`);
      }
      this.record(playerId, v, elapsed);
    } else if (msg.type === "challenge.flip" && this.game === "memory") {
      if (elapsed > this.spec.limitMs) return;
      const r = Memory.flip(this.mem[playerId], msg.i as number);
      if (!r.ok) return;
      this.mem[playerId] = r.state;
      this.ctx.dirty();
      if (Memory.memDone(r.state)) this.record(playerId, Challenge.memoryResult(r.state, elapsed, this.spec.limitMs), elapsed);
    }
  }

  /** Memory Match: each player sees only their own board, and only cards that are face up or matched. */
  secretFor(playerId: string): RoomState["secret"] {
    const s = this.mem[playerId];
    if (!s) return null;
    return {
      game: "memory",
      cards: s.faces.map((f, i) => (s.matched[i] || s.open.includes(i) ? f : null)),
      matched: s.matched,
      open: s.open,
      flips: s.flips,
      pairs: s.pairs,
      swap: s.swap ?? null,
    };
  }

  /** Someone who leaves the room for good is out of this round (a dropped connection keeps playing). */
  presence(playerId: string) {
    const entry = this.m.players[playerId];
    const p = this.ctx.data.players.find((x) => x.id === playerId);
    if (!entry || entry.status !== "playing" || !p?.left || this.ended) return;
    this.m.players[playerId] = { status: "out", display: "Left the room" };
    this.keys[playerId] = [-1];
    this.rerank();
    this.ctx.dirty();
    this.endIfAllIn();
  }

  private end() {
    if (this.ended) return;
    this.ended = true;
    for (const c of this.cancel) c();
    const ids = Object.keys(this.m.players);
    // Time's up: Memory counts how far you got; other games need a verified result.
    for (const id of ids) {
      if (this.m.players[id].status !== "playing") continue;
      if (this.game === "memory" && this.mem[id]) {
        const v = Challenge.memoryResult(this.mem[id], this.spec.limitMs, this.spec.limitMs);
        this.keys[id] = v.key;
        this.m.players[id] = { status: "done", display: v.display, ms: this.spec.limitMs };
      } else {
        this.keys[id] = [-1];
        this.m.players[id] = { status: "out", display: "No result" };
      }
    }
    this.rerank();
    const ranked = [...ids].sort((a, b) => Challenge.compareKeys(this.keys[b], this.keys[a]));
    let place = 0;
    const name = (id: string) => this.player(id)?.name ?? "—";
    this.ctx.finish({
      game: this.game,
      placings: ranked.map((id, i) => {
        if (i === 0 || Challenge.compareKeys(this.keys[id], this.keys[ranked[i - 1]]) !== 0) place = i + 1;
        return { playerId: id, place, detail: this.m.players[id].display };
      }),
      stats: [
        { label: "Challenge", value: Challenge.CHALLENGE_GOAL[this.game].split(".")[0] },
        ...(Challenge.roundNote(this.spec) ? [{ label: "This time", value: Challenge.roundNote(this.spec)! }] : []),
        { label: "Best", value: `${name(ranked[0])} · ${this.m.players[ranked[0]]?.display ?? "—"}` },
        { label: "Results verified", value: `${ids.filter((id) => this.m.players[id].status === "done").length} of ${ids.length}` },
        { label: "Time limit", value: fmt(this.spec.limitMs) },
      ],
      durationMs: this.ctx.now() - this.m.startedAt,
    });
  }

  dispose() {
    for (const c of this.cancel) c();
  }
}
