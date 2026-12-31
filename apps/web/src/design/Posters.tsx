import { type GameId } from "../data/games";
import { cn } from "../lib/cn";

/**
 * A game's cover: always a real picture of the game, captured from the game
 * itself by tests/capture_posters.py. Draw & Guess isn't built, so it gets a
 * blank sheet instead of an invented picture.
 */
export const posterUrl = (id: GameId, wide = false) => `${import.meta.env.BASE_URL}posters/${id}${wide ? "-wide" : ""}.webp`;

/** Where to look when a cover is shown wide instead of tall. */
const FOCUS: Partial<Record<GameId, string>> = { ludo: "50% 48%", race: "50% 62%", four: "50% 78%", quiz: "50% 22%", imposter: "50% 12%", runner: "50% 60%", rumble: "50% 60%", sky: "50% 45%", freecell: "50% 40%", pool: "50% 45%" };

export function Poster({ id, className }: { id: GameId; className?: string }) {
  if (id === "draw")
    return (
      <span className={cn("grid place-items-center bg-white", className)} aria-hidden="true">
        <svg viewBox="0 0 120 80" className="w-2/3">
          <path d="M10 62c16-34 26-34 34-12s18 18 26-6 20-26 38-22" fill="none" stroke="var(--rani)" strokeWidth="5" strokeLinecap="round" />
        </svg>
      </span>
    );
  return <img src={posterUrl(id)} alt="" aria-hidden="true" loading="lazy" decoding="async" width={480} height={640} className={className} style={{ objectFit: "cover", objectPosition: FOCUS[id] }} />;
}
