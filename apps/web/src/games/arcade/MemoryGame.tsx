import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Mem from "@toli/shared/games/memory";
import { Button } from "../../design/Button";
import { levelOf, readLevel, saveBest, setLevel, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { useCalmMotion } from "../../lib/motion";
import { useMedia } from "../../lib/useMedia";
import { LevelButton } from "./Levels";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";
import { FitBox } from "../../design/GameShell";
import { FeltTable, Thing, thingName, usePicture } from "../../design/pictures";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/** Sizes in card units: a card is 3 × 4. */
const GAP = 0.2, PAD = 0.42;

/** The cards, face up or down. Used for solo play and, with the server's board, in challenge rounds. */
export function MemoryBoard({ cards, matched, open, onFlip, disabled, swap, flips = 0 }: { cards: Array<number | null>; matched: boolean[]; open: number[]; onFlip: (i: number) => void; disabled?: boolean; /** Two closed cards that just changed places, with flip number `flips`. */ swap?: [number, number] | null; flips?: number }) {
  const flat = useMedia("(min-aspect-ratio: 1/1)");
  const cols = cards.length <= 16 ? 4 : cards.length <= 20 ? 5 : cards.length <= 24 ? (flat ? 6 : 4) : flat ? 6 : 5;
  const rows = Math.ceil(cards.length / cols);
  const w = cols * 3 + (cols - 1) * GAP + 2 * PAD, h = rows * 4 + (rows - 1) * GAP + 2 * PAD;
  const back = usePicture("cards/card-back"), front = usePicture("cards/card-face");
  // What a card showed last, so that it still shows it while it turns back.
  const seen = useRef<Record<number, number>>({});
  cards.forEach((f, i) => { if (f !== null) seen.current[i] = f; });
  const miss = open.length === 2 && !matched[open[0]];
  // Harder boards: two closed cards cross over, slowly enough to follow.
  const grid = useRef<HTMLDivElement>(null), calm = useCalmMotion();
  const crossed = swap ? `${flips}:${swap}` : "";
  useLayoutEffect(() => {
    if (!swap || !grid.current) return;
    const [a, b] = swap.map((i) => grid.current!.querySelector<HTMLElement>(`[data-card-index="${i}"]`)!), p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const go = (el: HTMLElement, dx: number, dy: number, lift: number) => {
      el.style.zIndex = "5";
      const ring = "0 0 0 3px #ffd766, 0 10px 18px rgb(0 0 0 / .45)", none = "0 0 0 0 transparent";
      const frames = calm ? [{ boxShadow: ring }, { boxShadow: ring, offset: 0.8 }, { boxShadow: none }] : [{ transform: `translate(${dx}px, ${dy}px)`, boxShadow: ring }, { transform: `translate(${dx / 2 + lift}px, ${dy / 2 + lift}px) scale(1.12)`, boxShadow: ring }, { transform: "none", boxShadow: none }];
      const run = el.animate?.(frames, { duration: calm ? 1300 : 900, delay: calm ? 0 : 260, fill: "backwards", easing: "ease-in-out" });
      if (run) run.onfinish = () => (el.style.zIndex = "");
    };
    go(a, q.left - p.left, q.top - p.top, -14);
    go(b, p.left - q.left, p.top - q.top, 14);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossed]);
  // Fit both ways: on a short or landscape screen the table shrinks instead of scrolling.
  return (
    <FitBox ratio={w / h} max={600} className="min-h-[160px]">
      <FeltTable felt="felt-wine" className="[container-type:inline-size]" style={{ aspectRatio: `${w} / ${h}` }}>
        <div className="grid h-full w-full content-center" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${(GAP / w) * 100}cqw`, padding: `${(PAD / w) * 100}cqw` }} ref={grid} data-testid="memory-board" data-swap={swap ? swap.join() : undefined}>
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

const nameOf = (n: number) => {
  const L = Mem.memoryLevel(n);
  return `${L.pairs} pairs${L.swapEvery ? ", moving cards" : ""}`;
};
const aboutOf = (n: number) => {
  const L = Mem.memoryLevel(n);
  return `${L.flips ? `${L.flips} flips` : "As many flips as you like"}${L.swapEvery ? `. Two cards change places after every ${L.swapEvery} misses` : ""}`;
};

/** Solo Memory Match on this device. */
export function MemoryGame({ seed, onRestart }: ArcadeProps) {
  const [level, setLv] = useState(() => readLevel("memory").at);
  const L = Mem.memoryLevel(level);
  const [s, setS] = useState(() => Mem.createMemory(seed, L.pairs, L.swapEvery));
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isBest, setIsBest] = useState(false);
  const store = useArcade();
  const best = store.best.memory;
  const done = Mem.memDone(s);
  /** Every level after the first gives you only so many flips. */
  const lost = !done && L.flips > 0 && s.flips >= L.flips && s.open.length !== 1;
  const end = useRef(0);
  const [deal, setDeal] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const flip = (i: number) => {
    if (done || lost) return;
    const r = Mem.flip(s, i);
    if (!r.ok) return;
    if (!start) setStart(Date.now());
    setS(r.state);
    if (r.result === "match") sfx.home();
    else if (r.result === "miss") sfx.bad();
    else sfx.tap();
    if (r.state.swap) sfx.step();
    if (!Mem.memDone(r.state) && L.flips && r.state.flips >= L.flips && r.state.open.length !== 1) sfx.lose();
    if (Mem.memDone(r.state)) {
      end.current = Date.now();
      sfx.win();
      const ms = end.current - (start ?? Date.now());
      // A higher level beats a lower one; on the same level, fewer flips.
      setIsBest(saveBest("memory", level * 1e7 - r.state.flips * 1000 - Math.min(999, Math.round(ms / 1000)), `Level ${level} · ${r.state.flips} flips · ${fmt(ms)}`));
      if (level === levelOf(store, "memory").open) setLevel("memory", level + 1);
    }
  };

  const again = (to = level) => {
    const next = Mem.memoryLevel(to);
    setLv(to);
    setLevel("memory", to);
    setS(Mem.createMemory(onRestart ? onRestart() : seed + 1, next.pairs, next.swapEvery));
    setDeal((n) => n + 1);
    setStart(null);
    setIsBest(false);
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3" data-testid="memory-game">
      <div className="flex items-center justify-between text-sm font-bold">
        <span className="font-display tabular text-xl">{fmt(start ? (done ? end.current : now) - start : 0)}</span>
        <LevelButton game="memory" count={8} name={nameOf} about={aboutOf} onGo={again} />
        <span className={cn(L.flips > 0 && L.flips - s.flips <= 10 && "text-marigold-text")} data-testid="memory-flips">{L.flips ? `${Math.max(0, L.flips - s.flips)} flips left` : `${s.flips} ${s.flips === 1 ? "flip" : "flips"}`}</span>
        <span data-testid="memory-pairs">
          {s.pairs}/{s.faces.length / 2} pairs
        </span>
      </div>
      <MemoryBoard key={deal} cards={s.faces.map((f, i) => (s.matched[i] || s.open.includes(i) ? f : null))} matched={s.matched} open={s.open} swap={s.swap} flips={s.flips} disabled={lost} onFlip={flip} />
      {L.swapEvery > 0 && !done && !lost && <p className="shrink-0 text-center text-sm font-semibold text-ink-2" aria-live="polite">{s.swap ? "Two cards changed places!" : `Watch out: after ${L.swapEvery} misses, two cards change places.`}</p>}
      {lost && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="memory-lost">
          <p className="font-display text-3xl font-extrabold">Out of flips</p>
          <p>
            {s.pairs} of {L.pairs} pairs found
          </p>
          <Button variant="outline" icon="refresh" onClick={() => again()}>
            Try again
          </Button>
        </div>
      )}
      {done && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="memory-done">
          <p className="font-display text-3xl font-extrabold">All pairs!</p>
          <p>
            {s.flips} flips · {fmt(end.current - (start ?? end.current))}
          </p>
          {isBest ? <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p> : best && <p className="text-sm">Your best: {best.label}</p>}
          <Button variant="outline" icon="chevronRight" onClick={() => again(level + 1)} data-testid="memory-next">
            Level {level + 1}: {nameOf(level + 1)}
          </Button>
          <button onClick={() => again()} className="h-11 px-4 text-sm font-bold underline underline-offset-4" data-testid="memory-again">
            Play this level again
          </button>
        </div>
      )}
    </div>
  );
}
