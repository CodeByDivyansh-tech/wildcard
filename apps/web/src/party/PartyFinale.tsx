import { m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { Icon } from "../design/Icon";
import { WildCard } from "../design/Suit";
import { useToast } from "../design/Toast";
import { gameById, type GameId } from "../data/games";
import { cn } from "../lib/cn";
import { dealHand } from "../lib/deal";
import { inviteLink } from "../lib/router";
import { useSettings } from "../lib/settings";
import { sfx } from "../lib/sound";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { saveFavourite, storageWorks } from "./favourites";
import { PartyTimeline } from "./PartyBetween";
import { bestMoment, championsOf, ordinal, person, recapText } from "./partyView";
import { drawResult } from "./resultPicture";

/**
 * The end of a Game Party: the champion, the podium, the table with every
 * game's points, everyone's best moment, awards the results support, one
 * picture to share, and a quick way to go again. Everything comes from the
 * server's party state; the browser computes nothing that changes a result.
 */
export function PartyFinale({ room, confetti }: { room: RoomState; confetti: (on: boolean) => void }) {
  const { t } = useSettings();
  const p = room.party!;
  const champs = championsOf(p);
  const iWon = champs.some((c) => person(room, c.playerId).isYou);
  const played = p.rounds.filter((r) => r.status === "done");

  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    if (iWon) {
      sfx.win();
      confetti(true);
    } else sfx.home();
  }, [iWon, confetti]);

  // Second, first, third, as on a real podium. Computers score but don't stand on it while friends are playing.
  const ranked = p.standings.filter((s) => s.rank > 0);
  const podium = [1, 0, 2].map((i) => ranked[i]).filter(Boolean);
  const wins = champs.length === 1 ? (room.partyWins[champs[0].playerId] ?? 0) : 0;
  const awards = p.awards.filter((a) => a.id !== "champion");

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-10" data-testid="party-finale">
      <section data-theme="dark" className="table-felt relative overflow-hidden rounded-sheet px-5 pt-6 text-center text-ink" style={{ ["--cat" as string]: "var(--rani)" }} aria-labelledby="champ-h">
        <p className="font-semibold text-ink-2">{p.title}</p>
        <div className="anim-trophy mx-auto mt-4 w-fit rotate-3">
          <WildCard width={76} />
        </div>
        {champs.length > 0 ? (
          <>
            <h1 id="champ-h" className="mt-3 text-3xl leading-tight font-extrabold" data-testid="champion">
              {champs.length > 1 ? `${t("jointChampions")}: ${champs.map((c) => person(room, c.playerId).name).join(" & ")}` : iWon ? "You're the Party Champion!" : `${person(room, champs[0].playerId).name} is the ${t("champion")}`}
            </h1>
            <p className="text-ink-2">
              {champs[0].points} points from {played.length} game{played.length === 1 ? "" : "s"}
              {wins > 1 ? `. ${wins} parties won tonight` : ""}
            </p>
            <div className="mx-auto mt-6 flex max-w-md items-end justify-center gap-2 sm:gap-4" aria-label="Podium">
              {podium.map((s, i) => {
                const who = person(room, s.playerId);
                const h = s.rank === 1 ? 128 : s.rank === 2 ? 96 : 72;
                return (
                  <div key={s.playerId} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 + i * 0.15 }} className="flex w-full flex-col items-center">
                      {s.rank === 1 && <Icon name="crown" size={26} className="text-marigold" />}
                      <Avatar face={who.face} color={who.color} size={s.rank === 1 ? 64 : 50} />
                      <span className="mt-1 max-w-full truncate text-sm font-bold">{who.isYou ? "You" : who.name}</span>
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
          </>
        ) : (
          <h1 id="champ-h" className="mt-2 pb-6 text-3xl font-extrabold">
            No games were finished, so there's no champion this time.
          </h1>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Phones: what to do next comes straight after the podium. */}
        <aside className="flex min-w-0 flex-col gap-6 lg:order-2">
          <GoAgain room={room} />
          {champs.length > 0 && <ShareResult room={room} />}
          {awards.length > 0 && (
            <section aria-labelledby="aw-h">
              <h2 id="aw-h" className="mb-2 text-lg font-bold">
                {t("awardsTitle")}
              </h2>
              <dl className="divide-y divide-line rounded-card border border-line bg-surface px-4" data-testid="awards">
                {awards.map((a) => (
                  <div key={a.id} className="py-2.5">
                    <dt className="font-bold">{a.title}</dt>
                    <dd className="text-sm text-ink-2">
                      {a.playerIds.map((id) => person(room, id).name).join(" & ")}, {a.detail.charAt(0).toLowerCase() + a.detail.slice(1)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </aside>

        <div className="flex min-w-0 flex-col gap-6 lg:order-1">
          <FinalTable room={room} />
          <section aria-labelledby="bm-h">
            <h2 id="bm-h" className="mb-2 text-lg font-bold">
              Everyone's best moment
            </h2>
            <ul className="grid gap-2 sm:grid-cols-2" data-testid="best-moments">
              {p.standings.map((s) => {
                const who = person(room, s.playerId);
                const best = bestMoment(p, s.playerId);
                return (
                  best && (
                    <li key={s.playerId} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
                      <Avatar face={who.face} color={who.color} size={34} dimmed={who.gone} />
                      <div className="min-w-0">
                        <div className="truncate font-bold">{who.name}</div>
                        <div className="text-sm text-ink-2">{best}</div>
                      </div>
                    </li>
                  )
                );
              })}
            </ul>
          </section>
          <section aria-labelledby="gg-h">
            <h2 id="gg-h" className="mb-2 text-lg font-bold">
              {t("gameByGame")}
            </h2>
            <PartyTimeline room={room} />
          </section>
        </div>
      </div>
    </main>
  );
}

/** The host's two ways to carry on: the same games, or a new hand they can see before it starts. */
function GoAgain({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const p = room.party!;
  const [hand, setHand] = useState<GameId[] | null>(null);
  const [saved, setSaved] = useState(false);
  const deal = () => {
    sfx.deal();
    setHand(dealHand(hand ?? p.queue, room.players.length));
  };
  if (!room.players.find((x) => x.isYou)!.isHost) return <p className="text-center font-semibold text-ink-2">The host can start another party or go back to the room.</p>;
  return (
    <section aria-label="Go again" className="flex flex-col gap-2">
      {hand ? (
        <div className="rounded-card border border-line bg-surface p-4">
          <p className="mb-3 font-bold" data-testid="new-hand" data-hand={hand.join(",")}>
            {hand.map((g) => gameById(g).name).join(", ")}
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="party" size="lg" full icon="play" onClick={() => client.send("replayParty", { queue: hand })} data-testid="play-new-hand">
              Play these
            </Button>
            <Button variant="ghost" full icon="shuffle" onClick={deal}>
              {t("dealAgain")}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="party" size="lg" full icon="cards" onClick={deal} data-testid="deal-new-hand">
          {t("newHand")}
        </Button>
      )}
      <Button variant="outline" full icon="refresh" onClick={() => client.send("replayParty")} data-testid="replay-party">
        {t("sameAgain")}
      </Button>
      <Button variant="ghost" full onClick={() => client.send("lobby")} data-testid="to-lobby">
        {t("backToLobby")}
      </Button>
      {storageWorks() && (
        <Button
          variant="ghost"
          full
          icon={saved ? "check" : undefined}
          disabled={saved}
          onClick={() => {
            saveFavourite({ title: p.title, queue: p.queue, targetMinutes: p.targetMinutes, players: Object.keys(p.people).length, mood: "mixed" });
            setSaved(true);
          }}
          data-testid="finale-save"
        >
          {saved ? "Saved on this device" : "Save these games on this device"}
        </Button>
      )}
    </section>
  );
}

/** The result as a picture, made here in the browser, with plain text as the other choice. */
function ShareResult({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const toast = useToast();
  const [pic, setPic] = useState<{ url: string; file: File } | null>(null);
  const [copied, setCopied] = useState(false);
  const recap = recapText(room, inviteLink(room.code));
  const first = useRef(room);
  useEffect(() => {
    let url = "", live = true;
    void drawResult(first.current).then((blob) => {
      if (!blob || !live) return;
      url = URL.createObjectURL(blob);
      setPic({ url, file: new File([blob], "wildcard-party.png", { type: "image/png" }) });
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  const save = () => {
    const a = document.createElement("a");
    a.href = pic!.url;
    a.download = pic!.file.name;
    a.click();
    toast({ text: "Picture saved", tone: "success", icon: "check" });
  };
  const share = async () => {
    if (!pic) return;
    if (navigator.canShare?.({ files: [pic.file] })) {
      try {
        await navigator.share({ files: [pic.file], title: "Wildcard Game Party" });
      } catch (e) {
        // Closing the share sheet is a choice, not a failure.
        if ((e as Error).name !== "AbortError") save();
      }
    } else save();
  };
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
    <section aria-labelledby="rc-h" className="rounded-card border border-line bg-surface p-4">
      <h2 id="rc-h" className="mb-3 text-lg font-bold">
        Share the result
      </h2>
      <div className="flex gap-4">
        <div className="aspect-[4/5] w-28 shrink-0 overflow-hidden rounded-control bg-surface-3">{pic && <img src={pic.url} alt="Tonight's champion and final table as a picture" className="h-full w-full" data-testid="result-picture" />}</div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Button variant="primary" size="sm" full icon="share" disabled={!pic} onClick={share} data-testid="share-picture">
            Picture
          </Button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(recap)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="press font-display inline-flex h-10 items-center justify-center gap-1.5 rounded-control bg-[#25d366] px-3 text-sm font-bold text-[#0b2b17]"
            data-testid="whatsapp-recap"
          >
            <Icon name="whatsapp" size={16} /> WhatsApp text
          </a>
          <Button variant="outline" size="sm" full icon={copied ? "check" : "copy"} onClick={copy} data-testid="copy-recap">
            {copied ? t("copied") : "Copy text"}
          </Button>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ink-2">Read the text</summary>
        <pre className="mt-2 max-h-48 overflow-auto rounded-control bg-bg p-3 font-sans text-xs whitespace-pre-wrap text-ink-2" data-testid="recap-text">
          {recap}
        </pre>
      </details>
    </section>
  );
}

function FinalTable({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const p = room.party!;
  const rounds = p.rounds.filter((r) => r.status === "done");
  return (
    <section aria-labelledby="ft-h">
      <h2 id="ft-h" className="mb-2 text-lg font-bold">
        {t("finalTable")}
      </h2>
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <table className="w-full table-fixed text-sm" data-testid="final-table">
          <thead>
            <tr className="border-b border-line text-left text-xs font-bold text-ink-3">
              <th className="w-12 px-3 py-2">#</th>
              <th className="px-2 py-2">Player</th>
              {rounds.map((r, i) => (
                <th key={i} className="hidden w-14 px-1 py-2 text-center align-bottom sm:table-cell" title={gameById(r.game).name}>
                  <GameArt id={r.game} className="mx-auto h-5 w-auto" />
                  {r.weight === 2 && <span className="block text-marigold-text">double</span>}
                </th>
              ))}
              <th className="w-16 px-3 py-2 text-right align-bottom">Points</th>
            </tr>
          </thead>
          <tbody>
            {p.standings.map((s) => {
              const who = person(room, s.playerId);
              return (
                <tr key={s.playerId} className={cn("border-b border-line last:border-0", who.isYou && "bg-accent-soft")} data-player-row={who.name}>
                  <td className="font-display px-3 py-2 align-top text-base leading-[26px] font-extrabold">{s.rank || <span className="text-xs text-ink-3">CPU</span>}</td>
                  <td className="min-w-0 px-2 py-2 align-top">
                    <span className="flex items-center gap-2">
                      <Avatar face={who.face} color={who.color} size={26} dimmed={who.gone} />
                      <span className="min-w-0 truncate font-bold">{who.name}</span>
                    </span>
                    {/* Phones: each game sits under the name, so nothing runs off the side. */}
                    <ul className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden" aria-label={`${who.name}, place in each game`}>
                      {rounds.map((r, i) => (
                        <li key={i} className="flex items-center gap-1" title={gameById(r.game).name}>
                          <GameArt id={r.game} className="h-4 w-auto" />
                          <Cell round={r} id={s.playerId} />
                        </li>
                      ))}
                    </ul>
                  </td>
                  {rounds.map((r, i) => (
                    <td key={i} className="hidden px-1 py-2 text-center align-top leading-[26px] sm:table-cell">
                      <Cell round={r} id={s.playerId} />
                    </td>
                  ))}
                  <td className="font-display tabular px-3 py-2 text-right align-top text-base leading-[26px] font-extrabold">
                    {s.points}
                    {s.restPoints > 0 && <span className="block text-xs leading-tight font-semibold text-ink-3">{s.restPoints} rest</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-ink-3">Level on points? Most first places wins, then most second places.</p>
    </section>
  );
}

function Cell({ round, id }: { round: NonNullable<RoomState["party"]>["rounds"][number]; id: string }) {
  if (round.resting?.includes(id)) return <span className="text-xs font-semibold text-ink-3">rest</span>;
  const pl = round.placings?.find((x) => x.playerId === id);
  if (!pl) return <span className="text-ink-3">–</span>;
  return (
    <span className={cn("inline-block min-w-8 rounded-full px-1.5 py-0.5 text-center text-xs font-bold", pl.place === 1 ? "bg-marigold text-marigold-ink" : "bg-surface-2 text-ink-2")} data-points={pl.points} title={`${pl.points} points`}>
      {ordinal(pl.place)}
    </span>
  );
}
