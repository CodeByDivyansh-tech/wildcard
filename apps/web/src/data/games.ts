import { GAME_INFO, type GameId, type Mode, type PartyKind } from "@toli/shared";
import type { Category } from "@toli/shared/games/meta";

export type { GameId, Mode };

export interface GameMeta {
  id: GameId;
  name: string;
  family: Family;
  minPlayers: number;
  maxPlayers: number;
  /** Exact table sizes, when only some counts work (Carrom: 2 or 4). */
  exact?: number[];
  /** Typical length in minutes, used for Game Party estimates. */
  minutes: number;
  blurb: string;
  tagline: string;
  /** Playable today, or planned (shown as "Next planned", never faked). */
  status: "live" | "soon";
  /** Only modes that are actually built. */
  modes: Mode[];
  partyKind: PartyKind;
  difficulty: string;
}

/**
 * The site groups games into four families, each with its own suit and colour.
 * The shared rules keep finer categories (they help vary party suggestions).
 */
export type Family = "board" | "party" | "action" | "puzzle";
const FAMILY_OF: Record<Category, Family> = { board: "board", party: "party", quick: "party", racing: "action", sports: "action", arcade: "action", puzzle: "puzzle" };

const family = (label: string, short: string, c: string) => ({ label, short, color: `var(--${c})`, soft: `var(--${c}-soft)`, text: `var(--${c}-text)`, ink: `var(--${c}-ink)` });
export const FAMILIES: Record<Family, ReturnType<typeof family>> = {
  board: family("Board games", "Board", "accent"),
  party: family("Party games", "Party", "rani"),
  action: family("Action games", "Action", "marigold"),
  puzzle: family("Puzzles", "Puzzle", "leaf"),
};

/** Words for each game. Numbers (players, minutes, live) come from the shared rules, so the server and the site agree. */
const TEXT: Record<GameId, Pick<GameMeta, "blurb" | "tagline">> = {
  ludo: {
    tagline: "The family favourite",
    blurb: "Dice rolled on the server, provably fair. Play friends, computers, or both.",
  },
  race: {
    tagline: "Arcade kart racing",
    blurb: "Up to 8 cars on six long routes and three short circuits: a coast road, a mountain pass, a canyon, a city at night, a forest and an ironworks. Eight cars that each drive their own way, and a ghost of your best run to chase.",
  },
  rumble: {
    tagline: "Ram, grab, hold on to it",
    blurb: "Old trucks fight over scrap in a shipyard hall, a scrapyard and on a ship in a storm. Up to 8 friends, and computers when you are few.",
  },
  sky: {
    tagline: "Down the wild river, low and fast",
    blurb: "Small planes race 12 km down a wild river: gorge, waterfalls, jungle and sea. Pure speed or with guns, alone or with up to 8 friends.",
  },
  wild: {
    tagline: "Match it, or take a card",
    blurb: "Wildcard's own card game for 2 to 8. Four suits, 110 cards, and new house rules every round.",
  },
  pool: {
    tagline: "Break, run the table, sink the 8",
    blurb: "Real cue-ball physics: spin, follow, draw and cushions. 1-v-1, 2-v-2 doubles, against the computer, or practise alone.",
  },
  carrom: {
    tagline: "Flick, pocket, cover the queen",
    blurb: "Real board physics. 1-v-1 or 2-v-2 partners. Pocket your nine before they do.",
  },
  snakes: {
    tagline: "Pure luck, loud groans",
    blurb: "Climb ladders, dodge snakes, land exactly on 100. Three boards that take turns, fair server dice, up to 6.",
  },
  quiz: {
    tagline: "Fastest right answer wins",
    blurb: "Cricket, Bollywood, science, tech, India. Answer fast for a speed bonus.",
  },
  imposter: {
    tagline: "Find the faker",
    blurb: "Everyone gets the secret word except the imposter. Give clues, talk, vote.",
  },
  four: {
    tagline: "The quick 1-v-1",
    blurb: "Drop discs, line up four while everyone else watches.",
  },
  clash: {
    tagline: "Three quick challenges",
    blurb: "Three of ten mini-challenges: reflexes, colours, sums, number rows, jumbled words, memory, arrows and more. New ones every match, and harder each time.",
  },
  runner: {
    tagline: "Jump, slide, don't look down",
    blurb: "Sprint over the rooftops from morning to night. Jump the streets, slide under bars and chain clean moves.",
  },
  freecell: {
    tagline: "The thinking person's solitaire",
    blurb: "Every deal shuffled from a seed, a daily deal everyone shares, undo and restart. Get all 52 cards home.",
  },
  memory: {
    tagline: "Flip two, find the pair",
    blurb: "Mangoes, kites, cricket bats and chai. Every level has more pairs, and later the cards change places.",
  },
  tiles: {
    tagline: "Three alike and they're gone",
    blurb: "Tap stacked tiles into your tray. Three of a kind clear. Ten boards, each harder than the last.",
  },
  golf: {
    tagline: "Eighteen holes, one putter",
    blurb: "Three courses of six: garden, pinball hall and desert. In a room, new holes every round. Drag back to aim and set power, then let go.",
  },
  draw: {
    tagline: "Sketch it, guess it",
    blurb: "One person draws, everyone races to guess. Planned next.",
  },
};

const ORDER: GameId[] = ["sky", "wild", "rumble", "pool", "ludo", "race", "runner", "carrom", "freecell", "snakes", "golf", "quiz", "tiles", "imposter", "memory", "four", "clash", "draw"];

export const GAMES: GameMeta[] = ORDER.map((id) => {
  const info = GAME_INFO[id];
  return {
    id,
    name: info.name,
    family: FAMILY_OF[info.category],
    minPlayers: info.min,
    maxPlayers: info.max,
    exact: info.exact,
    minutes: info.minutes,
    status: info.live ? "live" : "soon",
    modes: info.modes,
    partyKind: info.partyKind,
    difficulty: info.difficulty,
    ...TEXT[id],
  };
});

export const gameById = (id: GameId) => GAMES.find((g) => g.id === id)!;
export const playersLabel = (g: GameMeta) =>
  g.partyKind === "challenge"
    ? g.modes.includes("solo")
      ? `1 player, or up to ${g.maxPlayers} in a room`
      : `${g.minPlayers}–${g.maxPlayers} players`
    : g.exact
      ? `${g.exact.join(" or ")} players`
      : g.minPlayers === g.maxPlayers
        ? `${g.minPlayers} players`
        : `${g.minPlayers}–${g.maxPlayers} players`;
/** Short player text for a poster card. */
export const playersShort = (g: GameMeta) => (g.partyKind === "challenge" ? "1+" : g.exact ? g.exact.join("/") : g.minPlayers === g.maxPlayers ? `${g.minPlayers}` : `${g.minPlayers}–${g.maxPlayers}`);
export const minutesLabel = (g: GameMeta) => `${g.minutes} min`;
export const catOf = (g: GameMeta) => FAMILIES[g.family];
