import type { GameId } from "../data/games";
import { useSettings } from "../lib/settings";

/**
 * A game's own picture, far out of focus, behind its page. The panels on top
 * are glass because of it. The blur is in the file (posters/soft), so it costs
 * a phone nothing while scrolling. Goes with `on-art` on the page around it.
 */
export function Backdrop({ id }: { id: GameId }) {
  const { lowData } = useSettings();
  if (lowData || id === "draw") return null;
  return (
    <div aria-hidden className="backdrop" data-testid="backdrop">
      <img key={id} src={`/posters/soft/${id}.webp`} alt="" decoding="async" />
    </div>
  );
}
