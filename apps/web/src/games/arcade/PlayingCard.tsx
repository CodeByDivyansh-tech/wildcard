import * as Fc from "@toli/shared/games/freecell";
import { cn } from "../../lib/cn";
import { usePicture } from "../../design/pictures";

/** Suit shapes on a 24 × 24 square, in the order of the rules: spades, hearts, diamonds, clubs. Drawn, so that no phone turns them into emoji. */
const SHAPES = [
  "M12 2C15 7 22 10.5 22 15.2C22 18 20 19.6 17.8 19.6C15.9 19.6 14.2 18.6 13.2 16.9C13.3 19.4 14.2 21 16 22L8 22C9.8 21 10.7 19.4 10.8 16.9C9.8 18.6 8.1 19.6 6.2 19.6C4 19.6 2 18 2 15.2C2 10.5 9 7 12 2Z",
  "M12 21.5C5 15.5 2 11.8 2 7.9C2 4.7 4.4 2.5 7.2 2.5C9.2 2.5 11 3.6 12 5.6C13 3.6 14.8 2.5 16.8 2.5C19.6 2.5 22 4.7 22 7.9C22 11.8 19 15.5 12 21.5Z",
  "M12 1.5C14 5.5 17 9.5 20.5 12C17 14.5 14 18.5 12 22.5C10 18.5 7 14.5 3.5 12C7 9.5 10 5.5 12 1.5Z",
  "M12 2A4.7 4.7 0 0 1 16.2 8.9A4.7 4.7 0 1 1 13.2 16.7C13.3 19.4 14.2 21 16 22L8 22C9.8 21 10.7 19.4 10.8 16.7A4.7 4.7 0 1 1 7.8 8.9A4.7 4.7 0 0 1 12 2Z",
];
const NAMES = ["spades", "hearts", "diamonds", "clubs"];
const RED = "#c42a22", BLACK = "#1b1f25";

/** Where the marks of a number card stand: across and down, 0–1. */
const L = 0, M = 0.5, R = 1;
const MARKS: Record<number, Array<[number, number]>> = {
  2: [[M, 0], [M, 1]],
  3: [[M, 0], [M, 0.5], [M, 1]],
  4: [[L, 0], [R, 0], [L, 1], [R, 1]],
  5: [[L, 0], [R, 0], [M, 0.5], [L, 1], [R, 1]],
  6: [[L, 0], [R, 0], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  7: [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  8: [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [M, 0.75], [L, 1], [R, 1]],
  9: [[L, 0], [R, 0], [L, 0.333], [R, 0.333], [M, 0.5], [L, 0.667], [R, 0.667], [L, 1], [R, 1]],
  10: [[L, 0], [R, 0], [M, 0.167], [L, 0.333], [R, 0.333], [L, 0.667], [R, 0.667], [M, 0.833], [L, 1], [R, 1]],
};

const Mark = ({ suit, x, y, size, turn }: { suit: number; x: number; y: number; size: number; turn?: boolean }) => (
  <path d={SHAPES[suit]} transform={`translate(${x} ${y}) ${turn ? "rotate(180) " : ""}scale(${size / 24}) translate(-12 -12)`} />
);

/** The outline of a suit, for the empty places at the top of the table. */
export function SuitShape({ suit, className }: { suit: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d={SHAPES[suit]} />
    </svg>
  );
}

/**
 * What is printed on a card, on 100 × 140. Rank and suit stand side by side
 * at the top, because in a column that strip is all you see of most cards.
 * `full`: there is room for the number card's own marks; on a small card one
 * big suit reads better. `covered`: another card lies on it, so only the strip.
 */
function Print({ c, full, covered }: { c: Fc.Card; full: boolean; covered?: boolean }) {
  const suit = Fc.suitOf(c), rank = Fc.rankOf(c), courts = usePicture("cards/courts");
  const marks = full ? MARKS[rank] : undefined, court = rank > 10;
  return (
    <>
      <svg viewBox="0 0 100 140" className="absolute inset-0 h-full w-full" fill={Fc.isRed(c) ? RED : BLACK} aria-hidden>
        <text x={rank === 10 ? 4 : 7} y="30" fontSize="33" fontWeight="800" letterSpacing={rank === 10 ? -3.5 : 0} fontFamily="'Outfit Variable', system-ui, sans-serif">
          {Fc.RANKS[rank]}
        </text>
        <Mark suit={suit} x={82} y={18.5} size={25} />
        {covered ? null : marks ? (
          marks.map(([x, y], i) => <Mark key={i} suit={suit} x={26 + x * 48} y={52 + y * 72} size={21} turn={y > 0.5} />)
        ) : court && courts ? null : (
          <Mark suit={suit} x={50} y={87} size={rank === 1 && full ? 62 : 66} />
        )}
      </svg>
      {court && courts && !covered && (
        <span
          className="absolute top-[27%] left-[14%] h-[69%] w-[72%]"
          style={{ backgroundImage: "url(/cards/courts.webp)", backgroundSize: "1200% 100%", backgroundPosition: `${((suit * 3 + rank - 11) / 11) * 100}% 0` }}
          aria-hidden
        />
      )}
    </>
  );
}

/** A playing card. Without `data` it is only a picture (the card lying under another one). */
export function PlayingCard({ c, full, selected, under, covered, onClick, onDouble }: { c: Fc.Card; full: boolean; selected?: boolean; under?: boolean; covered?: boolean; onClick?: () => void; onDouble?: () => void }) {
  const paper = "linear-gradient(160deg, #fffef9, #f7f1e2)";
  if (under)
    return (
      <div className="absolute inset-0 rounded-[7%]" style={{ background: paper, boxShadow: "0 0 0 1px rgb(60 44 20 / .4)" }} aria-hidden>
        <Print c={c} full={full} />
      </div>
    );
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDouble?.();
      }}
      onKeyDown={(e) => e.key === "Enter" && onClick?.()}
      aria-label={`${Fc.RANKS[Fc.rankOf(c)]} of ${NAMES[Fc.suitOf(c)]}`}
      data-card={`${Fc.RANKS[Fc.rankOf(c)]}${Fc.SUITS[Fc.suitOf(c)]}`}
      className={cn("relative aspect-[5/7] w-full cursor-pointer rounded-[7%]", selected && "z-10")}
      style={{
        background: paper,
        top: selected ? "calc(var(--cw) * -0.07)" : 0,
        transition: "top 120ms ease-out, box-shadow 120ms",
        boxShadow: selected ? "0 0 0 2.5px #ffcf5a, 0 8px 14px rgb(0 0 0 / .45)" : "0 0 0 1px rgb(60 44 20 / .42), 0 -1px 3px rgb(0 0 0 / .22), 0 2px 3px rgb(0 0 0 / .28)",
      }}
    >
      <Print c={c} full={full} covered={covered} />
    </div>
  );
}
