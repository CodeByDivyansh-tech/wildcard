import { minutesLabel, catOf, gameById, type GameId } from "../data/games";
import { cn } from "../lib/cn";
import { Poster } from "./Posters";
import { Suit } from "./Suit";

/**
 * Three real games held as a hand of cards: a Game Party before it starts.
 * The number on each card is the order they are played in.
 */
export function Hand({ games, deal, className }: { games: GameId[]; /** Changes when a new hand is dealt, so the cards come in again. */ deal: number; className?: string }) {
  return (
    <ol className={cn("relative mx-auto aspect-[10/7] w-[92%] max-w-[460px] lg:w-full", className)} data-testid="hand" aria-label="Games in this hand">
      {games.map((id, i) => {
        const g = gameById(id);
        const cat = catOf(g);
        return (
          <li key={`${deal}-${id}`} data-hand={id} className="hand-card absolute top-[6%] left-[31%] w-[38%]" style={{ ["--i" as string]: i - 1, zIndex: i, animationDelay: `${i * 70}ms` }}>
            <div className="rounded-card border border-line-strong bg-white p-[5px] shadow-2">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-control bg-surface-3">
                <Poster id={id} className="h-full w-full" />
                <span className="absolute top-0 left-0 grid h-8 w-8 place-items-center rounded-br-control bg-white" style={{ color: `var(--deck-${g.family})`, ["--suit-cut" as string]: "#fff" }}>
                  <Suit family={g.family} size={17} />
                </span>
              </span>
              <span className="flex items-center gap-1.5 px-1 pt-1.5 pb-1 text-night">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs leading-none font-bold" style={{ background: `var(--deck-${g.family})`, color: g.family === "action" ? "var(--night)" : "#fff" }}>
                  {i + 1}
                </span>
                <span className="truncate text-sm leading-tight font-bold">{g.name}</span>
                <span className="sr-only">
                  {cat.label}, {minutesLabel(g)}
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
