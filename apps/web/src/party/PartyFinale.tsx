import { m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { Icon, type IconName } from "../design/Icon";
import { WildCard } from "../design/Suit";
import { gameById } from "../data/games";
import { cn } from "../lib/cn";
import { inviteLink } from "../lib/router";
import { useSettings } from "../lib/settings";
import { sfx } from "../lib/sound";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { saveFavourite, storageWorks } from "./favourites";
import { PartyTimeline } from "./PartyBetween";
import { ordinal, person, recapText, winnersOf } from "./partyView";

const AWARD_ICON: Record<string, IconName> = {
  champion: "crown",
  best: "trophy",
  consistent: "check",
  comeback: "arrowUp",
  racer: "car",
  board: "dice",
  quiz: "sparkle",
  reflex: "bolt",
  detective: "eye",
};

/**
 * The end of a Game Party: trophy and champion, podium, final table, every
 * game's winner, each player's places, awards (only when the data supports
 * them) and a recap to share. Everything shown comes from the server's party
 * state; the browser computes nothing that changes a result.
 */
export function PartyFinale({ room, confetti }: { room: RoomState; confetti: (on: boolean) => void }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const p = room.party!;
  const me = room.players.find((x) => x.isYou)!;
  const champs = p.standings.filter((s) => s.rank === 1 && s.points > 0);
  const iWon = champs.some((c) => person(room, c.playerId).isYou);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const played = p.rounds.filter((r) => r.status === "done");
  const recap = recapText(room, inviteLink(room.code));

  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (iWon) {
      sfx.win();
      confetti(true);
    } else sfx.home();
  }, [iWon, confetti]);

  const podium = [1, 0, 2].map((i) => p.standings[i]).filter(Boolean);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recap);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = recap;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-10" data-testid="party-finale">
      {/* Champion */}
      <section className="relative overflow-hidden rounded-sheet bg-night px-5 pt-6 pb-0 text-center text-on-night" aria-labelledby="champ-h">
        <div className="eyebrow !text-marigold">{p.title} · {played.length} game{played.length === 1 ? "" : "s"}</div>
        <div className="anim-trophy mx-auto mt-4 w-fit rotate-3">
          <WildCard width={84} />
        </div>
        {champs.length > 0 ? (
          <>
            <h1 id="champ-h" className="mt-2 text-3xl leading-tight font-extrabold sm:text-3xl" data-testid="champion">
              {champs.length > 1 ? `${t("jointChampions")}: ${champs.map((c) => person(room, c.playerId).name).join(" & ")}` : iWon ? "You're the Party Champion!" : `${person(room, champs[0].playerId).name} is the ${t("champion")}`}
            </h1>
            <p className="opacity-80">
              {champs[0].points} Party Points · {champs[0].firsts} game win{champs[0].firsts === 1 ? "" : "s"}
            </p>
          </>
        ) : (
          <h1 id="champ-h" className="mt-2 text-3xl font-extrabold">
            No games were finished, so there's no champion this time.
          </h1>
        )}

        {/* Podium */}
        {champs.length > 0 && (
          <div className="mx-auto mt-6 flex max-w-md items-end justify-center gap-2 sm:gap-4" aria-label="Podium">
            {podium.map((s, i) => {
              const who = person(room, s.playerId);
              const h = s.rank === 1 ? 128 : s.rank === 2 ? 96 : 72;
              return (
                <div key={s.playerId} className="flex flex-1 flex-col items-center gap-1.5">
                  <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.15 }} className="flex flex-col items-center">
                    {s.rank === 1 && <Icon name="crown" size={26} className="text-marigold" />}
                    <Avatar face={who.face} color={who.color} size={s.rank === 1 ? 64 : 50} />
                    <span className="mt-1 max-w-[110px] truncate text-sm font-bold">{who.isYou ? "You" : who.name}</span>
                    <span className="font-display tabular text-lg font-extrabold text-marigold">{s.points}</span>
                  </m.div>
                  <div
                    className="anim-podium flex w-full items-start justify-center rounded-t-control pt-2"
                    style={{ height: h, background: s.rank === 1 ? "var(--marigold)" : s.rank === 2 ? "#d3dcd7" : "#9fb0a8", color: "var(--night)", animationDelay: `${0.2 + i * 0.15}s` }}
                  >
                    <span className="font-display text-3xl font-extrabold">{s.rank}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          {/* Final table with each player's places */}
          <section aria-labelledby="ft-h">
            <h2 id="ft-h" className="eyebrow mb-2">
              {t("finalTable")}
            </h2>
            <div className="overflow-hidden rounded-card border border-line bg-surface">
              <table className="w-full table-fixed text-sm" data-testid="final-table">
                <thead>
                  <tr className="border-b border-line text-left text-xs font-bold text-ink-3">
                    <th className="w-10 px-3 py-2">#</th>
                    <th className="px-2 py-2">Player</th>
                    {p.rounds.map((r, i) => (
                      <th key={i} className="hidden w-12 px-1 py-2 text-center sm:table-cell" title={gameById(r.game).name}>
                        <GameArt id={r.game} className="mx-auto h-5 w-auto" />
                      </th>
                    ))}
                    <th className="w-16 px-3 py-2 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {p.standings.map((s) => {
                    const who = person(room, s.playerId);
                    return (
                      <tr key={s.playerId} className={cn("border-b border-line last:border-0", who.isYou && "bg-accent-soft")}>
                        <td className="font-display px-3 py-2 align-top text-base leading-[26px] font-extrabold">{s.rank}</td>
                        <td className="min-w-0 px-2 py-2">
                          <span className="flex items-center gap-2">
                            <Avatar face={who.face} color={who.color} size={26} dimmed={who.gone} />
                            <span className="min-w-0 truncate font-bold">{who.name}</span>
                          </span>
                          {/* Phones: the place in each game sits under the name, so nothing runs off the side. */}
                          <ul className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden" aria-label={`${who.name}, place in each game`}>
                            {p.rounds.map((r, i) => (
                              <li key={i} className="flex items-center gap-1" title={gameById(r.game).name}>
                                <GameArt id={r.game} className="h-4 w-auto" />
                                <Place place={r.placings?.find((x) => x.playerId === s.playerId)?.place} />
                              </li>
                            ))}
                          </ul>
                        </td>
                        {p.rounds.map((r, i) => (
                          <td key={i} className="hidden px-1 py-2 text-center sm:table-cell">
                            <Place place={r.placings?.find((x) => x.playerId === s.playerId)?.place} />
                          </td>
                        ))}
                        <td className="font-display tabular px-3 py-2 text-right align-top text-base leading-[26px] font-extrabold">{s.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-3">Ties broken by most 1st places, then most 2nd places. Players who left keep the points they earned.</p>
          </section>

          {/* Game by game */}
          <section aria-labelledby="gg-h">
            <h2 id="gg-h" className="eyebrow mb-2">
              {t("gameByGame")}
            </h2>
            <PartyTimeline room={room} />
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          {p.awards.filter((a) => a.id !== "champion").length > 0 && (
            <section aria-labelledby="aw-h">
              <h2 id="aw-h" className="eyebrow mb-2">
                {t("awardsTitle")}
              </h2>
              <ul className="flex flex-col gap-2" data-testid="awards">
                {p.awards
                  .filter((a) => a.id !== "champion")
                  .map((a, i) => (
                    <m.li key={a.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.8 + i * 0.1 }} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-marigold-soft text-marigold-text">
                        <Icon name={AWARD_ICON[a.id] ?? "trophy"} size={20} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold">{a.title}</div>
                        <div className="truncate text-sm text-ink-2">
                          {a.playerIds.map((id) => person(room, id).name).join(" & ")} · {a.detail}
                        </div>
                      </div>
                    </m.li>
                  ))}
              </ul>
            </section>
          )}

          <section className="rounded-card border border-line bg-surface p-4" aria-labelledby="rc-h">
            <h2 id="rc-h" className="eyebrow mb-2">
              Recap
            </h2>
            <pre className="mb-3 max-h-48 overflow-auto rounded-control bg-bg p-3 font-sans text-xs whitespace-pre-wrap text-ink-2" data-testid="recap-text">
              {recap}
            </pre>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" icon={copied ? "check" : "copy"} onClick={copy} data-testid="copy-recap">
                {copied ? t("copied") : t("copyRecap")}
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(recap)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="press font-display inline-flex h-10 items-center justify-center gap-1.5 rounded-control bg-[#25d366] px-3 text-sm font-bold text-[#0b2b17]"
                data-testid="whatsapp-recap"
              >
                <Icon name="whatsapp" size={16} /> WhatsApp
              </a>
            </div>
          </section>

          <section className="flex flex-col gap-2">
            {me.isHost ? (
              <>
                <Button variant="primary" size="lg" full icon="refresh" onClick={() => client.send("replayParty")} data-testid="replay-party">
                  {t("playAgainParty")}
                </Button>
                <Button variant="outline" full onClick={() => client.send("lobby")} data-testid="to-lobby">
                  {t("backToLobby")}
                </Button>
              </>
            ) : (
              <p className="text-center text-sm font-semibold text-ink-2">The host can replay this party or head back to the room.</p>
            )}
            {storageWorks() && (
              <Button
                variant="ghost"
                full
                icon={saved ? "check" : "plus"}
                disabled={saved}
                onClick={() => {
                  saveFavourite({ title: p.title, queue: p.queue, targetMinutes: p.targetMinutes, players: Object.keys(p.people).length, mood: "mixed" });
                  setSaved(true);
                }}
                data-testid="finale-save"
              >
                {saved ? "Saved on this device" : `${t("saveFavourite")} (this device)`}
              </Button>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}

function Place({ place }: { place?: number }) {
  if (!place) return <span className="text-ink-3">–</span>;
  return <span className={cn("inline-block min-w-8 rounded-full px-1.5 py-0.5 text-center text-xs font-extrabold", place === 1 ? "bg-marigold text-marigold-ink" : "bg-surface-2 text-ink-2")}>{ordinal(place)}</span>;
}

export { winnersOf };
