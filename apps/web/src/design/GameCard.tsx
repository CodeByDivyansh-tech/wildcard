import { catOf, minutesLabel, playersLabel, type GameMeta } from "../data/games";
import { cn } from "../lib/cn";
import { Poster } from "./Posters";
import { Suit } from "./Suit";
import { Icon } from "./Icon";

/**
 * Game card. Three uses: browse (opens the game), pick one (radio), pick many
 * (checkbox). Each card wears its category colour. Games that aren't built
 * yet say "Next planned" and are never clickable, so there is no dead button.
 * A game that can't be picked right now shows why (`blocked`).
 */
export function GameCard({
  game,
  selected,
  onSelect,
  mode = "browse",
  compact,
  order,
  cta,
  blocked,
}: {
  game: GameMeta;
  selected?: boolean;
  onSelect?: () => void;
  mode?: "browse" | "single" | "multi";
  compact?: boolean;
  order?: number;
  cta?: string;
  blocked?: string;
}) {
  const soon = game.status === "soon";
  const cat = catOf(game);
  const interactive = !!onSelect && !soon && !blocked;
  const role = mode === "single" ? "radio" : mode === "multi" ? "checkbox" : undefined;
  const Comp = interactive ? "button" : "div";
  return (
    <Comp
      type={interactive ? "button" : undefined}
      role={interactive ? role : undefined}
      aria-checked={interactive && role ? !!selected : undefined}
      aria-label={interactive && mode === "browse" ? `${cta ?? "Play"} ${game.name}` : undefined}
      aria-disabled={!interactive && !!onSelect ? true : undefined}
      onClick={interactive ? onSelect : undefined}
      data-game={game.id}
      className={cn(
        "group relative flex w-full min-w-0 flex-col overflow-hidden rounded-card border-2 bg-surface text-left transition-[transform,border-color,box-shadow] duration-150",
        selected ? "border-[var(--cat)] shadow-2" : "border-line",
        interactive && "press hover:-translate-y-0.5 hover:border-[var(--cat)]",
        (soon || blocked) && "bg-surface-2",
      )}
      style={{ ["--cat" as string]: cat.color }}
    >
      <div className={cn("relative grid place-items-center overflow-hidden", compact ? "h-24" : "h-36")} style={{ background: cat.soft }}>
        <Poster id={game.id} className={cn("absolute inset-0 h-full w-full", (soon || blocked) && "opacity-60 grayscale")} />
        <span className="absolute top-0 left-0 grid h-8 w-8 place-items-center rounded-br-control bg-surface" style={{ color: cat.color, ["--suit-cut" as string]: "var(--surface)" }}>
          <Suit family={game.family} size={17} />
        </span>
        {soon ? (
          <span className="absolute right-3 bottom-2.5 rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-ink-2">Next planned</span>
        ) : (
          !compact && (
            <span className="absolute right-3 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-xs font-bold text-success">
              <span className="h-1.5 w-1.5 rounded-full bg-success" /> Live
            </span>
          )
        )}
        {selected && (
          <span className="absolute top-2.5 right-2.5 grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-xs font-extrabold" style={{ background: cat.color, color: cat.ink }}>
            {order ?? <Icon name="check" size={16} />}
          </span>
        )}
      </div>
      <div className={cn("flex flex-1 flex-col gap-1.5", compact ? "p-3" : "p-4")}>
        <h3 className={cn("font-display leading-tight font-bold", compact ? "text-base" : "text-xl")}>{game.name}</h3>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-ink-2">
          <span className="inline-flex items-center gap-1">
            <Icon name="users" size={14} />
            {game.partyKind === "challenge" ? `Up to ${game.maxPlayers} players` : playersLabel(game)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" size={14} />
            {minutesLabel(game)}
          </span>
        </div>
        {blocked && <p className="text-xs font-semibold text-warning">{blocked}</p>}
        {!compact && <p className="text-sm text-ink-2">{game.blurb}</p>}
        {!compact && interactive && mode === "browse" && (
          <span className="font-display mt-auto inline-flex items-center gap-1 pt-2 text-sm font-bold group-hover:underline" style={{ color: cat.text }}>
            {cta ?? "Play"} <Icon name="chevronRight" size={16} />
          </span>
        )}
      </div>
    </Comp>
  );
}
