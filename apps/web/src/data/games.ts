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
  howTo: string[];
  controls?: string[];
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
const TEXT: Record<GameId, Pick<GameMeta, "blurb" | "tagline" | "howTo" | "controls">> = {
  ludo: {
    tagline: "The family favourite",
    blurb: "Dice rolled on the server, provably fair. Play friends, computers, or both.",
    howTo: [
      "Roll a 6 to bring a token out of your yard onto your start square.",
      "Move one token by the number you roll. Tap a highlighted token to move it.",
      "Land on an opponent to send them back to their yard. Star squares and start squares are safe.",
      "A 6, a capture or getting a token home gives you another roll. Three 6s in a row ends your turn.",
      "Take every token round the board and up your coloured path. First to get all of them home wins.",
    ],
    controls: ["Tap the dice (or press Space) to roll", "Tap a glowing token (or press 1–4) to move it"],
  },
  race: {
    tagline: "Arcade kart racing",
    blurb: "Up to 8 cars on six long routes and three short circuits: a coast road, a mountain pass, a canyon, a city at night, a forest and an ironworks. Eight cars that each drive their own way, and a ghost of your best run to chase.",
    howTo: [
      "Wait for the lights: 3, 2, 1, GO.",
      "Hold Drift through a corner to turn tighter. When the sparks turn gold, let go for a boost. Gold arrows on the road boost you too.",
      "Follow close behind a car for a second and its slipstream pulls you along. Then steer out and pass.",
      "Drive through every checkpoint in order. Cutting across the grass is slow and skipped checkpoints don't count.",
      "Watch for striped boards: something stands on the road ahead, and the arrows show the free side. Dirt, sand and wet road hold less than dry.",
      "Finish the laps first to win. Once the first car finishes, everyone else has a short time to cross the line.",
      "Stuck or facing the wrong way? Press Reset to go back on the road.",
      "Every car is as quick as the next over a whole race, but good at different things. Pick one to suit the map.",
      "A new map every race. A map the host picks is for one race; after it, you go somewhere else.",
      "Time trial: alone against the clock. Your best run comes back as a ghost to beat.",
    ],
    controls: ["Phone: turn it sideways. Left and right are under your left thumb, brake and gas under your right. Hold both pedals to drift", "Prefer to tilt the phone or slide a thumb? Change it in the game menu", "Automatic gas: turn it on in the game menu and you only steer, drift and brake", "Keyboard: arrows or WASD, hold Space to drift, R to reset"],
  },
  rumble: {
    tagline: "Ram, grab, hold on to it",
    blurb: "Old trucks fight over scrap in a shipyard hall, a scrapyard and on a ship in a storm. Up to 8 friends, and computers when you are few.",
    howTo: [
      "Scrap is your score. Whoever holds the most when the horn sounds wins the round. Three rounds in three places are added up.",
      "Ram a rival from the side or from behind, and scrap falls off. A front hit takes little. Then drive over the pieces to take them.",
      "The crane drops new scrap on the yellow ring. Every second drop brings a gift: the magnet pulls scrap to you, the shield takes one hit for you.",
      "In the last 10 seconds every piece you pick up counts double.",
      "You lose half your scrap when you are pushed into the dock or the ship's hold. Deep water washes scrap away, mud slows you down.",
      "Nobody is ever out. After losing scrap in a hit you are safe for a moment.",
      "The small map shows you as an arrow, your rivals, the scrap and the next drop. The leader has a yellow edge and a flag.",
      "Play again in the same room and trouble comes earlier, up to level 4.",
    ],
    controls: ["Phone: arrows to steer, the big RAM button for a burst of speed, BACK to brake and reverse. The gas works by itself; change that in the game menu", "Keyboard: arrows or WASD to drive, Space to ram"],
  },
  sky: {
    tagline: "Down the river, over the sharks",
    blurb: "Small planes race 12 km down a wild river: gorge, waterfalls, jungle and sea. Pure speed or with guns. Alone, you can also be the shark.",
    howTo: [
      "Fly between the red and white pylons. First at the sea wins, after about three minutes.",
      "Below 9 metres your boost fills. Yellow rings push you at once.",
      "A light touch on the water is fine for about a second. Coming down steeply is a crash.",
      "Sharks listen for low planes. Foam and a red fin show where one will jump, two seconds before. Turn, climb or boost.",
      "A shark holds on? Steer hard left and right until it lets go.",
      "Armed race: put a plane inside the circle and hold fire. About a second downs it, and it loses speed. Guns get hot, so fire in bursts.",
      "Rockets come from rings and balloons. The same button is your shield when you are shot at. Barrels throw up a wall of water.",
      "After Horseshoe Bend a narrow crack opens on the left: shorter, dark and tight.",
      "Be the shark, alone only: swim left and right, and jump when the ring closes on a plane.",
      "Gates, rocks and sharks move every race, and the river gets harder when you play again.",
    ],
    controls: ["Phone: left thumb steers, climbs and dives. BOOST, FIRE and ROCKET are under the right thumb", "Keyboard: arrows or WASD, Space to boost. Armed: hold F to fire, R for a rocket or the shield", "Up can also mean dive, and you can tilt the phone: open Settings in the solo game"],
  },
  wild: {
    tagline: "Match it, or take a card",
    blurb: "Wildcard's own card game for 2 to 8. Four suits, 110 cards, and new house rules every round.",
    howTo: [
      "Play a card with the same suit or the same face as the one on the pile. First with no cards wins the round.",
      "Nothing fits? Take a card. If it fits, you may play it at once.",
      "Take cards add up: answer with another Take card, or take them all.",
      "Gift: give one of your cards to anyone. Swirl: every hand moves on to the next player.",
      "Down to one card? Press “Last card!” before somebody catches you, or take two.",
      "From round 2, house rules turn up: jump in out of turn, swap hands with a 7, a storm that changes the suit, and more.",
      "Cards left in your hand are points. After three rounds, the fewest points wins.",
      "Play again in the same room and it starts with one more house rule.",
    ],
    controls: ["Tap a raised card to play it, tap the deck to take one", "Keyboard: Tab and Enter to pick a card, T takes one, K keeps it, L is “Last card!”, C catches"],
  },
  pool: {
    tagline: "Break, run the table, sink the 8",
    blurb: "Real cue-ball physics: spin, follow, draw and cushions. 1-v-1, 2-v-2 doubles, against the computer, or practise alone.",
    howTo: [
      "Break from behind the line. After the break the table is open: the first solid or stripe you pocket on a clean shot becomes your group.",
      "Keep shooting while you pocket your own balls. Miss, or pocket only theirs, and it's their turn.",
      "Fouls give your opponent ball in hand anywhere: hitting nothing, hitting their group (or the 8) first, nothing reaching a cushion after contact, or pocketing the cue ball.",
      "Clear your group, then pocket the 8 to win. Pocketing the 8 early, or on a foul, loses the game.",
      "Every shot is simulated on the server with real physics (friction, spin, cushions), so both screens always see the same table.",
    ],
    controls: ["Aim: press and drag on the table; the cue follows your finger. ‹ › fine-tune.", "Power: drag the power bar and let go to shoot (drag back to zero to cancel).", "Spin: tap the cue ball button and choose where the tip hits.", "Keyboard: ← → aim (Shift = faster), ↑ ↓ power, Space to shoot."],
  },
  carrom: {
    tagline: "Flick, pocket, cover the queen",
    blurb: "Real board physics. 1-v-1 or 2-v-2 partners. Pocket your nine before they do.",
    howTo: [
      "On your turn, slide the striker along your baseline, aim, set the power and shoot.",
      "Pocket coins of your colour (white goes first). Pocketing one of yours gives you another shot.",
      "Pocket the queen (red), then cover it by pocketing one of your coins in the same or the next shot. If you don't, it goes back to the centre.",
      "Pocketing the striker is a foul: one of your pocketed coins comes back to the centre and your turn ends.",
      "First side to pocket all nine of its coins wins. In 4-player games, partners sit opposite each other.",
    ],
    controls: ["Drag the striker along the baseline", "Drag back from the striker to aim and set power, then let go", "Or use the aim and power sliders, then Shoot"],
  },
  snakes: {
    tagline: "Pure luck, loud groans",
    blurb: "Climb ladders, dodge snakes, land exactly on 100. Three boards that take turns, fair server dice, up to 6.",
    howTo: [
      "Roll two dice and choose which one to use. The board shows where each would take you.",
      "Land at the foot of a ladder to climb it. Land on a snake's head to slide down.",
      "Move with a 6 to roll again, up to twice in one turn.",
      "You must land exactly on 100. Roll too high and you stay where you are.",
      "Play again in the same room for the next board: Garden, Snow Peak, then Desert. Each has longer snakes than the one before.",
    ],
    controls: ["Tap Roll or press Space", "Tap one of the two moves, or press 1 or 2"],
  },
  quiz: {
    tagline: "Fastest right answer wins",
    blurb: "Cricket, Bollywood, science, tech, India. Answer fast for a speed bonus.",
    howTo: [
      "Everyone gets the same question at the same moment, with 15 seconds to answer.",
      "A right answer is worth 500 points, plus up to 500 more the faster you lock it in.",
      "You can't change your answer once it's locked. Wrong answers score nothing.",
      "The questions start easy and end hard. Each quiz in the same room has more hard ones, and no question comes twice until you have had them all.",
      "The last question counts double. The host picks categories and length in the lobby.",
    ],
    controls: ["Tap an answer, or press 1–4"],
  },
  imposter: {
    tagline: "Find the faker",
    blurb: "Everyone gets the secret word except the imposter. Give clues, talk, vote.",
    howTo: [
      "Everyone sees their role privately. The category is a new one each game. Civilians get the secret word; the imposter only gets the category.",
      "Each round, everyone gives a one-word clue. Civilians: prove you know the word without giving it away. Imposter: blend in.",
      "Talk it over (out loud, or with reactions), then vote someone out. A tie means nobody goes.",
      "Civilians win by voting out every imposter. Imposters win if they survive three rounds or match the civilians in number.",
    ],
    controls: ["Type a short clue", "Tap a player to vote"],
  },
  four: {
    tagline: "The quick 1-v-1",
    blurb: "Drop discs, line up four while everyone else watches.",
    howTo: ["Take turns dropping a disc into a column.", "Make a line of four: across, down or diagonal.", "With friends or the computer it's the best of three games, and you take turns to start."],
    controls: ["Tap a column, or use arrow keys and Enter"],
  },
  clash: {
    tagline: "Three quick challenges",
    blurb: "Three of ten mini-challenges: reflexes, colours, sums, number rows, jumbled words, memory, arrows and more. New ones every match, and harder each time.",
    howTo: ["Each match picks three challenges out of ten. Play again and you get other ones, one level harder. The screen tells you what to do before each one starts.", "You get one answer. A wrong one scores nothing.", "The first right answer gets 3 points, then 2, then 1. Most points wins."],
    controls: ["Tap the pad or an answer", "Keyboard: Space, or 1–4 for the answers"],
  },
  runner: {
    tagline: "Jump, slide, don't look down",
    blurb: "Sprint over the rooftops from morning to night. Jump the streets, slide under bars and chain clean moves.",
    howTo: [
      "You run forward on your own, faster and faster.",
      "Swipe or press left and right to change lane. Yellow things: jump (swipe up, ↑, W or Space). Purple things: slide (swipe down, ↓ or S). Red things: go round.",
      "Between buildings there is only the street, so jump it. Ramps lead up to raised roofs with coins on them.",
      "Every clean jump, slide and close call builds your multiplier, up to ×5. Bump into a side and you stumble: the multiplier is gone, and a second stumble soon after ends the run.",
      "Kite: fly for a few seconds. Magnet: coins come to you. Umbrella: saves you once. Gems: double points.",
    ],
    controls: ["Phone: swipe. Buttons can be turned on in the game menu", "Keyboard: ← → to change lane, ↑ or Space to jump, ↓ to slide"],
  },
  freecell: {
    tagline: "The thinking person's solitaire",
    blurb: "Every deal shuffled from a seed, a daily deal everyone shares, undo and restart. Get all 52 cards home.",
    howTo: [
      "Build four piles at the top, one per suit, from Ace up to King.",
      "In the columns, stack cards downward in alternating colours (red on black, black on red).",
      "The free cells each hold one card while you dig. Classic has four, Hard three and Expert two.",
      "You can move a run of cards at once if you have enough free cells and empty columns to do it one by one.",
      "Tap a card to select it, then tap where it should go. Double-tap sends a card home if it can go.",
    ],
    controls: ["Tap a card, then tap a column, cell or foundation", "Double-tap to send a card home", "Undo, restart and a new deal at any time"],
  },
  memory: {
    tagline: "Flip two, find the pair",
    blurb: "Mangoes, kites, cricket bats and chai. Every level has more pairs, and later the cards change places.",
    howTo: ["Tap a card to flip it, then another.", "A pair stays face up. Not a pair? They flip back when you tap the next card.", "Find every pair to open the next level. From level 2 you have only so many flips.", "From level 4, two closed cards change places after a few misses. Keep an eye on them."],
    controls: ["Tap cards, or use Tab and Enter"],
  },
  tiles: {
    tagline: "Three alike and they're gone",
    blurb: "Tap stacked tiles into your tray. Three of a kind clear. Ten boards, each harder than the last.",
    howTo: [
      "Only tiles with nothing on top of them can be tapped (covered tiles look darker).",
      "A tapped tile goes to your tray of 7 slots. Three matching tiles in the tray clear away.",
      "Clear the whole board to win. If your tray fills with no three alike, the round ends.",
      "Plan ahead: look at what's under the top layer before you commit. Every board can be cleared.",
      "Clear a board to open the next level. From level 4, some tiles hide their picture until nothing lies on them.",
    ],
    controls: ["Tap a free tile"],
  },
  golf: {
    tagline: "Eighteen holes, one putter",
    blurb: "Three courses of six: garden, pinball hall and desert. In a room, new holes every round. Drag back to aim and set power, then let go.",
    howTo: [
      "Drag back from the ball like a slingshot: the line shows your aim, the length sets the power.",
      "Let go to putt. Walls bounce the ball; bumpers bounce it harder; sand slows it right down.",
      "Roll in slowly: a ball that's too fast skips over the cup.",
      "Fewest strokes wins. A hole costs at most 8 strokes.",
    ],
    controls: ["Drag back from the ball and release", "Or use the aim and power sliders, then Putt"],
  },
  draw: {
    tagline: "Sketch it, guess it",
    blurb: "One person draws, everyone races to guess. Planned next.",
    howTo: [],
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
