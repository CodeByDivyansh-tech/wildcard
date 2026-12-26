import { catOf, minutesLabel, playersShort, type GameMeta } from "../data/games";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { fmtPlays } from "../lib/playStats";
import { Icon } from "./Icon";
import { Poster } from "./Posters";
import { Suit } from "./Suit";

/**
 * A game as a card from the Wildcard deck: white edge, the suit of its family
 * in the corner, a real picture of the game, its name and two facts (how many
 * can play, how long it takes). Ways to play and favourites are on its page.
 */
export function PosterCard({ game, plays, note }: { game: GameMeta; plays?: number; note?: string }) {
  const cat = catOf(game);
  const soon = game.status === "soon";
  return (
    <div className="group relative flex w-[158px] shrink-0 flex-col sm:w-[180px]" data-poster={game.id}>
      <button
        type="button"
        onClick={() => navigate(`/game/${game.id}`)}
        aria-label={`${game.name}${soon ? ", next planned" : ""}. ${cat.label}.`}
        className="press flex w-full flex-1 flex-col rounded-card border border-line-strong bg-surface p-1.5 text-left shadow-1 transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-2"
      >
        <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-control bg-surface-3">
          <Poster id={game.id} className={cn("h-full w-full", soon && "opacity-60")} />
          <span className="absolute top-0 left-0 grid h-8 w-8 place-items-center rounded-br-control bg-surface" style={{ color: cat.color, ["--suit-cut" as string]: "var(--surface)" }}>
            <Suit family={game.family} size={17} />
          </span>
          {(soon || note) && <span className="absolute inset-x-0 bottom-0 bg-night py-1.5 text-center text-xs font-semibold text-on-night">{soon ? "Next planned" : note}</span>}
        </span>
        <span className="flex min-w-0 flex-col px-1.5 pt-2 pb-1">
          <span className="truncate text-base leading-tight font-bold">{game.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs font-medium text-ink-3">
            {soon ? (
              "Not playable yet"
            ) : (
              <>
                <span className="inline-flex items-center gap-1">
                  <Icon name="users" size={13} />
                  {playersShort(game)}
                </span>
                <span>{minutesLabel(game)}</span>
                {plays ? <span>{fmtPlays(plays)} {plays === 1 ? "play" : "plays"}</span> : null}
              </>
            )}
          </span>
        </span>
      </button>
    </div>
  );
}

export function Heart({ filled, size = 18 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}

/** A horizontally scrolling row of posters with a title and scroll buttons. */
export function PosterRow({ title, sub, games, plays, notes, testid }: { title: string; sub?: string; games: GameMeta[]; plays?: Partial<Record<string, number>>; notes?: Partial<Record<string, string>>; testid?: string }) {
  if (!games.length) return null;
  const id = `row-${title.replace(/\W+/g, "-").toLowerCase()}`;
  const scroll = (d: number) => document.getElementById(id)?.scrollBy({ left: d * 360, behavior: "smooth" });
  return (
    <section aria-labelledby={`${id}-h`} className="flex flex-col gap-3" data-testid={testid}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-h`} className="font-display text-xl leading-tight font-extrabold">
            {title}
          </h2>
          {sub && <p className="text-sm text-ink-3">{sub}</p>}
        </div>
        <div className="hidden gap-1 sm:flex">
          <button onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`} className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface hover:bg-surface-2">
            <Icon name="chevronLeft" size={18} />
          </button>
          <button onClick={() => scroll(1)} aria-label={`Scroll ${title} right`} className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface hover:bg-surface-2">
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
      </div>
      <ul id={id} className="scroll-soft -mx-5 flex snap-x gap-4 overflow-x-auto px-5 pt-2 pb-3">
        {games.map((g) => (
          <li key={g.id} className="snap-start">
            <PosterCard game={g} plays={plays?.[g.id]} note={notes?.[g.id]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
