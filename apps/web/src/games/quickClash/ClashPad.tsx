import { useEffect, useRef, useState } from "react";
import { Clash } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { useServerNow } from "../../room/RoomProvider";
import type { ClashMatch, Player } from "../../room/types";
import { TimeBar } from "../common";

type Props = { match: ClashMatch; players: Player[]; clockOffset: number; onTap: (ms?: number) => void; onPick: (choice: number, ms: number) => void };

/**
 * Quick Clash: one screen, six mini-challenges. The server says which one is
 * on and sends the puzzle when it starts; this screen shows it and reports
 * the first answer. Everything reacts on pointer down, not click, to save the
 * browser's own delay.
 */
export function ClashPad(props: Props) {
  const { match, players } = props;
  const now = useServerNow(props.clockOffset, 200);
  const me = players.find((p) => p.isYou)!;
  const info = Clash.CLASH_MODES[match.mode];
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

  if (match.stage === "reveal") return <RoundReveal match={match} players={players} />;
  if (match.mode === "tap") return <TapPad {...props} mine={mine} since={since} />;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3" data-testid="clash-puzzle">
      {match.stage === "armed" || !match.puzzle ? (
        <div className="grid min-h-[150px] flex-1 place-items-center rounded-sheet border-2 border-line bg-surface p-6 [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:p-2 text-center">
          <div>
            <p className="font-display text-3xl leading-tight font-extrabold">{info.name}</p>
            <p className="mt-2 text-lg text-ink-2">{info.how}</p>
            <p className="mt-4 text-sm text-ink-3 [@media(max-height:480px)]:mt-1">First right answer gets 3 points, then 2, then 1.</p>
          </div>
        </div>
      ) : match.mode === "clock" ? (
        <ClockPad {...props} mine={mine} since={since} seenAt={seenAt} />
      ) : (
        <PuzzlePad {...props} mine={mine} since={since} seenAt={seenAt} />
      )}
      {match.stage === "go" && match.mode !== "clock" && <TimeBar deadline={match.goAt + info.ms} now={now} total={info.ms} tone="rani" />}
      {!playing && <p className="text-center text-sm text-ink-3">You're watching this one.</p>}
    </div>
  );
}

type Mine = ClashMatch["times"][string] | undefined;

function TapPad({ match, onTap: send, mine, since }: Props & { mine: Mine; since: () => number }) {
  const go = match.stage === "go";
  const tapped = mine !== null;
  const onTap = () => {
    if (!tapped) send(go ? since() : undefined);
  };
  const label = mine === undefined ? (go ? "Green!" : "Wait…") : mine === "early" ? "Too early!" : tapped ? `${mine} ms` : go ? "TAP!" : "Wait for green…";
  const sub = mine === undefined ? "You're watching this one." : mine === "early" ? "False start. No points this round." : tapped ? "Nice. Waiting for the others…" : go ? "Now! As fast as you can" : "Tap the moment this turns green. Early taps don't count.";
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
        className={cn(
          "relative flex min-h-[150px] w-full flex-1 touch-manipulation [@media(max-height:480px)]:min-h-0 flex-col items-center justify-center gap-3 rounded-sheet border-2 text-center transition-colors duration-75",
          mine === "early" ? "border-danger bg-danger-soft text-danger" : go && !tapped ? "border-transparent text-white" : tapped && mine !== undefined ? "border-success bg-success-soft text-success" : "border-line bg-surface-2 text-ink",
        )}
        style={go && !tapped ? { background: "#23804a" } : undefined}
      >
        <Icon name={mine === "early" ? "alert" : tapped && mine !== undefined ? "check" : "bolt"} size={44} />
        <span className="font-display text-[44px] leading-none font-extrabold sm:text-[56px]">{label}</span>
        <span className="max-w-xs px-4 text-[15px] font-semibold">{sub}</span>
      </button>
      <p className="text-center text-sm text-ink-3 [@media(max-height:600px)]:hidden">Keyboard: press Space or Enter.</p>
    </div>
  );
}

function PuzzlePad({ match, onPick, mine, since, seenAt }: Props & { mine: Mine; since: () => number; seenAt: React.MutableRefObject<number> }) {
  const p = match.puzzle!;
  const [chosen, setChosen] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    setChosen(null);
    setHidden(false);
    if (!p.dots) return;
    const t = window.setTimeout(() => setHidden(true), Math.max(0, p.hideMs! - (performance.now() - seenAt.current)));
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.round]);
  const open = mine === null && chosen === null;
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

  return (
    <>
      {/* Phones held sideways: the puzzle on the left, the answers on the right. */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 [@media(max-height:480px)]:flex-row">
      <div className="relative grid min-h-[130px] flex-1 [@media(max-height:480px)]:min-h-0 place-items-center overflow-hidden rounded-sheet bg-night p-4 text-on-night [@media(max-height:480px)]:p-2" aria-live="polite">
        {p.ink && (
          <span className="font-display text-[64px] leading-none font-extrabold sm:text-[84px]" style={{ color: p.ink }} data-testid="clash-text">
            {p.text}
          </span>
        )}
        {match.mode === "sum" && (
          <span className="font-display tabular text-[56px] leading-none font-extrabold sm:text-[72px]" data-testid="clash-text">
            {p.text}
          </span>
        )}
        {p.dots &&
          (hidden ? (
            <span className="font-display text-3xl font-extrabold">How many?</span>
          ) : (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-3 h-[calc(100%-24px)] w-[calc(100%-24px)] overflow-visible" role="img" aria-label="Dots to count">
              {p.dots.map(([x, y], i) => (
                <g key={i} transform={`translate(${x} ${y})`}>
                  <line x1="0" x2="0.01" stroke="#ffb52b" className="[stroke-width:26px] [@media(max-height:480px)]:[stroke-width:17px]" data-dot strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </g>
              ))}
            </svg>
          ))}
        {p.cells && (
          <div className="grid w-full max-w-[420px] grid-cols-5 gap-1.5 [@media(max-height:480px)]:max-w-none [@media(max-height:480px)]:grid-cols-10" role="group" aria-label="Find the odd one out">
            {p.cells.map((c, i) => (
              <button key={i} onPointerDown={() => pick(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pick(i)} disabled={!open} data-cell={i} aria-label={`Cell ${i + 1}: ${c}`} className={cn("grid aspect-square touch-manipulation place-items-center rounded-control bg-white/10 text-[min(8.5vw,40px)]", chosen === i && "ring-4 ring-white")}>
                {c}
              </button>
            ))}
          </div>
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
              className={cn("lip-line font-display min-h-16 touch-manipulation [@media(max-height:480px)]:min-h-12 rounded-card border-2 bg-surface text-2xl font-extrabold", chosen === i ? "border-ink" : "border-line-strong", !open && chosen !== i && "opacity-50")}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      </div>
      <p className="text-center text-sm font-semibold text-ink-2" aria-live="polite">
        {mine === "wrong" ? "Not that one. Waiting for the others…" : typeof mine === "number" ? `Right, in ${(mine / 1000).toFixed(1)} s` : Clash.CLASH_MODES[match.mode].how}
      </p>
    </>
  );
}

/** The counter shows for a moment, then hides: the rest is in your head. */
function ClockPad({ match, onTap, mine, since, seenAt }: Props & { mine: Mine; since: () => number; seenAt: React.MutableRefObject<number> }) {
  const [t, setT] = useState(0);
  const [sent, setSent] = useState(false);
  const hide = match.puzzle!.hideMs!;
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
      className="flex min-h-[150px] w-full flex-1 touch-manipulation [@media(max-height:480px)]:min-h-0 flex-col items-center justify-center gap-3 rounded-sheet bg-night text-center text-on-night"
    >
      <span className="font-display tabular text-[64px] leading-none font-extrabold">{typeof mine === "number" || sent ? "Stopped" : t < hide ? (t / 1000).toFixed(1) : "?"}</span>
      <span className="text-lg font-semibold">{typeof mine === "number" || sent ? "Waiting for the others…" : "Tap at 5 seconds"}</span>
    </button>
  );
}

function RoundReveal({ match, players }: { match: ClashMatch; players: Player[] }) {
  const target = 5000;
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
      return w ? `Said ${w}` : "Wrong one";
    }
    if (t === null || t === undefined) return "No answer";
    return match.mode === "tap" ? `${t} ms` : `${(t / 1000).toFixed(match.mode === "clock" ? 2 : 1)} s`;
  };
  return (
    <div className="mx-auto w-full max-w-xl rounded-sheet border border-line bg-surface p-4 sm:p-6" data-testid="clash-reveal">
      <h2 className="mb-3 text-center text-xl font-extrabold">
        {Clash.CLASH_MODES[match.mode].name}
        {word && <span className="text-ink-2">: {word}</span>}
      </h2>
      <ol className="flex flex-col gap-2">
        {rows.map(({ p, t }) => {
          const pts = match.points[p.id] ?? 0;
          const ok = typeof t === "number";
          return (
            <li key={p.id} className={cn("flex items-center gap-3 rounded-md p-2.5", p.isYou ? "bg-accent-soft ring-2 ring-accent" : "bg-surface-2")}>
              <Avatar face={p.face} color={p.color} size={36} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.isYou ? "You" : p.name}</span>
              <span className={cn("font-display font-bold whitespace-nowrap", ok ? "text-lg" : "text-sm text-danger")}>{said(p.id, t)}</span>
              <span className="w-10 text-right text-sm font-bold text-success">{pts ? `+${pts}` : ""}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center text-sm text-ink-3">{match.round < match.rounds ? `Next: ${Clash.CLASH_MODES[match.modes[match.round]].name}` : "Final scores coming up…"}</p>
    </div>
  );
}
