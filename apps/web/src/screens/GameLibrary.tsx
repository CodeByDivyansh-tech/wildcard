import { incompatibility } from "@toli/shared";
import { GameCard } from "../design/GameCard";
import { Icon } from "../design/Icon";
import { Suit } from "../design/Suit";
import { FAMILIES, GAMES, type Family, type GameId, type GameMeta } from "../data/games";
import { cn } from "../lib/cn";

type Filter = "all" | Family;

export function CategoryFilter({ value, onChange }: { value: Filter; onChange: (f: Filter) => void }) {
  const opts: Array<[Filter, string]> = [["all", "All"], ...(Object.entries(FAMILIES) as Array<[Family, { label: string }]>).map(([k, v]) => [k, v.label] as [Filter, string])];
  return (
    <div role="radiogroup" aria-label="Category" className="scroll-soft -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {opts.map(([k, label]) => (
        <button
          key={k}
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cn("inline-flex h-10 shrink-0 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold", value === k ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong")}
        >
          {k !== "all" && <Suit family={k} size={14} color={value === k ? "currentColor" : FAMILIES[k].color} />}
          {label}
        </button>
      ))}
    </div>
  );
}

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

export function HowToPlay({ game }: { game: GameMeta }) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-2.5">
        {game.howTo.map((line, i) => (
          <li key={i} className="flex gap-3">
            <span className="font-display grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{i + 1}</span>
            <span className="text-base text-ink-2">{line}</span>
          </li>
        ))}
      </ol>
      {game.controls && (
        <div className="rounded-control bg-surface-2 p-3">
          <div className="eyebrow mb-1.5">Controls</div>
          <ul className="flex flex-col gap-1 text-sm text-ink-2">
            {game.controls.map((c) => (
              <li key={c} className="flex items-start gap-2">
                <Icon name="chevronRight" size={16} className="mt-0.5 shrink-0" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
