import type {
  CarModel,
  ClashMatch,
  Connection,
  Face,
  FourMatch,
  GameId,
  GameSettings,
  LudoMatch,
  Match,
  MatchResult,
  PartyDraft,
  Phase,
  Player,
  PlayerColor,
  Race,
  Rumble,
  Sky,
  RaceMatch,
  RoomState as ServerRoomState,
  ServerEvent,
} from "@toli/shared";

export type { CarModel, ClashMatch, Connection, Face, FourMatch, GameId, GameSettings, LudoMatch, Match, MatchResult, PartyDraft, Phase, Player, PlayerColor, RaceMatch };
export type { CarromMatch, PoolMatch, ImposterMatch, PartyState, QuizMatch, SnakesMatch, WildMatch } from "@toli/shared";

export interface GuestProfile {
  name: string;
  face: Face;
}

/** The server's room state, plus this device's own link to the server. */
export interface RoomState extends ServerRoomState {
  connection: Connection;
  /** Server clock minus this phone's clock, in ms, so timers agree everywhere. */
  clockOffset: number;
}

export type RoomEvent = ServerEvent;

export type JoinFailure = "not_found" | "full" | "expired" | "wrong_password" | "bad_code" | "rate_limited" | "removed" | "network";
export type JoinResult = { ok: true } | { ok: false; reason: JoinFailure; /** Seats in the room, when it is full. */ seats?: number };

export type RaceSnapshot = Race.RaceSnapshot;

/**
 * Everything a screen may ask of the room. Screens send intentions; the
 * server decides. There is no client-side game logic that changes results.
 */
export interface RoomClient {
  getState(): RoomState | null;
  subscribe(cb: () => void): () => void;
  onEvent(cb: (e: RoomEvent) => void): () => void;
  onRaceSnap(cb: (s: RaceSnapshot) => void): () => void;
  onSkySnap(cb: (s: Sky.Snap) => void): () => void;
  onRumbleSnap(cb: (s: Rumble.Snap) => void): () => void;

  createRoom(opts: { name: string; maxPlayers: number; password?: string; me: GuestProfile; game?: GameId; partyDraft?: PartyDraft }): Promise<{ ok: true; code: string } | { ok: false; reason: JoinFailure }>;
  joinRoom(code: string, me: GuestProfile, password?: string): Promise<JoinResult>;
  /** After a refresh or a direct link: get back into this room if we can. */
  resume(code: string, me: GuestProfile | null): Promise<JoinResult | { ok: false; reason: "need_profile" }>;
  leave(): void;

  send(type: string, payload?: Record<string, unknown>): void;
  sendRaceInput(input: Race.CarInput & { q: number }): void;
  /** Sky Rush: steer, climb, and the buttons (see Sky.packControls). */
  sendSkyInput(input: { q: number; c: number[] }): void;
  /** Rust Rumble: steer, gas or brake, ram. */
  sendRumbleInput(input: { q: number; s: number; g: number; r: 0 | 1 }): void;
}
