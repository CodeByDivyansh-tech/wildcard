/**
 * Game Party: scoring, standings, tie-breaks, awards and recommendations.
 * The server runs these; the web app only shows the results (and uses
 * `validatePlaylist` / `recommend` to guide the builder before sending).
 */
import { GAME_INFO, LIVE_GAME_IDS, incompatibility, type Category } from "./games/meta";
import type { GameId } from "./protocol";

export const PARTY_POINTS = [10, 7, 5, 2] as const;
export const MIN_GAMES = 2;
export const MAX_GAMES = 6;

/** Party Points for a finishing place. Tied players share the place, so they get the same points. */
export const partyPointsFor = (place: number) => (place <= 3 ? PARTY_POINTS[place - 1] : PARTY_POINTS[3]);

export type RoundStatus = "pending" | "playing" | "done" | "skipped" | "abandoned";

export interface PartyRound {
  game: GameId;
  status: RoundStatus;
  /** Why a round was skipped or abandoned. */
  reason?: string;
  placings?: Array<{ playerId: string; place: number; points: number }>;
  durationMs?: number;
}

export interface PartyStanding {
  playerId: string;
  points: number;
  rank: number; // shared when fully tied
  firsts: number;
  seconds: number;
  thirds: number;
  played: number;
}

export interface PartyAward {
  id: string;
  title: string;
  playerIds: string[];
  detail: string;
}

/** Problems with a playlist for `players` people, or an empty list if it's fine. */
export function validatePlaylist(queue: GameId[], players: number): string[] {
  const errs: string[] = [];
  if (queue.length < MIN_GAMES) errs.push(`Pick at least ${MIN_GAMES} games`);
  if (queue.length > MAX_GAMES) errs.push(`Pick at most ${MAX_GAMES} games`);
  if (new Set(queue).size !== queue.length) errs.push("Each game can only be in the playlist once");
  for (const g of queue) {
    if (!GAME_INFO[g]) errs.push(`Unknown game`);
    else {
      const why = incompatibility(g, players);
      if (why) errs.push(why);
    }
  }
  return errs;
}

export const playlistMinutes = (queue: GameId[]) => queue.reduce((t, g) => t + (GAME_INFO[g]?.minutes ?? 0), 0);

/**
 * Standings after the played rounds. Order: Party Points, then most 1st
 * places, then most 2nd places. Players equal on all three share the rank
 * (so the title can be shared).
 */
export function standings(rounds: PartyRound[], playerIds: string[]): PartyStanding[] {
  const map = new Map<string, PartyStanding>(playerIds.map((id) => [id, { playerId: id, points: 0, rank: 0, firsts: 0, seconds: 0, thirds: 0, played: 0 }]));
  for (const r of rounds) {
    if (r.status !== "done" || !r.placings) continue;
    for (const p of r.placings) {
      let s = map.get(p.playerId);
      if (!s) {
        s = { playerId: p.playerId, points: 0, rank: 0, firsts: 0, seconds: 0, thirds: 0, played: 0 };
        map.set(p.playerId, s);
      }
      s.points += p.points;
      s.played += 1;
      if (p.place === 1) s.firsts++;
      else if (p.place === 2) s.seconds++;
      else if (p.place === 3) s.thirds++;
    }
  }
  const list = [...map.values()].sort((a, b) => b.points - a.points || b.firsts - a.firsts || b.seconds - a.seconds);
  list.forEach((s, i) => {
    const prev = list[i - 1];
    s.rank = prev && prev.points === s.points && prev.firsts === s.firsts && prev.seconds === s.seconds ? prev.rank : i + 1;
  });
  return list;
}

/** Turn a game's verified placings into Party Points. */
export function scoreRound(placings: Array<{ playerId: string; place: number }>): Array<{ playerId: string; place: number; points: number }> {
  return placings.map((p) => ({ ...p, points: partyPointsFor(p.place) }));
}

/**
 * Awards, given only when the data supports them. `names` is only for detail text.
 */
export function awards(rounds: PartyRound[], table: PartyStanding[], names: Record<string, string>): PartyAward[] {
  const done = rounds.filter((r) => r.status === "done" && r.placings?.length);
  const out: PartyAward[] = [];
  if (!done.length) return out;
  const nm = (ids: string[]) => ids.map((i) => names[i] ?? "Someone").join(" & ");

  const champs = table.filter((s) => s.rank === 1 && s.points > 0).map((s) => s.playerId);
  if (champs.length)
    out.push({ id: "champion", title: champs.length > 1 ? "Joint Party Champions" : "Party Champion", playerIds: champs, detail: `${table[0].points} Party Points` });

  // Best performer: most game wins, if someone won at least 2 games.
  const mostWins = Math.max(...table.map((s) => s.firsts));
  if (mostWins >= 2) {
    const ids = table.filter((s) => s.firsts === mostWins).map((s) => s.playerId);
    out.push({ id: "best", title: "Best performer", playerIds: ids, detail: `${mostWins} game wins` });
  }

  // Most consistent: played at least 3 games, smallest spread of finishing places.
  if (done.length >= 3) {
    const spread = new Map<string, { sd: number; avg: number; n: number }>();
    for (const s of table) {
      const places = done.flatMap((r) => r.placings!.filter((p) => p.playerId === s.playerId).map((p) => p.place));
      if (places.length < 3) continue;
      const avg = places.reduce((a, b) => a + b, 0) / places.length;
      const sd = Math.sqrt(places.reduce((a, b) => a + (b - avg) ** 2, 0) / places.length);
      spread.set(s.playerId, { sd, avg, n: places.length });
    }
    if (spread.size >= 2) {
      const best = [...spread.entries()].sort((a, b) => a[1].sd - b[1].sd || a[1].avg - b[1].avg);
      const top = best.filter((e) => e[1].sd === best[0][1].sd && e[1].avg === best[0][1].avg).map((e) => e[0]);
      out.push({ id: "consistent", title: "Most consistent", playerIds: top, detail: `Average place ${best[0][1].avg.toFixed(1)} over ${best[0][1].n} games` });
    }
  }

  // Biggest comeback: the most places climbed from the standings after game 1 to the final table (at least 2).
  if (done.length >= 3) {
    const ids = table.map((s) => s.playerId);
    const after1 = standings([done[0]], ids);
    let bestGain = 0;
    let who: string[] = [];
    for (const s of table) {
      const was = after1.find((a) => a.playerId === s.playerId)?.rank ?? ids.length;
      const gain = was - s.rank;
      if (gain > bestGain) {
        bestGain = gain;
        who = [s.playerId];
      } else if (gain === bestGain && gain > 0) who.push(s.playerId);
    }
    if (bestGain >= 2) out.push({ id: "comeback", title: "Biggest comeback", playerIds: who, detail: `Climbed ${bestGain} places after game 1` });
  }

  // Game-type awards, from the winners of those games.
  const winnersOf = (games: GameId[]) => {
    const wins = new Map<string, number>();
    for (const r of done) if (games.includes(r.game)) for (const p of r.placings!) if (p.place === 1) wins.set(p.playerId, (wins.get(p.playerId) ?? 0) + 1);
    if (!wins.size) return null;
    const max = Math.max(...wins.values());
    return [...wins.entries()].filter((e) => e[1] === max).map((e) => e[0]);
  };
  const typed: Array<[string, string, GameId[]]> = [
    ["racer", "Best racer", ["race"]],
    ["board", "Board boss", ["ludo", "snakes", "carrom", "four"]],
    ["quiz", "Quiz whiz", ["quiz"]],
    ["reflex", "Fastest fingers", ["clash"]],
    ["detective", "Sharpest detective", ["imposter"]],
  ];
  for (const [id, title, games] of typed) {
    const w = winnersOf(games);
    if (w) out.push({ id, title, playerIds: w, detail: games.length > 1 ? "Most wins in board games" : `Won ${GAME_INFO[games[0]].name}` });
  }
  void nm;
  return out;
}

/* ---------------------------------------------------------------- */
/* Recommendations: transparent rules, no AI                         */
/* ---------------------------------------------------------------- */

export type Mood = "competitive" | "fun" | "mixed";

export interface Recommendation {
  games: GameId[];
  minutes: number;
  reasons: Array<{ game: GameId; why: string }>;
  note?: string;
}

/**
 * Pick a playlist for a group:
 * 1. only games that are live and seat exactly this many players;
 * 2. prefer games that match the mood;
 * 3. mix categories (no two from the same category until each has had a turn);
 * 4. fill towards the time available, 2–6 games.
 */
export function recommend(players: number, minutes: number, mood: Mood): Recommendation {
  const fits = LIVE_GAME_IDS.filter((g) => !incompatibility(g, players));
  if (fits.length < 2) return { games: fits, minutes: playlistMinutes(fits), reasons: fits.map((g) => ({ game: g, why: "One of the few games that seats your group" })), note: `Only ${fits.length} game${fits.length === 1 ? "" : "s"} can seat ${players} players right now.` };
  const moodScore = (g: GameId) => {
    const m = GAME_INFO[g].mood;
    if (mood === "mixed") return 1;
    return m === mood ? 2 : m === "both" ? 1.5 : 0;
  };
  const picked: GameId[] = [];
  const used = new Set<Category>();
  let total = 0;
  const target = Math.max(5, minutes);
  while (picked.length < MAX_GAMES) {
    const left = fits.filter((g) => !picked.includes(g));
    if (!left.length) break;
    const scored = left
      .map((g) => {
        const info = GAME_INFO[g];
        const fresh = used.has(info.category) ? 0 : 1;
        const overshoot = total + info.minutes > target * 1.15 ? -3 : 0;
        return { g, s: moodScore(g) * 2 + fresh * 1.5 + overshoot + (info.min <= players && players <= info.max ? 0.5 : 0) - info.minutes / 60 };
      })
      .sort((a, b) => b.s - a.s);
    const next = scored[0];
    if (picked.length >= MIN_GAMES && (next.s < 0 || total >= target * 0.85)) break;
    picked.push(next.g);
    used.add(GAME_INFO[next.g].category);
    total += GAME_INFO[next.g].minutes;
  }
  const reasons = picked.map((g) => {
    const info = GAME_INFO[g];
    const bits: string[] = [];
    if (info.max >= players && info.min <= players) bits.push(info.max === players && info.min === players ? `made for exactly ${players}` : `seats all ${players} of you`);
    if (mood !== "mixed" && (info.mood === mood || info.mood === "both")) bits.push(mood === "competitive" ? "rewards skill" : "loud and social");
    bits.push(`about ${info.minutes} min`);
    return { game: g, why: bits.join(" · ") };
  });
  return { games: picked, minutes: total, reasons, note: total > minutes * 1.15 ? "A little over your time: drop a game if you're in a hurry." : undefined };
}
