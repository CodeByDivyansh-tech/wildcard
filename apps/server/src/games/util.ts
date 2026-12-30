import type { GameId } from "@toli/shared";
import type { RoomData, SPlayer } from "../types";

/** Everyone in this game: still in the room, and not resting this round of a party. */
export const inGame = (data: RoomData) => data.players.filter((p) => !p.left && !data.resting.includes(p.id));

/** Who plays when a game has fewer seats than the room: people first (by when they joined), then computers. */
export function participants(data: RoomData, max: number): SPlayer[] {
  const active = inGame(data);
  const humans = active.filter((p) => !p.isBot).sort((a, b) => a.joinedAt - b.joinedAt);
  const bots = active.filter((p) => p.isBot).sort((a, b) => a.joinedAt - b.joinedAt);
  return [...humans, ...bots].slice(0, max);
}

export function fmt(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** Race clock: 1:02.4 */
export function fmtTime(ms: number): string {
  const m = Math.floor(ms / 60000);
  const s = (ms % 60000) / 1000;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

export const sleepFor = (fast: boolean, normal: number, quick = 30) => (fast ? quick : normal);

/** This is the first, second, third … time the room plays this game. Counts it. */
export function nextRound(data: RoomData, game: GameId): number {
  const n = (data.plays?.[game] ?? 0) + 1;
  data.plays = { ...data.plays, [game]: n };
  return n;
}
