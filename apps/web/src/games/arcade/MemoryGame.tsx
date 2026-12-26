import { useEffect, useRef, useState } from "react";
import * as Mem from "@toli/shared/games/memory";
import { Button } from "../../design/Button";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";
import { FitBox } from "../../design/GameShell";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** The cards, face up or down. Used for solo play and, with the server's board, in challenge rounds. */
export function MemoryBoard({ cards, matched, open, onFlip, disabled }: { cards: Array<number | null>; matched: boolean[]; open: number[]; onFlip: (i: number) => void; disabled?: boolean }) {
  const cols = cards.length <= 16 ? 4 : 5;
  const rows = Math.ceil(cards.length / cols);
  // Fit both ways: cards are 3:4, plus the gaps; on a short or landscape screen the board shrinks instead of scrolling.
  const ratio = ((cols * 3) / (rows * 4)) * 0.95;
  return (
    <FitBox ratio={ratio} max={560} className="min-h-[160px]">
    <div className="grid h-full w-full content-center gap-1.5 sm:gap-2.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} data-testid="memory-board">
      {cards.map((f, i) => {
        const up = f !== null;
        return (
          <button
            key={i}
            onClick={() => onFlip(i)}
            disabled={disabled || matched[i] || (up && open.length < 2)}
            aria-label={up ? `Card ${i + 1}: ${Mem.ICONS[f!]}` : `Card ${i + 1}, face down`}
            data-card-index={i}
            data-face={up ? f : undefined}
            className="relative aspect-[3/4] [perspective:600px]"
          >
            <span className={cn("absolute inset-0 transition-transform duration-300 [transform-style:preserve-3d]", up && "[transform:rotateY(180deg)]")}>
              <span className="absolute inset-0 grid place-items-center rounded-[14px] border-[3px] border-[#242824] bg-rani shadow-[0_4px_0_#6f5fd6] [backface-visibility:hidden]">
                <span className="h-1/3 w-1/3 rounded-full bg-[#b4a8ff]" />
              </span>
              <span
                className={cn(
                  "absolute inset-0 grid place-items-center rounded-[14px] border-[3px] text-[min(9vw,44px)] [backface-visibility:hidden] [transform:rotateY(180deg)]",
                  matched[i] ? "border-success bg-success-soft" : "border-[#242824] bg-[#f5f3ed]",
                )}
              >
                {up ? Mem.ICONS[f!] : ""}
              </span>
            </span>
          </button>
        );
      })}
    </div>
    </FitBox>
  );
}

/** Solo Memory Match on this device. */
export function MemoryGame({ seed, onRestart }: ArcadeProps) {
  const [s, setS] = useState(() => Mem.createMemory(seed, 8));
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isBest, setIsBest] = useState(false);
  const best = useArcade().best.memory;
  const done = Mem.memDone(s);
  const end = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const flip = (i: number) => {
    if (done) return;
    const r = Mem.flip(s, i);
    if (!r.ok) return;
    if (!start) setStart(Date.now());
    setS(r.state);
    if (r.result === "match") sfx.home();
    else if (r.result === "miss") sfx.bad();
    else sfx.tap();
    if (Mem.memDone(r.state)) {
      end.current = Date.now();
      sfx.win();
      const ms = end.current - (start ?? Date.now());
      setIsBest(saveBest("memory", r.state.flips * 1000 + Math.min(999, Math.round(ms / 1000)), `${r.state.flips} flips · ${fmt(ms)}`, (a, b) => a < b));
    }
  };

  const again = () => {
    setS(Mem.createMemory(onRestart ? onRestart() : seed + 1, 8));
    setStart(null);
    setIsBest(false);
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3" data-testid="memory-game">
      <div className="flex items-center justify-between text-sm font-bold">
        <span className="font-display tabular text-xl">{fmt(start ? (done ? end.current : now) - start : 0)}</span>
        <span>{s.flips} flips</span>
        <span data-testid="memory-pairs">
          {s.pairs}/{s.faces.length / 2} pairs
        </span>
      </div>
      <MemoryBoard cards={s.faces.map((f, i) => (s.matched[i] || s.open.includes(i) ? f : null))} matched={s.matched} open={s.open} onFlip={flip} />
      {done && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="memory-done">
          <p className="font-display text-3xl font-extrabold">All pairs!</p>
          <p>
            {s.flips} flips · {fmt(end.current - (start ?? end.current))}
          </p>
          {isBest ? <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p> : best && <p className="text-sm">Your best: {best.label}</p>}
          <Button variant="primary" icon="refresh" onClick={again}>
            Play again
          </Button>
        </div>
      )}
    </div>
  );
}
