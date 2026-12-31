/**
 * Game Party: who plays and who rests, scoring, standings, tie-breaks, awards and recommendations.
 * The server runs these; the web app only shows the results (and uses
 * `validatePlaylist` / `recommend` to guide the builder before sending).
 */
import { GAME_INFO, LIVE_GAME_IDS, type Category } from "./games/meta";
import type { GameId } from "./protocol";

export const MIN_GAMES = 2;
export const MAX_GAMES = 6;

/**
 * Party Points by finishing place. Bigger games spread the points further, so
 * fourth is always worth fighting for. Tied players share the place, and the points.
 */
const POINTS: Record<number, number[]> = { 4: [10, 7, 5, 2], 5: [10, 7, 5, 3, 1], 6: [10, 7, 5, 3, 2, 1], 7: [10, 8, 6, 5, 4, 3, 2, 1] };
export const pointsTable = (players: number) => POINTS[Math.min(7, Math.max(4, players))];
export const partyPointsFor = (place: number, players = 4) => {
  const t = pointsTable(players);
  return t[Math.min(place, t.length) - 1];
};

/* ---------------------------------------------------------------- */
/* The bench: who plays and who rests                                */
/* ---------------------------------------------------------------- */

/**
 * How many of `players` people play `game` in a party, or 0 if it doesn't
 * suit them. A game with too few seats is still fine as long as at least half
 * the group plays; the others rest, a different friend each time.
 */
export function partySeats(game: GameId, players: number): number {
  const g = GAME_INFO[game];
  if (!g?.live) return 0;
  const seats = g.exact ? Math.max(0, ...g.exact.filter((n) => n <= players)) : Math.min(players, g.max);
  return seats >= g.min && seats * 2 >= players ? seats : 0;
}

/** Why a party of `players` can't have this game, or null if it can. */
export function partyFit(game: GameId, players: number): string | null {
  const g = GAME_INFO[game];
  if (!g) return "Unknown game";
  if (partySeats(game, players)) return null;
  if (!g.live) return `${g.name} is coming soon`;
  if (players < g.min) return `${g.name} needs at least ${g.min} players (you have ${players})`;
  return `${g.name} seats only ${g.max}, less than half of your ${players}`;
}

export interface BenchPlayer {
  id: string;
  isBot: boolean;
}

/**
 * Who rests in each game. Computers rest first. Among friends, whoever has
 * rested least goes next, then whoever rested longest ago. `turn` moves the
 * starting point along, so a rematch doesn't begin with the same person.
 */
export function planBench(queue: GameId[], players: BenchPlayer[], rested: Record<string, number> = {}, turn = 0): string[][] {
  const n = players.length;
  if (!n) return queue.map(() => []);
  const count: Record<string, number> = { ...rested };
  const last: Record<string, number> = {};
  const place = new Map(players.map((_, i) => [players[(((n - 1 - i - turn) % n) + n) % n].id, i]));
  return queue.map((game, round) => {
    const seats = partySeats(game, n);
    if (!seats || seats === n) return [];
    const out = [...players]
      .sort((a, b) => Number(b.isBot) - Number(a.isBot) || (count[a.id] ?? 0) - (count[b.id] ?? 0) || (last[a.id] ?? -1) - (last[b.id] ?? -1) || place.get(a.id)! - place.get(b.id)!)
      .slice(0, n - seats)
      .map((p) => p.id);
    for (const id of out) {
      count[id] = (count[id] ?? 0) + 1;
      last[id] = round;
    }
    return out;
  });
}

export type RoundStatus = "pending" | "playing" | "done" | "skipped" | "abandoned";

export interface PartyRound {
  game: GameId;
  status: RoundStatus;
  /** Why a round was skipped or abandoned. */
  reason?: string;
  /** Points include the double for the last game. */
  placings?: Array<{ playerId: string; place: number; points: number }>;
  durationMs?: number;
  /** Friends sitting this one out: planned for games to come, final once it starts. */
  resting?: string[];
  /** The last game counts double, so the party stays open to the end. */
  weight?: 1 | 2;
}

export interface PartyStanding {
  playerId: string;
  points: number;
  /** Shared when fully tied. 0 = a computer: it scores, but it can't win a party that friends are playing. */
  rank: number;
  firsts: number;
  seconds: number;
  thirds: number;
  played: number;
  rested: number;
  /** The part of `points` that came from resting. */
  restPoints: number;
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
    const why = partyFit(g, players);
    if (why) errs.push(why);
  }
  return errs;
}

export const playlistMinutes = (queue: GameId[]) => queue.reduce((t, g) => t + (GAME_INFO[g]?.minutes ?? 0), 0);

/**
 * Standings after the played rounds. A friend who rested gets their own
 * average from the games they did play, so sitting out never costs them.
 * Order: Party Points, then most 1st places, then most 2nd places. Players
 * equal on all three share the rank (so the title can be shared). Computers
 * have no rank while two or more friends are playing.
 */
export function standings(rounds: PartyRound[], playerIds: string[], bots: Iterable<string> = []): PartyStanding[] {
  const fresh = (id: string): PartyStanding => ({ playerId: id, points: 0, rank: 0, firsts: 0, seconds: 0, thirds: 0, played: 0, rested: 0, restPoints: 0 });
  const map = new Map<string, PartyStanding>(playerIds.map((id) => [id, fresh(id)]));
  const get = (id: string) => map.get(id) ?? map.set(id, fresh(id)).get(id)!;
  const done = rounds.filter((r) => r.status === "done" && r.placings);
  const base: Record<string, number> = {}; // points before the double
  for (const r of done)
    for (const p of r.placings!) {
      const s = get(p.playerId);
      s.points += p.points;
      s.played += 1;
      base[p.playerId] = (base[p.playerId] ?? 0) + p.points / (r.weight ?? 1);
      if (p.place === 1) s.firsts++;
      else if (p.place === 2) s.seconds++;
      else if (p.place === 3) s.thirds++;
    }
  for (const r of done)
    for (const id of r.resting ?? []) {
      const s = get(id);
      s.rested += 1;
      s.restPoints += s.played ? Math.round((base[id] / s.played) * (r.weight ?? 1)) : 0;
    }
  for (const s of map.values()) s.points += s.restPoints;

  const cpu = new Set(bots);
  const friends = [...map.keys()].filter((id) => !cpu.has(id)).length;
  const ranked = (s: PartyStanding) => friends < 2 || !cpu.has(s.playerId);
  const list = [...map.values()].sort((a, b) => b.points - a.points || b.firsts - a.firsts || b.seconds - a.seconds);
  let prev: PartyStanding | undefined;
  list.filter(ranked).forEach((s, i) => {
    s.rank = prev && prev.points === s.points && prev.firsts === s.firsts && prev.seconds === s.seconds ? prev.rank : i + 1;
    prev = s;
  });
  return list;
}

/** Turn a game's verified placings into Party Points. */
export function scoreRound(placings: Array<{ playerId: string; place: number }>, weight: 1 | 2 = 1): Array<{ playerId: string; place: number; points: number }> {
  return placings.map((p) => ({ ...p, points: partyPointsFor(p.place, placings.length) * weight }));
}

/**
 * Awards, given only when the data supports them.
 */
export function awards(rounds: PartyRound[], all: PartyStanding[]): PartyAward[] {
  const table = all.filter((s) => s.rank > 0); // awards are for whoever can win the party
  const done = rounds.filter((r) => r.status === "done" && r.placings?.length);
  const out: PartyAward[] = [];
  if (!done.length || !table.length) return out;

  const champs = table.filter((s) => s.rank === 1 && s.points > 0).map((s) => s.playerId);
  if (champs.length)
    out.push({ id: "champion", title: champs.length > 1 ? "Joint Party Champions" : "Party Champion", playerIds: champs, detail: `${table[0].points} Party Points` });

  // Closest finish: the title came down to 3 points or fewer.
  const second = table.find((s) => s.rank > 1);
  if (champs.length === 1 && second && table[0].points - second.points <= 3) {
    const gap = table[0].points - second.points;
    out.push({ id: "closest", title: "Closest finish", playerIds: [champs[0], second.playerId], detail: gap ? `${gap} point${gap === 1 ? "" : "s"} apart` : "Level on points, split by wins" });
  }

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
      const first = after1.find((a) => a.playerId === s.playerId);
      if (!first?.played) continue; // rested in game 1: there was nowhere to climb from
      const was = first.rank;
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
    const can = new Set(table.map((s) => s.playerId));
    for (const r of done) if (games.includes(r.game)) for (const p of r.placings!) if (p.place === 1 && can.has(p.playerId)) wins.set(p.playerId, (wins.get(p.playerId) ?? 0) + 1);
    if (!wins.size) return null;
    const max = Math.max(...wins.values());
    return [...wins.entries()].filter((e) => e[1] === max).map((e) => e[0]);
  };
  const typed: Array<[string, string, GameId[]]> = [
    ["racer", "Best racer", ["race"]],
    ["rumble", "Hardest hitter", ["rumble"]],
    ["pilot", "Best pilot", ["sky"]],
    ["cards", "Best card player", ["wild"]],
    ["board", "Board boss", ["ludo", "snakes", "carrom", "four"]],
    ["quiz", "Quiz whiz", ["quiz"]],
    ["reflex", "Fastest fingers", ["clash"]],
    ["detective", "Sharpest detective", ["imposter"]],
  ];
  for (const [id, title, games] of typed) {
    const w = winnersOf(games);
    if (w) out.push({ id, title, playerIds: w, detail: games.length > 1 ? "Most wins in board games" : `Won ${GAME_INFO[games[0]].name}` });
  }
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
 * 1. only games this group can play, and games that seat everyone come first;
 * 2. prefer games that match the mood;
 * 3. mix categories (no two from the same category until each has had a turn);
 * 4. fill towards the time available, 2–6 games.
 */
export function recommend(players: number, minutes: number, mood: Mood): Recommendation {
  const fits = LIVE_GAME_IDS.filter((g) => !partyFit(g, players));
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
        return { g, s: moodScore(g) * 2 + fresh * 1.5 + overshoot + (partySeats(g, players) === players ? 0.5 : -2) - info.minutes / 60 };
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
    const seats = partySeats(g, players);
    bits.push(seats < players ? `${seats} play, ${players - seats} rest${players - seats === 1 ? "s" : ""}` : info.max === players && info.min === players ? `made for exactly ${players}` : `seats all ${players} of you`);
    if (mood !== "mixed" && (info.mood === mood || info.mood === "both")) bits.push(mood === "competitive" ? "rewards skill" : "loud and social");
    bits.push(`about ${info.minutes} min`);
    return { game: g, why: bits.join(" · ") };
  });
  return { games: picked, minutes: total, reasons, note: total > minutes * 1.15 ? "A little over your time: drop a game if you're in a hurry." : undefined };
}
