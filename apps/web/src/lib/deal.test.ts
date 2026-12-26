import { describe, expect, it } from "vitest";
import { validatePlaylist } from "@toli/shared";
import { gameById } from "../data/games";
import { FIRST_HAND, dealHand } from "./deal";

describe("dealing a hand of games", () => {
  it("starts with a hand four friends can play", () => {
    expect(validatePlaylist(FIRST_HAND, 4)).toEqual([]);
  });
  it("always deals three playable games from three families, never the same hand again", () => {
    let last = FIRST_HAND;
    for (let i = 0; i < 300; i++) {
      const hand = dealHand(last);
      expect(new Set(hand).size).toBe(3);
      expect(new Set(hand.map((g) => gameById(g).family)).size).toBe(3);
      expect(validatePlaylist(hand, 4)).toEqual([]);
      expect([...hand].sort()).not.toEqual([...last].sort());
      last = hand;
    }
  });
});
