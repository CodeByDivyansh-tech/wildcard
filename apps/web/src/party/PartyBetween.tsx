import { m } from "motion/react";
import { incompatibility } from "@toli/shared";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { Icon } from "../design/Icon";
import { catOf, gameById } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { ScoringRules } from "./PartyBuilder";
import { ordinal, person, previousRanks, winnersOf } from "./partyView";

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

/** Animated standings bars with movement since the last game. */
export function PartyStandingsList({ room, gained }: { room: RoomState; gained?: Record<string, number> }) {
  const { t } = useSettings();
  const p = room.party!;
  const prev = previousRanks(p);
  const max = Math.max(1, ...p.standings.map((s) => s.points));
  return (
    <ol className="flex flex-col gap-2" data-testid="party-standings">
      {p.standings.map((s, i) => {
        const who = person(room, s.playerId);
        const moved = prev[s.playerId] ? prev[s.playerId] - s.rank : 0;
        return (
          <m.li
            key={s.playerId}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 * i }}
            className={cn("flex items-center gap-2.5 rounded-card border-2 bg-surface p-2.5", who.isYou ? "border-accent" : "border-transparent", who.gone && "opacity-60")}
            data-standing={who.name}
          >
            <span className={cn("font-display grid h-8 w-8 shrink-0 place-items-center rounded-full font-extrabold", s.rank === 1 ? "bg-marigold text-marigold-ink" : "bg-surface-2 text-ink-2")}>{s.rank}</span>
            <Avatar face={who.face} color={who.color} size={34} dimmed={who.gone} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold">
                  {who.isYou ? `${who.name} (you)` : who.name}
                  {who.gone && <span className="ml-1 text-xs font-semibold text-ink-3">left</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {moved > 0 && (
                    <span className="flex items-center text-xs font-extrabold text-success" aria-label={`up ${moved}`}>
                      <Icon name="arrowUp" size={13} />
                      {moved}
                    </span>
                  )}
                  {moved < 0 && (
                    <span className="flex items-center text-xs font-extrabold text-marigold-text" aria-label={`down ${-moved}`}>
                      <Icon name="arrowDown" size={13} />
                      {-moved}
                    </span>
                  )}
                  {gained?.[s.playerId] ? <span className="text-xs font-extrabold text-success">+{gained[s.playerId]}</span> : null}
                  <span className="font-display tabular text-lg font-extrabold">
                    {s.points}
                    <span className="ml-0.5 text-xs text-ink-3">{t("pts")}</span>
                  </span>
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface-2">
                <m.div className="h-2 rounded-full" style={{ background: `var(--p${who.color})` }} initial={{ width: 0 }} animate={{ width: `${(s.points / max) * 100}%` }} transition={{ duration: 0.7, delay: 0.15 + i * 0.05 }} />
              </div>
            </div>
          </m.li>
        );
      })}
    </ol>
  );
}

/**
 * Between games: the result of the game just played (as Party Points), the
 * standings, where you are in the playlist and what's next.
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
  const nextWhy = next ? incompatibility(next.game, room.players.length) : null;
  const leader = p.standings[0];
  const leaders = p.standings.filter((s) => s.rank === 1 && s.points > 0);
  const gained = r ? Object.fromEntries(r.placings.map((x) => [x.playerId, x.partyPoints ?? 0])) : undefined;
  const current = p.rounds[p.index];

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 pt-5 pb-8" data-testid="party-between">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="eyebrow !text-rani-text">{p.title}</div>
          <h1 className="text-2xl leading-tight font-extrabold">{t("afterGame", { n: doneCount, total: p.rounds.length })}</h1>
        </div>
        {leader && leader.points > 0 && (
          <div className="flex items-center gap-2 rounded-full bg-marigold-soft py-1 pr-4 pl-1 text-marigold-text">
            <span className="flex -space-x-2">
              {leaders.slice(0, 3).map((l) => {
                const w = person(room, l.playerId);
                return <Avatar key={l.playerId} face={w.face} color={w.color} size={30} className="rounded-full ring-2 ring-marigold-soft" />;
              })}
            </span>
            <span className="text-sm font-extrabold">
              {t("leader")}: {leaders.map((l) => person(room, l.playerId).name).join(" & ")} · {leader.points}
            </span>
          </div>
        )}
      </div>
      <PartyTimeline room={room} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          {r && current?.status === "done" ? (
            <section className="rounded-sheet border border-line bg-surface p-4" aria-labelledby="last-h">
              <div className="mb-3 flex items-center gap-3">
                <span className="grid h-12 w-16 place-items-center rounded-control" style={{ background: catOf(gameById(r.game)).soft }}>
                  <GameArt id={r.game} className="h-10 w-auto" />
                </span>
                <div>
                  <h2 id="last-h" className="font-display text-lg font-extrabold">
                    {gameById(r.game).name}
                  </h2>
                  <p className="text-sm text-ink-3">Places turned into Party Points</p>
                </div>
              </div>
              <ol className="flex flex-col gap-1.5">
                {r.placings.map((pl) => {
                  const who = person(room, pl.playerId);
                  return (
                    <li key={pl.playerId} className="flex items-center gap-2.5 rounded-control bg-bg px-2.5 py-2">
                      <span className="font-display w-9 text-sm font-extrabold text-ink-3">{ordinal(pl.place)}</span>
                      <Avatar face={who.face} color={who.color} size={28} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold">{who.isYou ? "You" : who.name}</div>
                        {pl.detail && <div className="truncate text-xs text-ink-3">{pl.detail}</div>}
                      </div>
                      <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-sm font-extrabold text-success">+{pl.partyPoints}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : (
            <section className="rounded-sheet border border-warning/40 bg-warning-soft p-4 text-sm font-semibold text-warning">
              {gameById(current.game).name} was {current.status === "abandoned" ? "stopped" : current.status}
              {current.reason ? `: ${current.reason}` : ""}. Nobody scored points for it.
            </section>
          )}
          <ScoringRules />
        </div>

        <aside className="flex flex-col gap-4">
          <section aria-labelledby="st-h">
            <h2 id="st-h" className="eyebrow mb-2">
              {t("partyStandings")}
            </h2>
            <PartyStandingsList room={room} gained={gained} />
          </section>

          <section className="rounded-card border-2 border-[var(--rani)] bg-surface p-4" aria-labelledby="next-h">
            {next ? (
              <>
                <h2 id="next-h" className="eyebrow mb-2 !text-rani-text">
                  {t("upNext")} · game {nextIdx + 1}
                </h2>
                <div className="mb-3 flex items-center gap-3">
                  <span className="grid h-14 w-20 place-items-center rounded-control" style={{ background: catOf(gameById(next.game)).soft }}>
                    <GameArt id={next.game} className="h-12 w-auto" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-xl font-extrabold">{gameById(next.game).name}</div>
                    <div className="text-sm text-ink-2">{gameById(next.game).tagline}</div>
                  </div>
                </div>
                {nextWhy && <p className="mb-2 text-sm font-semibold text-warning">{nextWhy}: it will be skipped.</p>}
                {me.isHost ? (
                  <div className="flex flex-col gap-2">
                    <Button variant="primary" size="lg" full icon="play" onClick={() => client.send("nextParty")} data-testid="next-party">
                      Play {gameById(next.game).name}
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" size="sm" onClick={() => client.send("skipParty")} data-testid="skip-party">
                        {t("skipNext")}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => client.send("endParty")} data-testid="end-party">
                        {t("endPartyNow")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-center text-sm font-semibold text-ink-2">{t("waitHostNext")}</p>
                )}
              </>
            ) : (
              <p className="text-sm font-semibold text-ink-2">That was the last game. Results coming up…</p>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
