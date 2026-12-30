import type { DailyChallenge, GameSettings, GameId, Match, MatchResult, PartyDraft, PartyState, Phase, Player, PlayerStats, RoomState, ServerEvent } from "@toli/shared";

/** A seat in the room as the server keeps it. `guestId` is secret and never sent to other players. */
export interface SPlayer extends Omit<Player, "isYou" | "playing"> {
  guestId: string | null; // null for computer players
  sessionId: string | null;
  joinedAt: number;
  /** Left during a match: a computer keeps their seat playing until it ends. */
  left: boolean;
}

export interface RoomData {
  code: string;
  name: string;
  maxPlayers: number;
  passwordHash: string | null;
  phase: Phase;
  players: SPlayer[];
  selectedGame: GameId;
  settings: GameSettings;
  match: Match | null;
  matchNo: number;
  lastResult: MatchResult | null;
  history: RoomState["history"];
  party: PartyState | null;
  partyDraft: PartyDraft | null;
  /** Questions, words and mini-challenges this room has already had. Never sent to phones. */
  seen: Set<string>;
  lastTrack?: string;
  /** How many times this room has started each game: every time it is different, and harder. */
  plays?: Partial<Record<GameId, number>>;
  votes: Record<string, GameId>;
  voteOpen: boolean;
  /** Player ids sitting out the current party game. Empty for single games. */
  resting: string[];
  partyWins: Record<string, number>;
  stats: Record<string, PlayerStats>;
  achievements: Record<string, string[]>;
  challenge: DailyChallenge;
  closed: null | "expired" | "closed";
}

/** What a game controller may do inside the room. */
export interface GameContext {
  data: RoomData;
  now(): number;
  /** Run fn after ms; returns a cancel function. Cleared automatically when the match ends. */
  later(ms: number, fn: () => void): () => void;
  every(ms: number, fn: () => void): () => void;
  dirty(): void;
  /** A one-off event: to everyone, or to one player. */
  event(e: ServerEvent, to?: string): void;
  broadcast(type: string, payload: unknown): void;
  /** End the match. `achievements` are extra session badges the game can vouch for (player id → ids). */
  finish(result: Omit<MatchResult, "matchNo">, achievements?: Record<string, string[]>): void;
  /** Speeds up computer turns and timers for automated tests (TOLI_FAST=1). Off in normal play. */
  fast: boolean;
}

export interface GameController {
  start(): void;
  /** A validated game message from a seated (or watching) player. */
  action(playerId: string, msg: { type: string; [k: string]: unknown }): void;
  input?(playerId: string, input: unknown): void;
  /** A player went offline, came back, or left for good. */
  presence?(playerId: string): void;
  /** Private information for one player only (e.g. an Imposter role). Never put it in the public match. */
  secretFor?(playerId: string): RoomState["secret"];
  dispose(): void;
}
