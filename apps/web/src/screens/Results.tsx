import { LazyMotion, MotionConfig, domAnimation, m } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { sfx } from "../lib/sound";
import { Avatar } from "../design/Avatar";
import { Backdrop } from "../design/Backdrop";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { Modal } from "../design/primitives";
import { gameById, type GameId } from "../data/games";
import { ACHIEVEMENTS } from "@toli/shared";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { GameGrid } from "./GameLibrary";
import { BottomBar, ConnectionBanner, RoomHeader } from "./layout";
import { leaveRoom } from "./RoomGate";
import { PartyBetween } from "../party/PartyBetween";
import { PartyFinale } from "../party/PartyFinale";

/** Framer Motion is used here only (winner reveal, standings bars), with its small DOM feature set, in a lazy chunk. */
export function Results({ room }: { room: RoomState }) {
  const { lowData } = useSettings();
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={lowData ? "always" : "user"}>
        <ResultsView room={room} />
      </MotionConfig>
    </LazyMotion>
  );
}

function ResultsView({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const [pick, setPick] = useState(false);
  const r = room.lastResult;
  const me = room.players.find((p) => p.isYou)!;
  // Badges first earned in this match (people only, yours first), shown here instead of as pop-ups over the results.
  const badges = Object.entries(r?.earned ?? {})
    .flatMap(([id, ids]) => {
      const p = room.players.find((x) => x.id === id);
      return p && !p.isBot ? ids.filter((b) => ACHIEVEMENTS[b]).map((b) => ({ p, b })) : [];
    })
    .sort((x, y) => Number(y.p.isYou) - Number(x.p.isYou));
  const played = useRef<number | null>(null);
  useEffect(() => {
    if (!r || played.current === r.matchNo) return;
    played.current = r.matchNo;
    const mine = r.placings.find((p) => byIdRef.current(p.playerId)?.isYou);
    if (!mine) return;
    if (mine.place === 1) sfx.win();
    else sfx.lose();
  }, [r]);
  const byIdRef = useRef((id: string) => room.players.find((p) => p.id === id));
  byIdRef.current = (id: string) => room.players.find((p) => p.id === id);
  // The phase can move on (host pressed Next) a moment before the route does.
  if (room.phase !== "FINISHED") return null;
  if (room.party) return <PartyResults room={room} />;
  if (!r) return null;
  const game = gameById(r.game);
  const byId = (id: string) => room.players.find((p) => p.id === id);
  const winners = r.placings.filter((p) => p.place === 1).map((p) => byId(p.playerId)).filter(Boolean);
  const top = winners[0];
  const champion = null as null | { id: string };
  const youShare = winners.some((w) => w?.isYou);
  // Pool and Carrom doubles: two winners are a team, not a tie.
  const team = (r.game === "pool" || r.game === "carrom") && winners.length === 2;
  const headline = r.draw
    ? "It's a draw"
    : team
      ? youShare
        ? "Your team wins!"
        : `${winners.map((w) => w?.name).join(" & ")} win!`
      : winners.length > 1
      ? youShare
        ? "Joint winners, you included!"
        : `Joint winners: ${winners.map((w) => w?.name).join(" & ")}`
      : top?.isYou
        ? "You win!"
        : `${top?.name} wins!`;
  const hero = top;
  const iWon = !r.draw && !!top?.isYou;

  return (
    <div className="on-art flex min-h-dvh flex-col" data-testid="results">
      <Backdrop id={r.game} />
      {iWon && <BigConfetti />}
      <RoomHeader room={room} onLeave={() => (me.isHost ? client.send("lobby") : leaveRoom(client))} />
      <ConnectionBanner room={room} />
      <main className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-5 px-4 pt-6 pb-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="flex flex-col gap-5">

          {/* Winner */}
          <m.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="relative overflow-hidden rounded-sheet bg-night p-6 text-center text-on-night"
            aria-labelledby="win-h"
          >
            <Confetti />
            <div className="relative flex flex-col items-center gap-3">
              <span className="text-sm font-semibold opacity-80">
                {`${game.name} · match ${r.matchNo}`}
              </span>
              {r.draw && !champion ? (
                <div className="flex -space-x-3">
                  {winners.map((w) => w && <Avatar key={w.id} face={w.face} color={w.color} size={72} className="rounded-full ring-4 ring-night" />)}
                </div>
              ) : (
                hero && (
                  <div className="relative mt-5">
                    <Icon name="crown" size={34} className="absolute -top-6 left-1/2 -translate-x-1/2 text-accent" />
                    <Avatar face={hero.face} color={hero.color} size={88} />
                  </div>
                )
              )}
              <h1 id="win-h" className="text-3xl leading-tight font-extrabold" data-testid="winner">
                {headline}
              </h1>
              {hero?.isBot && <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">Computer player</span>}
              {/* Badges first earned in this match: part of the result, not a pop-up over it. */}
              {badges.length > 0 && (
                <ul className="mt-1 flex flex-wrap justify-center gap-1.5" aria-label="New badges" data-testid="results-badges">
                  {badges.map(({ p, b }) => (
                    <li key={p.id + b} className="flex items-center gap-1.5 rounded-full bg-white/12 py-1 pr-3 pl-2 text-xs font-bold" title={ACHIEVEMENTS[b].detail}>
                      <Icon name="trophy" size={14} className="text-marigold" />
                      <span>
                        New badge: {ACHIEVEMENTS[b].title}
                        {!p.isYou && <span className="font-semibold opacity-75"> · {p.name}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </m.section>

          {/* Rankings */}
          <section aria-labelledby="rank-h">
            <h2 id="rank-h" className="mb-2 text-lg font-bold">
              Final ranking
            </h2>
            <ol className="flex flex-col gap-2">
              {r.placings.map((pl, i) => {
                const p = byId(pl.playerId);
                if (!p) return null;
                return (
                  <m.li
                    key={pl.playerId}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + i * 0.06 }}
                    className={cn("flex items-center gap-3 rounded-card border-2 bg-surface p-3", p.isYou ? "border-accent" : "border-line")}
                  >
                    <span className={cn("font-display grid h-9 w-9 place-items-center rounded-full text-lg font-extrabold", pl.place === 1 ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2")}>{pl.place}</span>
                    <Avatar face={p.face} color={p.color} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">
                        {p.isYou ? `${p.name} (you)` : p.name}
                      </div>
                      {pl.detail && <div className="text-sm text-ink-3">{pl.detail}</div>}
                    </div>
                    {pl.partyPoints !== undefined && <span className="rounded-full bg-success-soft px-2.5 py-1 text-sm font-extrabold text-success">+{pl.partyPoints}</span>}
                  </m.li>
                );
              })}
            </ol>
          </section>

          {/* Stats */}
          <section aria-label="Match statistics" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {r.stats.map((s) => (
              <div key={s.label} className="min-w-0 rounded-card border border-line bg-surface p-3">
                <div className="text-xs font-semibold text-ink-3">{s.label}</div>
                <div className="font-display line-clamp-2 text-lg leading-tight font-bold break-words" title={String(s.value)}>
                  {s.value}
                </div>
              </div>
            ))}
          </section>
          {r.fairness && (
            <details className="rounded-card border border-line bg-surface p-3 text-sm">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-bold">
                <Icon name="dice" size={16} /> Check the dice ({r.fairness.rolls} rolls)
              </summary>
              <div className="mt-2 flex flex-col gap-1.5 text-ink-2">
                <p>Before the first roll the server published this fingerprint (SHA-256) of its secret seed:</p>
                <code className="block rounded bg-surface-2 p-2 font-mono text-xs break-all">{r.fairness.commit}</code>
                <p>Here is the seed, revealed now. Its SHA-256 matches the fingerprint, and roll n is HMAC-SHA256(seed, "n:0") turned into 1–6, so anyone can recompute every roll.</p>
                <code className="block rounded bg-surface-2 p-2 font-mono text-xs break-all" data-testid="dice-seed">{r.fairness.seed}</code>
              </div>
            </details>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <BottomBar>
            {me.isHost ? (
              <div className="flex flex-col gap-2">
                <Button variant="primary" size="lg" full icon="refresh" onClick={() => client.send("rematch")} data-testid="rematch">
                  {t("rematch")}
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={() => setPick(true)}>
                    {t("nextGame")}
                  </Button>
                  <Button variant="outline" onClick={() => client.send("lobby")} data-testid="to-lobby">
                    {t("backToLobby")}
                  </Button>
                </div>
                <p className="text-center text-xs font-semibold text-ink-3">Same room, same code: {room.code}</p>
              </div>
            ) : (
              <p className="py-2 text-center font-semibold text-ink-2">Waiting for the host to pick what's next…</p>
            )}
          </BottomBar>
        </aside>
      </main>

      <Modal open={pick} onClose={() => setPick(false)} title={t("nextGame")}>
        <GameGrid
          mode="single"
          selected={[room.selectedGame]}
          players={room.players.length}
          onSelect={(id: GameId) => {
            setPick(false);
            client.send("lobby");
            client.send("select", { game: id });
          }}
        />
        <p className="mt-3 text-sm text-ink-3">Everyone goes back to the room to ready up for the new game.</p>
      </Modal>
    </div>
  );
}

/** Game Party results: between games, or the finale. */
function PartyResults({ room }: { room: RoomState }) {
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const [confetti, setConfetti] = useState(false);
  return (
    <div className="on-art flex min-h-dvh flex-col" data-testid="results">
      <Backdrop id={room.selectedGame} />
      {confetti && <BigConfetti />}
      <RoomHeader room={room} onLeave={() => (me.isHost ? client.send("lobby") : leaveRoom(client))} />
      <ConnectionBanner room={room} />
      {room.party!.finished ? <PartyFinale room={room} confetti={setConfetti} /> : <PartyBetween room={room} />}
    </div>
  );
}

/** Full-screen confetti for the winner's phone. CSS only, removed after it falls; off in low-data mode. */
function BigConfetti() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), 3600);
    return () => clearTimeout(t);
  }, []);
  if (!on) return null;
  const colors = ["#0b6b70", "#c01f5d", "#ffb52b", "#3c7a2e", "#ffffff"];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {Array.from({ length: 70 }, (_, i) => (
        <span
          key={i}
          className="absolute top-0 block rounded-[2px]"
          style={{
            left: `${(i * 37 + 11) % 100}%`,
            width: 6 + (i % 3) * 3,
            height: 10 + (i % 4) * 3,
            background: colors[i % colors.length],
            animation: `toli-confetti ${2.2 + (i % 5) * 0.25}s cubic-bezier(0.3,0.6,0.5,1) ${(i % 10) * 0.08}s both`,
            ["--dx" as string]: `${((i * 53) % 140) - 70}px`,
            ["--rot" as string]: `${360 + ((i * 91) % 720)}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Twelve flat confetti pieces in player colours. CSS only; skipped in low-data mode by the global rule. */
function Confetti() {
  const pieces = Array.from({ length: 12 }, (_, i) => ({ x: (i * 37) % 100, d: (i % 4) * 0.15, c: (i % 8) + 1, r: (i * 47) % 180 }));
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="anim-float absolute block h-2.5 w-1.5 rounded-[2px]"
          style={{ left: `${p.x}%`, bottom: "-6px", background: `var(--p${p.c})`, transform: `rotate(${p.r}deg)`, animationDelay: `${p.d}s`, animationDuration: "2.4s" }}
        />
      ))}
    </div>
  );
}
