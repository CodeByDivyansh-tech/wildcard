/**
 * The client–server contract. The server owns every value here; the web app
 * only renders it and sends intentions (see ClientMessage).
 */
import type { TrackId } from "./games/race";
import type { ClashMode, ClashPuzzle } from "./games/clash";
import type { CarromState, Shot } from "./games/carrom";
import type { PoolState, Shot as PoolShot } from "./games/pool";
import type { ChallengeGame, ChallengeSpec, Submission } from "./games/challenge";
import type { FourState } from "./games/four";
import type { Difficulty, LudoState } from "./games/ludo";
import { LIVE_GAME_IDS } from "./games/meta";
import type { QuizCategory } from "./games/quiz";
import type { BadgeId } from "./games/rumble";
import type { SnakesState } from "./games/snakes";
import type { House, Suit as WildSuit, WildEvent } from "./games/wild";
import type { PartyAward, PartyRound, PartyStanding } from "./party";
export type { Difficulty } from "./games/ludo";

export type Face = "smile" | "grin" | "wink" | "cool" | "wow" | "sleepy" | "cheeky" | "starry" | "calm" | "laugh" | "shy" | "boss";
export const FACES: Face[] = ["smile", "grin", "wink", "cool", "wow", "sleepy", "cheeky", "starry", "calm", "laugh", "shy", "boss"];
export type PlayerColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type Connection = "online" | "reconnecting" | "offline";

export type GameId = "ludo" | "race" | "pool" | "carrom" | "snakes" | "quiz" | "imposter" | "four" | "clash" | "runner" | "freecell" | "memory" | "tiles" | "golf" | "rumble" | "sky" | "wild" | "draw";
/** Games with server rules in this release (see games/meta.ts). The rest are listed as coming soon. */
export const PLAYABLE: GameId[] = LIVE_GAME_IDS;

export type Phase = "WAITING" | "READY" | "STARTED" | "PLAYING" | "FINISHED";

export type CarModel = "sprinter" | "buggy" | "rocket" | "hammer" | "pepper" | "gravel" | "blade" | "boulder";
export const CAR_MODELS: CarModel[] = ["sprinter", "pepper", "hammer", "gravel", "blade", "rocket", "buggy", "boulder"];

export interface Player {
  id: string;
  name: string;
  face: Face;
  color: PlayerColor;
  isHost: boolean;
  ready: boolean;
  connection: Connection;
  /** A computer player run by the server. Shown as "Computer" in every list. */
  isBot: boolean;
  botLevel?: Difficulty;
  isYou: boolean;
  car: { model: CarModel; color: PlayerColor };
  /** In the match being played right now (not watching). */
  playing: boolean;
}

export interface FourMatch {
  kind: "four";
  seats: [string, string];
  state: FourState;
  /** Best of three: games won by each seat, and which game this is. */
  wins: [number, number];
  game: number;
  games: number;
  /** The whole match is over, not just this game. */
  over: boolean;
  startedAt: number;
}

export interface ClashMatch {
  kind: "clash";
  round: number;
  rounds: number;
  /** The three challenges of this match, in order, and the one on now. */
  modes: ClashMode[];
  mode: ClashMode;
  /** How many times this room has now played Quick Clash: each time it is harder. */
  level?: number;
  /** "Green light" on harder levels: the light is orange for a moment, to catch you out. */
  fake?: boolean;
  /** Server time the round started. */
  goAt: number;
  /** Sent when the round starts. Null for the plain reaction round, and while people read the instructions. */
  puzzle: ClashPuzzle | null;
  /** Only once the round is over: the right answer, and what everyone chose. */
  answer: number | null;
  picks: Record<string, number>;
  stage: "armed" | "go" | "reveal";
  /** Server time (ms) when "go" happened, for display only; reaction times are measured on the server. */
  times: Record<string, number | "early" | "wrong" | null>;
  /** Points won in the round just finished. */
  points: Record<string, number>;
  scores: Record<string, number>;
  bestMs: Record<string, number>;
  startedAt: number;
}

export interface LudoMatch {
  kind: "ludo";
  /** player id sitting at each board seat (0 red, 1 green, 2 yellow, 3 blue), or null. */
  seatPlayers: Array<string | null>;
  state: LudoState;
  /** Server time (ms) when the current player's turn timer runs out. */
  turnDeadline: number;
  /** SHA-256 of the dice seed, shown before the match; the seed is revealed when it ends. */
  diceCommit: string;
  diceSeed: string | null;
  startedAt: number;
}

export interface RaceMatch {
  kind: "race";
  track: TrackId;
  laps: number;
  stage: "countdown" | "racing" | "finished";
  /** Server time (ms) when the lights go green. */
  goAt: number;
  /** Order the racers start in (grid). */
  grid: string[];
  /** Filled as racers cross the line: id and finish time in ms since the start. */
  finishers: Array<{ id: string; ms: number }>;
  /** Each racer's last and best lap in this race, in ms. */
  lapTimes: Record<string, { last: number; best: number }>;
  /** Players whose phones are not ready yet; the lights wait for them a little. */
  waitingFor?: string[];
  /** When the race ends for everyone (set once the first racer finishes). */
  endsAt: number | null;
  startedAt: number;
}

export interface RumbleMatch {
  kind: "rumble";
  /** Who drives each truck: player ids, then "cpu:0" … for computers that only fill the arena. */
  trucks: string[];
  /** Everything about a round follows from these (see Rumble.roundOf). */
  seed: number;
  level: number;
  seconds: number;
  places: number[];
  round: number;
  stage: "countdown" | "playing" | "between" | "finished";
  /** Server time the round starts, and when the next one is set up. */
  goAt: number;
  until: number | null;
  /** Scrap at the end of each round, in the order of `trucks`. */
  scores: number[][];
  badges: Array<{ id: BadgeId; truck: number; n: number }>;
  /** Phones still loading the next place; the start waits for them a little. */
  waitingFor?: string[];
  startedAt: number;
}

export interface SkyMatch {
  kind: "sky";
  /** Who flies each plane: player ids, then "cpu:0" … for computers that only fill the sky. */
  planes: string[];
  /** Everything about the river follows from these (see Sky.makeCourse). */
  seed: number;
  level: number;
  /** Guns, rockets and shields, or a pure race. */
  armed: boolean;
  stage: "countdown" | "playing" | "finished";
  /** Server time the race starts. */
  goAt: number;
  /** Phones still loading the river; the start waits for them a little. */
  waitingFor?: string[];
  startedAt: number;
}

export interface WildMatch {
  kind: "wild";
  /** Player ids in the order they sit. Seats below are places in this list. */
  players: string[];
  /** house: this round's rules are turned up. round: the cards are counted. */
  phase: "house" | "play" | "round" | "over";
  round: number;
  rounds: number;
  house: House[];
  /** Cards in each hand. null: hidden by Fog. */
  counts: Array<number | null>;
  /** The card on the pile, and the suit to match (they differ after a wild card). */
  top: number;
  suit: WildSuit;
  turn: number;
  dir: 1 | -1;
  /** Cards that must be taken or passed on. */
  owed: number;
  /** Cards left in the deck. */
  deck: number;
  /** Who can be caught without "Last card!". */
  risk: number | null;
  said: boolean[];
  turnNo: number;
  /** Server time the turn, the rule cards or the counting ends. */
  deadline: number;
  turnMs: number;
  /** Server time the round is stopped if nobody has gone out. */
  endsAt: number;
  /** The latest things that happened, each with its own number. */
  events: Array<WildEvent & { id: number }>;
  /** Points so far: the fewest wins. */
  totals: number[];
  /** Only once a round is over: every hand, what it cost, and who went out. */
  shown: number[][] | null;
  points: number[] | null;
  first: number | null;
  startedAt: number;
}

export interface SnakesMatch {
  kind: "snakes";
  state: SnakesState;
  turnDeadline: number;
  diceCommit: string;
  diceSeed: string | null;
  startedAt: number;
}

export interface CarromMatch {
  kind: "carrom";
  state: CarromState;
  turnDeadline: number;
  startedAt: number;
}

export interface PoolMatch {
  kind: "pool";
  state: PoolState;
  turnDeadline: number;
  startedAt: number;
}

export interface QuizMatch {
  kind: "quiz";
  index: number; // 0-based question number
  total: number;
  stage: "ask" | "reveal";
  question: { id: string; cat: QuizCategory; q: string; options: string[]; hard?: boolean };
  /** How many right answers in a row each player has. */
  streaks?: Record<string, number>;
  /** Server time the question closes (ask) or the next one comes (reveal). */
  deadline: number;
  askedAt: number;
  /** Who has locked in an answer (not what they chose) while the question is open. */
  answered: string[];
  /** The last question is worth twice as much. */
  double: boolean;
  /** Only after the question closes. */
  correct: number | null;
  picks: Record<string, { choice: number | null; points: number; ms: number }> | null;
  scores: Record<string, number>;
  startedAt: number;
}

export interface ImposterMatch {
  kind: "imposter";
  phase: "reveal" | "clues" | "discuss" | "vote" | "result" | "over";
  round: number;
  deadline: number;
  category: string;
  players: string[]; // everyone in the game, in clue order
  alive: string[];
  imposterCount: number;
  /** One record per round: player id → clue. */
  clues: Array<Record<string, string>>;
  /** Who has handed in a clue (clues phase) or voted (vote phase) — never what. */
  done: string[];
  /** Whose clues are in for the current round; shown together once everyone is in. */
  /** After the vote: how many votes each player (or "skip") got. */
  tally: Record<string, number> | null;
  lastOut: { id: string | null; imposter: boolean | null } | null;
  eliminated: Array<{ id: string; round: number; imposter: boolean }>;
  winner: "civilians" | "imposters" | null;
  /** Only when the game is over: who the imposters were and the word. */
  reveal: { imposters: string[]; word: string } | null;
  startedAt: number;
}

export interface ChallengePlayer {
  status: "playing" | "done" | "out";
  /** Verified by the server; shown to everyone once in. */
  display?: string;
  detail?: string;
  /** How long they took, measured by the server. */
  ms?: number;
  /** Place among the results checked so far (provisional until the round ends). */
  place?: number;
}

/** An individual challenge round: same challenge for everyone, ranked by server-verified results. */
export interface ChallengeMatch {
  kind: "challenge";
  game: ChallengeGame;
  /** The seed is left out for Memory Match, whose cards stay on the server. */
  spec: ChallengeSpec;
  startedAt: number;
  deadline: number;
  players: Record<string, ChallengePlayer>;
}

export type Match = FourMatch | ClashMatch | LudoMatch | RaceMatch | RumbleMatch | SkyMatch | WildMatch | SnakesMatch | CarromMatch | PoolMatch | QuizMatch | ImposterMatch | ChallengeMatch;

export interface Placing {
  playerId: string;
  place: number;
  detail?: string;
  partyPoints?: number;
}

export interface MatchResult {
  game: GameId;
  matchNo: number;
  placings: Placing[];
  stats: Array<{ label: string; value: string }>;
  durationMs: number;
  draw?: boolean;
  /** Ludo: the dice seed and its commitment, so anyone can check the rolls. */
  fairness?: { commit: string; seed: string; rolls: number };
  /** Badges first earned in this match, by player id (shown on the results screen). */
  earned?: Record<string, string[]>;
}

/** A playlist the host is putting together before the Game Party starts. */
export interface PartyDraft {
  title: string;
  queue: GameId[];
  targetMinutes: number;
}

export interface PartyState {
  title: string;
  queue: GameId[];
  rounds: PartyRound[];
  /** Index of the round being played, or the next one. */
  index: number;
  standings: PartyStanding[];
  finished: boolean;
  awards: PartyAward[];
  targetMinutes: number;
  startedAt: number;
  finishedAt: number | null;
  /** How many times this playlist has been replayed in this room. */
  replay: number;
  /** Everyone who has scored in this party, kept even after they leave, so the final table stays complete. */
  people: Record<string, { name: string; face: Face; color: PlayerColor; isBot: boolean; gone: boolean }>;
}

export interface PlayerStats {
  played: number;
  wins: number;
  byGame: Partial<Record<GameId, { played: number; wins: number }>>;
  /** Wins in a row. */
  streak: number;
}

export interface DailyChallenge {
  id: string;
  title: string;
  detail: string;
  progress: number;
  goal: number;
  done: boolean;
  date: string;
}

export const ACHIEVEMENTS: Record<string, { title: string; detail: string }> = {
  first_win: { title: "First Victory", detail: "Won a game in this room" },
  racer: { title: "Racing Champion", detail: "Won a Kerb Rush race" },
  rumble: { title: "Scrap King", detail: "Won a Rust Rumble match" },
  sky: { title: "River Ace", detail: "Won a Sky Rush race" },
  wild: { title: "Last Card", detail: "Won a game of Wild" },
  ludo: { title: "Ludo Master", detail: "Won a game of Ludo" },
  carrom: { title: "Carrom King", detail: "Won a game of Carrom" },
  pool: { title: "Pool Shark", detail: "Won a game of 8 Ball Pool" },
  snakes: { title: "Ladder Climber", detail: "Won Snakes & Ladders" },
  quiz: { title: "Quiz Whiz", detail: "Won a Quiz Battle" },
  imposter: { title: "Master of Disguise", detail: "Won Imposter as the imposter" },
  detective: { title: "Detective", detail: "Caught the imposter" },
  streak3: { title: "Hat-trick", detail: "Won three games in a row" },
  comeback: { title: "Comeback Player", detail: "Biggest comeback of a Game Party" },
  champion: { title: "Party Champion", detail: "Won a Game Party" },
};

export interface GameSettings {
  /** Ludo: tokens per player (4 classic, 2 quick). */
  ludoTokens: 2 | 4;
  /** Computer difficulty used for bots added from now on. */
  botLevel: Difficulty;
  raceLaps: 1 | 2 | 3;
  /** "random": a circuit this room hasn't just raced. */
  raceTrack: TrackId | "random";
  quizCategories: QuizCategory[];
  quizRounds: 5 | 8 | 10;
  imposters: 1 | 2;
  /** Rust Rumble: computers fill a group of two or three. */
  rumbleFill: boolean;
  /** Sky Rush: a pure race, or one with guns and rockets. */
  skyMode: "speed" | "armed";
  /** Sky Rush: computers fill a group of two or three. */
  skyFill: boolean;
  /** Wild: one round, or three with more house rules each time. */
  wildRounds: 1 | 3;
  /** Wild: rounds turn up house rules. */
  wildHouse: boolean;
}

export interface RoomState {
  code: string;
  name: string;
  maxPlayers: number;
  hasPassword: boolean;
  phase: Phase;
  players: Player[];
  selectedGame: GameId;
  settings: GameSettings;
  match: Match | null;
  matchNo: number;
  lastResult: MatchResult | null;
  /** This room's finished matches, newest first (last 10). Kept only while the room is open. */
  history: Array<{ matchNo: number; game: GameId; at: number; winners: string[]; draw: boolean }>;
  party: PartyState | null;
  partyDraft: PartyDraft | null;
  /** Lobby votes for the next game: player id → game. */
  votes: Record<string, GameId>;
  /** Friends can vote only after the host asks them to. */
  voteOpen: boolean;
  /** Friends sitting out the current party game. They can watch. */
  resting: string[];
  /** Game Parties won in this room tonight, by player id. */
  partyWins: Record<string, number>;
  /** This room's session stats and achievements (kept only while the room is open). */
  stats: Record<string, PlayerStats>;
  achievements: Record<string, string[]>;
  challenge: DailyChallenge;
  /** Private to the player receiving this state (e.g. their Imposter role). Never someone else's. */
  secret:
    | null
    | { game: "imposter"; role: "civilian" | "imposter"; word: string | null; category: string }
    | { game: "wild"; hand: number[]; /** Cards that can be played right now. */ can: number[]; drawn: number | null }
    | { game: "memory"; cards: Array<number | null>; matched: boolean[]; open: number[]; flips: number; pairs: number; /** Two closed cards that just changed places. */ swap?: [number, number] | null };
  /** Server clock, so countdowns and timers agree on every phone. */
  serverNow: number;
  /** Why this phone is out of the room: everyone left, the host removed you, the host closed it, or you opened it in another tab. */
  closed: null | "expired" | "kicked" | "closed" | "elsewhere";
}


/** Everything a client may ask for. The server checks each one. */
export type ClientMessage =
  | { type: "ready"; ready: boolean }
  | { type: "select"; game: GameId }
  | { type: "settings"; settings: Partial<GameSettings> }
  | { type: "addBot" }
  | { type: "removeBot"; id: string }
  | { type: "kick"; id: string }
  | { type: "transferHost"; id: string }
  | { type: "closeRoom" }
  | { type: "car"; model: CarModel; color: PlayerColor }
  | { type: "start" }
  | { type: "rematch" }
  | { type: "lobby" }
  | { type: "partySetup"; title: string; queue: GameId[]; targetMinutes: number }
  | { type: "startParty" }
  | { type: "nextParty" }
  | { type: "skipParty" }
  | { type: "endParty" }
  /** Same friends again: the same games, or a new hand of them. */
  | { type: "replayParty"; queue?: GameId[] }
  | { type: "askVote"; open: boolean }
  | { type: "vote"; game: GameId | null }
  | { type: "react"; emoji: string }
  | { type: "chat"; text: string }
  | { type: "four.drop"; col: number; turnNo: number }
  | { type: "clash.tap"; round: number; ms?: number }
  | { type: "clash.pick"; round: number; choice: number; ms?: number }
  | { type: "ludo.roll"; turnNo: number }
  | { type: "ludo.move"; token: number; turnNo: number }
  | { type: "race.reset" }
  /** This phone shows the race, the right way round. */
  | { type: "race.ready" }
  /** This phone shows the arena of this round. */
  | { type: "rumble.ready"; round: number }
  | { type: "sky.ready" }
  | { type: "wild.play"; card: number; suit?: number; to?: number; give?: number; turnNo: number }
  | { type: "wild.draw"; turnNo: number }
  | { type: "wild.keep"; turnNo: number }
  | { type: "wild.say" }
  | { type: "wild.catch" }
  | { type: "snakes.roll"; turnNo: number }
  | { type: "snakes.choose"; which: 0 | 1; turnNo: number }
  | { type: "carrom.shot"; shot: Shot; turnNo: number }
  | { type: "pool.shot"; shot: PoolShot; turnNo: number }
  | { type: "quiz.answer"; index: number; choice: number }
  | { type: "imposter.clue"; text: string }
  | { type: "imposter.vote"; target: string }
  | { type: "imposter.next" }
  | { type: "challenge.submit"; sub: Submission }
  | { type: "challenge.flip"; i: number };

export type ServerEvent =
  | { type: "joined"; name: string; face: Face; color: PlayerColor; bot: boolean }
  | { type: "left"; name: string }
  | { type: "host"; oldName: string; newName: string }
  | { type: "dropped"; name: string }
  | { type: "back"; name: string }
  | { type: "reaction"; playerId: string; emoji: string }
  | { type: "chat"; playerId: string; text: string }
  | { type: "rejected"; reason: string }
  | { type: "ludo.auto"; name: string }
  | { type: "wild.auto"; name: string }
  | { type: "achievement"; playerId: string; id: string }
  | { type: "party.skipped"; game: GameId; reason: string };

export const EMOJIS = ["😂", "🔥", "😮", "👏", "😭", "🙏"];
export const QUICK_LINES = ["Good game!", "Nice move!", "Jaldi karo 😄", "Oops", "Well played", "Ek aur? One more?"];

/** HTTP API answers for joining by code. */
export type JoinCheck = { ok: true; name: string; players: number; maxPlayers: number; hasPassword: boolean } | { ok: false; reason: "not_found" | "full" | "expired" | "bad_code" | "rate_limited"; /** Seats in the room, sent with "full". */ maxPlayers?: number };
