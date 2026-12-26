import { m, useReducedMotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { partyFit } from "@toli/shared";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { Icon } from "../design/Icon";
import { Poster } from "../design/Posters";
import { catOf, gameById } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { ScoringRules } from "./PartyBuilder";
import { championsOf, ordinal, person, previousTable, winnersOf } from "./partyView";

/** Where the party is: done, now and next games, as a strip. */
export function PartyTimeline({ room, compact }: { room: RoomState; compact?: boolean }) {
  const p = room.party!;
  return (
    <ol className="flex gap-2 overflow-x-auto pb-1" aria-label="Party playlist" data-testid="party-timeline">
      {p.rounds.map((r, i) => {
        const g = gameById(r.game);
        const cat = catOf(g);
        const win = winnersOf(r).map((id) => person(room, id));
        const current = i === p.index && r.status === "playing";
        return (
          <li
            key={i}
            className={cn(
              "flex min-w-[112px] flex-1 flex-col gap-1 rounded-card border-2 p-2.5",
              r.status === "done" ? "border-line bg-surface" : r.status === "pending" ? "border-dashed border-line bg-transparent" : current ? "bg-surface" : "border-line bg-surface-2 opacity-70",
            )}
            style={current ? { borderColor: cat.color } : undefined}
            data-round-status={r.status}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-display text-xs font-extrabold text-ink-3">GAME {i + 1}</span>
              {r.status === "done" && <Icon name="check" size={14} className="text-success" />}
              {(r.status === "skipped" || r.status === "abandoned") && <span className="text-xs font-extrabold text-warning uppercase">{r.status}</span>}
            </div>
            <div className="flex items-center gap-1.5">
              {!compact && <GameArt id={r.game} className="hidden h-7 w-auto shrink-0 sm:block" />}
              <span className="line-clamp-2 text-sm leading-tight font-bold">{g.name}</span>
            </div>
            {r.status === "done" && win.length > 0 && (
              <div className="flex items-center gap-1 text-xs font-semibold text-ink-2">
                <span className="flex -space-x-1.5">
                  {win.slice(0, 3).map((w) => (
                    <Avatar key={w.id} face={w.face} color={w.color} size={18} className="rounded-full ring-2 ring-surface" />
                  ))}
                </span>
                <span className="truncate">{win.length > 1 ? "shared" : win[0].isYou ? "you" : win[0].name}</span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const ROW = 66; // px, with the gap: rows are all this tall, so a place is a distance
const MOVE_AT = 0.9; // seconds: read the old table first, then watch it change

/**
 * The table. It opens in the order it had before the last game, then the
 * points go up and every row moves to its new place.
 */
export function PartyStandingsList({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const p = room.party!;
  // A game that was stopped or skipped changed nothing, so nothing moves.
  const last = p.rounds[p.index]?.status === "done" ? p.rounds[p.index] : undefined;
  const prev = last ? previousTable(p) : {};
  return (
    <ol className="flex flex-col" data-testid="party-standings">
      {p.standings.map((s, i) => {
        const who = person(room, s.playerId);
        const was = prev[s.playerId];
        const gain = was ? s.points - was.points : 0;
        const rested = last?.resting?.includes(s.playerId);
        return (
          <m.li
            key={s.playerId}
            initial={{ y: was ? (was.index - i) * ROW : 0 }}
            animate={{ y: 0 }}
            transition={{ delay: MOVE_AT, duration: 0.6, ease: [0.3, 0.8, 0.2, 1] }}
            style={{ height: ROW, zIndex: was && was.index > i ? 1 : 0 }}
            className="relative pb-2"
            data-standing={who.name}
          >
            <div className={cn("flex h-full items-center gap-3 rounded-card border bg-surface px-3", who.isYou ? "border-ink" : "border-line", who.gone && "opacity-60")}>
              <span className={cn("font-display grid h-8 w-8 shrink-0 place-items-center rounded-full font-extrabold", s.rank === 1 ? "bg-marigold text-marigold-ink" : "bg-surface-2 text-ink-2")}>
                {s.rank || <Icon name="bot" size={16} aria-label="Computer" />}
              </span>
              <Avatar face={who.face} color={who.color} size={36} dimmed={who.gone} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{who.isYou ? `${who.name} (you)` : who.name}</div>
                {(rested || s.restPoints > 0 || who.gone) && (
                  <div className="truncate text-xs text-ink-3">{who.gone ? "Left" : rested && !s.played ? "Rested. Points come after your first game" : `${s.restPoints} for resting`}</div>
                )}
              </div>
              {gain !== 0 && (
                <m.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.25 + i * 0.05 }} className={cn("text-sm font-bold", gain > 0 ? "text-success" : "text-warning")}>
                  {gain > 0 ? `+${gain}` : `−${-gain}`}
                </m.span>
              )}
              <span className="font-display tabular w-12 shrink-0 text-right text-xl font-extrabold">
                <CountTo from={was?.points ?? s.points} to={s.points} />
                <span className="sr-only"> {t("pts")}</span>
              </span>
            </div>
          </m.li>
        );
      })}
    </ol>
  );
}

/** A number that runs to its new value as the row moves. */
function CountTo({ from, to }: { from: number; to: number }) {
  const still = useReducedMotionConfig();
  const [n, setN] = useState(still ? to : from);
  useEffect(() => {
    if (still || from === to) return setN(to);
    let raf = 0;
    const start = performance.now() + MOVE_AT * 1000;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / 600));
      setN(Math.round(from + (to - from) * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, still]);
  return <>{n}</>;
}

/**
 * Between games: the table first, then what's next and who rests. The details
 * of the last game are below for anyone who wants them.
 */
export function PartyBetween({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const p = room.party!;
  const me = room.players.find((x) => x.isYou)!;
  const r = room.lastResult;
  const doneCount = p.rounds.filter((x) => x.status !== "pending" && x.status !== "playing").length;
  const nextIdx = p.rounds.findIndex((x, i) => i > p.index && x.status === "pending");
  const next = nextIdx >= 0 ? p.rounds[nextIdx] : null;
  const nextWhy = next ? partyFit(next.game, room.players.length) : null;
  const leaders = championsOf(p);
  const current = p.rounds[p.index];
  const resting = next?.resting ?? [];
  const iRest = resting.includes(me.id);
  const others = resting.filter((id) => id !== me.id).map((id) => person(room, id).name);

  return (
    <main className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 content-start gap-x-8 gap-y-5 px-4 pt-5 pb-8 lg:grid-cols-[minmax(0,1fr)_360px]" data-testid="party-between">
      <section aria-labelledby="st-h" className="min-w-0">
        <h1 id="st-h" className="text-2xl leading-tight font-extrabold">
          {leaders.length ? `${leaders.map((l) => (person(room, l.playerId).isYou ? "You" : person(room, l.playerId).name)).join(" and ")} ${leaders.length > 1 || person(room, leaders[0].playerId).isYou ? "lead" : "leads"}` : t("partyStandings")}
        </h1>
        <p className="mb-4 text-ink-2">{t("afterGame", { n: doneCount, total: p.rounds.length })}</p>
        <PartyStandingsList key={p.index} room={room} />
      </section>

      <section className="min-w-0 lg:row-span-2" aria-labelledby="next-h">
        {next ? (
          <div className="overflow-hidden rounded-sheet border border-line bg-surface">
            <div className="relative h-40">
              <Poster id={next.game} className="h-full w-full" />
              {next.weight === 2 && <span className="absolute right-3 bottom-3 rounded-full bg-marigold px-3 py-1 text-sm font-bold text-marigold-ink">{t("countsDouble")}</span>}
            </div>
            <div className="flex flex-col gap-4 p-4">
              <div>
                <h2 id="next-h" className="text-xl font-extrabold">
                  Next: {gameById(next.game).name}
                </h2>
                <p className={cn(nextWhy ? "font-semibold text-warning" : "text-ink-2")} data-testid="next-rest">
                  {nextWhy
                    ? `${nextWhy}, so it will be skipped.`
                    : iRest
                      ? `You rest this one${others.length ? `, with ${others.join(" and ")}` : ""}. You get your average points.`
                      : others.length
                        ? `${others.join(" and ")} ${others.length > 1 ? "rest" : "rests"} this one.`
                        : t("everyonePlays")}
                </p>
              </div>
              {me.isHost ? (
                <div className="flex flex-col gap-2">
                  <Button variant="primary" size="lg" full icon="play" onClick={() => client.send("nextParty")} data-testid="next-party">
                    Play {gameById(next.game).name}
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="ghost" size="sm" onClick={() => client.send("skipParty")} data-testid="skip-party">
                      {t("skipNext")}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => client.send("endParty")} data-testid="end-party">
                      {t("endPartyNow")}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-center text-sm font-semibold text-ink-2">{t("waitHostNext")}</p>
              )}
            </div>
          </div>
        ) : (
          <p className="font-semibold text-ink-2" id="next-h">
            That was the last game. Results coming up…
          </p>
        )}
      </section>

      <div className="flex min-w-0 flex-col gap-5">
        {r && current?.status === "done" ? (
          <section aria-labelledby="last-h">
            <h2 id="last-h" className="mb-2 text-lg font-bold">
              How {gameById(r.game).name} went
            </h2>
            <ol className="divide-y divide-line rounded-card border border-line bg-surface px-3">
              {r.placings.map((pl) => {
                const who = person(room, pl.playerId);
                return (
                  <li key={pl.playerId} className="flex items-center gap-3 py-2 text-sm">
                    <span className="w-8 shrink-0 font-bold text-ink-2">{ordinal(pl.place)}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{who.isYou ? "You" : who.name}</span>
                    {pl.detail && <span className="min-w-0 truncate text-ink-3">{pl.detail}</span>}
                    <span className="w-14 shrink-0 text-right font-bold">{pl.partyPoints} pts</span>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : (
          <section className="rounded-card bg-warning-soft p-4 text-sm font-semibold text-warning">
            {gameById(current.game).name} was {current.status === "abandoned" ? "stopped" : current.status}
            {current.reason ? `: ${current.reason}` : ""}. Nobody scored points for it.
          </section>
        )}
        <PartyTimeline room={room} />
        <ScoringRules players={room.players.length} />
      </div>
    </main>
  );
}
