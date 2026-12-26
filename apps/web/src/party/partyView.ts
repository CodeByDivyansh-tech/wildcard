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

/** The table before the most recent finished game: where everyone stood, so rows can move to where they stand now. */
export function previousTable(party: PartyState): Record<string, { index: number; rank: number; points: number }> {
  const lastDone = [...party.rounds.keys()].filter((i) => party.rounds[i].status === "done").pop();
  if (lastDone === undefined) return {};
  const before = party.rounds.map((r, i) => (i === lastDone ? { ...r, status: "pending" as const } : r));
  return Object.fromEntries(computeStandings(before, Object.keys(party.people), Object.keys(party.people).filter((id) => party.people[id].isBot)).map((s, index) => [s.playerId, { index, rank: s.rank, points: s.points }]));
}

export const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

export const championsOf = (p: PartyState) => p.standings.filter((s) => s.rank === 1 && s.points > 0);

/** Everyone who played shared first place. */
export const isDraw = (r: PartyRound) => !!r.placings?.length && r.placings.every((p) => p.place === 1);

/** One good thing each person did tonight: a win if they have one, otherwise their best place. */
export function bestMoment(party: PartyState, id: string): string | null {
  const mine = party.rounds.flatMap((r) => {
    const pl = r.status === "done" ? r.placings?.find((x) => x.playerId === id) : undefined;
    return pl ? [{ game: gameById(r.game).name, place: pl.place, points: pl.points, draw: isDraw(r) }] : [];
  });
  if (!mine.length) return null;
  // A game everyone drew is nobody's win.
  const real = mine.filter((x) => !x.draw);
  if (!real.length) return `Drew ${mine[0].game}`;
  const top = Math.min(...real.map((x) => x.place));
  const best = real.filter((x) => x.place === top).sort((a, b) => b.points - a.points).map((x) => x.game);
  const games = best.length > 1 ? `${best.slice(0, -1).join(", ")} and ${best.at(-1)}` : best[0];
  return top === 1 ? `Won ${games}` : `${ordinal(top)} in ${games}`;
}

/** A plain-text recap for the group chat. */
export function recapText(room: RoomState, link: string): string {
  const p = room.party!;
  const name = (id: string) => person(room, id).name;
  const champs = championsOf(p);
  const lines = [
    `🏆 ${p.title} · Wildcard Game Party`,
    champs.length > 1 ? `Joint champions: ${champs.map((c) => name(c.playerId)).join(" & ")} (${champs[0].points} pts)` : champs[0] ? `Champion: ${name(champs[0].playerId)} (${champs[0].points} pts)` : "No games finished",
    "",
    ...p.standings.map((s) => `${s.rank || "CPU"}${s.rank ? "." : ""} ${name(s.playerId)} · ${s.points} pts`),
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
