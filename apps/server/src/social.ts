import type { DailyChallenge, GameId, MatchResult, PlayerStats } from "@toli/shared";

/**
 * Session-only social features: per-player stats, achievements and the
 * group's daily challenge. They live in the room's memory and disappear when
 * the room closes. Nothing is stored in a database.
 */

interface ChallengeDef {
  id: string;
  title: string;
  detail: string;
  goal: number;
}

const CHALLENGES: ChallengeDef[] = [
  { id: "variety", title: "Mix it up", detail: "Play 3 different games together", goal: 3 },
  { id: "party", title: "Party night", detail: "Finish a Game Party", goal: 1 },
  { id: "marathon", title: "Marathon", detail: "Finish 5 matches", goal: 5 },
  { id: "crowd", title: "Full house", detail: "Play 2 matches with 4 or more players", goal: 2 },
  { id: "brains", title: "Brains and boards", detail: "Finish a Quiz Battle and a board game", goal: 2 },
];

/** Today's date in India (the group's local day), YYYY-MM-DD. */
export function today(now = Date.now()) {
  return new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
}

/** The same challenge for every room on the same day: picked from the date, not at random. */
export function challengeFor(date: string): DailyChallenge {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  const def = CHALLENGES[((day % CHALLENGES.length) + CHALLENGES.length) % CHALLENGES.length];
  return { id: def.id, title: def.title, detail: def.detail, goal: def.goal, progress: 0, done: false, date };
}

export class SessionLog {
  games = new Set<GameId>();
  matches = 0;
  parties = 0;
  crowd = 0;
  quiz = false;
  board = false;

  record(r: MatchResult) {
    this.games.add(r.game);
    this.matches += 1;
    if (r.placings.length >= 4) this.crowd += 1;
    if (r.game === "quiz") this.quiz = true;
    if (["ludo", "snakes", "carrom", "four"].includes(r.game)) this.board = true;
  }

  progress(c: DailyChallenge): DailyChallenge {
    const n =
      c.id === "variety" ? this.games.size : c.id === "party" ? this.parties : c.id === "marathon" ? this.matches : c.id === "crowd" ? this.crowd : (this.quiz ? 1 : 0) + (this.board ? 1 : 0);
    const progress = Math.min(c.goal, n);
    return { ...c, progress, done: progress >= c.goal };
  }
}

const GAME_BADGE: Partial<Record<GameId, string>> = { race: "racer", rumble: "rumble", sky: "sky", wild: "wild", ludo: "ludo", carrom: "carrom", snakes: "snakes", quiz: "quiz" };

/** Update a player's stats after a match and return the achievement ids they just earned. */
export function updateStats(stats: PlayerStats | undefined, game: GameId, won: boolean): { stats: PlayerStats; earned: string[] } {
  const s: PlayerStats = stats ? { ...stats, byGame: { ...stats.byGame } } : { played: 0, wins: 0, byGame: {}, streak: 0 };
  const g = s.byGame[game] ?? { played: 0, wins: 0 };
  s.played += 1;
  s.byGame[game] = { played: g.played + 1, wins: g.wins + (won ? 1 : 0) };
  const earned: string[] = [];
  if (won) {
    s.wins += 1;
    s.streak += 1;
    if (s.wins === 1) earned.push("first_win");
    const badge = GAME_BADGE[game];
    if (badge && g.wins === 0) earned.push(badge);
    if (s.streak === 3) earned.push("streak3");
  } else s.streak = 0;
  return { stats: s, earned };
}
