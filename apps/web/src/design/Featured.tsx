import { Icon } from "./Icon";
import { posterUrl } from "./Posters";
import { navigate } from "../lib/router";

/** The featured game, shown as it really plays (a capture from the game itself, not an illustration). */
export function Featured() {
  return (
    <figure className="relative overflow-hidden rounded-card bg-night shadow-2" data-testid="featured">
      <button type="button" onClick={() => navigate("/game/pool")} className="group block w-full text-left" aria-label="Featured: 8 Ball Pool. See how it plays.">
        <img src={posterUrl("pool", true)} alt="" width={1200} height={675} className="block aspect-[16/9] w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]" />
        <figcaption className="flex items-center gap-3 border-t border-white/10 px-4 py-3 text-on-night">
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-marigold">Featured</span>
            <span className="block truncate text-lg font-bold">8 Ball Pool</span>
            <span className="block truncate text-sm text-on-night/80">Real cue-ball physics. Play the computer, a friend, or practise alone.</span>
          </span>
          <span className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-control bg-white px-4 text-sm font-bold text-night">
            Play
            <Icon name="chevronRight" size={16} />
          </span>
        </figcaption>
      </button>
    </figure>
  );
}
