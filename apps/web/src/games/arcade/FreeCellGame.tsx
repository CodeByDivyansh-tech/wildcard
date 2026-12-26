import { useEffect, useMemo, useRef, useState } from "react";
import * as Fc from "@toli/shared/games/freecell";
import { Button } from "../../design/Button";
import { loadProgress, saveBest, saveProgress, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";

type Sel = { from: Fc.Spot; n: number } | null;

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * FreeCell on a green felt table. Tap a card (or a run) to pick it up, then
 * tap where it goes. Every move is checked by the shared rules; in a
 * challenge the list of moves is what the server replays.
 */
export function FreeCellGame({ seed: firstSeed, mode, deadline, onDone, onRestart }: ArcadeProps) {
  const progressKey = mode === "daily" ? "freecell:daily" : "freecell";
  const [seed, setSeed] = useState(() => {
    if (mode === "challenge") return firstSeed;
    const saved = loadProgress<{ seed: number; moves: Fc.FcMove[]; ms: number }>(progressKey);
    return saved && (mode !== "daily" || saved.data.seed === firstSeed) ? saved.data.seed : firstSeed;
  });
  const [moves, setMoves] = useState<Fc.FcMove[]>(() => {
    if (mode === "challenge") return [];
    const saved = loadProgress<{ seed: number; moves: Fc.FcMove[] }>(progressKey);
    return saved && saved.data.seed === seed ? saved.data.moves : [];
  });
  const state = useMemo(() => Fc.replay(seed, moves).state, [seed, moves]);
  const [sel, setSel] = useState<Sel>(null);
  /** Where each of your own moves starts in the list (automatic moves home come after them). */
  const manual = useRef<number[]>([]);
  const addMine = (m: Fc.FcMove) =>
    setMoves((x) => {
      manual.current.push(x.length);
      return [...x, m];
    });
  const [shake, setShake] = useState<string | null>(null);
  const [autoHome, setAutoHome] = useState(true);
  const startAt = useRef(Date.now() - (mode === "challenge" ? 0 : (loadProgress<{ ms: number }>(progressKey)?.data.ms ?? 0)));
  const [now, setNow] = useState(Date.now());
  const [submitted, setSubmitted] = useState(false);
  const won = Fc.solved(state);
  const best = useArcade().best[mode === "daily" ? "freecell:daily" : "freecell"];
  const [isBest, setIsBest] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  // Send safe cards home automatically (these count as moves too).
  useEffect(() => {
    if (!autoHome || won) return;
    const m = Fc.safeAutoMove(state);
    if (m) {
      const t = setTimeout(() => setMoves((x) => [...x, m]), 140);
      return () => clearTimeout(t);
    }
  }, [state, autoHome, won]);

  // Keep a game in progress on this device (solo and daily).
  useEffect(() => {
    if (mode === "challenge") return;
    if (won || moves.length === 0) saveProgress(progressKey, null);
    else saveProgress(progressKey, { game: "freecell", label: `${mode === "daily" ? "Daily · " : ""}${Fc.homeCount(state)}/52 home`, at: Date.now(), data: { seed, moves, ms: Date.now() - startAt.current } });
  }, [moves, seed, mode, won, state, progressKey]);

  // Win
  useEffect(() => {
    if (!won) return;
    sfx.win();
    const ms = Date.now() - startAt.current;
    if (mode !== "challenge") setIsBest(saveBest(mode === "daily" ? "freecell:daily" : "freecell", ms, `Solved in ${fmt(ms)}`, (a, b) => a < b));
    submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won]);

  // Challenge: send whatever you have just before time runs out.
  useEffect(() => {
    if (mode === "challenge" && deadline && !submitted && now > deadline - 2000) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const submit = () => {
    if (submitted || mode !== "challenge") return;
    setSubmitted(true);
    onDone?.({ game: "freecell", moves }, Fc.solved(state) ? "Solved" : `${Fc.homeCount(state)}/52 home`);
  };

  const tryMove = (to: Fc.Spot) => {
    if (!sel || submitted) return;
    // Try the selected run, then shorter runs from its bottom, so a sensible move happens.
    for (let n = sel.n; n >= 1; n--) {
      const m: Fc.FcMove = { from: sel.from, to, n };
      if (!Fc.check(state, m)) {
        addMine(m);
        sfx.step();
        setSel(null);
        return;
      }
      if (to.k !== "col" || sel.from.k !== "col") break;
    }
    sfx.bad();
    const id = to.k === "home" ? "home" : `${to.k}${to.i}`;
    setShake(id);
    setTimeout(() => setShake(null), 300);
    setSel(null);
  };

  const pickCol = (i: number, k: number) => {
    if (submitted) return;
    const col = state.cols[i];
    if (sel) {
      if (sel.from.k === "col" && sel.from.i === i) return setSel(null);
      return tryMove({ k: "col", i });
    }
    const n = col.length - k;
    if (n > Fc.runLength(col)) return sfx.bad();
    setSel({ from: { k: "col", i }, n });
    sfx.tap();
  };

  const sendHome = (from: Fc.Spot) => {
    const m: Fc.FcMove = { from, to: { k: "home" }, n: 1 };
    if (!Fc.check(state, m)) {
      addMine(m);
      sfx.home();
      setSel(null);
    }
  };

  const undo = () => {
    setSel(null);
    // Undo your last own move, along with the automatic moves home that followed it.
    const at = manual.current.pop();
    setMoves((x) => x.slice(0, at ?? Math.max(0, x.length - 1)));
  };

  const newDeal = () => {
    const s = onRestart ? onRestart() : seed + 1;
    setSeed(s);
    manual.current = [];
    setMoves([]);
    setSel(null);
    startAt.current = Date.now();
    setIsBest(false);
  };

  const isSel = (spot: Fc.Spot, k?: number) =>
    !!sel && sel.from.k === spot.k && (spot.k === "home" || (sel.from as { i: number }).i === (spot as { i: number }).i) && (k === undefined || k >= state.cols[(spot as { i: number }).i].length - sel.n);

  const elapsed = (mode === "challenge" && deadline ? Math.max(0, deadline - now) : now - startAt.current);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-2 py-3 sm:px-4" data-testid="freecell-game">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-sm font-bold">
          {/* In a challenge the round's "Time left" is the only clock. */}
          {mode !== "challenge" && (
            <span className="font-display tabular text-xl" aria-label="Time elapsed">
              {fmt(won ? Date.now() - startAt.current : elapsed)}
            </span>
          )}
          <span>{state.moves} moves</span>
          <span data-testid="fc-home">{Fc.homeCount(state)}/52 home</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <label className="flex items-center gap-1.5 text-xs font-bold text-ink-2">
            <input type="checkbox" checked={autoHome} onChange={(e) => setAutoHome(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Auto-home
          </label>
          <Button size="sm" variant="outline" icon="undo" onClick={undo} disabled={!manual.current.length || submitted} data-testid="fc-undo">
            Undo
          </Button>
          {mode !== "challenge" && (
            <Button size="sm" variant="outline" icon="refresh" onClick={() => {
                manual.current = [];
                setMoves([]);
                setSel(null);
                startAt.current = Date.now();
              }} data-testid="fc-restart">
              Restart
            </Button>
          )}
          {mode === "solo" && (
            <Button size="sm" variant="outline" icon="shuffle" onClick={newDeal} data-testid="fc-new">
              New deal
            </Button>
          )}
          {mode === "challenge" && !submitted && (
            <Button size="sm" variant="primary" onClick={submit} data-testid="fc-finish">
              I'm done
            </Button>
          )}
        </div>
      </div>

      <div className="relative rounded-[24px] border-[3px] border-[#1f6b52] bg-[#2f8f6e] p-2 shadow-2 sm:p-4" style={{ ["--cw" as string]: "min(11.2vw, 76px)" }}>
        {/* Free cells and foundations */}
        <div className="mb-3 grid grid-cols-8 gap-1.5 sm:gap-3">
          {state.cells.map((c, i) => (
            <Slot key={`cell${i}`} onClick={() => (sel ? tryMove({ k: "cell", i }) : c !== null && (setSel({ from: { k: "cell", i }, n: 1 }), sfx.tap()))} shake={shake === `cell${i}`} label={`Free cell ${i + 1}`} testid={`cell-${i}`}>
              {c !== null && <CardFace c={c} selected={isSel({ k: "cell", i })} onDouble={() => sendHome({ k: "cell", i })} />}
            </Slot>
          ))}
          {state.home.map((r, su) => (
            <Slot key={`home${su}`} onClick={() => sel && tryMove({ k: "home" })} shake={shake === "home"} label={`${Fc.SUITS[su]} foundation`} home={Fc.SUITS[su]} testid={`home-${su}`}>
              {r > 0 && <CardFace c={su * 13 + r - 1} />}
            </Slot>
          ))}
        </div>
        {/* Columns */}
        <div className="grid grid-cols-8 gap-1.5 sm:gap-3">
          {state.cols.map((col, i) => (
            <div
              key={i}
              className={cn("relative min-h-[calc(var(--cw)*1.4)] rounded-[10px]", shake === `col${i}` && "anim-shake", !col.length && "border-2 border-dashed border-[#5fc49b]")}
              onClick={() => sel && !col.length && tryMove({ k: "col", i })}
              data-col={i}
              style={{ height: `calc(var(--cw) * 1.4 + ${Math.max(0, col.length - 1)} * var(--cw) * 0.36)` }}
            >
              {col.map((c, k) => (
                <div key={c} className="absolute inset-x-0" style={{ top: `calc(${k} * var(--cw) * 0.36)` }}>
                  <CardFace c={c} selected={isSel({ k: "col", i }, k)} onClick={() => pickCol(i, k)} onDouble={() => k === col.length - 1 && sendHome({ k: "col", i })} />
                </div>
              ))}
            </div>
          ))}
        </div>

        {won && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[22px] bg-[#242824]/80 p-6 text-center text-[#f5f3ed]" data-testid="fc-won">
            <p className="font-display text-4xl font-extrabold">Solved!</p>
            <p>
              {fmt(Date.now() - startAt.current)} · {state.moves} moves
            </p>
            {isBest && <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p>}
            {best && !isBest && mode !== "challenge" && <p className="text-sm">Your best: {best.label}</p>}
            {mode === "solo" && (
              <Button variant="primary" icon="shuffle" onClick={newDeal}>
                New deal
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="text-center text-xs text-ink-3">Tap a card (or the top card of a run) and then where it goes. Double-tap sends a card home. Deal #{seed}.</p>
    </div>
  );
}

function Slot({ children, onClick, shake, label, home, testid }: { children?: React.ReactNode; onClick: () => void; shake: boolean; label: string; home?: string; testid: string }) {
  return (
    <button onClick={onClick} aria-label={label} className={cn("relative grid aspect-[5/7] place-items-center rounded-[10px] border-2 border-[#5fc49b] bg-[#287c60]", shake && "anim-shake")} data-testid={testid}>
      {home && <span className="text-[min(6vw,28px)] text-[#5fc49b]">{home}</span>}
      {children && <span className="absolute inset-0">{children}</span>}
    </button>
  );
}

function CardFace({ c, selected, onClick, onDouble }: { c: Fc.Card; selected?: boolean; onClick?: () => void; onDouble?: () => void }) {
  const red = Fc.isRed(c);
  const rank = Fc.RANKS[Fc.rankOf(c)];
  const suit = Fc.SUITS[Fc.suitOf(c)];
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
      aria-label={`${rank} of ${["spades", "hearts", "diamonds", "clubs"][Fc.suitOf(c)]}`}
      data-card={`${rank}${suit}`}
      className={cn(
        "relative aspect-[5/7] w-full cursor-pointer rounded-[8px] border-2 bg-white shadow-[0_2px_0_rgba(0,0,0,0.25)] transition-transform duration-100",
        selected ? "-translate-y-1 border-[#f3c65d] ring-2 ring-[#f3c65d]" : "border-[#242824]",
      )}
    >
      <span className={cn("font-display absolute top-0.5 left-1 text-[min(3.4vw,17px)] leading-none font-extrabold", red ? "text-[#d9453c]" : "text-[#242824]")}>
        {rank}
        <span className="block text-[0.85em]">{suit}</span>
      </span>
      <span className={cn("absolute right-1 bottom-0.5 text-[min(6vw,30px)] leading-none", red ? "text-[#d9453c]" : "text-[#242824]")}>{suit}</span>
    </div>
  );
}
