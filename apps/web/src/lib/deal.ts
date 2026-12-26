import { partyFit, recommend } from "@toli/shared";
import { GAMES, gameById, type GameId } from "../data/games";

/** The hand every visitor sees first. */
export const FIRST_HAND: GameId[] = ["race", "carrom", "ludo"];

/**
 * Deal three different games that the group can play in a row, from three
 * different families so the evening has some variety. Never the same hand twice running.
 */
export function dealHand(previous: GameId[], players = 4, random: () => number = Math.random): GameId[] {
  const live = GAMES.filter((g) => g.status === "live" && g.modes.includes("party") && !partyFit(g.id, players));
  for (let tries = 0; tries < 60; tries++) {
    const deck = [...live].sort(() => random() - 0.5);
    const hand: GameId[] = [];
    for (const g of deck) {
      if (hand.length < 3 && !hand.some((h) => gameById(h).family === g.family)) hand.push(g.id);
    }
    const same = hand.every((g) => previous.includes(g));
    if (hand.length === 3 && !same) return hand;
  }
  // A big group may not have three families to choose from.
  return players === 4 ? FIRST_HAND : recommend(players, 30, "mixed").games;
}
