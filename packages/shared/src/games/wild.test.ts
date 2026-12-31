import { describe, expect, it } from "vitest";
import { mulberry32 } from "./rng";
import * as W from "./wild";

const id = (suit: number | null, face: W.Face, nth = 0) => W.DECK.filter((c) => c.suit === suit && c.face === face)[nth].id;
/** A table with chosen hands. Everything else is in the deck. */
function table(hands: number[][], top: number, over: Partial<W.WildState> = {}): W.WildState {
  const used = new Set([...hands.flat(), top]);
  return { ...W.newWild(hands.length, 0, [], mulberry32(1)), hands: hands.map((h) => [...h]), pile: [top], suit: W.DECK[top].suit!, turn: 0, deck: W.DECK.map((c) => c.id).filter((x) => !used.has(x)), ...over };
}
const rng = mulberry32(5);
const all = (s: W.WildState) => [...s.hands.flat(), ...s.deck, ...s.pile].sort((a, b) => a - b);
const full = W.DECK.map((c) => c.id);

describe("Wild", () => {
  it("deals 7 cards each from 110, and starts on a plain number", () => {
    expect(W.DECK).toHaveLength(110);
    for (let i = 0; i < 60; i++) {
      const s = W.newWild(2 + (i % 7), i, W.houseFor(i % 5, mulberry32(i)), mulberry32(i));
      expect(s.hands.every((h) => h.length === 7)).toBe(true);
      expect(W.topOf(s).face).toMatch(/\d/);
      expect(all(s)).toEqual(full);
    }
  });

  it("a card must match the suit or the face; a wild card always fits and names the suit", () => {
    const s = table([[id(1, "5"), id(0, "9"), id(2, "3"), id(null, "wild")], [id(3, "1"), id(3, "2")]], id(0, "5"));
    expect(W.playable(s, 0)).toEqual([id(1, "5"), id(0, "9"), id(null, "wild")]);
    expect(W.play(s, 0, id(2, "3"), {}, rng)).toEqual({ ok: false, error: "no_match" });
    expect(W.play(s, 1, id(3, "1"), {}, rng)).toEqual({ ok: false, error: "not_your_turn" });
    expect(W.play(s, 0, id(3, "7"), {}, rng)).toEqual({ ok: false, error: "not_yours" });
    expect(W.play(s, 0, id(null, "wild"), {}, rng)).toEqual({ ok: false, error: "suit" });
    expect(W.play(s, 0, id(null, "wild"), { suit: 3 }, rng).ok).toBe(true);
    expect([s.suit, s.turn]).toEqual([3, 1]);
    expect(W.playable(s, 1)).toHaveLength(2);
  });

  it("Stop skips, Turn changes direction, and with two players both give another turn", () => {
    const filler = [id(3, "1"), id(3, "2"), id(3, "3")];
    const four = (c: number) => { const s = table([[c, ...filler], [id(1, "1"), id(1, "2")], [id(1, "3"), id(1, "4")], [id(1, "5"), id(1, "6")]], id(0, "4")); W.play(s, 0, c, {}, rng); return s; };
    expect(four(id(0, "stop")).turn).toBe(2);
    expect(four(id(0, "turn")).turn).toBe(3);
    for (const f of ["stop", "turn"] as const) {
      const s = table([[id(0, f), ...filler], [id(1, "1"), id(1, "2")]], id(0, "4"));
      W.play(s, 0, id(0, f), {}, rng);
      expect(s.turn).toBe(0);
    }
  });

  it("Take cards add up and are passed on until somebody can't answer", () => {
    const s = table([[id(0, "two"), id(3, "1"), id(3, "2")], [id(2, "two"), id(3, "3"), id(3, "4")], [id(null, "three"), id(3, "5"), id(3, "6")], [id(0, "1"), id(0, "2")]], id(0, "4"));
    W.play(s, 0, id(0, "two"), {}, rng);
    expect(W.play(s, 1, id(3, "3"), {}, rng)).toEqual({ ok: false, error: "owed" });
    W.play(s, 1, id(2, "two"), {}, rng);
    W.play(s, 2, id(null, "three"), { suit: 0 }, rng);
    expect(s.owed).toBe(7);
    expect(W.playable(s, 3)).toEqual([]);
    W.draw(s, 3, rng);
    expect([s.hands[3].length, s.owed, s.turn]).toEqual([9, 0, 0]);
    expect(all(s)).toEqual(full);
  });

  it("a taken card can be played at once or kept, and nothing else can", () => {
    const s = table([[id(1, "1"), id(1, "2")], [id(1, "3"), id(1, "4")]], id(0, "5"));
    s.deck = [...s.deck.filter((x) => x !== id(0, "8")), id(0, "8")];
    W.draw(s, 0, rng);
    expect([s.drawn, s.turn]).toEqual([id(0, "8"), 0]);
    expect(W.draw(s, 0, rng)).toEqual({ ok: false, error: "taken" });
    const t = structuredClone(s);
    W.keep(s, 0);
    expect(s.turn).toBe(1);
    W.play(t, 0, id(0, "8"), {}, rng);
    expect(t.turn).toBe(1);
  });

  it("a gift goes to the person you choose, and only when a card is left for you", () => {
    const s = table([[id(0, "gift"), id(1, "9"), id(1, "8")], [id(3, "3"), id(3, "4")], [id(3, "5"), id(3, "6")]], id(0, "4"));
    expect(W.play(s, 0, id(0, "gift"), { to: 0, give: id(1, "9") }, rng)).toEqual({ ok: false, error: "who" });
    expect(W.play(s, 0, id(0, "gift"), { to: 2, give: id(3, "3") }, rng)).toEqual({ ok: false, error: "gift" });
    expect(W.play(s, 0, id(0, "gift"), { to: 2, give: id(1, "9") }, rng).ok).toBe(true);
    expect(s.hands[2]).toContain(id(1, "9"));
    expect(s.hands[0]).toEqual([id(1, "8")]);
    const two = table([[id(0, "gift"), id(1, "9")], [id(3, "3"), id(3, "4")]], id(0, "4"));
    expect(W.play(two, 0, id(0, "gift"), {}, rng).ok).toBe(true);
    expect(two.hands[0]).toEqual([id(1, "9")]);
  });

  it("forgetting Last card costs two, but only until the next player moves", () => {
    const start = () => table([[id(0, "1"), id(1, "9")], [id(0, "3"), id(0, "6"), id(0, "7")], [id(3, "5"), id(3, "6")]], id(0, "4"));
    const forgot = start();
    W.play(forgot, 0, id(0, "1"), {}, rng);
    expect(forgot.risk).toBe(0);
    expect(W.catchOut(forgot, 0, rng).ok).toBe(false);
    expect(W.catchOut(forgot, 2, rng).ok).toBe(true);
    expect(forgot.hands[0]).toHaveLength(3);
    expect(W.catchOut(forgot, 1, rng).ok).toBe(false);

    const before = start();
    expect(W.say(before, 1).ok).toBe(false); // three cards, and not their turn
    expect(W.say(before, 0).ok).toBe(true);
    W.play(before, 0, id(0, "1"), {}, rng);
    expect(before.risk).toBeNull();

    const late = start();
    W.play(late, 0, id(0, "1"), {}, rng);
    W.play(late, 1, id(0, "3"), {}, rng);
    expect(late.risk).toBeNull();
  });

  it("house rules: jump in, lucky sevens, storm, heavy, flood", () => {
    const j = table([[id(1, "1"), id(1, "2")], [id(3, "3"), id(3, "4")], [id(0, "4", 1), id(3, "6")]], id(0, "4"), { house: ["jump"] });
    expect(W.playable(j, 2)).toEqual([id(0, "4", 1)]);
    expect(W.play(j, 2, id(0, "4", 1), {}, rng).ok).toBe(true);
    expect(j.turn).toBe(0);

    const mine = [id(0, "7"), id(1, "1"), id(1, "2"), id(1, "3")], yours = [id(3, "3")];
    const s = table([mine, yours], id(0, "4"), { house: ["sevens"] });
    W.play(s, 0, id(0, "7"), { to: 1 }, rng);
    expect(s.hands).toEqual([[id(3, "3")], [id(1, "1"), id(1, "2"), id(1, "3")]]);

    const st = table([[id(0, "1"), id(1, "1"), id(1, "2")], [id(3, "3"), id(3, "4")]], id(0, "4"), { house: ["storm"], played: W.STORM_EVERY - 1 });
    W.play(st, 0, id(0, "1"), {}, rng);
    expect(st.suit).not.toBe(0);

    const h = table([[id(0, "two"), id(1, "1"), id(1, "2")], [id(3, "3"), id(3, "4")]], id(0, "4"), { house: ["heavy"] });
    W.play(h, 0, id(0, "two"), {}, rng);
    expect(h.owed).toBe(3);

    const f = table([[id(1, "1"), id(1, "2")], [id(3, "3"), id(3, "4")]], id(0, "4"), { house: ["flood"] });
    f.deck = [id(0, "9"), id(3, "1"), id(3, "2")];
    W.draw(f, 0, rng);
    expect([f.hands[0].length, f.drawn]).toEqual([5, id(0, "9")]);
  });

  it("later rounds have more house rules, and new ones before old ones", () => {
    for (let i = 0; i < 40; i++) {
      const r = mulberry32(i);
      expect([0, 1, 2, 3, 9].map((l) => W.houseFor(l, r).length)).toEqual([0, 1, 2, 3, 3]);
      const one = W.houseFor(2, r), two = W.houseFor(2, r, one);
      expect(two.some((h) => one.includes(h))).toBe(false);
    }
  });

  it("the deck never runs dry and no card is ever lost: 600 whole rounds by computers", () => {
    for (let g = 0; g < 600; g++) {
      const r = mulberry32(g + 1), n = 2 + (g % 7), s = W.newWild(n, g, W.houseFor(g % 5, r), r);
      let t = 0;
      while (s.winner === null && s.stuck <= n && t++ < 2000) {
        const c = W.choose(s, s.turn, (["easy", "medium", "hard"] as const)[g % 3], r), seat = s.turn;
        const d = c ? W.play(s, seat, c.id, c.extra, r) : s.drawn !== null ? W.keep(s, seat) : W.draw(s, seat, r);
        expect(d.ok).toBe(true);
        if (t % 9 === 0) expect(all(s)).toEqual(full);
      }
      expect(s.winner).not.toBeNull();
      expect(s.hands[s.winner!]).toHaveLength(0);
    }
  });
});
