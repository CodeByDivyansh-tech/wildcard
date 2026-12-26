import { useRef, useState } from "react";
import { cn } from "../../lib/cn";
import type { FourMatch, Player } from "../../room/types";
import { Four } from "@toli/shared";

const { COLS, ROWS, dropRow } = Four;

/**
 * Four in a Row board. Discs take the seated players' own colours.
 * Seven column buttons sit over the board: tap or click, or use the arrow
 * keys and Enter. The board never decides anything; it sends "drop in column
 * N at turn T" and draws whatever state comes back.
 */
export function FourBoard({ match, players, onDrop }: { match: FourMatch; players: Player[]; onDrop: (col: number, turnNo: number) => void }) {
  const s = match.state;
  const seatPlayers = match.seats.map((id) => players.find((p) => p.id === id)!);
  const mySeat = seatPlayers.findIndex((p) => p?.isYou);
  const myTurn = mySeat >= 0 && s.turn === mySeat + 1 && !s.winner;
  const [hover, setHover] = useState<number | null>(null);
  const colRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const winSet = new Set((s.line ?? []).map(([r, c]) => `${r}-${c}`));
  const color = (who: 1 | 2) => `var(--p${seatPlayers[who - 1]?.color ?? who})`;

  const onKey = (e: React.KeyboardEvent, c: number) => {
    if (e.key === "ArrowRight") colRefs.current[Math.min(COLS - 1, c + 1)]?.focus();
    if (e.key === "ArrowLeft") colRefs.current[Math.max(0, c - 1)]?.focus();
  };

  return (
    <div className="mx-auto w-full max-w-[460px] select-none lg:max-w-[520px]">
      {/* Drop zone row: shows where your disc will go. */}
      <div className="grid grid-cols-7 px-[3%] pb-1" aria-hidden>
        {Array.from({ length: COLS }, (_, c) => (
          <div key={c} className="grid aspect-square place-items-center">
            {myTurn && hover === c && dropRow(s.board, c) >= 0 && <span className="h-[78%] w-[78%] rounded-full opacity-60" style={{ background: color((mySeat + 1) as 1 | 2) }} />}
          </div>
        ))}
      </div>
      <div className="relative rounded-[24px] p-[3%] shadow-2" style={{ background: "#2a2f37", boxShadow: "0 6px 0 #11141a, var(--shadow-2)" }}>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label="Board" aria-rowcount={ROWS} aria-colcount={COLS}>
          {s.board.map((row, r) =>
            row.map((cell, c) => {
              const last = s.lastMove?.row === r && s.lastMove?.col === c;
              const win = winSet.has(`${r}-${c}`);
              return (
                <div key={`${r}-${c}`} className="relative aspect-square rounded-full" style={{ background: "#171a1f", boxShadow: "inset 0 3px 0 rgb(0 0 0 / 0.35)" }} role="gridcell" aria-label={cell ? `${seatPlayers[cell - 1]?.name}'s disc` : "Empty"}>
                  {cell !== 0 && (
                    <span
                      className={cn("absolute inset-[6%] rounded-full", last && "anim-drop", win && "ring-4 ring-white anim-pulse")}
                      style={{ background: color(cell as 1 | 2), boxShadow: "inset 0 -4px 0 rgb(0 0 0 / 0.18)", ["--drop-from" as string]: `-${(r + 1) * 118}%` }}
                    />
                  )}
                </div>
              );
            }),
          )}
        </div>
        {/* Column hit areas */}
        <div className="absolute inset-0 grid grid-cols-7 px-[3%]">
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
                className="rounded-[12px] focus-visible:bg-white/15 enabled:hover:bg-white/10 disabled:cursor-default"
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
