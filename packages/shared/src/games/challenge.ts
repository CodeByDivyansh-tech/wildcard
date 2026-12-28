import type { GameId } from "../protocol";
import * as Fc from "./freecell";
import * as Golf from "./golf";
import * as Mem from "./memory";
import * as Run from "./runner";
import * as Tiles from "./tiles";

/**
 * Individual challenge rounds: everyone plays the same challenge (same seed,
 * same rules, same time limit) on their own device. When you finish, your
 * device sends what you did (inputs, moves, taps, shots). The server replays
 * it with the same rules and only the replayed result counts. Memory Match is
 * stricter still: the cards stay on the server and are revealed one flip at
 * a time.
 *
 * Results are ranked with a "key": a list of numbers where bigger is better,
 * compared left to right. Equal keys share a place.
 */
export type ChallengeGame = "runner" | "freecell" | "memory" | "tiles" | "golf";
export const isChallengeGame = (g: GameId): g is ChallengeGame => ["runner", "freecell", "memory", "tiles", "golf"].includes(g);

export interface ChallengeSpec {
  game: ChallengeGame;
  /** Not sent for Memory Match (the layout stays secret). */
  seed: number;
  limitMs: number;
  maxTicks?: number;
  kinds?: number;
  pairs?: number;
  holes?: number[];
}

export const LIMITS: Record<ChallengeGame, number> = {
  runner: 120_000,
  freecell: 420_000,
  memory: 120_000,
  tiles: 180_000,
  golf: 300_000,
};

export function makeSpec(game: ChallengeGame, seed: number, fast = false): ChallengeSpec {
  const limitMs = fast ? Math.min(LIMITS[game], 20_000) : LIMITS[game];
  switch (game) {
    case "runner":
      return { game, seed, limitMs, maxTicks: Math.floor(((limitMs - 5000) / 1000) * Run.TPS) };
    case "freecell":
      return { game, seed, limitMs };
    case "memory":
      return { game, seed, limitMs, pairs: 10 };
    case "tiles":
      return { game, seed, limitMs, kinds: 15 };
    case "golf":
      return { game, seed, limitMs, holes: Golf.courseFor(seed, 3) };
  }
}

export type Submission =
  | { game: "runner"; inputs: Run.RunInput[]; rules?: number }
  | { game: "freecell"; moves: Fc.FcMove[] }
  | { game: "tiles"; picks: number[] }
  | { game: "golf"; shots: Golf.Shot[][] };

export interface Verified {
  ok: boolean;
  error?: string;
  /** Bigger is better, compared left to right. */
  key: number[];
  /** What everyone sees, e.g. "1,240 pts" or "Solved in 4:12". */
  display: string;
  finished: boolean;
}

const secs = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Replay a submission. `timeMs` is measured by the server, from the round's start to when the result arrived. */
export function verify(spec: ChallengeSpec, sub: Submission, timeMs: number): Verified {
  const t = Math.max(0, Math.min(spec.limitMs, Math.round(timeMs)));
  const bad = (error: string): Verified => ({ ok: false, error, key: [-1], display: "Not counted", finished: false });
  if (sub.game !== spec.game) return bad("wrong game");
  switch (sub.game) {
    case "runner": {
      // The site and the server are updated a few minutes apart: don't mark a run by the wrong rules.
      if (sub.rules !== undefined && sub.rules !== Run.RULES) return bad("Terrace Dash was just updated. Refresh the page and play again");
      const r = Run.simulateRun(spec.seed, sub.inputs, spec.maxTicks);
      if (!r.ok) return bad("those inputs aren't a valid run");
      return { ok: true, key: [r.score], display: `${r.score.toLocaleString("en-IN")} pts`, finished: true };
    }
    case "freecell": {
      const r = Fc.replay(spec.seed, sub.moves);
      if (!r.ok) return bad(`move ${(r.at ?? 0) + 1}: ${r.error}`);
      const home = Fc.homeCount(r.state);
      const done = home === 52;
      return { ok: true, key: [done ? 1 : 0, home, -t, -r.state.moves], display: done ? `Solved in ${secs(t)}` : `${home}/52 cards home`, finished: done };
    }
    case "tiles": {
      const r = Tiles.replayTiles(spec.seed, spec.kinds ?? 15, sub.picks);
      if (!r.ok) return bad(r.error ?? "invalid tap");
      const done = Tiles.tilesDone(r.state);
      return {
        ok: true,
        key: [done ? 1 : 0, r.state.cleared, -t],
        display: done ? `Cleared in ${secs(t)}` : `${r.state.cleared}/${r.state.tiles.length} cleared`,
        finished: done,
      };
    }
    case "golf": {
      const holes = spec.holes ?? [];
      if (sub.shots.length > holes.length) return bad("too many holes");
      const padded = holes.map((_, i) => sub.shots[i] ?? []);
      const r = Golf.scoreRound({ holes, shots: padded });
      if (!r.ok) return bad(r.error ?? "invalid shot");
      const played = sub.shots.length;
      return { ok: true, key: [-r.total, -t], display: `${r.total} strokes${played < holes.length ? ` (${holes.length - played} unplayed)` : ""}`, finished: played === holes.length };
    }
  }
}

/** Memory Match is checked as it's played; this turns where someone got to into a result. */
export function memoryResult(s: Mem.MemState, timeMs: number, limitMs: number): Verified {
  const t = Math.max(0, Math.min(limitMs, Math.round(timeMs)));
  const done = Mem.memDone(s);
  return { ok: true, key: [done ? 1 : 0, s.pairs, -t, -s.flips], display: done ? `All pairs in ${secs(t)} · ${s.flips} flips` : `${s.pairs}/${s.faces.length / 2} pairs`, finished: done };
}

export function compareKeys(a: number[], b: number[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -Infinity) - (b[i] ?? -Infinity);
    if (d !== 0) return d;
  }
  return 0;
}

/** What a challenge asks of you, in a sentence. */
export const CHALLENGE_GOAL: Record<ChallengeGame, string> = {
  runner: "Run as far as you can. Clean moves build your multiplier. Highest score wins.",
  freecell: "Solve the same deal as everyone else. Solved first wins; otherwise most cards home.",
  memory: "Find every pair. Fastest to finish wins; fewer flips breaks ties.",
  tiles: "Clear the board three at a time without filling your tray. Fastest clear wins.",
  golf: "Three holes from eighteen, fewest strokes wins. 8 strokes is the most a hole can cost.",
};

/**
 * How far a challenge result can be trusted. Memory Match keeps the cards on the
 * server, so a result can only come from real flips. The others send the
 * layout's seed to the phone: the server replays every move, so impossible
 * results are refused, but a script that reads the seed could play perfectly.
 * Those rounds are casual and never feed a public ranking.
 */
export const INTEGRITY: Record<ChallengeGame, "server-held" | "casual"> = {
  memory: "server-held",
  runner: "casual",
  freecell: "casual",
  tiles: "casual",
  golf: "casual",
};
export const INTEGRITY_TEXT = {
  "server-held": "Cards stay on the server: every flip is decided there.",
  casual: "Casual round: the server replays your moves and refuses impossible results, but can't prove a person played them.",
} as const;
