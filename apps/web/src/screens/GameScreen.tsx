import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { Icon } from "../design/Icon";
import { Modal, Spinner } from "../design/primitives";
import { Clash } from "@toli/shared";
import { gameById } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { sfx } from "../lib/sound";
import { FourBoard, FOUR_RATIO } from "../games/fourInARow/FourBoard";
import { ClashPad } from "../games/quickClash/ClashPad";
import { LudoView } from "../games/ludo/LudoView";
import { RaceView } from "../games/race/RaceView";
import { CarromView } from "../games/carrom/CarromView";
import { PoolView } from "../games/pool/PoolView";
import { ImposterView } from "../games/imposter/ImposterView";
import { QuizView } from "../games/quiz/QuizView";
import { SnakesView } from "../games/snakes/SnakesView";
import { ChallengeView } from "../games/arcade/ChallengeView";
import { useRoomClient, useRoomEvents } from "../room/RoomProvider";
import type { Player, RoomEvent, RoomState } from "../room/types";
import { HowToSheet } from "../design/HowTo";
import { guideOf } from "../data/guides";
import { PlaySettings } from "../design/RaceGraphics";
import { ConnectionNotice, FitBox, GameFrame, GameHeader, ReactionsButton, RoomSubtitle } from "../design/GameShell";
import { leaveRoom } from "./RoomGate";

const RumbleView = lazy(() => import("../games/rumble/RumbleView"));
const SkyView = lazy(() => import("../games/sky/SkyView"));
const WildView = lazy(() => import("../games/wild/WildView"));

/**
 * The shared game frame. Every game plugs into the middle; the frame
 * (header, help, sound, reactions, quick chat, connection, leave) is the
 * same for all of them.
 */
export function GameScreen({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const game = gameById(room.selectedGame);
  const me = room.players.find((p) => p.isYou)!;
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    const show = () => setHelpOpen(true);
    window.addEventListener("wildcard:help", show);
    return () => window.removeEventListener("wildcard:help", show);
  }, []);
  const bubbles = useBubbles();
  const lastSent = useRef(0);
  const send = (type: "react" | "chat", payload: Record<string, unknown>) => {
    if (performance.now() - lastSent.current < 600) return;
    lastSent.current = performance.now();
    client.send(type, payload);
  };

  const match = room.match;
  const race = match?.kind === "race" || match?.kind === "rumble" || match?.kind === "sky";
  const cards = match?.kind === "wild";
  const challenge = match?.kind === "challenge";
  const showStrip = match?.kind === "four" || match?.kind === "clash";

  return (
    <GameFrame testId="game-screen">
      <GameHeader
        title={game.name}
        subtitle={<RoomSubtitle room={room} />}
        onBack={() => setLeaveOpen(true)}
        backLabel={t("leave")}
        onHelp={() => setHelpOpen(true)}
        connection={room.connection}
        reactions={<ReactionsButton onReact={(emoji) => send("react", { emoji })} onChat={(text) => send("chat", { text })} />}
        menu={
          <>
            {room.match?.kind === "race" && <PlaySettings game="race" />}
            {room.match?.kind === "sky" && <PlaySettings game="sky" />}
            {room.match?.kind === "rumble" && <PlaySettings game="rumble" />}
            {room.match?.kind === "challenge" && room.selectedGame === "runner" && <PlaySettings game="runner" />}
            <Button variant="outline" icon="logout" onClick={() => setLeaveOpen(true)} data-testid="menu-leave">
              {me.isHost ? "End match or leave" : "Leave game"}
            </Button>
          </>
        }
      />

      {showStrip && <PlayerStrip room={room} bubbles={bubbles.list} />}

      {room.resting.includes(me.id) && (
        <p className="border-b border-line bg-marigold-soft px-4 py-2 text-center text-sm font-semibold text-marigold-text" data-testid="resting-note">
          You rest this one and get your average points. Enjoy the show.
        </p>
      )}

      <main className={cn("relative flex min-h-0 w-full flex-1 flex-col", !race && !cards && "overflow-y-auto overscroll-contain")} data-testid="game-stage">
        {room.phase === "STARTED" || !match ? (
          <GameLoading gameId={room.selectedGame} />
        ) : match.kind === "ludo" ? (
          <LudoView room={room} match={match} />
        ) : match.kind === "race" ? (
          <RaceView room={room} match={match} />
        ) : match.kind === "rumble" ? (
          <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner size={36} /></div>}>
            <RumbleView room={room} match={match} />
          </Suspense>
        ) : match.kind === "sky" ? (
          <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner size={36} /></div>}>
            <SkyView room={room} match={match} />
          </Suspense>
        ) : match.kind === "wild" ? (
          <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner size={36} /></div>}>
            <WildView room={room} match={match} />
          </Suspense>
        ) : match.kind === "four" ? (
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3">
            <TurnBanner room={room} />
            <FitBox ratio={FOUR_RATIO} max={600} testId="four-fit">
              <FourBoard match={match} players={room.players} onDrop={(col, turnNo) => client.send("four.drop", { col, turnNo })} />
            </FitBox>
          </div>
        ) : match.kind === "snakes" ? (
          <SnakesView room={room} match={match} />
        ) : match.kind === "pool" ? (
          <PoolView room={room} match={match} />
        ) : match.kind === "carrom" ? (
          <CarromView room={room} match={match} />
        ) : match.kind === "quiz" ? (
          <QuizView room={room} match={match} />
        ) : match.kind === "imposter" ? (
          <ImposterView room={room} match={match} />
        ) : match.kind === "challenge" ? (
          <ChallengeView room={room} match={match} />
        ) : (
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3">
            <p className="text-center text-sm font-semibold text-ink-2" data-testid="clash-mode" data-mode={match.mode}>
              {Clash.modeInfo(match.mode, match.level).name}, {match.round} of {match.rounds}
              {(match.level ?? 1) > 1 && <span className="text-marigold-text"> · Level {Math.min(3, match.level!)}</span>}
            </p>
            <ClashPad
              match={match}
              players={room.players}
              clockOffset={room.clockOffset}
              onTap={(ms) => client.send("clash.tap", { round: match.round, ...(ms !== undefined ? { ms } : {}) })}
              onPick={(choice, ms) => client.send("clash.pick", { round: match.round, choice, ms })}
            />
          </div>
        )}
        {!showStrip && <FloatingReactions room={room} bubbles={bubbles.list} />}
        <ConnectionNotice
          state={room.connection}
          blocking={!challenge && room.connection === "offline"}
          note={challenge && room.connection !== "online" ? "Connection lost. Keep playing: your result is sent when you're back." : undefined}
        />
      </main>

      <HowToSheet id={game.id} open={helpOpen} start="controls" onClose={() => setHelpOpen(false)} />

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={me.isHost ? "End this match?" : "Leave the game?"}
        footer={
          <>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>
              Keep playing
            </Button>
            {me.isHost && (
              <Button
                variant="primary"
                icon="chevronLeft"
                onClick={() => {
                  setLeaveOpen(false);
                  client.send("lobby");
                }}
                data-testid="end-to-lobby"
              >
                {t("backToLobby")}
              </Button>
            )}
            <Button variant="danger" icon="logout" onClick={() => leaveRoom(client)}>
              Leave room
            </Button>
          </>
        }
      >
        <p className="text-ink-2">
          {me.isHost ? "Going back to the room ends this match for everyone. Nobody needs a new code." : "If you leave, the computer plays your seat until the match ends, so it stays fair for everyone. You can rejoin with the same code."}
        </p>
      </Modal>
    </GameFrame>
  );
}

type Bubble = { id: number; playerId: string; kind: "emoji" | "chat"; text: string };

function PlayerStrip({ room, bubbles }: { room: RoomState; bubbles: Bubble[] }) {
  const { t } = useSettings();
  const strip = stripPlayers(room);
  return (
    <div className="border-b border-line bg-surface">
      <ul className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-3 gap-y-2 px-4 py-3 sm:justify-start [@media(max-height:480px)]:py-1" aria-label="Players">
        {strip.map(({ p, active, score, role }) => (
          <li key={p.id} className="relative z-10 flex shrink-0 flex-col items-center gap-1 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-2" style={{ minWidth: strip.length > 5 ? 56 : 64 }}>
            <div className="relative">
              <Avatar face={p.face} color={p.color} size={strip.length > 5 ? 38 : 44} ring={active} dimmed={!p.isBot && p.connection !== "online"} label={p.name} />
              {bubbles
                .filter((b) => b.playerId === p.id)
                .map((b) =>
                  b.kind === "emoji" ? (
                    <span key={b.id} className="anim-float pointer-events-none absolute -top-2 left-1/2 -ml-3 text-2xl" aria-hidden>
                      {b.text}
                    </span>
                  ) : (
                    <span key={b.id} className="absolute top-full left-1/2 z-10 mt-1 -translate-x-1/2 rounded-control bg-primary px-2 py-1 text-xs font-semibold whitespace-nowrap text-primary-ink shadow-2">
                      {b.text}
                    </span>
                  ),
                )}
            </div>
            <span className={cn("max-w-20 truncate text-xs font-bold", active ? "text-ink" : "text-ink-2")}>{p.isYou ? t("you") : p.name}</span>
            <span className="text-xs font-semibold text-ink-3">{!p.isBot && p.connection !== "online" ? "reconnecting" : role ?? (score !== undefined ? `${score} pts` : p.isBot ? "CPU" : " ")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reactions for games with their own player panels (Ludo, racing): they rise from the corner with the sender's face. */
function FloatingReactions({ room, bubbles }: { room: RoomState; bubbles: Bubble[] }) {
  return (
    <div className="pointer-events-none absolute top-2 right-2 z-30 flex flex-col items-end gap-1.5" aria-live="polite" data-testid="floating-reactions">
      {bubbles.map((b) => {
        const p = room.players.find((x) => x.id === b.playerId);
        if (!p) return null;
        return (
          <div key={b.id} className={cn("flex items-center gap-1.5 rounded-full bg-night/90 py-1 pr-3 pl-1 text-on-night shadow-2", b.kind === "emoji" ? "anim-float" : "anim-rise")}>
            <Avatar face={p.face} color={p.color} size={24} />
            <span className={b.kind === "emoji" ? "text-xl" : "text-sm font-semibold"}>{b.text}</span>
          </div>
        );
      })}
    </div>
  );
}

function stripPlayers(room: RoomState): Array<{ p: Player; active: boolean; score?: number; role?: string }> {
  const m = room.match;
  return room.players.map((p) => {
    if (m?.kind === "four") {
      const seat = m.seats.indexOf(p.id);
      if (seat < 0) return { p, active: false, role: "watching" };
      return { p, active: !m.state.winner && m.state.turn === seat + 1, role: `${m.wins[seat]} won` };
    }
    if (m?.kind === "clash") return { p, active: m.stage === "go" && m.times[p.id] === null, score: m.scores[p.id] ?? 0 };
    return { p, active: false };
  });
}

function TurnBanner({ room }: { room: RoomState }) {
  const m = room.match;
  const myTurn = m?.kind === "four" && !m.state.winner && room.players.find((x) => x.id === m.seats[m.state.turn - 1])?.isYou;
  const prev = useRef(false);
  useEffect(() => {
    if (myTurn && !prev.current) sfx.turn();
    prev.current = !!myTurn;
  }, [myTurn]);
  if (m?.kind !== "four") return null;
  const id = m.seats[m.state.turn - 1];
  const p = room.players.find((x) => x.id === id);
  const me = room.players.find((x) => x.isYou);
  const watching = !me || !m.seats.includes(me.id);
  if (m.state.winner) {
    const w = m.state.winner === "draw" ? null : room.players.find((x) => x.id === m.seats[(m.state.winner as number) - 1]);
    const said = w ? (w.isYou ? "Four in a row!" : `${w.name} connects four.`) : "Board full: nobody wins this one.";
    return (
      <p className="text-center text-lg font-extrabold">
        {said} {!m.over && <span className="text-ink-2">Game {m.game + 1} of {m.games} next…</span>}
      </p>
    );
  }
  return (
    <div className="flex justify-center" aria-live="polite">
      {p?.isYou ? (
        <span className="rounded-full bg-accent px-4 py-1.5 text-base font-extrabold text-accent-ink">Your turn: drop a disc</span>
      ) : (
        <span className="flex items-center gap-2 rounded-full bg-surface-2 px-4 py-1.5 text-base font-semibold text-ink-2">
          <span className="h-2 w-2 rounded-full anim-pulse" style={{ background: `var(--p${p?.color ?? 1})` }} />
          {watching ? `${p?.name}'s turn · you're watching` : p?.isBot ? `${p?.name} is thinking…` : `${p?.name}'s turn`}
        </span>
      )}
    </div>
  );
}

function GameLoading({ gameId }: { gameId: Parameters<typeof gameById>[0] }) {
  const g = gameById(gameId);
  const [n, setN] = useState(3);
  useEffect(() => {
    const t = setInterval(() => setN((x) => Math.max(1, x - 1)), 850);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-10 text-center" role="status" aria-live="polite" data-testid="game-loading">
      <span className="grid h-36 w-48 place-items-center rounded-sheet bg-bg-2">
        <GameArt id={g.id} className="h-32" />
      </span>
      <p className="eyebrow">Starting {g.name}</p>
      <span className="font-display text-4xl leading-none font-extrabold text-accent-text" key={n}>
        {n}
      </span>
      {guideOf(g.id) && (
        <p className="flex max-w-sm items-start gap-2 rounded-card bg-surface px-4 py-3 text-left text-sm text-ink-2">
          <Icon name="info" size={18} className="mt-0.5 shrink-0" />
          {guideOf(g.id)!.goal}
        </p>
      )}
    </div>
  );
}

/** Floating reactions and chat bubbles, tied to the sender. */
function useBubbles() {
  const [list, setList] = useState<Bubble[]>([]);
  const next = useRef(1);
  const onEvent = useCallback((e: RoomEvent) => {
    if (e.type !== "reaction" && e.type !== "chat") return;
    const id = next.current++;
    const kind = e.type === "reaction" ? "emoji" : "chat";
    if (kind === "emoji") sfx.pop();
    setList((l) => [...l.slice(-6), { id, playerId: e.playerId, kind, text: e.type === "reaction" ? e.emoji : e.text }]);
    setTimeout(() => setList((l) => l.filter((b) => b.id !== id)), kind === "emoji" ? 1900 : 2800);
  }, []);
  useRoomEvents(onEvent);
  return { list };
}
