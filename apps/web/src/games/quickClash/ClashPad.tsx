import { useEffect, useRef } from "react";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import type { ClashMatch, Player } from "../../room/types";

/**
 * Quick Clash: reaction round. One huge target, usable with a thumb, a mouse,
 * or Space / Enter. We act on pointerdown, not click, to shave ~100 ms of
 * browser delay off every tap.
 */
export function ClashPad({ match, players, onTap: send }: { match: ClashMatch; players: Player[]; onTap: (ms?: number) => void }) {
  const me = players.find((p) => p.isYou)!;
  // Measure our own reaction from the moment green appeared on this screen; the server only accepts it if it's plausible.
  const goSeen = useRef<number | null>(null);
  useEffect(() => {
    goSeen.current = match.stage === "go" ? performance.now() : null;
  }, [match.stage, match.round]);
  const onTap = () => send(goSeen.current !== null ? Math.round(performance.now() - goSeen.current) : undefined);
  const mine = match.times[me.id];
  const go = match.stage === "go";
  const tapped = mine !== null && mine !== undefined;

  if (match.stage === "reveal") return <RoundReveal match={match} players={players} />;

  const label = mine === "early" ? "Too early!" : tapped ? `${mine} ms` : go ? "TAP!" : "Wait for green…";
  const sub = mine === "early" ? "False start. No points this round." : tapped ? "Nice. Waiting for the others…" : go ? "Now! As fast as you can" : "Tap the moment this turns green. Early taps don't count.";

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3">
      <button
        onPointerDown={(e) => {
          if (e.button === 0 && !tapped) onTap();
        }}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat && !tapped) {
            e.preventDefault();
            onTap();
          }
        }}
        aria-live="assertive"
        aria-label={`${label}. ${sub}`}
        className={cn(
          "relative flex min-h-[150px] w-full flex-1 touch-manipulation flex-col items-center justify-center gap-3 rounded-[28px] border-2 text-center transition-colors duration-75",
          mine === "early" ? "border-danger bg-danger-soft text-danger" : go && !tapped ? "border-transparent text-white" : tapped ? "border-success bg-success-soft text-success" : "border-line bg-surface-2 text-ink",
        )}
        style={go && !tapped && mine !== "early" ? { background: "#3fc27a" } : undefined}
      >
        <Icon name={mine === "early" ? "alert" : tapped ? "check" : "bolt"} size={44} />
        <span className="font-display text-[44px] leading-none font-extrabold sm:text-[56px]">{label}</span>
        <span className="max-w-xs px-4 text-[15px] font-semibold opacity-85">{sub}</span>
      </button>
      <p className="text-center text-sm text-ink-3 [@media(max-height:600px)]:hidden">Keyboard: press Space or Enter.</p>
    </div>
  );
}

function RoundReveal({ match, players }: { match: ClashMatch; players: Player[] }) {
  const rows = players
    .filter((p) => p.id in match.times)
    .map((p) => ({ p, t: match.times[p.id] }))
    .sort((a, b) => (typeof a.t === "number" ? a.t : 9e9) - (typeof b.t === "number" ? b.t : 9e9));
  let place = 0;
  return (
    <div className="mx-auto w-full max-w-xl rounded-[28px] border border-line bg-surface p-4 sm:p-6">
      <h2 className="mb-3 text-center text-xl font-extrabold">Round {match.round} results</h2>
      <ol className="flex flex-col gap-2">
        {rows.map(({ p, t }) => {
          const valid = typeof t === "number";
          if (valid) place += 1;
          const pts = valid ? ([3, 2, 1][place - 1] ?? 0) : 0;
          return (
            <li key={p.id} className={cn("flex items-center gap-3 rounded-md p-2.5", p.isYou ? "bg-accent-soft ring-2 ring-accent" : "bg-surface-2")}>
              <span className="font-display w-6 text-center font-bold text-ink-3">{valid ? place : "–"}</span>
              <Avatar face={p.face} color={p.color} size={36} />
              <span className="flex-1 font-semibold">{p.isYou ? "You" : p.name}</span>
              <span className={cn("font-display font-bold whitespace-nowrap", valid ? "text-lg" : "text-sm text-danger")}>{t === "early" ? "False start" : t === null ? "No tap" : `${t} ms`}</span>
              <span className="w-10 text-right text-sm font-bold text-success">{pts ? `+${pts}` : ""}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center text-sm text-ink-3">{match.round < match.rounds ? "Next round starts in a moment…" : "Final scores coming up…"}</p>
    </div>
  );
}
