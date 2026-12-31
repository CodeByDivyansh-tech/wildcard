import { z } from "zod";
import { CAR_MODELS, EMOJIS, QUICK_LINES, Race, type ClientMessage } from "@toli/shared";

/** Every client message is checked against this before the room looks at it. */
export const gameId = z.enum(["ludo", "race", "pool", "carrom", "snakes", "quiz", "imposter", "four", "clash", "runner", "freecell", "memory", "tiles", "golf", "rumble", "sky", "wild", "draw"]);
const quizCat = z.enum(["cricket", "bollywood", "gk", "science", "tech", "culture"]);
const turnNo = z.number().int().min(0).max(1_000_000);

const spot = z.union([
  z.object({ k: z.literal("col"), i: z.number().int().min(0).max(7) }),
  z.object({ k: z.literal("cell"), i: z.number().int().min(0).max(3) }),
  z.object({ k: z.literal("home") }),
]);
const finite = z.number().finite();
/** Challenge results: bounded so a huge message can't tie up the server. */
const submission = z.discriminatedUnion("game", [
  z.object({ game: z.literal("runner"), inputs: z.array(z.object({ t: z.number().int().min(0).max(60 * 200), a: z.enum(["L", "R", "J", "S"]) })).max(4000), rules: z.number().int().optional() }),
  z.object({ game: z.literal("freecell"), moves: z.array(z.object({ from: spot, to: spot, n: z.number().int().min(1).max(13) })).max(1500), cells: z.number().int().min(2).max(4).optional() }),
  z.object({ game: z.literal("tiles"), picks: z.array(z.number().int().min(0).max(200)).max(200), level: z.number().int().min(1).max(999).optional() }),
  z.object({ game: z.literal("golf"), shots: z.array(z.array(z.object({ dx: finite.min(-1000).max(1000), dy: finite.min(-1000).max(1000), power: finite.min(0).max(1) })).max(8)).max(6) }),
]);

export const clientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ready"), ready: z.boolean() }),
  z.object({ type: z.literal("select"), game: gameId }),
  z.object({
    type: z.literal("settings"),
    settings: z.object({
      ludoTokens: z.union([z.literal(2), z.literal(4)]).optional(),
      botLevel: z.enum(["easy", "medium", "hard"]).optional(),
      raceTrack: z.enum(["random", ...Race.TRACK_IDS] as ["random", ...Race.TrackId[]]).optional(),
      raceLaps: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
      quizCategories: z.array(quizCat).min(1).max(6).optional(),
      quizRounds: z.union([z.literal(5), z.literal(8), z.literal(10)]).optional(),
      imposters: z.union([z.literal(1), z.literal(2)]).optional(),
      rumbleFill: z.boolean().optional(),
      skyMode: z.enum(["speed", "armed"]).optional(),
      skyFill: z.boolean().optional(),
      wildRounds: z.union([z.literal(1), z.literal(3)]).optional(),
      wildHouse: z.boolean().optional(),
    }),
  }),
  z.object({ type: z.literal("addBot") }),
  z.object({ type: z.literal("removeBot"), id: z.string().max(40) }),
  z.object({ type: z.literal("kick"), id: z.string().max(40) }),
  z.object({ type: z.literal("transferHost"), id: z.string().max(40) }),
  z.object({ type: z.literal("closeRoom") }),
  z.object({ type: z.literal("car"), model: z.enum(CAR_MODELS as [string, ...string[]]), color: z.number().int().min(1).max(8) }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("rematch") }),
  z.object({ type: z.literal("lobby") }),
  z.object({ type: z.literal("partySetup"), title: z.string().max(60), queue: z.array(gameId).max(6), targetMinutes: z.number().int().min(5).max(240) }),
  z.object({ type: z.literal("startParty") }),
  z.object({ type: z.literal("nextParty") }),
  z.object({ type: z.literal("skipParty") }),
  z.object({ type: z.literal("endParty") }),
  z.object({ type: z.literal("replayParty"), queue: z.array(gameId).min(2).max(6).optional() }),
  z.object({ type: z.literal("askVote"), open: z.boolean() }),
  z.object({ type: z.literal("vote"), game: gameId.nullable() }),
  z.object({ type: z.literal("react"), emoji: z.enum(EMOJIS as [string, ...string[]]) }),
  z.object({ type: z.literal("chat"), text: z.enum(QUICK_LINES as [string, ...string[]]) }),
  z.object({ type: z.literal("four.drop"), col: z.number().int().min(0).max(6), turnNo }),
  z.object({ type: z.literal("clash.tap"), round: z.number().int().min(1).max(10), ms: z.number().min(0).max(10_000).optional() }),
  z.object({ type: z.literal("clash.pick"), round: z.number().int().min(1).max(10), choice: z.number().int().min(0).max(19), ms: z.number().min(0).max(10_000).optional() }),
  z.object({ type: z.literal("ludo.roll"), turnNo }),
  z.object({ type: z.literal("ludo.move"), token: z.number().int().min(0).max(3), turnNo }),
  z.object({ type: z.literal("race.reset") }),
  z.object({ type: z.literal("race.ready") }),
  z.object({ type: z.literal("sky.ready") }),
  z.object({ type: z.literal("wild.play"), card: z.number().int().min(0).max(109), suit: z.number().int().min(0).max(3).optional(), to: z.number().int().min(0).max(7).optional(), give: z.number().int().min(0).max(109).optional(), turnNo: z.number().int() }),
  z.object({ type: z.literal("wild.draw"), turnNo: z.number().int() }),
  z.object({ type: z.literal("wild.keep"), turnNo: z.number().int() }),
  z.object({ type: z.literal("wild.say") }),
  z.object({ type: z.literal("wild.catch") }),
  z.object({ type: z.literal("rumble.ready"), round: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal("snakes.roll"), turnNo }),
  z.object({ type: z.literal("snakes.choose"), which: z.union([z.literal(0), z.literal(1)]), turnNo }),
  z.object({
    type: z.literal("carrom.shot"),
    shot: z.object({ pos: z.number().min(-1).max(1), angle: z.number().min(-1.5).max(1.5), power: z.number().min(0.05).max(1) }),
    turnNo,
  }),
  z.object({
    type: z.literal("pool.shot"),
    shot: z.object({
      dx: z.number().min(-1e4).max(1e4),
      dy: z.number().min(-1e4).max(1e4),
      power: z.number().min(0.02).max(1),
      a: z.number().min(-0.5).max(0.5),
      b: z.number().min(-0.5).max(0.5),
      cue: z.object({ x: z.number().min(-100).max(2100), y: z.number().min(-100).max(1100) }).optional(),
    }),
    turnNo,
  }),
  z.object({ type: z.literal("quiz.answer"), index: z.number().int().min(0).max(50), choice: z.number().int().min(0).max(3) }),
  z.object({ type: z.literal("imposter.clue"), text: z.string().max(60) }),
  z.object({ type: z.literal("imposter.vote"), target: z.string().max(40) }),
  z.object({ type: z.literal("imposter.next") }),
  z.object({ type: z.literal("challenge.submit"), sub: submission }),
  z.object({ type: z.literal("challenge.flip"), i: z.number().int().min(0).max(63) }),
]);

/** A playlist sent with "create room" from the home-page builder. */
export const partyDraft = z.object({
  title: z.string().trim().max(40),
  queue: z.array(gameId).min(2).max(6),
  targetMinutes: z.number().int().min(5).max(240),
});

export type ValidMessage = z.infer<typeof clientMessage>;
// Compile-time check that the schema covers the shared protocol.
export type _Covers = ClientMessage extends ValidMessage ? true : never;

export const joinOptions = z.object({
  name: z.string().min(1).max(32),
  face: z.enum(["smile", "grin", "wink", "cool", "wow", "sleepy", "cheeky", "starry", "calm", "laugh", "shy", "boss"]),
  guestId: z.string().regex(/^[a-zA-Z0-9_-]{16,64}$/),
  password: z.string().max(40).optional(),
});
