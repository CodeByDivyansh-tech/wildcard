import { standings as computeStandings, type PartyRound, type PartyState } from "@toli/shared";
import { gameById } from "../data/games";
import type { RoomState } from "../room/types";

export type Person = PartyState["people"][string] & { id: string; isYou: boolean };

/** Everyone in the party, including people who have left (marked `gone`). */
export function person(room: RoomState, id: string): Person {
  const live = room.players.find((p) => p.id === id);
  const kept = room.party?.people[id];
  return {
    id,
    name: live?.name ?? kept?.name ?? "Player",
    face: live?.face ?? kept?.face ?? "smile",
    color: live?.color ?? kept?.color ?? 1,
    isBot: live?.isBot ?? kept?.isBot ?? false,
    gone: !live || !!kept?.gone,
    isYou: !!live?.isYou,
  };
}

export const winnersOf = (r: PartyRound) => (r.placings ?? []).filter((p) => p.place === 1).map((p) => p.playerId);

/** Standings before the most recent finished game, to show who moved up. */
export function previousRanks(party: PartyState): Record<string, number> {
  const lastDone = [...party.rounds.keys()].filter((i) => party.rounds[i].status === "done").pop();
  if (lastDone === undefined) return {};
  // After the first game everyone was level on 0, so there is no "movement" to show yet.
  if (party.rounds.filter((r) => r.status === "done").length < 2) return {};
  const before = party.rounds.map((r, i) => (i === lastDone ? { ...r, status: "pending" as const } : r));
  return Object.fromEntries(computeStandings(before, Object.keys(party.people)).map((s) => [s.playerId, s.rank]));
}

export const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

/** A plain-text recap for the group chat. */
export function recapText(room: RoomState, link: string): string {
  const p = room.party!;
  const name = (id: string) => person(room, id).name;
  const champs = p.standings.filter((s) => s.rank === 1);
  const lines = [
    `🏆 ${p.title} · Wildcard Game Party`,
    champs.length > 1 ? `Joint champions: ${champs.map((c) => name(c.playerId)).join(" & ")} (${champs[0].points} pts)` : champs[0] ? `Champion: ${name(champs[0].playerId)} (${champs[0].points} pts)` : "No games finished",
    "",
    ...p.standings.map((s) => `${s.rank}. ${name(s.playerId)} · ${s.points} pts`),
    "",
    "Games:",
    ...p.rounds.map((r, i) => {
      const g = gameById(r.game).name;
      if (r.status === "done") return `${i + 1}. ${g}: ${winnersOf(r).map(name).join(" & ") || "—"} won`;
      return `${i + 1}. ${g}: ${r.status === "skipped" ? "skipped" : "stopped"}${r.reason ? ` (${r.reason})` : ""}`;
    }),
  ];
  if (p.awards.length) {
    lines.push("", "Awards:");
    for (const a of p.awards.filter((x) => x.id !== "champion")) lines.push(`${a.title}: ${a.playerIds.map(name).join(" & ")} (${a.detail})`);
  }
  lines.push("", `Rematch in room ${room.code}: ${link}`);
  return lines.join("\n");
}
