import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as Fc from "@toli/shared/games/freecell";
import { Button } from "../../design/Button";
import { loadProgress, readLevel, saveBest, saveProgress, setLevel, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { FeltTable } from "../../design/pictures";
import { Icon, type IconName } from "../../design/Icon";
import { useCalmMotion } from "../../lib/motion";
import { useMedia } from "../../lib/useMedia";
import { PlayingCard, SuitShape } from "./PlayingCard";
import { LevelButton } from "./Levels";
import type { ArcadeProps } from "./types";

type Sel = { from: Fc.Spot; n: number } | null;

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * How much of a covered card you see, in card widths. An upright phone has
 * height to spare, so there the cards lie further apart and are easier to hit.
 * A long column lies closer together, so that it stays on the table.
 */
const spread = (cards: number, wide: boolean) => (wide ? Math.min(0.36, 3.3 / Math.max(1, cards - 1)) : Math.min(0.54, 5.6 / Math.max(1, cards - 1)));

/**
 * Cards glide from where they lay to where they lie now, whatever moved them:
 * you, undo, or the table sending a card home. A new deal is dealt out.
 */
function useGlide(table: React.RefObject<HTMLDivElement | null>, state: Fc.FcState, calm: boolean, deal: boolean) {
  const last = useRef<{ w: number; at: Map<string, [number, number]> }>({ w: 0, at: new Map() });
  useLayoutEffect(() => {
    const box = table.current;
    if (!box) return;
    const b = box.getBoundingClientRect(), cards = [...box.querySelectorAll<HTMLElement>("[data-card]")], before = last.current;
    // Where every card belongs now, with nothing still on its way.
    for (const el of cards) el.getAnimations?.().forEach((a) => a.id === "glide" && a.cancel());
    const at = new Map(cards.map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.card!, [r.left - b.left, r.top - b.top] as [number, number]]; }));
    last.current = { w: b.width, at };
    if (calm || (before.w && Math.abs(before.w - b.width) > 1)) return;
    const first = !before.w;
    if (first && !deal) return;
    cards.forEach((el, i) => {
      if (!el.animate) return;
      const [x, y] = at.get(el.dataset.card!)!, was = first ? ([b.width / 2 - el.offsetWidth / 2, b.height + 30] as [number, number]) : before.at.get(el.dataset.card!);
      if (!was) return;
      const dx = was[0] - x, dy = was[1] - y, far = Math.hypot(dx, dy);
      if (far < 8) return;
      const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: first ? 260 : Math.min(300, 130 + far * 0.3), delay: first ? i * 7 : 0, fill: "backwards", easing: "cubic-bezier(.25,.7,.3,1)" });
      a.id = "glide";
      el.style.zIndex = "30";
      const down = () => { el.style.zIndex = ""; };
      a.onfinish = down;
      a.oncancel = down;
    });
  }, [state, calm, deal, table]);
}

/**
 * FreeCell on a green felt table. Tap a card (or a run) to pick it up, then
 * tap where it goes. Every move is checked by the shared rules; in a
 * challenge the list of moves is what the server replays.
 */
export function FreeCellGame({ seed: firstSeed, mode, spec, deadline, onDone, onRestart }: ArcadeProps) {
  const progressKey = mode === "daily" ? "freecell:daily" : "freecell";
  // How many free cells: a level in solo play, the usual four in the daily deal, and in a room what the server says.
  const [cells, setCells] = useState(() => {
    if (mode === "challenge") return spec?.cells ?? 4;
    if (mode === "daily") return 4;
    return loadProgress<{ cells?: number }>(progressKey) ? (loadProgress<{ cells?: number }>(progressKey)!.data.cells ?? 4) : Fc.cellsAt(readLevel("freecell").at);
  });
  const [seed, setSeed] = useState(() => {
    if (mode === "challenge") return firstSeed;
    const saved = loadProgress<{ seed: number; moves: Fc.FcMove[]; ms: number }>(progressKey);
    return saved && (mode !== "daily" || saved.data.seed === firstSeed) ? saved.data.seed : mode === "daily" ? firstSeed : Fc.dealFor(firstSeed, cells);
  });
  const [moves, setMoves] = useState<Fc.FcMove[]>(() => {
    if (mode === "challenge") return [];
    const saved = loadProgress<{ seed: number; moves: Fc.FcMove[] }>(progressKey);
    return saved && saved.data.seed === seed ? saved.data.moves : [];
  });
  const state = useMemo(() => Fc.replay(seed, moves, cells).state, [seed, moves, cells]);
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
  const bestKey = mode === "daily" ? "freecell:daily" : cells === 4 ? "freecell" : `freecell:${cells}`;
  const best = useArcade().best[bestKey];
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
    else saveProgress(progressKey, { game: "freecell", label: `${mode === "daily" ? "Daily · " : ""}${Fc.homeCount(state)}/52 home`, at: Date.now(), data: { seed, moves, cells, ms: Date.now() - startAt.current } });
  }, [moves, seed, cells, mode, won, state, progressKey]);

  // Win
  useEffect(() => {
    if (!won) return;
    sfx.win();
    const ms = Date.now() - startAt.current;
    if (mode !== "challenge") setIsBest(saveBest(bestKey, ms, `Solved in ${fmt(ms)}`, (a, b) => a < b));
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
    onDone?.({ game: "freecell", moves, cells: spec?.cells }, Fc.solved(state) ? "Solved" : `${Fc.homeCount(state)}/52 home`);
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

  const goLevel = (n: number) => {
    setLevel("freecell", n);
    newDeal(Fc.cellsAt(n));
  };
  const newDeal = (to = cells) => {
    const s = onRestart ? onRestart() : seed + 1;
    setCells(to);
    setSeed(Fc.dealFor(s, to));
    manual.current = [];
    setMoves([]);
    setSel(null);
    startAt.current = Date.now();
    setIsBest(false);
  };

  const isSel = (spot: Fc.Spot, k?: number) =>
    !!sel && sel.from.k === spot.k && (spot.k === "home" || (sel.from as { i: number }).i === (spot as { i: number }).i) && (k === undefined || k >= state.cols[(spot as { i: number }).i].length - sel.n);

  const elapsed = (mode === "challenge" && deadline ? Math.max(0, deadline - now) : now - startAt.current);

  const table = useRef<HTMLDivElement>(null);
  const calm = useCalmMotion();
  const full = useMedia("(min-width: 640px) and (min-height: 480px)");
  const tall = useMedia("(min-height: 480px)");
  const roomy = useMedia("(max-width: 639px) and (min-height: 640px)");
  const step = (cards: number) => spread(cards, !roomy);
  useGlide(table, state, calm, mode !== "challenge");

  /** Could what you are holding go here? */
  const fits = (to: Fc.Spot) => {
    if (!sel || submitted) return false;
    for (let n = sel.n; n >= 1; n--) {
      if (!Fc.check(state, { from: sel.from, to, n })) return true;
      if (to.k !== "col" || sel.from.k !== "col") break;
    }
    return false;
  };
  const restart = () => {
    manual.current = [];
    setMoves([]);
    setSel(null);
    startAt.current = Date.now();
  };

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-2 px-1.5 py-2 sm:gap-3 sm:px-4 sm:py-3" data-testid="freecell-game">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-baseline gap-2.5 text-sm font-bold whitespace-nowrap sm:gap-3">
          {/* In a challenge the round's "Time left" is the only clock. */}
          {mode !== "challenge" && (
            <span className="font-display tabular text-xl" aria-label="Time elapsed">
              {fmt(won ? Date.now() - startAt.current : elapsed)}
            </span>
          )}
          <span data-testid="fc-home">{Fc.homeCount(state)}/52<span className="max-[350px]:hidden"> home</span></span>
          <span className="text-ink-3 max-[430px]:hidden">{state.moves} {state.moves === 1 ? "move" : "moves"}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Tool icon="home" label="Auto-home" title="Send safe cards home by themselves" pressed={autoHome} onClick={() => setAutoHome((x) => !x)} />
          <Tool icon="undo" label="Undo" onClick={undo} disabled={!manual.current.length || submitted} testid="fc-undo" />
          {mode !== "challenge" && <Tool icon="refresh" label="Restart" onClick={restart} testid="fc-restart" />}
          {mode === "solo" && <Tool icon="shuffle" label="New deal" onClick={() => newDeal()} testid="fc-new" />}
          {mode === "challenge" && !submitted && (
            <Button size="sm" variant="primary" onClick={submit} data-testid="fc-finish">
              I'm done
            </Button>
          )}
        </div>
      </div>

      {/* Never taller than the screen, so a phone held sideways shows every column. */}
      <div className="mx-auto w-full" style={{ maxWidth: `max(300px, calc((100svh - ${mode === "solo" && tall ? 186 : 134}px) * 1.38))` }}>
      <FeltTable className="relative p-[1.6%]">
        <div ref={table} className="[container-type:inline-size]">
          <div style={{ ["--gap" as string]: "1.35cqw", ["--cw" as string]: "calc((100cqw - 7 * var(--gap)) / 8)" }}>
            {/* Free cells and foundations */}
            <div className="mb-[2.6cqw] grid grid-cols-8 gap-[var(--gap)]">
              {state.cells.map((c, i) => (
                <Slot key={`cell${i}`} onClick={() => (sel ? tryMove({ k: "cell", i }) : c !== null && (setSel({ from: { k: "cell", i }, n: 1 }), sfx.tap()))} shake={shake === `cell${i}`} fits={fits({ k: "cell", i })} label={`Free cell ${i + 1}`} testid={`cell-${i}`}>
                  {c !== null && <PlayingCard c={c} full={full} selected={isSel({ k: "cell", i })} onDouble={() => sendHome({ k: "cell", i })} />}
                </Slot>
              ))}
              {/* Harder games have fewer cells: the places that are gone are boarded up. */}
              {Array.from({ length: 4 - state.cells.length }, (_, k) => (
                <span key={`shut${k}`} className="grid aspect-[5/7] place-items-center rounded-[8px]" style={{ background: "repeating-linear-gradient(45deg, rgb(0 0 0 / .22) 0 6px, rgb(0 0 0 / .1) 6px 12px)", boxShadow: "inset 0 0 0 1px rgb(0 0 0 / .35)" }} aria-hidden data-shut>
                  <Icon name="lock" size={16} className="text-[#e8dcb8]/60" />
                </span>
              ))}
              {state.home.map((r, su) => (
                <Slot key={`home${su}`} onClick={() => sel && tryMove({ k: "home" })} shake={shake === "home"} fits={fits({ k: "home" }) && holding(state, sel) === su} label={`${Fc.SUITS[su]} foundation`} home={su} testid={`home-${su}`}>
                  {r > 1 && <PlayingCard under c={su * 13 + r - 2} full={full} />}
                  {r > 0 && <PlayingCard c={su * 13 + r - 1} full={full} />}
                </Slot>
              ))}
            </div>
            {/* Columns */}
            <div className="grid grid-cols-8 gap-[var(--gap)]" style={{ minHeight: `calc(var(--cw) * ${roomy ? 6.6 : 4.7})` }}>
              {state.cols.map((col, i) => (
                <div
                  key={i}
                  className={cn("relative min-h-[calc(var(--cw)*1.4)] self-start rounded-[8px]", shake === `col${i}` && "anim-shake")}
                  onClick={() => sel && !col.length && tryMove({ k: "col", i })}
                  data-col={i}
                  style={{ height: `calc(var(--cw) * ${1.4 + Math.max(0, col.length - 1) * step(col.length)})`, ...(col.length ? {} : HOLLOW) }}
                >
                  {col.map((c, k) => (
                    <div key={c} className="absolute inset-x-0" style={{ top: `calc(var(--cw) * ${k * step(col.length)})` }}>
                      <PlayingCard c={c} full={full} covered={k < col.length - 1} selected={isSel({ k: "col", i }, k)} onClick={() => pickCol(i, k)} onDouble={() => k === col.length - 1 && sendHome({ k: "col", i })} />
                    </div>
                  ))}
                  {/* A soft light where the card in your hand may go */}
                  {fits({ k: "col", i }) && !(sel?.from.k === "col" && sel.from.i === i) && <span className="anim-pulse pointer-events-none absolute inset-x-0 bottom-0 rounded-[8px]" style={{ height: "calc(var(--cw) * 1.4)", boxShadow: "0 0 0 2px rgb(255 240 190 / .95), 0 0 14px 3px rgb(255 226 140 / .55)" }} />}
                </div>
              ))}
            </div>
          </div>
        </div>

        {won && (
          <div className="anim-pop absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 overflow-hidden rounded-[14px] bg-[#0b1f17]/85 p-6 text-center text-[#f5f3ed]" data-testid="fc-won">
            {/* The four kings take a bow */}
            <div className="mb-3 flex justify-center" style={{ ["--cw" as string]: "72px" }} aria-hidden>
              {[0, 1, 3, 2].map((su, i) => (
                <div key={su} className="anim-rise relative -mx-2 h-[101px] w-[72px]" style={{ animationDelay: `${150 + i * 110}ms` }}>
                  <div className="absolute inset-0" style={{ transform: `rotate(${(i - 1.5) * 9}deg) translateY(${Math.abs(i - 1.5) * 7}px)` }}>
                    <PlayingCard under c={su * 13 + 12} full />
                  </div>
                </div>
              ))}
            </div>
            <p className="font-display text-4xl font-extrabold">Solved!</p>
            <p>
              {fmt(Date.now() - startAt.current)} · {state.moves} moves
            </p>
            {isBest && <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p>}
            {best && !isBest && mode !== "challenge" && <p className="text-sm">Your best: {best.label}</p>}
            {mode === "solo" && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="outline" icon="shuffle" onClick={() => newDeal()}>
                  New deal
                </Button>
                {cells > 2 && (
                  <button onClick={() => goLevel(6 - cells)} className="h-11 px-3 text-sm font-bold underline underline-offset-4" data-testid="fc-harder">
                    Harder: only {cells - 1} cells
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </FeltTable>
      </div>
      {mode === "solo" && (
        <div className="flex justify-center [@media(max-height:479px)]:hidden">
          <LevelButton game="freecell" count={3} name={(n) => ["Classic", "Hard", "Expert"][n - 1]} about={(n) => `${Fc.LEVEL_CELLS[n - 1]} free cells. ${n === 1 ? "The usual game" : "Every deal can be solved"}`} all onGo={goLevel} />
        </div>
      )}
      <p className="text-center text-xs text-ink-3 [@media(max-height:479px)]:hidden">Tap a card (or the top card of a run) and then where it goes. Double-tap sends a card home. Deal #{seed}.</p>
    </div>
  );
}

/** The suit of the single card you are holding, or none. */
function holding(state: Fc.FcState, sel: Sel) {
  if (!sel || sel.n !== 1) return -1;
  const c = sel.from.k === "cell" ? state.cells[sel.from.i] : sel.from.k === "col" ? state.cols[sel.from.i].at(-1) : undefined;
  return c === null || c === undefined ? -1 : Fc.suitOf(c);
}

/** One of the table's controls: a picture on a phone, picture and word where there is room. */
function Tool({ icon, label, title, onClick, disabled, pressed, testid }: { icon: IconName; label: string; title?: string; onClick: () => void; disabled?: boolean; pressed?: boolean; testid?: string }) {
  return (
    <Button size="sm" variant="outline" icon={icon} onClick={onClick} disabled={disabled} aria-label={label} title={title ?? label} aria-pressed={pressed} data-testid={testid} className={cn("!w-10 !px-0 lg:!w-auto lg:!px-3.5", pressed && "!border-accent !bg-accent-soft !text-accent-text")}>
      <span className="hidden lg:inline">{label}</span>
    </Button>
  );
}

/** An empty place, pressed into the felt. */
const HOLLOW: React.CSSProperties = { background: "rgb(0 0 0 / .17)", boxShadow: "inset 0 2px 5px rgb(0 0 0 / .45), inset 0 0 0 1.5px rgb(226 190 110 / .42)" };

function Slot({ children, onClick, shake, fits, label, home, testid }: { children?: React.ReactNode; onClick: () => void; shake: boolean; fits: boolean; label: string; home?: number; testid: string }) {
  return (
    <button onClick={onClick} aria-label={label} className={cn("relative grid aspect-[5/7] place-items-center rounded-[8px]", shake && "anim-shake")} style={HOLLOW} data-testid={testid}>
      {home !== undefined && <SuitShape suit={home} className="w-1/2 text-[#e2be6e]/45" />}
      <span className="absolute inset-0">{children}</span>
      {fits && <span className="anim-pulse pointer-events-none absolute inset-0 rounded-[8px]" style={{ boxShadow: "0 0 0 2px rgb(255 240 190 / .95), 0 0 14px 3px rgb(255 226 140 / .55)" }} />}
    </button>
  );
}
