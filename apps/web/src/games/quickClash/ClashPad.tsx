import { useEffect, useRef, useState } from "react";
import { Clash } from "@toli/shared";
import * as Mem from "@toli/shared/games/memory";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { Thing, thingName, usePicture } from "../../design/pictures";
import { Beams, curtain, ReadyLamps } from "../../design/stage";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { useServerNow } from "../../room/RoomProvider";
import type { ClashMatch, Player } from "../../room/types";
import { TimeBar } from "../common";

type Props = { match: ClashMatch; players: Player[]; clockOffset: number; onTap: (ms?: number) => void; onPick: (choice: number, ms: number) => void };

/** Each mini-challenge has its own curtain. */
const DYE: Record<Clash.ClashMode, string> = { tap: "#7d2430", ink: "#3b3f8f", sum: "#28594a", odd: "#1f6f78", count: "#8a2d4f", clock: "#8f5a1c", next: "#2467a3", gone: "#6a48b8", flip: "#3d4c63", word: "#3f7434" };

/**
 * Quick Clash: one screen, ten mini-challenges. The server says which one is
 * on and sends the puzzle when it starts; this screen shows it and reports
 * the first answer. Everything reacts on pointer down, not click, to save the
 * browser's own delay.
 */
export function ClashPad(props: Props) {
  const { match, players } = props;
  const now = useServerNow(props.clockOffset, 200);
  const me = players.find((p) => p.isYou)!;
  const info = Clash.modeInfo(match.mode, match.level);
  const mine = match.times[me.id];
  const playing = mine !== undefined;
  // Our own clock, from the moment the challenge appeared here. The server only accepts it if it's plausible.
  // Set while drawing, not in an effect: the puzzle's own timers start from it.
  const seenAt = useRef(0);
  const seenRound = useRef(0);
  const live = match.stage === "go" ? match.startedAt + match.round : 0;
  if (live && seenRound.current !== live) seenAt.current = performance.now();
  seenRound.current = live;
  const since = () => Math.round(performance.now() - seenAt.current);

  // The moment your answer is known to be right or wrong.
  const told = useRef("");
  useEffect(() => {
    const key = `${match.startedAt}:${match.round}:${String(mine)}`;
    if (mine === null || mine === undefined || told.current === key) return;
    told.current = key;
    if (match.mode === "clock") return;
    if (typeof mine === "number") sfx.home();
    else sfx.bad();
  }, [mine, match.round, match.startedAt, match.mode]);

  if (match.stage === "reveal") return <RoundReveal match={match} players={players} />;
  if (match.mode === "tap") return <TapPad {...props} mine={mine} since={since} />;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3" data-testid="clash-puzzle">
      {match.stage === "armed" || !match.puzzle ? (
        <div key={match.round} className="relative grid min-h-[150px] flex-1 place-items-center overflow-hidden rounded-sheet p-6 text-center text-on-night [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:p-2" style={curtain(DYE[match.mode])}>
          <Beams />
          <div className="relative">
            <p className="anim-slam font-display text-4xl leading-tight font-extrabold sm:text-5xl [@media(max-height:480px)]:text-3xl">{info.name}</p>
            <p className="mx-auto mt-3 max-w-sm text-lg leading-snug font-semibold [@media(max-height:480px)]:mt-1 [@media(max-height:480px)]:text-base">{info.how}</p>
            <div className="mt-6 [@media(max-height:480px)]:mt-2">
              <ReadyLamps />
            </div>
            <p className="mt-6 text-sm opacity-85 [@media(max-height:480px)]:mt-1">First right answer gets 3 points, then 2, then 1.</p>
          </div>
        </div>
      ) : match.mode === "clock" ? (
        <ClockPad {...props} mine={mine} since={since} seenAt={seenAt} />
      ) : (
        <PuzzlePad key={match.round} {...props} mine={mine} since={since} seenAt={seenAt} />
      )}
      {match.stage === "go" && match.mode !== "clock" && <TimeBar deadline={match.goAt + info.ms} now={now} total={info.ms} tone="rani" />}
      {!playing && <p className="text-center text-sm text-ink-3">You're watching this one.</p>}
    </div>
  );
}

type Mine = ClashMatch["times"][string] | undefined;

/** A big buzzer: dark red while you wait, orange when it tries to catch you out, green when it's time. */
function TapPad({ match, onTap: send, mine, since }: Props & { mine: Mine; since: () => number }) {
  const go = match.stage === "go", fake = !go && !!match.fake;
  const tapped = mine !== null;
  const photo = usePicture("stage/buzzer");
  const onTap = () => {
    if (!tapped) send(go ? since() : undefined);
  };
  const label = mine === undefined ? (go ? "Green!" : "Wait…") : mine === "early" ? "Too early!" : tapped ? `${mine} ms` : go ? "TAP!" : fake ? "Not yet!" : "Wait for green…";
  const sub = mine === undefined ? "You're watching this one." : mine === "early" ? "False start. No points this round." : tapped ? "Nice. Waiting for the others…" : go ? "Now! As fast as you can" : Clash.modeInfo("tap", match.level).how;
  const lit = go ? 2 : fake ? 1 : 0;
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3">
      <button
        onPointerDown={(e) => e.button === 0 && onTap()}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            onTap();
          }
        }}
        aria-live="assertive"
        aria-label={`${label}. ${sub}`}
        data-light={["red", "orange", "green"][lit]}
        className="relative flex min-h-[150px] w-full flex-1 touch-manipulation flex-col items-center justify-center gap-4 overflow-hidden rounded-sheet p-4 text-center text-on-night select-none [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-6"
        style={curtain(go && !tapped ? "#1d7a43" : mine === "early" ? "#5a1420" : tapped && mine !== undefined ? "#24573d" : fake ? "#8f5a1c" : DYE.tap)}
      >
        <span
          className={cn("relative grid w-[min(62vw,40vh,280px)] shrink-0 place-items-center transition-transform duration-75 [@media(max-height:480px)]:w-[min(40vw,46vh)]", tapped && mine !== undefined && "scale-[.94]")}
          style={{ aspectRatio: "1", borderRadius: "50%", background: photo ? `url(/stage/buzzer.webp) ${lit * 50}% 0 / 300% 100%` : ["#b32c26", "#ff9b26", "#2fc65f"][lit], boxShadow: go && !tapped ? "0 0 60px 18px rgb(60 230 130 / .55), 0 14px 22px rgb(0 0 0 / .5)" : "0 14px 22px rgb(0 0 0 / .5)" }}
          aria-hidden
        >
          {typeof mine === "number" && <span className="anim-ring absolute inset-0 rounded-full border-[6px] border-[#ffd766]" />}
          {mine === "early" && <Icon name="x" size={72} className="text-white" />}
          {typeof mine === "number" && <Icon name="check" size={72} className="text-white drop-shadow-[0_2px_4px_rgb(0_0_0/.6)]" />}
        </span>
        <span className="flex flex-col items-center gap-2">
          <span className={cn("font-display text-[40px] leading-none font-extrabold sm:text-[52px]", (go || mine === "early") && "anim-slam")}>{label}</span>
          <span className="max-w-xs px-2 text-[15px] font-semibold">{sub}</span>
        </span>
      </button>
      <p className="text-center text-sm text-ink-3 [@media(max-height:600px)]:hidden">Keyboard: press Space or Enter.</p>
    </div>
  );
}

/** One of our pictures where we have one, otherwise the phone's own. */
function Picture({ e, className }: { e: string; className?: string }) {
  const i = Mem.ICONS.indexOf(e);
  return i < 0 ? <span className={className}>{e}</span> : <Thing i={i} emoji={e} className={className ?? "w-full"} />;
}
const nameOf = (e: string) => {
  const i = Mem.ICONS.indexOf(e);
  return i < 0 ? e : thingName(i);
};

function PuzzlePad({ match, onPick, mine, since, seenAt }: Props & { mine: Mine; since: () => number; seenAt: React.MutableRefObject<number> }) {
  const p = match.puzzle!;
  const [chosen, setChosen] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const wood = usePicture("cards/tile"), slate = usePicture("stage/chalk");
  useEffect(() => {
    setChosen(null);
    setHidden(false);
    if (!p.hideMs) return;
    const t = window.setTimeout(() => setHidden(true), Math.max(0, p.hideMs - (performance.now() - seenAt.current)));
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.round]);
  // "Who left?": the answers come when the pictures have changed.
  const early = !!p.after && !hidden;
  const open = mine === null && chosen === null && !early;
  const pick = (i: number) => {
    if (!open) return;
    sfx.tap();
    setChosen(i);
    onPick(i, since());
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (p.options && n >= 1 && n <= p.options.length) pick(n - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const right = typeof mine === "number", wrong = mine === "wrong";
  const board = match.mode === "sum" || match.mode === "next";
  const how = Clash.modeInfo(match.mode, match.level).how;

  return (
    <>
      {/* Phones held sideways: the puzzle on the left, the answers on the right. */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 [@media(max-height:480px)]:flex-row">
        <div
          className={cn("relative grid min-h-[130px] flex-1 place-items-center overflow-hidden rounded-sheet bg-night p-4 text-on-night [container-type:inline-size] [@media(max-height:480px)]:[container-type:size] [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:p-2", wrong && "anim-shake")}
          style={board ? { background: slate ? "url(/stage/chalk.webp) center / 100% 100%" : "#24382f", borderRadius: 14 } : curtain(DYE[match.mode])}
          aria-live="polite"
        >
          {!board && <Beams />}
          {p.ink && (
            <span className="relative flex flex-col items-center gap-4 [@media(max-height:480px)]:gap-2">
              {p.ask && (
                <span className="anim-slam rounded-full bg-[#f5f3ed] px-4 py-1.5 text-lg font-extrabold text-[#242824]" data-testid="clash-ask">
                  {p.ask === "ink" ? "Which INK colour?" : "Which WORD?"}
                </span>
              )}
              <span className="font-display text-[64px] leading-none font-extrabold drop-shadow-[0_5px_6px_rgb(0_0_0/.5)] sm:text-[88px]" style={{ color: p.ink }} data-testid="clash-text">
                {p.text}
              </span>
            </span>
          )}
          {board && (
            <span className="font-display tabular relative text-center whitespace-pre leading-tight font-extrabold text-[#f3f1e4] [text-shadow:0_0_1px_#fff,0_0_7px_rgb(255_255_255/.25)]" style={{ fontSize: `clamp(24px, ${Math.min(17, 150 / Math.max(6, p.text!.length))}cqw, 72px)` }} data-testid="clash-text">
              {p.text}
            </span>
          )}
          {match.mode === "word" && (
            <span className="relative flex justify-center gap-[1.2cqw]" role="img" aria-label={`Letters: ${[...p.text!].join(" ")}`} data-testid="clash-text">
              {[...p.text!].map((c, i) => (
                <span key={i} className="anim-rise font-display grid place-items-center font-extrabold text-[#242824]" style={{ width: `min(${84 / p.text!.length}cqw, 76px)`, aspectRatio: "50 / 67", paddingBottom: "8%", fontSize: `min(${50 / p.text!.length}cqw, 46px)`, animationDelay: `${i * 40}ms`, background: wood ? "url(/cards/tile.webp) center / 100% 100%" : "#fbf3e2", borderRadius: wood ? 0 : 8 }}>
                  {c}
                </span>
              ))}
            </span>
          )}
          {p.arrow && (
            <span className="relative flex flex-col items-center gap-3 [@media(max-height:480px)]:gap-1.5">
              <span className="anim-slam grid w-[min(46cqw,34vh,190px)] place-items-center rounded-full border-[7px] border-[#f5f3ed] shadow-[0_12px_18px_rgb(0_0_0/.45)]" style={{ aspectRatio: "1", background: p.opposite ? "radial-gradient(circle at 35% 25%, #e8534a, #9c1c1c)" : "radial-gradient(circle at 35% 25%, #3fbf70, #12693a)" }} data-testid="clash-arrow" data-arrow={p.arrow} data-opposite={p.opposite ? "1" : "0"} role="img" aria-label={`${p.opposite ? "Red" : "Green"} arrow pointing ${p.arrow}`}>
                <svg viewBox="0 0 100 100" className="w-[74%]" style={{ rotate: { up: "0deg", right: "90deg", down: "180deg", left: "270deg" }[p.arrow] }} aria-hidden>
                  <path d="M50 10L84 48H62V90H38V48H16Z" fill="#fffdf4" />
                </svg>
              </span>
              <span className="text-lg font-extrabold">{p.opposite ? "Opposite way!" : "Same way"}</span>
            </span>
          )}
          {p.dots &&
            (hidden ? (
              <span className="anim-slam font-display relative text-4xl font-extrabold">How many?</span>
            ) : (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-3 h-[calc(100%-24px)] w-[calc(100%-24px)] overflow-visible" role="img" aria-label="Dots to count">
                {p.dots.map(([x, y], i) => (
                  <g key={i} transform={`translate(${x} ${y})`}>
                    <line x1="0" x2="0.01" stroke="#000" opacity=".35" className="[stroke-width:30px] [@media(max-height:480px)]:[stroke-width:20px]" strokeLinecap="round" vectorEffect="non-scaling-stroke" transform="translate(.5 1.4)" />
                    <line x1="0" x2="0.01" stroke="#e08a12" className="[stroke-width:28px] [@media(max-height:480px)]:[stroke-width:18px]" data-dot strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                    <line x1="0" x2="0.01" stroke="#ffc247" className="[stroke-width:22px] [@media(max-height:480px)]:[stroke-width:14px]" strokeLinecap="round" vectorEffect="non-scaling-stroke" transform="translate(-.3 -.5)" />
                    <line x1="0" x2="0.01" stroke="#fff3cf" className="[stroke-width:8px] [@media(max-height:480px)]:[stroke-width:5px]" strokeLinecap="round" vectorEffect="non-scaling-stroke" transform="translate(-1 -1.6)" />
                  </g>
                ))}
              </svg>
            ))}
          {p.cells && !p.after && (
            <div className={cn("relative grid w-full gap-1.5 [@media(max-height:480px)]:max-w-[var(--fit)] [@media(max-height:480px)]:grid-cols-10 [@media(max-height:480px)]:gap-1", p.cells.length > 20 ? "max-w-[min(440px,52vh)] grid-cols-6" : "max-w-[420px] grid-cols-5")} style={{ ["--fit" as string]: `calc(100cqh * ${10 / Math.ceil(p.cells.length / 10)})` }} role="group" aria-label="Find the odd one out">
              {p.cells.map((c, i) => (
                <button key={i} onPointerDown={() => pick(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pick(i)} disabled={!open} data-cell={i} aria-label={`Cell ${i + 1}: ${c}`} className={cn("grid aspect-square touch-manipulation place-items-center rounded-control bg-[#fbf3e2] text-[min(8.5cqw,40px)] leading-none shadow-[0_3px_0_#b9a888,0_5px_8px_rgb(0_0_0/.35)]", chosen === i && "ring-4 ring-[#ffd766]")}>
                  {c}
                </button>
              ))}
            </div>
          )}
          {p.after && (
            <div className="relative flex w-full flex-col items-center gap-3 [@media(max-height:480px)]:gap-1.5">
              <p className="font-display text-xl font-extrabold [@media(max-height:480px)]:text-base">{hidden ? "Who left?" : "Remember these…"}</p>
              <div key={hidden ? "after" : "before"} className="flex max-w-[460px] flex-wrap justify-center gap-2 [@media(max-height:480px)]:gap-1" data-testid={hidden ? "clash-after" : "clash-before"}>
                {(hidden ? p.after : p.cells!).map((c, i) => (
                  <span key={i} className="anim-rise grid w-[min(24cqw,12vh,92px)] place-items-center rounded-[14%] bg-[#fbf3e2] p-[1.5%] shadow-[0_3px_0_#b9a888,0_5px_8px_rgb(0_0_0/.35)]" style={{ aspectRatio: "1", animationDelay: `${i * 30}ms` }} role="img" aria-label={nameOf(c)}>
                    <Picture e={c} className="w-[92%]" />
                  </span>
                ))}
              </div>
            </div>
          )}
          {right && <span className="anim-ring pointer-events-none absolute inset-0 m-auto h-40 w-40 rounded-full border-[8px] border-[#ffd766]" aria-hidden />}
          {(right || wrong) && (
            <span className={cn("anim-slam absolute top-3 right-3 grid h-12 w-12 place-items-center rounded-full text-white shadow-2", right ? "bg-[#23804a]" : "bg-[#b32c26]")} aria-hidden>
              <Icon name={right ? "check" : "x"} size={28} />
            </span>
          )}
        </div>
        {p.options && (
          <div className="grid grid-cols-2 gap-2.5 [@media(max-height:480px)]:w-[46%]" role="group" aria-label="Answers">
            {p.options.map((o, i) => (
              <button
                key={i}
                onPointerDown={() => pick(i)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pick(i)}
                disabled={!open}
                data-clash-option={i}
                aria-label={p.arrow ? ["Left", "Up", "Down", "Right"][i] : p.after ? nameOf(o) : undefined}
                className={cn(
                  "lip-line font-display grid min-h-16 touch-manipulation place-items-center rounded-card border-2 bg-surface text-2xl font-extrabold [@media(max-height:480px)]:min-h-12",
                  p.arrow && "text-4xl",
                  chosen === i ? (right ? "border-success bg-success-soft" : wrong ? "border-danger bg-danger-soft" : "border-ink") : "border-line-strong",
                  !open && chosen !== i && "opacity-50",
                )}
              >
                {p.after ? early ? "?" : <Picture e={o} className="w-14 [@media(max-height:480px)]:w-10" /> : o}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="text-center text-sm font-semibold text-ink-2" aria-live="polite">
        {wrong ? "Not that one. Waiting for the others…" : right ? `Right, in ${(mine / 1000).toFixed(1)} s` : p.ask ? (p.ask === "ink" ? "Tap the colour of the ink. Ignore the word." : "Tap the word you read. Ignore the colour.") : how}
      </p>
    </>
  );
}

/** A stopwatch whose hand shows for a moment, then hides: the rest is in your head. */
function ClockPad({ match, onTap, mine, since, seenAt }: Props & { mine: Mine; since: () => number; seenAt: React.MutableRefObject<number> }) {
  const [t, setT] = useState(0);
  const [sent, setSent] = useState(false);
  const hide = match.puzzle!.hideMs!, target = (match.puzzle!.targetMs ?? 5000) / 1000;
  const photo = usePicture("stage/watch");
  useEffect(() => {
    setSent(false);
    let raf = 0;
    const tick = () => {
      setT(performance.now() - seenAt.current);
      if (performance.now() - seenAt.current < hide + 100) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [match.round, hide, seenAt]);
  const stop = () => {
    if (mine !== null || sent) return;
    sfx.tap();
    setSent(true);
    onTap(since());
  };
  const stopped = typeof mine === "number" || sent, seen = t < hide;
  return (
    <button
      onPointerDown={(e) => e.button === 0 && stop()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          stop();
        }
      }}
      data-testid="clash-stop"
      className="relative flex min-h-[150px] w-full flex-1 touch-manipulation flex-col items-center justify-center gap-4 overflow-hidden rounded-sheet p-3 text-center text-on-night [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-6"
      style={curtain(DYE.clock)}
    >
      <Beams />
      <span className="relative w-[min(58vw,38vh,280px)] shrink-0 [@media(max-height:480px)]:w-[min(36vw,44vh)]" style={{ aspectRatio: "480 / 560", background: photo ? "url(/stage/watch.webp) center / 100% 100%" : "radial-gradient(circle at 50% 57%, #fbf5e6 0 40%, #d8a53f 41% 47%, transparent 48%)", filter: "drop-shadow(0 12px 14px rgb(0 0 0 / .45))" }} aria-hidden>
        {/* The hand goes round once in ten seconds. */}
        <span className={cn("absolute top-[57.1%] left-1/2 h-0 w-0 transition-opacity duration-300", seen ? "opacity-100" : "opacity-0")} style={{ rotate: `${(Math.min(t, hide) / 10_000) * 360}deg` }}>
          <span className="absolute bottom-0 left-[-3px] h-[min(19vw,12vh,88px)] w-1.5 rounded-full bg-[#b8352c]" />
        </span>
        <span className="absolute top-[57.1%] left-1/2 grid h-0 w-0 place-items-center">
          <span className="font-display tabular text-[min(13vw,8.5vh,62px)] font-extrabold text-[#2a2520]">{seen ? "" : stopped ? "✓" : "?"}</span>
        </span>
      </span>
      <span className="relative flex flex-col items-center gap-1.5">
        <span className="font-display tabular text-[44px] leading-none font-extrabold">{stopped ? "Stopped" : seen ? (t / 1000).toFixed(1) : "Now count…"}</span>
        <span className="text-lg font-semibold">{stopped ? "Waiting for the others…" : `Tap at ${target} seconds`}</span>
      </span>
    </button>
  );
}

function RoundReveal({ match, players }: { match: ClashMatch; players: Player[] }) {
  const target = match.puzzle?.targetMs ?? 5000;
  const good = (t: Mine) => (typeof t === "number" ? Clash.score(match.mode, t, target) : 9e9);
  const rows = players
    .filter((p) => p.id in match.times)
    .map((p) => ({ p, t: match.times[p.id] }))
    .sort((a, b) => good(a.t) - good(b.t));
  const q = match.puzzle;
  const word = match.answer === null || !q ? null : (q.options?.[match.answer] ?? q.cells?.[match.answer] ?? null);
  const said = (id: string, t: Mine) => {
    if (t === "early") return "False start";
    if (t === "wrong") {
      const c = match.picks[id];
      const w = c === undefined ? undefined : q?.options?.[c];
      return w ? `Said ${q?.after ? nameOf(w) : w}` : "Wrong one";
    }
    if (t === null || t === undefined) return "No answer";
    return match.mode === "tap" ? `${t} ms` : `${(t / 1000).toFixed(match.mode === "clock" ? 2 : 1)} s`;
  };
  const best = Math.max(1, ...Object.values(match.scores));
  const next = match.round < match.rounds ? match.modes[match.round] : null;
  return (
    <div className="mx-auto w-full max-w-xl shrink-0 overflow-hidden rounded-sheet border border-line bg-surface [@media(max-height:480px)]:max-w-3xl" data-testid="clash-reveal">
      <div className="relative flex items-center justify-center gap-3 overflow-hidden px-4 py-4 text-on-night [@media(max-height:480px)]:py-2" style={curtain(DYE[match.mode])}>
        <Beams />
        <h2 className="relative text-center text-2xl font-extrabold">{Clash.modeInfo(match.mode, match.level).name}</h2>
        {word && (
          <span className="anim-slam relative flex items-center gap-1.5 rounded-full bg-[#f5f3ed] px-3 py-1 text-lg font-extrabold text-[#242824]" data-testid="clash-answer">
            {q?.after ? <Picture e={word} className="w-8" /> : null}
            {q?.after ? nameOf(word) : word}
          </span>
        )}
      </div>
      <ol className="flex flex-col gap-2 p-3 sm:p-4 [@media(max-height:480px)]:grid [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:gap-1.5 [@media(max-height:480px)]:p-2">
        {rows.map(({ p, t }, i) => {
          const pts = match.points[p.id] ?? 0;
          const ok = typeof t === "number", first = i === 0 && pts > 0;
          return (
            <li key={p.id} className={cn("anim-rise relative overflow-hidden rounded-md p-2.5 [@media(max-height:480px)]:p-1.5", p.isYou ? "bg-accent-soft ring-2 ring-accent" : "bg-surface-2")} style={{ animationDelay: `${i * 70}ms` }}>
              <div className="flex items-center gap-3">
                <span className="relative shrink-0">
                  <Avatar face={p.face} color={p.color} size={36} />
                  {first && <Icon name="crown" size={18} className="anim-slam absolute -top-2.5 -right-1.5 rotate-12 text-marigold-text" />}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{p.isYou ? "You" : p.name}</span>
                <span className={cn("font-display font-bold whitespace-nowrap", ok ? "text-lg" : "text-sm text-danger")}>{said(p.id, t)}</span>
                <span className="w-10 text-right font-extrabold text-success">{pts ? <span className="anim-slam inline-block" style={{ animationDelay: `${300 + i * 90}ms` }}>+{pts}</span> : ""}</span>
              </div>
              {/* The match so far */}
              <div className="mt-1.5 flex items-center gap-2 [@media(max-height:480px)]:hidden">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <span className="anim-bar block h-full rounded-full" style={{ width: `${((match.scores[p.id] ?? 0) / best) * 100}%`, background: `var(--p${p.color})` }} />
                </span>
                <span className="tabular w-12 text-right text-xs font-bold text-ink-2">{match.scores[p.id] ?? 0} pts</span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="pb-3 text-center text-sm text-ink-3 [@media(max-height:480px)]:pb-1.5">{next ? `Next: ${Clash.modeInfo(next, match.level).name}` : "Final scores coming up…"}</p>
    </div>
  );
}
