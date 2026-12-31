/**
 * Wild: a colour-and-number card game for 2 to 8 people, with Wildcard's own
 * four suits and its own deck.
 *
 * Match the card on the pile by suit or by face, and be the first with no
 * cards. Every round after the first turns up a house rule, and later rounds
 * turn up more of them, so no two rounds play the same.
 *
 * Pure rules: the server runs them. The web app uses them only to draw cards
 * and to explain why one can't be played. A hand is only ever sent to its owner.
 */

export const SUITS = ["diamond", "petal", "wheel", "leaf"] as const;
export type Suit = 0 | 1 | 2 | 3;
export type Face = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "stop" | "turn" | "two" | "gift" | "wild" | "three" | "swirl";
export interface Card {
  id: number;
  /** null: a wild card. Whoever plays it names the suit. */
  suit: Suit | null;
  face: Face;
}

const SUITED: Array<[Face, number]> = [["1", 2], ["2", 2], ["3", 2], ["4", 2], ["5", 2], ["6", 2], ["7", 2], ["8", 2], ["9", 2], ["stop", 2], ["turn", 2], ["two", 2], ["gift", 1]];
const FREE: Array<[Face, number]> = [["wild", 5], ["three", 3], ["swirl", 2]];
/** All 110 cards. A card is known everywhere by its place in this list. */
export const DECK: Card[] = [];
for (const suit of [0, 1, 2, 3] as Suit[]) for (const [face, n] of SUITED) for (let i = 0; i < n; i++) DECK.push({ id: DECK.length, suit, face });
for (const [face, n] of FREE) for (let i = 0; i < n; i++) DECK.push({ id: DECK.length, suit: null, face });

export const HAND = 7;
/** What a card costs its owner when somebody else goes out. */
export const pointsOf = (id: number) => (DECK[id].suit === null ? 20 : /\d/.test(DECK[id].face) ? Number(DECK[id].face) : 10);
export const takes = (face: Face) => (face === "two" ? 2 : face === "three" ? 3 : 0);

export type House = "jump" | "sevens" | "storm" | "fog" | "heavy" | "flood" | "quick";
export const HOUSE: Record<House, { name: string; text: string }> = {
  jump: { name: "Jump in", text: "Hold exactly the same card as the one on the pile? Play it, even when it isn't your turn." },
  sevens: { name: "Lucky sevens", text: "Play a 7 and swap your whole hand with anyone." },
  storm: { name: "Storm", text: "The suit changes by itself after every sixth card." },
  fog: { name: "Fog", text: "Nobody can see how many cards the others hold." },
  heavy: { name: "Heavy cards", text: "Every Take card takes one more." },
  flood: { name: "Flood", text: "Can't play? Keep taking cards until you can, five at most." },
  quick: { name: "Quick hands", text: "Only 8 seconds for each turn." },
};
const FRIENDLY: House[] = ["jump", "sevens", "storm"];
const MEAN: House[] = ["heavy", "fog", "flood", "quick"];
export const STORM_EVERY = 6;

/** The house rules of a round. Level 0 has none, 1 has one, 2 has two, from 3 on there are three. `used` are the ones this room has just had. */
export function houseFor(level: number, rng: () => number, used: readonly House[] = []): House[] {
  const pick = (from: House[], n: number) => {
    const fresh = from.filter((h) => !used.includes(h)), old = from.filter((h) => used.includes(h)), out: House[] = [];
    while (out.length < n) { const pool = fresh.length ? fresh : old; out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]); }
    return out;
  };
  return level <= 0 ? [] : [...pick(FRIENDLY, 1), ...pick(MEAN, Math.min(2, level - 1))];
}

export interface WildState {
  hands: number[][];
  deck: number[];
  pile: number[];
  /** The suit to match: the top card's, or the one that was named. */
  suit: Suit;
  turn: number;
  dir: 1 | -1;
  /** Cards the player whose turn it is must take, or pass on with a Take card. */
  owed: number;
  /** The card just taken from the deck, which may still be played this turn. */
  drawn: number | null;
  house: House[];
  /** Who is down to one card and hasn't said so. */
  risk: number | null;
  said: boolean[];
  played: number;
  /** Turns in a row in which nothing could be played or taken. */
  stuck: number;
  turnNo: number;
  winner: number | null;
}

/** What just happened, for the table to show. */
export type WildEvent =
  | { what: "play"; seat: number; card: number; suit?: Suit; jump?: boolean }
  | { what: "take"; seat: number; n: number; why: "turn" | "owed" | "caught" }
  | { what: "gift"; seat: number; to: number }
  | { what: "swap"; seat: number; to: number }
  | { what: "skip"; seat: number }
  | { what: "swirl" }
  | { what: "storm"; suit: Suit }
  | { what: "said"; seat: number }
  | { what: "caught"; seat: number; by: number }
  | { what: "keep"; seat: number };

export type WildError = "over" | "not_your_turn" | "stale" | "not_yours" | "no_match" | "owed" | "taken" | "only_drawn" | "suit" | "who" | "gift" | "nothing";
export type Done = { ok: true; events: WildEvent[] } | { ok: false; error: WildError };
export interface PlayExtra {
  /** For a wild card: the suit you name. */
  suit?: number;
  /** For a gift, or a 7 with Lucky sevens: which seat. */
  to?: number;
  /** For a gift: which card. */
  give?: number;
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

export function newWild(seats: number, first: number, house: House[], rng: () => number): WildState {
  const deck = shuffle(DECK.map((c) => c.id), rng);
  const hands = Array.from({ length: seats }, () => deck.splice(-HAND));
  // The first card is always a plain number, so nobody loses a turn before the round begins.
  const at = deck.findIndex((id) => /\d/.test(DECK[id].face) && !(house.includes("sevens") && DECK[id].face === "7"));
  const top = deck.splice(at, 1)[0];
  return { hands, deck, pile: [top], suit: DECK[top].suit!, turn: first % seats, dir: 1, owed: 0, drawn: null, house, risk: null, said: hands.map(() => false), played: 0, stuck: 0, turnNo: 0, winner: null };
}

export const topOf = (s: Pick<WildState, "pile">) => DECK[s.pile[s.pile.length - 1]];
export const nextSeat = (s: Pick<WildState, "turn" | "dir" | "hands">, from = s.turn, steps = 1) => { const n = s.hands.length; return (((from + s.dir * steps) % n) + n) % n; };

/** Does this card fit on the pile? */
export function fits(card: Card, top: Card, suit: Suit, owed: number): boolean {
  if (owed) return takes(card.face) > 0;
  return card.suit === null || card.suit === suit || card.face === top.face;
}

/** What this seat may play now. Out of turn only with Jump in, and only the very same card. */
export function playable(s: WildState, seat: number): number[] {
  if (s.winner !== null) return [];
  const top = topOf(s);
  if (seat !== s.turn) return s.house.includes("jump") && top.suit !== null && top.suit === s.suit ? s.hands[seat].filter((id) => DECK[id].suit === top.suit && DECK[id].face === top.face) : [];
  if (s.drawn !== null) return fits(DECK[s.drawn], top, s.suit, s.owed) ? [s.drawn] : [];
  return s.hands[seat].filter((id) => fits(DECK[id], top, s.suit, s.owed));
}

/** Does playing this card need a choice first? */
export function asks(s: { house: House[] }, id: number, handSize: number): "suit" | "gift" | "swap" | null {
  const c = DECK[id];
  if (c.suit === null) return "suit";
  if (handSize <= 1) return null;
  if (c.face === "gift" && handSize >= 3) return "gift"; // with one card left there is nothing to give away
  if (c.face === "7" && s.house.includes("sevens")) return "swap";
  return null;
}

/** Takes up to n cards. The pile is shuffled back in when the deck runs out. */
function take(s: WildState, seat: number, n: number, rng: () => number): number[] {
  const got: number[] = [];
  while (got.length < n) {
    if (!s.deck.length) {
      if (s.pile.length < 2) break;
      const top = s.pile.pop()!;
      s.deck = shuffle(s.pile, rng);
      s.pile = [top];
    }
    got.push(s.deck.pop()!);
  }
  s.hands[seat].push(...got);
  if (s.hands[seat].length > 1) { s.said[seat] = false; if (s.risk === seat) s.risk = null; }
  return got;
}

function advance(s: WildState, steps = 1) {
  s.turn = nextSeat(s, s.turn, steps);
  s.drawn = null;
}

export function play(s: WildState, seat: number, id: number, extra: PlayExtra, rng: () => number, turnNo?: number): Done {
  const no = (error: WildError): Done => ({ ok: false, error });
  if (s.winner !== null) return no("over");
  if (turnNo !== undefined && turnNo !== s.turnNo) return no("stale");
  const hand = s.hands[seat];
  if (!hand?.includes(id)) return no("not_yours");
  const jump = seat !== s.turn;
  if (!playable(s, seat).includes(id)) return no(jump ? "not_your_turn" : s.drawn !== null ? "only_drawn" : s.owed ? "owed" : "no_match");
  const card = DECK[id], n = s.hands.length, ask = asks(s, id, hand.length);
  if (card.suit === null && ![0, 1, 2, 3].includes(extra.suit as number)) return no("suit");
  if ((ask === "gift" || ask === "swap") && !(Number.isInteger(extra.to) && extra.to! >= 0 && extra.to! < n && extra.to !== seat)) return no("who");
  if (ask === "gift" && (extra.give === id || !hand.includes(extra.give as number))) return no("gift");

  const events: WildEvent[] = [];
  // Whoever was at risk has got away with it: somebody has moved on.
  if (s.risk !== null && s.risk !== seat) s.risk = null;
  s.turnNo += 1;
  s.played += 1;
  s.stuck = 0;
  s.turn = seat;
  s.drawn = null;
  hand.splice(hand.indexOf(id), 1);
  s.pile.push(id);
  s.suit = card.suit ?? (extra.suit as Suit);
  events.push({ what: "play", seat, card: id, ...(card.suit === null ? { suit: s.suit } : {}), ...(jump ? { jump } : {}) });
  if (!hand.length) {
    s.winner = seat;
    s.owed = 0;
    return { ok: true, events };
  }

  let steps = 1;
  if (takes(card.face)) s.owed += takes(card.face) + (s.house.includes("heavy") ? 1 : 0);
  if (card.face === "stop") { events.push({ what: "skip", seat: nextSeat(s) }); steps = 2; }
  if (card.face === "turn") { s.dir = s.dir === 1 ? -1 : 1; if (n === 2) { events.push({ what: "skip", seat: nextSeat(s) }); steps = 2; } }
  if (ask === "gift") {
    hand.splice(hand.indexOf(extra.give!), 1);
    s.hands[extra.to!].push(extra.give!);
    s.said[extra.to!] = false;
    events.push({ what: "gift", seat, to: extra.to! });
  }
  if (ask === "swap") { [s.hands[seat], s.hands[extra.to!]] = [s.hands[extra.to!], s.hands[seat]]; events.push({ what: "swap", seat, to: extra.to! }); }
  if (card.face === "swirl") {
    s.hands = s.hands.map((_, i) => s.hands[nextSeat(s, i, -1)]);
    events.push({ what: "swirl" });
  }
  // A hand that moved belongs to somebody new, who hasn't said anything yet. Only the player who played can be caught.
  if (ask === "swap" || card.face === "swirl") s.said = s.hands.map((h) => h.length === 1);
  else if (hand.length > 1) s.said[seat] = false;
  s.risk = s.hands[seat].length === 1 && !s.said[seat] ? seat : null;
  if (s.house.includes("storm") && s.played % STORM_EVERY === 0) {
    s.suit = ((s.suit + 1 + Math.floor(rng() * 3)) % 4) as Suit;
    events.push({ what: "storm", suit: s.suit });
  }
  advance(s, steps);
  return { ok: true, events };
}

/** Takes what is owed, or one card. A card that fits may be played at once. */
export function draw(s: WildState, seat: number, rng: () => number, turnNo?: number): Done {
  if (s.winner !== null) return { ok: false, error: "over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== undefined && turnNo !== s.turnNo) return { ok: false, error: "stale" };
  if (s.drawn !== null) return { ok: false, error: "taken" };
  s.risk = null;
  s.turnNo += 1;
  if (s.owed) {
    const n = take(s, seat, s.owed, rng).length;
    s.owed = 0;
    s.stuck = 0;
    advance(s);
    return { ok: true, events: [{ what: "take", seat, n, why: "owed" }] };
  }
  let n = 0, last: number | null = null;
  do {
    const got = take(s, seat, 1, rng);
    if (!got.length) break;
    n += 1;
    last = got[0];
  } while (s.house.includes("flood") && n < 5 && !fits(DECK[last], topOf(s), s.suit, 0));
  s.stuck = n ? 0 : s.stuck + 1;
  if (last !== null && fits(DECK[last], topOf(s), s.suit, 0)) s.drawn = last;
  else advance(s);
  return { ok: true, events: [{ what: "take", seat, n, why: "turn" }] };
}

/** Keeps the card that was just taken, and ends the turn. */
export function keep(s: WildState, seat: number, turnNo?: number): Done {
  if (s.winner !== null) return { ok: false, error: "over" };
  if (seat !== s.turn) return { ok: false, error: "not_your_turn" };
  if (turnNo !== undefined && turnNo !== s.turnNo) return { ok: false, error: "stale" };
  if (s.drawn === null) return { ok: false, error: "nothing" };
  s.turnNo += 1;
  advance(s);
  return { ok: true, events: [{ what: "keep", seat }] };
}

/** "Last card!": on your turn with two cards, or with one card before somebody catches you. */
export function say(s: WildState, seat: number): Done {
  if (s.winner !== null || s.said[seat]) return { ok: false, error: "nothing" };
  const n = s.hands[seat]?.length;
  if (!(n === 1 || (n === 2 && seat === s.turn && playable(s, seat).length))) return { ok: false, error: "nothing" };
  s.said[seat] = true;
  if (s.risk === seat) s.risk = null;
  return { ok: true, events: [{ what: "said", seat }] };
}

export const CAUGHT = 2;
/** Somebody forgot to say it. The first to notice makes them take two. */
export function catchOut(s: WildState, by: number, rng: () => number): Done {
  if (s.winner !== null || s.risk === null || s.risk === by) return { ok: false, error: "nothing" };
  const seat = s.risk;
  s.risk = null;
  const n = take(s, seat, CAUGHT, rng).length;
  return { ok: true, events: [{ what: "caught", seat, by }, { what: "take", seat, n, why: "caught" }] };
}

export const scoreOf = (hand: number[]) => hand.reduce((a, id) => a + pointsOf(id), 0);

/* ---------------- computers ---------------- */

export type Level = "easy" | "medium" | "hard";
export interface Choice { id: number; extra: PlayExtra }

/** A computer's move, from its own hand and what everybody can see. null: take a card (or keep the one just taken). */
export function choose(s: WildState, seat: number, level: Level, rng: () => number): Choice | null {
  const can = playable(s, seat), hand = s.hands[seat];
  if (!can.length) return null;
  const counts = s.hands.map((h) => h.length), n = s.hands.length, next = nextSeat(s, seat);
  const others = counts.map((c, i) => [c, i] as const).filter(([, i]) => i !== seat).sort((a, b) => a[0] - b[0]);
  const fewest = others[0];
  const rest = (id: number) => hand.filter((x) => x !== id);
  const bestSuit = (cards: number[]) => {
    const c = [0, 0, 0, 0];
    for (const x of cards) if (DECK[x].suit !== null) c[DECK[x].suit!] += 1;
    return c.indexOf(Math.max(...c)) as Suit;
  };
  const extraFor = (id: number): PlayExtra => {
    const left = rest(id), ask = asks(s, id, hand.length);
    if (ask === "suit") return { suit: level === "easy" && rng() < 0.5 ? Math.floor(rng() * 4) : bestSuit(left) };
    // Away goes the dearest card that isn't a wild one, to whoever is closest to winning.
    if (ask === "gift") return { to: level === "easy" ? others[Math.floor(rng() * others.length)][1] : fewest[1], give: [...left].sort((a, b) => Number(DECK[a].suit === null) - Number(DECK[b].suit === null) || pointsOf(b) - pointsOf(a))[0] };
    if (ask === "swap") return { to: fewest[1] };
    return {};
  };
  if (level === "easy" && rng() < 0.6) { const id = can[Math.floor(rng() * can.length)]; return { id, extra: extraFor(id) }; }
  const value = (id: number) => {
    const c = DECK[id], left = rest(id);
    if (!left.length) return 1000;
    let v = c.suit === null ? -8 : pointsOf(id) * 0.4;
    v += left.filter((x) => DECK[x].suit !== null && DECK[x].suit === (c.suit ?? bestSuit(left))).length * 1.5; // something to follow with
    const danger = counts[next] <= 2 ? 10 : counts[next] <= 4 ? 3 : 0;
    if (takes(c.face) || c.face === "stop") v += danger + (level === "hard" ? 1 : 0);
    if (c.face === "turn") v += n > 2 && level === "hard" ? (counts[nextSeat(s, seat, -1)] > counts[next] ? 4 : -4) : 1;
    if (c.face === "gift") v += 4;
    if (c.face === "swirl") v += (left.length - counts[nextSeat(s, seat, -1)]) * 4;
    if (c.face === "7" && s.house.includes("sevens")) v += (left.length - fewest[0]) * 4;
    return v + rng() * (level === "hard" ? 0.5 : 3);
  };
  const id = can.map((x) => [value(x), x] as const).sort((a, b) => b[0] - a[0])[0][1];
  // A free card is worth keeping while nobody is close to winning and there is time.
  if (level === "hard" && DECK[id].suit === null && !s.owed && s.drawn !== null && hand.length < 5 && fewest[0] > 3) return null;
  return { id, extra: extraFor(id) };
}
/** How often a computer remembers to say "Last card!", and notices that somebody else forgot. */
export const MEMORY: Record<Level, { says: number; catches: number }> = { easy: { says: 0.65, catches: 0.25 }, medium: { says: 0.88, catches: 0.5 }, hard: { says: 1, catches: 0.75 } };
