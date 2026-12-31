import type { GameId } from "@toli/shared";

/*
 * How every game is played, as data. One screen (design/HowTo.tsx) draws all of
 * them, so a new game only needs an entry here: TypeScript asks for it as soon
 * as the game has an id. Write what the code does, in short plain sentences.
 */

/** Something to touch, drawn on a small picture of a phone. x and y in percent of the screen. */
export interface Spot {
  kind: "button" | "stick" | "side" | "drag" | "swipe" | "tap" | "tilt" | "board";
  x: number;
  y: number;
  /** Width and height in percent, for a button, a side or a board. */
  w?: number;
  h?: number;
  text?: string;
  round?: boolean;
  /** The number of the line that explains it. */
  n?: number;
  /** drag: how far it goes, in percent. */
  dx?: number;
  dy?: number;
}
export interface PhoneWay {
  id: string;
  /** Only shown when there is more than one way. */
  name: string;
  hold: "sideways" | "upright";
  spots: Spot[];
  /** Numbered: they explain the spots. */
  lines: string[];
}
export interface Guide {
  /** What you are trying to do, in one sentence. */
  goal: string;
  /** How somebody wins, or what the game counts. */
  win: string;
  rules: string[];
  phone: PhoneWay[];
  /** Keys and what they do. An empty list of keys is the mouse. */
  computer: Array<{ keys: string[]; text: string }>;
  /** Boosts, dangers and other things that are special about this game. */
  special: Array<{ name: string; text: string }>;
  /** With other people, or null where the game is only for one. */
  friends: string | null;
  tip?: string;
}
export type GuideId = Exclude<GameId, "draw">;

const ROOM = "Make a room and send the link or the 6-character code. Everyone plays on their own phone or computer.";
const SAME = "In a room everyone gets the same challenge at the same time, each on their own screen. The best result wins.";
const board: Spot = { kind: "board", x: 50, y: 48, w: 84, h: 46 };

export const GUIDES: Record<GuideId, Guide> = {
  sky: {
    goal: "Fly 12 km down the river and reach the sea before the others.",
    win: "First at the sea wins. A race takes about three minutes.",
    rules: [
      "Fly between the two red and white pylons of every gate. Miss one and the engine stutters for a second.",
      "The plane keeps flying by itself. You steer, climb and dive. There is no brake.",
      "Fly lower than 9 metres to fill the boost bar, then use the boost.",
      "Rocks, cliffs and bridges are a crash. You are back in the air after about two seconds.",
    ],
    phone: [
      {
        id: "stick", name: "Thumb", hold: "sideways",
        spots: [{ kind: "stick", x: 15, y: 72, n: 1 }, { kind: "button", x: 91, y: 78, w: 13, text: "BOOST", round: true, n: 2 }, { kind: "button", x: 77, y: 80, w: 11, text: "FIRE", round: true, n: 3 }, { kind: "button", x: 85, y: 48, w: 9, text: "ROCKET", round: true, n: 4 }],
        lines: ["Left thumb: left and right to steer, up to climb, down to dive.", "Hold BOOST to go faster while the bar lasts.", "Armed race only: hold FIRE while a plane is inside the circle.", "Armed race only: ROCKET finds its own way. When you are shot at, the same button is your shield."],
      },
      {
        id: "tilt", name: "Tilt", hold: "sideways",
        spots: [{ kind: "tilt", x: 50, y: 50, n: 1 }, { kind: "button", x: 91, y: 78, w: 13, text: "BOOST", round: true, n: 2 }],
        lines: ["Tilt the phone to steer, climb and dive. The left thumb still helps.", "Hold BOOST to go faster.", "Turn it on in the solo game: Settings, Steer with, Tilting the phone."],
      },
    ],
    computer: [
      { keys: ["←", "→"], text: "Steer. A and D work too." },
      { keys: ["↑", "↓"], text: "Climb and dive. W and S work too." },
      { keys: ["Space"], text: "Hold to boost." },
      { keys: ["F"], text: "Armed race: hold to fire." },
      { keys: ["R"], text: "Armed race: a rocket, or the shield when you are shot at." },
      { keys: ["P"], text: "Pause, when you play alone." },
    ],
    special: [
      { name: "Yellow rings", text: "Fly through one for an instant push. In an armed race it also gives a rocket." },
      { name: "Touching the water", text: "A light touch is fine for about a second and fills the boost. Come down too fast and you lose speed. Steep into it is a crash." },
      { name: "Sharks", text: "They swim in the river. A fin that comes fast will jump: turn away or climb. If one holds on, steer hard left and right until it lets go." },
      { name: "Shortcut", text: "After Horseshoe Bend a narrow crack opens on the left. Shorter, but dark and tight." },
      { name: "Armed race", text: "About a second of good aim slows a plane down. Guns get hot, so fire in bursts. Barrels throw up a wall of water, balloons give a rocket." },
    ],
    friends: "2 to 8 friends in one room. The host picks Pure speed or Armed. Computers can fill a small group. A rematch is harder.",
  },
  race: {
    goal: "Finish all the laps before the other cars.",
    win: "First over the line wins. After that the others have a short time to finish.",
    rules: [
      "Wait for 3, 2, 1, GO.",
      "Drive through every checkpoint. Cutting across the grass is slow, and a missed checkpoint does not count.",
      "Go into a corner drifting: you turn tighter, and get a boost when you let go.",
      "Striped boards warn you: something stands on the road. The arrows show the free side.",
    ],
    phone: [
      {
        id: "buttons", name: "Buttons", hold: "sideways",
        spots: [{ kind: "button", x: 8, y: 82, w: 10, text: "←", n: 1 }, { kind: "button", x: 20, y: 82, w: 10, text: "→" }, { kind: "button", x: 80, y: 80, w: 10, h: 30, text: "GAS", n: 2 }, { kind: "button", x: 92, y: 82, w: 10, text: "BRAKE", n: 3 }],
        lines: ["Left thumb: steer left and right.", "Right thumb: hold GAS to go.", "BRAKE slows you down. GAS and BRAKE together drift."],
      },
      {
        id: "tilt", name: "Tilt", hold: "sideways",
        spots: [{ kind: "side", x: 25, y: 50, w: 50, text: "BRAKE", n: 3 }, { kind: "side", x: 75, y: 50, w: 50, text: "GAS", n: 2 }, { kind: "tilt", x: 50, y: 44, n: 1 }],
        lines: ["Tilt the phone like a steering wheel.", "Hold the right side of the screen to go.", "Hold the left side to brake. Both sides together drift.", "If the phone does not share its tilt sensor, slide a thumb to steer instead."],
      },
      {
        id: "drag", name: "Slide", hold: "sideways",
        spots: [{ kind: "side", x: 25, y: 50, w: 50, text: "BRAKE", n: 3 }, { kind: "side", x: 75, y: 50, w: 50, text: "GAS", n: 2 }, { kind: "drag", x: 66, y: 24, dx: 18, dy: 0, n: 1 }],
        lines: ["Slide the thumb that is on the screen left or right to steer.", "Hold the right side to go.", "Hold the left side to brake. Both sides together drift."],
      },
    ],
    computer: [
      { keys: ["←", "→"], text: "Steer. A and D work too." },
      { keys: ["↑"], text: "Gas. W works too." },
      { keys: ["↓"], text: "Brake. S works too." },
      { keys: ["Space"], text: "Hold in a corner to drift. Let go for the boost." },
      { keys: ["R"], text: "Reset: back on the road when you are stuck." },
    ],
    special: [
      { name: "Drift boost", text: "Hold the drift until the sparks turn gold, then let go." },
      { name: "Gold arrows", text: "Drive over them for a boost." },
      { name: "Slipstream", text: "Stay close behind a car for a second and it pulls you along. Then steer out and pass." },
      { name: "Road", text: "Dirt, sand and wet road hold less than dry road." },
      { name: "Cars", text: "All are equally quick over a whole race, but good at different things." },
    ],
    friends: "2 to 8 friends in one room, with computers if you like. A new map every race. Alone: a time trial against the ghost of your best run.",
    tip: "Change steering, tilt and automatic gas in the game menu, at the top right.",
  },
  runner: {
    goal: "Run over the rooftops as far as you can and collect points.",
    win: "There is no finish line. The run ends when you fall or hit something, and your score counts.",
    rules: [
      "You run forward by yourself, faster and faster.",
      "There are three lanes. Change lane, jump or slide to get past things.",
      "Between two buildings is only the street: jump it.",
      "Bump into a side and you stumble. A second stumble soon after ends the run.",
    ],
    phone: [
      {
        id: "swipe", name: "Swipe", hold: "upright",
        spots: [{ kind: "swipe", x: 50, y: 62, n: 1 }],
        lines: ["Swipe left or right to change lane, up to jump, down to slide.", "Anywhere on the screen works."],
      },
      {
        id: "pads", name: "Buttons", hold: "upright",
        spots: [{ kind: "button", x: 14, y: 90, w: 20, text: "←", n: 1 }, { kind: "button", x: 36, y: 90, w: 20, text: "→" }, { kind: "button", x: 64, y: 90, w: 20, text: "↑", n: 2 }, { kind: "button", x: 86, y: 90, w: 20, text: "↓", n: 3 }],
        lines: ["Change lane.", "Jump.", "Slide.", "Turn the buttons on in the game menu, at the top right."],
      },
    ],
    computer: [
      { keys: ["←", "→"], text: "Change lane. A and D work too." },
      { keys: ["↑"], text: "Jump. W and Space work too." },
      { keys: ["↓"], text: "Slide. S works too." },
      { keys: ["P"], text: "Pause." },
    ],
    special: [
      { name: "Colours", text: "Yellow: jump over it. Purple: slide under it. Red: go round it." },
      { name: "Multiplier", text: "Clean jumps, slides and close calls raise it, up to ×5. A stumble takes it away." },
      { name: "Kite", text: "You fly for a few seconds." },
      { name: "Magnet", text: "Coins come to you." },
      { name: "Umbrella", text: "Saves you once." },
      { name: "Gems", text: "Double points for a while." },
    ],
    friends: SAME + " There is also a daily run, the same for everybody that day.",
  },
  rumble: {
    goal: "Hold more scrap than anybody else when the horn sounds.",
    win: "Scrap is your score. Three rounds in three places are added up, and the most wins.",
    rules: [
      "Ram a truck from the side or from behind, and its scrap falls off. A front hit takes little.",
      "Drive over the pieces to pick them up.",
      "Pushed into the dock or the ship's hold, you lose half your scrap.",
      "Nobody is ever out, and after a hit you are safe for a moment.",
    ],
    phone: [
      {
        id: "pads", name: "Buttons", hold: "sideways",
        spots: [{ kind: "button", x: 8, y: 80, w: 10, text: "←", n: 1 }, { kind: "button", x: 20, y: 80, w: 10, text: "→" }, { kind: "button", x: 78, y: 82, w: 9, text: "BACK", n: 3 }, { kind: "button", x: 91, y: 77, w: 13, text: "RAM", round: true, n: 2 }],
        lines: ["Left thumb: steer. The gas works by itself.", "RAM: a burst of speed. The red ring shows when it is ready again.", "BACK: brake and reverse.", "Want your own gas button? Turn automatic gas off in the game menu."],
      },
    ],
    computer: [
      { keys: ["←", "→"], text: "Steer. A and D work too." },
      { keys: ["↑"], text: "Gas. W works too." },
      { keys: ["↓"], text: "Brake and reverse. S works too." },
      { keys: ["Space"], text: "Ram." },
    ],
    special: [
      { name: "Yellow ring", text: "The crane drops new scrap there. Every second drop brings a gift." },
      { name: "Magnet", text: "Pulls scrap to you." },
      { name: "Shield", text: "Takes one hit for you." },
      { name: "Last 10 seconds", text: "Every piece you pick up counts double." },
      { name: "Water and mud", text: "Deep water washes scrap away. Mud slows you down." },
      { name: "Small map", text: "You are the arrow. The leader has a yellow edge and a flag." },
    ],
    friends: "2 to 8 friends in one room, and computers when you are few. A rematch gets harder, up to level 4.",
  },
  wild: {
    goal: "Get rid of all your cards first.",
    win: "Cards left in your hand are points. After three rounds, the fewest points wins.",
    rules: [
      "Play a card with the same suit or the same face as the one on the pile.",
      "Nothing fits? Take a card. If it fits, you may play it at once.",
      "A Take card? Answer with another Take card, or take them all.",
      "Down to one card? Press “Last card!” before somebody catches you. Forget it, and you take two.",
    ],
    phone: [
      {
        id: "tap", name: "Tap", hold: "upright",
        spots: [{ kind: "button", x: 36, y: 40, w: 22, h: 17, text: "Deck", n: 2 }, { kind: "button", x: 64, y: 40, w: 22, h: 17, text: "Pile" }, { kind: "tap", x: 50, y: 85, n: 1 }, { kind: "button", x: 50, y: 66, w: 44, h: 7, text: "Last card!", n: 3 }],
        lines: ["Your cards are at the bottom. The raised ones fit: tap one to play it.", "Tap the deck to take a card.", "The button appears when you need it."],
      },
    ],
    computer: [
      { keys: [], text: "Click a raised card to play it, click the deck to take one." },
      { keys: ["Tab", "Enter"], text: "Pick a card and play it." },
      { keys: ["T"], text: "Take a card." },
      { keys: ["K"], text: "Keep the card you just took." },
      { keys: ["L"], text: "“Last card!”" },
      { keys: ["C"], text: "Catch somebody who forgot." },
    ],
    special: [
      { name: "Stop and Turn", text: "Stop: the next player misses a turn. Turn: play goes the other way round." },
      { name: "Gift", text: "Give one of your cards to anyone." },
      { name: "Wild cards", text: "They fit on everything, and you name the suit. Swirl also moves every hand on to the next player." },
      { name: "House rules", text: "Round 1 is plain. Then rules turn up, like Storm, Fog or Lucky sevens. The ⓘ at the top explains them." },
    ],
    friends: "2 to 8 players, friends and computers mixed. Nobody can see your hand. A rematch starts with one more house rule.",
  },
  pool: {
    goal: "Pocket all your balls, then the black 8.",
    win: "Pocket the 8 after your group is gone. Pocket it early, or on a foul, and you lose.",
    rules: [
      "The first ball you pocket after the break decides your group: solids or stripes.",
      "Pocket one of yours and you shoot again. Miss, and it is their turn.",
      "Hit your own group first. After that, a ball must drop or something must touch a cushion.",
      "After a foul the other side may put the cue ball anywhere.",
    ],
    phone: [
      {
        id: "touch", name: "Touch", hold: "upright",
        spots: [{ ...board, y: 42, h: 58 }, { kind: "drag", x: 40, y: 40, dx: 20, dy: -12, n: 1 }, { kind: "button", x: 50, y: 82, w: 78, h: 7, text: "POWER", n: 2 }, { kind: "button", x: 14, y: 93, w: 16, text: "◉", round: true, n: 3 }],
        lines: ["Press and drag on the table to aim. ‹ and › move it a little.", "Drag the power bar and let go to shoot. Drag back to zero to cancel.", "The cue ball button adds spin."],
      },
    ],
    computer: [
      { keys: [], text: "Drag on the table to aim, drag the power bar and let go to shoot." },
      { keys: ["←", "→"], text: "Aim. With Shift it turns faster." },
      { keys: ["↑", "↓"], text: "More or less power." },
      { keys: ["Space"], text: "Shoot." },
    ],
    special: [
      { name: "Spin", text: "Hit the cue ball high and it rolls on, low and it comes back, at the side and it leaves a cushion differently." },
      { name: "Fouls", text: "Cue ball in a pocket, no ball hit, the wrong ball first, or nothing touching a cushion." },
    ],
    friends: "1 against 1, or 2 against 2, in a room. Also against the computer, or alone to practise.",
  },
  carrom: {
    goal: "Pocket your nine coins before the other side does.",
    win: "The first side with all nine of its coins pocketed wins.",
    rules: [
      "White starts. Pocket one of your coins and you shoot again.",
      "The red queen must be covered: pocket one of your coins in the same shot or the next one. If not, she comes back.",
      "Pocket the striker and it is a foul: one of your coins comes back and your turn ends.",
    ],
    phone: [
      {
        id: "touch", name: "Touch", hold: "upright",
        spots: [board, { kind: "drag", x: 36, y: 66, dx: 26, dy: 0, n: 1 }, { kind: "drag", x: 66, y: 60, dx: 0, dy: 17, n: 2 }],
        lines: ["Slide the striker along your line.", "Pull back from the striker: the direction aims, the length is the power. Let go to shoot.", "The sliders under the board do the same, then press Shoot."],
      },
    ],
    computer: [{ keys: [], text: "Drag the striker along the line. Then pull back from it and let go to shoot." }, { keys: ["Tab"], text: "Go to the aim and power sliders. The arrow keys move them, Shoot fires." }],
    special: [{ name: "The queen", text: "The red coin in the middle. Pocket her, then cover her with one of yours." }, { name: "Partners", text: "With four players, partners sit opposite each other." }],
    friends: "2 or 4 friends in a room, or against the computer.",
  },
  ludo: {
    goal: "Bring all four tokens round the board and home.",
    win: "First with all four tokens home wins.",
    rules: [
      "Roll a 6 to bring a token out.",
      "Move one token by the number you rolled.",
      "Land on somebody's token and it goes back to its yard.",
      "A 6, a capture or a token home gives you another roll. Three 6s in a row end your turn.",
    ],
    phone: [
      {
        id: "tap", name: "Tap", hold: "upright",
        spots: [board, { kind: "tap", x: 50, y: 85, n: 1 }, { kind: "tap", x: 34, y: 40, n: 2 }],
        lines: ["Tap the dice to roll.", "Tap a glowing token to move it."],
      },
    ],
    computer: [{ keys: ["Space"], text: "Roll the dice." }, { keys: ["1", "2", "3", "4"], text: "Move that token. Or click one that glows." }],
    special: [{ name: "Star squares", text: "Nobody can send you home there. The start squares are safe too." }],
    friends: "2 to 4 players in a room. Computers can take empty seats.",
  },
  snakes: {
    goal: "Climb from 1 to 100.",
    win: "First to land exactly on 100 wins.",
    rules: [
      "Roll two dice and choose which one to use. The board shows where each takes you.",
      "At the foot of a ladder you climb. On a snake's head you slide down.",
      "Move with a 6 and you roll again, up to twice in one turn.",
      "Roll too high near the end and you stay where you are.",
    ],
    phone: [
      {
        id: "tap", name: "Tap", hold: "upright",
        spots: [board, { kind: "button", x: 50, y: 86, w: 50, h: 8, text: "Roll", n: 1 }],
        lines: ["Tap Roll.", "Then tap one of the two moves."],
      },
    ],
    computer: [{ keys: ["Space"], text: "Roll." }, { keys: ["1", "2"], text: "Choose the first or the second move." }],
    special: [{ name: "Three boards", text: "Garden, Snow Peak and Desert take turns. Each has longer snakes than the one before." }],
    friends: "2 to 6 players in a room, computers too.",
  },
  four: {
    goal: "Get four of your discs in a line.",
    win: "Four across, down or diagonal. In a room it is the best of three games.",
    rules: ["Take turns. Your disc falls to the lowest free place in the column.", "Block the other player when they have three.", "A full board without a line is a draw."],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [board, { kind: "tap", x: 50, y: 36, n: 1 }], lines: ["Tap a column to drop a disc there."] }],
    computer: [{ keys: [], text: "Click a column." }, { keys: ["←", "→"], text: "Choose a column." }, { keys: ["Enter"], text: "Drop the disc." }],
    special: [],
    friends: "Two players in a room while the others watch. Also against the computer, or two people sharing one phone.",
  },
  quiz: {
    goal: "Answer right, and answer fast.",
    win: "Most points at the end wins.",
    rules: [
      "Everybody gets the same question at the same moment. You have 15 seconds.",
      "A right answer is 500 points, and up to 500 more for speed.",
      "A locked answer can't be changed. A wrong one scores nothing.",
    ],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [{ kind: "button", x: 50, y: 52, w: 80, h: 9, text: "A" }, { kind: "button", x: 50, y: 64, w: 80, h: 9, text: "B" }, { kind: "tap", x: 78, y: 64, n: 1 }], lines: ["Tap an answer. It is locked at once."] }],
    computer: [{ keys: ["1", "2", "3", "4"], text: "Choose that answer. Or click it." }],
    special: [{ name: "Harder and harder", text: "Questions start easy and end hard." }, { name: "Last question", text: "It counts double." }],
    friends: "In a room, each on their own phone. The host picks the subjects and how long it takes.",
  },
  imposter: {
    goal: "Find out who does not know the secret word. Or hide that it is you.",
    win: "Civilians win when every imposter is voted out. Imposters win if they last three rounds or are as many as the civilians.",
    rules: [
      "You see your role alone. Civilians get the word, the imposter only its category.",
      "Each round everybody gives a clue of one word.",
      "Talk about it, then vote. A tie means nobody goes.",
    ],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [{ kind: "button", x: 50, y: 78, w: 80, h: 9, text: "Your clue…", n: 1 }, { kind: "tap", x: 50, y: 44, n: 2 }], lines: ["Type a short clue and send it.", "Tap a player to vote."] }],
    computer: [{ keys: [], text: "Type your clue and press Enter. Click a player to vote." }],
    special: [{ name: "Good clues", text: "Show that you know the word, but don't give it away to the imposter." }],
    friends: "A game for a group, best when you can talk. Everybody needs their own phone, because roles are secret.",
  },
  clash: {
    goal: "Be the first with the right answer in three quick challenges.",
    win: "3 points for the first right answer, then 2, then 1. Most points wins.",
    rules: ["The screen says what to do before each challenge starts.", "You get one answer. A wrong one scores nothing."],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [{ kind: "button", x: 50, y: 60, w: 74, h: 26, text: "TAP", n: 1 }], lines: ["Tap the big pad, or one of the answers."] }],
    computer: [{ keys: ["Space"], text: "Press the pad." }, { keys: ["1", "2", "3", "4"], text: "Choose an answer." }],
    special: [{ name: "Ten kinds", text: "Reflexes, colours, sums, words, memory and more. Three come up in a match." }, { name: "Levels", text: "Play again for other challenges, one level harder." }],
    friends: ROOM,
  },
  golf: {
    goal: "Get the ball into the cup with as few strokes as you can.",
    win: "Fewest strokes over all holes wins. A hole costs 8 at most.",
    rules: ["The line shows where the ball goes, its length how hard.", "Walls bounce the ball.", "Roll in slowly. A ball that is too fast jumps over the cup."],
    phone: [{ id: "drag", name: "Drag", hold: "upright", spots: [{ kind: "drag", x: 50, y: 55, dx: 14, dy: 20, n: 1 }], lines: ["Drag back from the ball like a slingshot, and let go to putt.", "Or use the aim and power sliders, then Putt."] }],
    computer: [{ keys: [], text: "Drag back from the ball and let go. Or use the sliders, then Putt." }],
    special: [{ name: "Bumpers", text: "They bounce the ball harder than a wall." }, { name: "Sand", text: "Slows the ball right down." }, { name: "Courses", text: "Garden, pinball hall and desert, six holes each." }],
    friends: SAME,
  },
  tiles: {
    goal: "Clear every tile from the board.",
    win: "The board is empty. If your tray of 7 fills up, the round ends.",
    rules: ["Tap a tile and it goes into your tray.", "Three alike in the tray disappear.", "Only tiles with nothing on top can be tapped. Covered ones look darker."],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [{ ...board, y: 42 }, { kind: "tap", x: 50, y: 40, n: 1 }, { kind: "button", x: 50, y: 82, w: 84, h: 9, text: "▢ ▢ ▢ ▢ ▢ ▢ ▢", n: 2 }], lines: ["Tap a free tile.", "Your tray. Keep it from filling up."] }],
    computer: [{ keys: [], text: "Click a free tile." }, { keys: ["Tab", "Enter"], text: "Pick a tile with the keyboard." }],
    special: [{ name: "Levels", text: "Ten boards, each harder. From level 4 some tiles hide their picture until they are free." }],
    friends: SAME,
    tip: "Every board can be cleared. Look at what lies under the top tiles before you tap.",
  },
  memory: {
    goal: "Find all the pairs.",
    win: "Every pair is face up. That opens the next level.",
    rules: ["Tap a card, then another one.", "Two alike stay open. If not, they close again when you tap the next card.", "From level 2 you have only so many flips."],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [board, { kind: "tap", x: 40, y: 44, n: 1 }], lines: ["Tap a card to turn it over."] }],
    computer: [{ keys: [], text: "Click a card." }, { keys: ["Tab", "Enter"], text: "Pick a card with the keyboard." }],
    special: [{ name: "Moving cards", text: "From level 4 two closed cards change places after a few misses. Watch them." }],
    friends: SAME,
  },
  freecell: {
    goal: "Bring all 52 cards home, each suit from Ace to King.",
    win: "All four piles at the top are complete.",
    rules: [
      "In the columns, put a card on one that is one higher and of the other colour.",
      "A free cell holds one card for a while.",
      "You can move several cards in order, if there are enough free cells and empty columns.",
    ],
    phone: [{ id: "tap", name: "Tap", hold: "upright", spots: [{ kind: "button", x: 27, y: 18, w: 40, h: 11, text: "Free cells" }, { kind: "button", x: 73, y: 18, w: 40, h: 11, text: "Home" }, { kind: "tap", x: 36, y: 60, n: 1 }, { kind: "tap", x: 68, y: 50, n: 2 }], lines: ["Tap a card to pick it.", "Then tap where it should go. Tap a card twice to send it home."] }],
    computer: [{ keys: [], text: "Click a card, then where it should go. Double-click sends it home." }, { keys: ["Tab", "Enter"], text: "Do the same with the keyboard." }],
    special: [{ name: "Undo", text: "Take back as many moves as you like." }, { name: "Levels", text: "Classic has four free cells, Hard three, Expert two." }, { name: "Daily deal", text: "The same cards for everybody that day." }],
    friends: SAME,
  },
};
/** The guide of a game, or undefined for one that is only planned. */
export const guideOf = (id: GameId): Guide | undefined => (id === "draw" ? undefined : GUIDES[id]);
