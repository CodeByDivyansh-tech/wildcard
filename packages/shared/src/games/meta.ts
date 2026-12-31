import type { GameId } from "../protocol";

/**
 * Facts about each game that BOTH the server and the web app use, so that
 * "can these 5 people play Carrom?" or "can I play this alone?" has one
 * answer everywhere. Only modes that are actually built are listed.
 */
export type Category = "board" | "racing" | "party" | "quick" | "arcade" | "puzzle" | "sports";

/**
 * solo   – one person, on this device, personal best kept on this device
 * daily  – a solo game with the same deal for everyone today
 * cpu    – you against computer players (a private room with computers)
 * local  – two people sharing one device
 * online – friends join with a room code; the server runs the game
 * party  – can be a round in a Game Party
 * trial  – alone against the clock and your own best run, on this device
 */
export type Mode = "solo" | "daily" | "cpu" | "local" | "online" | "party" | "trial";

/** sync: everyone plays the same match together. challenge: everyone plays the same challenge on their own, ranked by verified score. */
export type PartyKind = "sync" | "challenge";

export interface GameInfo {
  id: GameId;
  name: string;
  category: Category;
  /** Fewest and most players in a room (people and computers together). */
  min: number;
  max: number;
  /** Exact player counts only (e.g. Carrom is 2 or 4). */
  exact?: number[];
  /** Typical minutes for one match or one challenge. */
  minutes: number;
  /** "competitive" games reward skill; "fun" games are loud and social. */
  mood: "competitive" | "fun" | "both";
  /** Playable today. Games that aren't are shown as planned, never as playable. */
  live: boolean;
  /** Can a computer play it? */
  bots: boolean;
  modes: Mode[];
  partyKind: PartyKind;
  difficulty: "Easy" | "Medium" | "Hard" | "Easy to learn";
}

const sync = (g: Omit<GameInfo, "partyKind">): GameInfo => ({ ...g, partyKind: "sync" });
const challenge = (g: Omit<GameInfo, "partyKind" | "min" | "max" | "bots">): GameInfo => ({ ...g, partyKind: "challenge", min: 2, max: 12, bots: true });

export const GAME_INFO: Record<GameId, GameInfo> = {
  ludo: sync({ id: "ludo", name: "Ludo", category: "board", min: 2, max: 4, minutes: 15, mood: "both", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Easy to learn" }),
  race: sync({ id: "race", name: "Kerb Rush", category: "racing", min: 2, max: 8, minutes: 4, mood: "competitive", live: true, bots: true, modes: ["cpu", "online", "party", "trial"], difficulty: "Medium" }),
  pool: sync({ id: "pool", name: "8 Ball Pool", category: "sports", min: 2, max: 4, exact: [2, 4], minutes: 10, mood: "competitive", live: true, bots: true, modes: ["solo", "cpu", "online", "party"], difficulty: "Medium" }),
  carrom: sync({ id: "carrom", name: "Carrom", category: "board", min: 2, max: 4, exact: [2, 4], minutes: 12, mood: "competitive", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Hard" }),
  snakes: sync({ id: "snakes", name: "Snakes & Ladders", category: "board", min: 2, max: 6, minutes: 8, mood: "fun", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Easy" }),
  quiz: sync({ id: "quiz", name: "Quiz Battle", category: "party", min: 2, max: 12, minutes: 5, mood: "both", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Medium" }),
  imposter: sync({ id: "imposter", name: "Imposter", category: "party", min: 3, max: 12, minutes: 6, mood: "fun", live: true, bots: true, modes: ["online", "party"], difficulty: "Easy to learn" }),
  four: sync({ id: "four", name: "Four in a Row", category: "board", min: 2, max: 2, minutes: 5, mood: "competitive", live: true, bots: true, modes: ["cpu", "local", "online", "party"], difficulty: "Medium" }),
  clash: sync({ id: "clash", name: "Quick Clash", category: "quick", min: 2, max: 12, minutes: 2, mood: "fun", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Easy" }),
  runner: challenge({ id: "runner", name: "Terrace Dash", category: "arcade", minutes: 3, mood: "competitive", live: true, modes: ["solo", "daily", "online", "party"], difficulty: "Medium" }),
  freecell: challenge({ id: "freecell", name: "FreeCell", category: "puzzle", minutes: 8, mood: "competitive", live: true, modes: ["solo", "daily", "online", "party"], difficulty: "Medium" }),
  memory: challenge({ id: "memory", name: "Memory Match", category: "puzzle", minutes: 2, mood: "fun", live: true, modes: ["solo", "online", "party"], difficulty: "Easy" }),
  tiles: challenge({ id: "tiles", name: "Tile Trio", category: "puzzle", minutes: 4, mood: "both", live: true, modes: ["solo", "online", "party"], difficulty: "Medium" }),
  golf: challenge({ id: "golf", name: "Mini Golf", category: "sports", minutes: 5, mood: "both", live: true, modes: ["solo", "online", "party"], difficulty: "Easy to learn" }),
  rumble: sync({ id: "rumble", name: "Rust Rumble", category: "arcade", min: 2, max: 8, minutes: 5, mood: "both", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Easy to learn" }),
  sky: sync({ id: "sky", name: "Sky Rush", category: "racing", min: 2, max: 8, minutes: 4, mood: "both", live: true, bots: true, modes: ["solo", "online", "party"], difficulty: "Medium" }),
  wild: sync({ id: "wild", name: "Wild", category: "party", min: 2, max: 8, minutes: 9, mood: "both", live: true, bots: true, modes: ["cpu", "online", "party"], difficulty: "Easy to learn" }),
  draw: sync({ id: "draw", name: "Draw & Guess", category: "party", min: 3, max: 12, minutes: 8, mood: "fun", live: false, bots: false, modes: [], difficulty: "Easy" }),
};

export const LIVE_GAME_IDS = (Object.keys(GAME_INFO) as GameId[]).filter((g) => GAME_INFO[g].live);
export const CHALLENGE_GAMES = LIVE_GAME_IDS.filter((g) => GAME_INFO[g].partyKind === "challenge");
export const hasMode = (g: GameId, m: Mode) => GAME_INFO[g].modes.includes(m);

/** Why `n` players can't play this game, or null if they can. */
export function incompatibility(game: GameId, n: number): string | null {
  const g = GAME_INFO[game];
  if (!g.live) return `${g.name} is coming soon`;
  if (g.exact && !g.exact.includes(n)) return `${g.name} needs exactly ${g.exact.join(" or ")} players (you have ${n})`;
  if (n < g.min) return `${g.name} needs at least ${g.min} players (you have ${n})`;
  if (n > g.max) return `${g.name} seats at most ${g.max} players (you have ${n})`;
  return null;
}
