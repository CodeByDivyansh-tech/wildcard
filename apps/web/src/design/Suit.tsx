import type { Family } from "../data/games";

/**
 * Wildcard's own four suits, one per family of games. All four are built from
 * the same quarter-circle on a 24 grid, so they read as one set:
 * board = a square seen as a diamond, party = four people round a table,
 * action = a spinning wheel, puzzle = two halves that fit together.
 */
const PATHS = {
  board: "M12 1.5 22.5 12 12 22.5 1.5 12zM12 8.2 8.2 12 12 15.8 15.8 12z",
  party: "M12 11a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zM6 17A5 5 0 1 1 6 7a5 5 0 0 1 0 10zm12 0a5 5 0 1 1 0-10 5 5 0 0 1 0 10z",
};

export function Suit({ family, size = 16, className, color }: { family: Family; size?: number; className?: string; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={{ color }} aria-hidden>
      {family === "action" ? (
        // Two blades and two dots turning the same way.
        <g fill="currentColor">
          <path d="M12 12V1.5A10.5 10.5 0 0 1 22.5 12z" />
          <path d="M12 12v10.5A10.5 10.5 0 0 1 1.5 12z" />
          <circle cx="6.6" cy="6.6" r="3.4" />
          <circle cx="17.4" cy="17.4" r="3.4" />
        </g>
      ) : family === "puzzle" ? (
        <g fill="currentColor">
          <path d="M2 2h8.6A11.4 11.4 0 0 1 22 13.4V22h-8.6A11.4 11.4 0 0 1 2 10.6z" />
          <path d="M8 8l8 8" stroke="var(--suit-cut, #fff)" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      ) : (
        <path d={PATHS[family]} fill="currentColor" fillRule="evenodd" />
      )}
    </svg>
  );
}

/** The Wild card: the only card that carries all four suits. It marks Wildcard itself, a Game Party and its champion. */
export function WildCard({ width = 72, className }: { width?: number; className?: string }) {
  return (
    <svg width={width} height={width * 1.4} viewBox="0 0 100 140" className={className} aria-hidden style={{ ["--suit-cut" as string]: "#fff" }}>
      <rect x="1.5" y="1.5" width="97" height="137" rx="13" fill="#fff" stroke="var(--night)" strokeWidth="3" />
      <WildMark x={15} y={35} size={70} />
      <g fill="var(--night)" fontFamily="var(--font-display)" fontWeight="800" fontSize="19">
        <text x="11" y="25">W</text>
        <text x="11" y="25" transform="rotate(180 50 70)">W</text>
      </g>
    </svg>
  );
}

/** The four suits set in a square: used on the Wild card and in the logo. */
export function WildMark({ x, y, size }: { x: number; y: number; size: number }) {
  const gap = size * 0.06, s = (size - gap) / 2 / 24, d = (size + gap) / 2;
  return (
    <g>
      <g transform={`translate(${x} ${y}) scale(${s})`}>
        <path d={PATHS.board} fillRule="evenodd" fill="var(--deck-board)" />
      </g>
      <g transform={`translate(${x + d} ${y}) scale(${s})`}>
        <path d={PATHS.party} fill="var(--deck-party)" />
      </g>
      <g transform={`translate(${x} ${y + d}) scale(${s})`} fill="var(--deck-action)">
        <path d="M12 12V1.5A10.5 10.5 0 0 1 22.5 12zM12 12v10.5A10.5 10.5 0 0 1 1.5 12z" />
        <circle cx="6.6" cy="6.6" r="3.4" />
        <circle cx="17.4" cy="17.4" r="3.4" />
      </g>
      <g transform={`translate(${x + d} ${y + d}) scale(${s})`}>
        <path d="M2 2h8.6A11.4 11.4 0 0 1 22 13.4V22h-8.6A11.4 11.4 0 0 1 2 10.6z" fill="var(--deck-puzzle)" />
        <path d="M8 8l8 8" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    </g>
  );
}

/** A hand of cards, one per suit: the sign for a Game Party. */
export function HandArt({ className }: { className?: string }) {
  const cards: Array<[Family, number]> = [["board", -24], ["action", 0], ["party", 24]];
  return (
    <svg viewBox="0 0 120 78" className={className} aria-hidden>
      {cards.map(([f, r]) => (
        <g key={f} transform={`rotate(${r} 60 118) translate(39 8)`}>
          <rect width="42" height="58" rx="7" fill="#fff" stroke="var(--night)" strokeWidth="2.4" />
          <svg x="6" y="7" width="17" height="17" viewBox="0 0 24 24" style={{ color: `var(--deck-${f})` }}>
            <Suit family={f} size={24} />
          </svg>
        </g>
      ))}
    </svg>
  );
}
