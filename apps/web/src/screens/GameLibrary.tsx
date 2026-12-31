import { incompatibility } from "@toli/shared";
import { GameCard } from "../design/GameCard";
import { GAMES, type GameId, type GameMeta } from "../data/games";

/** Why a game can't be picked right now, if it can't. */
export function unavailableReason(g: GameMeta, players: number, inParty = false): string | undefined {
  if (g.status === "soon") return "Next planned";
  if (inParty) return incompatibility(g.id, players) ?? undefined;
  return undefined;
}

/** Game picker used in the lobby (one game) and Party Mode (a playlist). */
export function GameGrid({
  selected,
  onSelect,
  mode,
  players,
  inParty,
  orderOf,
}: {
  selected: GameId[];
  onSelect: (id: GameId) => void;
  mode: "single" | "multi";
  players: number;
  inParty?: boolean;
  orderOf?: (id: GameId) => number | undefined;
}) {
  const live = GAMES.filter((g) => !unavailableReason(g, players, inParty));
  const soon = GAMES.filter((g) => g.status === "soon");
  return (
    <div className="flex flex-col gap-4">
      <div role={mode === "single" ? "radiogroup" : "group"} aria-label="Games" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {live.map((g) => (
          <GameCard key={g.id} game={g} compact mode={mode} selected={selected.includes(g.id)} order={orderOf?.(g.id)} onSelect={() => onSelect(g.id)} />
        ))}
      </div>
      <p className="text-sm text-ink-3">Next planned: {soon.map((g) => g.name).join(", ")}.</p>
    </div>
  );
}
