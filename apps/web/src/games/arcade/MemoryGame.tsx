import { useEffect, useRef, useState } from "react";
import * as Mem from "@toli/shared/games/memory";
import { Button } from "../../design/Button";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";
import { FitBox } from "../../design/GameShell";
import { FeltTable, Thing, thingName, usePicture } from "../../design/pictures";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Sizes in card units: a card is 3 × 4. */
const GAP = 0.2, PAD = 0.42;

/** The cards, face up or down. Used for solo play and, with the server's board, in challenge rounds. */
export function MemoryBoard({ cards, matched, open, onFlip, disabled }: { cards: Array<number | null>; matched: boolean[]; open: number[]; onFlip: (i: number) => void; disabled?: boolean }) {
  const cols = cards.length <= 16 ? 4 : 5;
  const rows = Math.ceil(cards.length / cols);
  const w = cols * 3 + (cols - 1) * GAP + 2 * PAD, h = rows * 4 + (rows - 1) * GAP + 2 * PAD;
  const back = usePicture("cards/card-back"), front = usePicture("cards/card-face");
  // What a card showed last, so that it still shows it while it turns back.
  const seen = useRef<Record<number, number>>({});
  cards.forEach((f, i) => { if (f !== null) seen.current[i] = f; });
  const miss = open.length === 2 && !matched[open[0]];
  // Fit both ways: on a short or landscape screen the table shrinks instead of scrolling.
  return (
    <FitBox ratio={w / h} max={600} className="min-h-[160px]">
      <FeltTable felt="felt-wine" className="[container-type:inline-size]" style={{ aspectRatio: `${w} / ${h}` }}>
        <div className="grid h-full w-full content-center" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${(GAP / w) * 100}cqw`, padding: `${(PAD / w) * 100}cqw` }} data-testid="memory-board">
          {cards.map((f, i) => {
            const up = f !== null, shown = seen.current[i];
            return (
              <button
                key={i}
                onClick={() => onFlip(i)}
                disabled={disabled || matched[i] || (up && open.length < 2)}
                aria-label={up ? `Card ${i + 1}: ${thingName(f!)}` : `Card ${i + 1}, face down`}
                data-card-index={i}
                data-face={up ? f : undefined}
                className="group relative aspect-[3/4] rounded-[9%] [perspective:700px] focus-visible:outline-3"
              >
                <span className={cn("absolute inset-0", matched[i] && "anim-pair", miss && open.includes(i) && "anim-no")}>
                  <span className={cn("absolute inset-0 transition-transform duration-300 ease-out [transform-style:preserve-3d]", up ? "[transform:rotateY(180deg)]" : "group-enabled:group-hover:[transform:translateY(-3%)]")}>
                    <span
                      className="absolute inset-0 rounded-[10%] shadow-[0_3px_6px_rgb(0_0_0/.45)] [backface-visibility:hidden]"
                      style={back ? { background: "url(/cards/card-back.webp) center / 100% 100%" } : { background: "#0d5a5e", border: "3px solid #e3b75c" }}
                    />
                    <span
                      className="absolute inset-0 grid place-items-center rounded-[10%] shadow-[0_3px_6px_rgb(0_0_0/.45)] [backface-visibility:hidden] [transform:rotateY(180deg)]"
                      style={front ? { background: "url(/cards/card-face.webp) center / 100% 100%" } : { background: "#fbf3e2", border: "2px solid #c9a45c" }}
                    >
                      {shown !== undefined && <Thing i={shown} emoji={Mem.ICONS[shown]} className="w-[82%]" />}
                      {/* A pair you have found keeps a gold edge. */}
                      <span className={cn("absolute inset-0 rounded-[10%] transition-opacity delay-300 duration-300", matched[i] ? "opacity-100" : "opacity-0")} style={{ boxShadow: "inset 0 0 0 3px #f0c14b, 0 0 12px 2px rgb(255 206 92 / .75)" }} />
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </FeltTable>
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
        <span>{s.flips} {s.flips === 1 ? "flip" : "flips"}</span>
        <span data-testid="memory-pairs">
          {s.pairs}/{s.faces.length / 2} pairs
        </span>
      </div>
      <MemoryBoard key={s.faces.join()} cards={s.faces.map((f, i) => (s.matched[i] || s.open.includes(i) ? f : null))} matched={s.matched} open={s.open} onFlip={flip} />
      {done && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="memory-done">
          <p className="font-display text-3xl font-extrabold">All pairs!</p>
          <p>
            {s.flips} flips · {fmt(end.current - (start ?? end.current))}
          </p>
          {isBest ? <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p> : best && <p className="text-sm">Your best: {best.label}</p>}
          <Button variant="outline" icon="refresh" onClick={again}>
            Play again
          </Button>
        </div>
      )}
    </div>
  );
}
