import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { usePicture } from "../../design/pictures";
import { useCalmMotion } from "../../lib/motion";
import { sfx } from "../../lib/sound";
import type { FourMatch, Player } from "../../room/types";
import { Four } from "@toli/shared";

const { COLS, ROWS, dropRow } = Four;

/**
 * Sizes in squares: the whole picture is 8 wide (the foot of the frame sticks
 * out half a square on each side) and one square is kept free above the frame
 * for the disc in your hand.
 */
const WIDE = 8, HAND = 1, FRAME = 7.04, HIGH = HAND + FRAME, LEFT = 0.5, TOP = HAND + 0.3, DISC = 0.92;
/** The box this board fills best, width to height. */
export const FOUR_RATIO = WIDE / HIGH;
const box = (x: number, y: number, w: number, h: number) => ({ left: `${(x / WIDE) * 100}%`, top: `${(y / HIGH) * 100}%`, width: `${(w / WIDE) * 100}%`, height: `${(h / HIGH) * 100}%` });
/** How long a disc falls to this row: like anything that falls, not twice as long for twice the way. */
const fallMs = (row: number) => Math.round(260 * Math.sqrt(row + 1.3));

/** One disc from the picture of the eight, or a plain circle until it is here. */
function Disc({ color, ready, className, style }: { color: number; ready: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      className={cn("absolute block rounded-full", className)}
      style={{
        inset: `${((1 - DISC) / 2) * 100}%`,
        ...(ready ? { backgroundImage: "url(/boards/discs.webp)", backgroundSize: "800% 100%", backgroundPosition: `${((color - 1) / 7) * 100}% 0` } : { background: `var(--p${color})` }),
        ...style,
      }}
    />
  );
}

/**
 * Four in a Row: a standing wooden frame, and discs that fall behind it.
 * Discs take the seated players' own colours. Seven column buttons sit over
 * the board: tap or click, or use the arrow keys and Enter. The board never
 * decides anything; it sends "drop in column N at turn T" and draws whatever
 * state comes back.
 */
export function FourBoard({ match, players, onDrop }: { match: FourMatch; players: Player[]; onDrop: (col: number, turnNo: number) => void }) {
  const s = match.state;
  const seatPlayers = match.seats.map((id) => players.find((p) => p.id === id)!);
  const mySeat = seatPlayers.findIndex((p) => p?.isYou);
  const myTurn = mySeat >= 0 && s.turn === mySeat + 1 && !s.winner;
  const [hover, setHover] = useState<number | null>(null);
  const colRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const winSet = new Set((s.line ?? []).map(([r, c]) => `${r}-${c}`));
  const color = (who: 1 | 2) => seatPlayers[who - 1]?.color ?? who;
  const frame = usePicture("frame"), discs = usePicture("discs");
  const calm = useCalmMotion();

  // The knock of a landing disc, when it lands and not when it is let go.
  const seen = useRef(s.turnNo);
  const [falling, setFalling] = useState(false);
  useEffect(() => {
    if (s.turnNo === seen.current) return;
    seen.current = s.turnNo;
    if (!s.lastMove) return;
    setFalling(true);
    const land = () => {
      setFalling(false);
      sfx.clack();
    };
    const t = window.setTimeout(land, calm ? 0 : fallMs(s.lastMove.row) * 0.64);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.turnNo]);

  const onKey = (e: React.KeyboardEvent, c: number) => {
    if (e.key === "ArrowRight") colRefs.current[Math.min(COLS - 1, c + 1)]?.focus();
    if (e.key === "ArrowLeft") colRefs.current[Math.max(0, c - 1)]?.focus();
  };

  return (
    <div className="relative mx-auto w-full select-none" style={{ aspectRatio: `${WIDE} / ${HIGH}` }}>
      {/* The dark behind the frame */}
      <div className="absolute rounded-[7%] shadow-2" style={{ ...box(0.34, HAND + 0.12, 7.32, 6.4), background: frame ? "linear-gradient(#1a0f08, #2a1a10)" : "#5a3420" }} aria-hidden />

      {/* The disc in your hand */}
      {myTurn && hover !== null && dropRow(s.board, hover) >= 0 && (
        <div className="pointer-events-none absolute transition-[left] duration-100" style={box(LEFT + hover, 0, 1, 1)} aria-hidden>
          <Disc color={color((mySeat + 1) as 1 | 2)} ready={discs} style={{ filter: "drop-shadow(0 4px 5px rgb(20 10 4 / .35))" }} />
        </div>
      )}

      <div className="absolute inset-0" role="grid" aria-label="Board" aria-rowcount={ROWS} aria-colcount={COLS}>
        {s.board.map((row, r) =>
          row.map((cell, c) => {
            const last = s.lastMove?.row === r && s.lastMove?.col === c;
            const dim = winSet.size > 0 && !falling && !winSet.has(`${r}-${c}`);
            return (
              <div key={`${r}-${c}`} className="absolute" style={box(LEFT + c, TOP + r, 1, 1)} role="gridcell" aria-label={cell ? `${seatPlayers[cell - 1]?.name}'s disc` : "Empty"}>
                {!frame && <span className="absolute inset-[7%] rounded-full" style={{ background: "#1c110a" }} />}
                {cell !== 0 && (
                  <Disc
                    color={color(cell as 1 | 2)}
                    ready={discs}
                    className={cn(last && "anim-fall")}
                    style={{ ["--drop-from" as string]: `-${((r + 1.3) / DISC) * 100}%`, ["--drop-ms" as string]: `${fallMs(r)}ms`, filter: dim ? "brightness(.5) saturate(.7)" : undefined, transition: "filter 400ms" }}
                  />
                )}
              </div>
            );
          }),
        )}
      </div>

      {/* The frame stands in front of the discs: its holes are really open. */}
      {frame && <img src="/boards/frame.webp" alt="" draggable={false} className="pointer-events-none absolute" style={{ ...box(0, HAND, WIDE, FRAME), filter: "drop-shadow(0 10px 12px rgb(20 10 4 / .28))" }} />}

      {/* The four that won */}
      {!falling && (s.line ?? []).map(([r, c]) => (
        <span key={`w${r}-${c}`} className="pointer-events-none absolute" style={box(LEFT + c, TOP + r, 1, 1)} aria-hidden>
          <span className="anim-pulse absolute inset-[4.5%] rounded-full" style={{ boxShadow: "0 0 0 3px #fff3cf, 0 0 0 5px rgb(60 34 12 / .8), 0 0 14px 5px rgb(255 214 120 / .55)" }} />
        </span>
      ))}

      {/* Column hit areas, from your hand down to the foot */}
      <div className="absolute grid grid-cols-7" style={box(LEFT, HAND * 0.35, COLS, HIGH - HAND * 0.35 - 0.46)}>
        {Array.from({ length: COLS }, (_, c) => {
          const free = dropRow(s.board, c) + 1;
          return (
            <button
              key={c}
              ref={(el) => {
                colRefs.current[c] = el;
              }}
              disabled={!myTurn || free === 0}
              onClick={() => onDrop(c, s.turnNo)}
              onKeyDown={(e) => onKey(e, c)}
              onPointerEnter={() => setHover(c)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(c)}
              aria-label={`Column ${c + 1}, ${free} ${free === 1 ? "space" : "spaces"} left`}
              className="rounded-[14px] focus-visible:bg-white/15 enabled:hover:bg-white/8 disabled:cursor-default"
            />
          );
        })}
      </div>
    </div>
  );
}
