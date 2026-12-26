import { LIVE_GAME_IDS, type GameId } from "@toli/shared";

/**
 * Real play counts, kept in this server's memory since it started. Room
 * matches are counted when they start; solo games are counted when a device
 * reports starting one (rate-limited per IP). Nothing is made up: the site
 * shows counts only when there are some, and says where they come from.
 */
const plays = new Map<GameId, number>();
export const statsSince = Date.now();

export function countPlay(game: GameId) {
  if (!LIVE_GAME_IDS.includes(game)) return;
  plays.set(game, (plays.get(game) ?? 0) + 1);
}

export function snapshot() {
  return { since: statsSince, plays: Object.fromEntries(plays) as Partial<Record<GameId, number>> };
}
