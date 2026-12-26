import { Component, lazy, Suspense, useCallback, useEffect, useRef, type ReactNode } from "react";
import { wakeServer } from "./lib/server";
import { Avatar } from "./design/Avatar";
import { ToastProvider, useToast } from "./design/Toast";
import { navigate, navKey, useRoute, type Route } from "./lib/router";
import { SettingsProvider, useSettings } from "./lib/settings";
import { RoomProvider, useRoom, useRoomClient, useRoomEvents } from "./room/RoomProvider";
import type { RoomEvent } from "./room/types";
import { gameById } from "./data/games";
import { CreateRoom } from "./screens/CreateRoom";
import { GuestEntry } from "./screens/GuestEntry";
import { JoinRoom } from "./screens/JoinRoom";
import { Landing } from "./screens/Landing";
import { Lobby } from "./screens/Lobby";
import { RoomGate } from "./screens/RoomGate";
import { Spinner } from "./design/primitives";

// Only the join path (landing → name → join → lobby) is in the first download.
// Game, results, Party Mode and the reference pages load on demand.
const GameScreen = lazy(() => import("./screens/GameScreen").then((m) => ({ default: m.GameScreen })));
const Results = lazy(() => import("./screens/Results").then((m) => ({ default: m.Results })));
const PartyMode = lazy(() => import("./screens/PartyMode").then((m) => ({ default: m.PartyMode })));
const ArcadePage = lazy(() => import("./screens/Arcade").then((m) => ({ default: m.ArcadePage })));
const GameDetailPage = lazy(() => import("./screens/GameDetailPage").then((m) => ({ default: m.GameDetailPage })));
const ArcadePlay = lazy(() => import("./screens/ArcadePlay").then((m) => ({ default: m.ArcadePlay })));
const QuickStart = lazy(() => import("./screens/QuickStart").then((m) => ({ default: m.QuickStart })));
const PartyBuilderPage = lazy(() => import("./party/PartyBuilderPage").then((m) => ({ default: m.PartyBuilderPage })));

export function App() {
  return (
    <SettingsProvider>
      <ToastProvider>
        <RoomProvider>
          <EventToasts />
          <PhaseRouter />
          <ReturnToRoom />
          <ErrorBoundary>
          <Suspense
            fallback={
              <div className="grid min-h-dvh place-items-center">
                <Spinner size={32} />
              </div>
            }
          >
            <Screens />
          </Suspense>
          </ErrorBoundary>
        </RoomProvider>
      </ToastProvider>
    </SettingsProvider>
  );
}

function Screens() {
  const route = useRoute();
  useEffect(wakeServer, []);
  useEffect(() => {
    document.title = titleFor(route);
  }, [route]);
  switch (route.name) {
    case "landing":
      return <Landing />;
    case "games":
      return <ArcadePage key={route.players ?? "any"} start={route.players} />;
    case "game":
      return <GameDetailPage key={route.id} id={route.id} />;
    case "arcade":
      return <ArcadePlay key={`${route.id}-${route.daily}-${route.local}-${navKey()}`} id={route.id} daily={route.daily} local={route.local} />;
    case "quick":
      return <QuickStart key={`${route.id}-${navKey()}`} id={route.id} level={route.level} />;
    case "partyBuilder":
      return <PartyBuilderPage add={route.add} games={route.games} createNow={route.create} />;
    case "guest":
      return <GuestEntry next={route.next} />;
    case "create":
      return <CreateRoom key={route.game ?? "any"} game={route.game} />;
    case "join":
      return <JoinRoom key={`${route.code}-${navKey()}`} code={route.code} />;
    case "lobby":
      return <RoomGate code={route.code}>{(room) => <Lobby room={room} />}</RoomGate>;
    case "party":
      return <RoomGate code={route.code}>{(room) => <PartyMode room={room} />}</RoomGate>;
    case "play":
      return <RoomGate code={route.code}>{(room) => <GameScreen room={room} />}</RoomGate>;
    case "results":
      return <RoomGate code={route.code}>{(room) => <Results room={room} />}</RoomGate>;
  }
}

function titleFor(r: Route) {
  const base = "Wildcard";
  if ("code" in r && r.code && r.name !== "join") return `${r.code} · ${base}`;
  if (r.name === "partyBuilder") return "Game Party · Wildcard";
  if (r.name === "games") return "Arcade · Wildcard";
  if (r.name === "game" || r.name === "arcade" || r.name === "quick") return `${gameById(r.id).name} · Wildcard`;
  return r.name === "landing" ? "Wildcard · Game night in a link" : base;
}

/**
 * The room's phase decides which room screen you're on, for everyone at once:
 * when the host starts, every phone moves to the game; when it ends, to results.
 */
function PhaseRouter() {
  const room = useRoom();
  const route = useRoute();
  // Warming up in a solo game, or looking around, when the host starts: come to the match with everyone else.
  const before = useRef(room?.phase);
  useEffect(() => {
    const was = before.current;
    before.current = room?.phase;
    const waiting = was === "WAITING" || was === "READY";
    const started = room?.phase === "STARTED" || room?.phase === "PLAYING";
    if (waiting && started && ["landing", "games", "game", "arcade", "partyBuilder"].includes(route.name)) navigate(`/room/${room!.code}/play`);
  }, [room, route.name]);
  useEffect(() => {
    if (!room || !("code" in route) || route.code !== room.code || route.name === "join") return;
    const want =
      room.phase === "STARTED" || room.phase === "PLAYING" ? "play" : room.phase === "FINISHED" ? "results" : route.name === "party" ? "party" : "lobby";
    if (want !== route.name) navigate(want === "lobby" ? `/room/${room.code}` : `/room/${room.code}/${want}`, { replace: true });
  }, [room, route]);
  return null;
}

/**
 * If you navigate away from your room (browser back, a link), you're still
 * seated. A strip at the top of the page takes you back, or lets you leave
 * properly. It is part of the page, so it never covers a button. Full-screen
 * solo games don't show it: it comes back when you leave the game.
 */
function ReturnToRoom() {
  const room = useRoom();
  const route = useRoute();
  const client = useRoomClient();
  if (!room || room.closed || ("code" in route && route.code === room.code) || route.name === "arcade" || route.name === "quick") return null;
  return (
    <div className="border-b border-line-strong bg-accent-soft" data-testid="return-to-room">
      <div className="mx-auto flex max-w-6xl items-center gap-1 py-1.5 pr-2 pl-4 sm:px-5">
        <span className="min-w-0 flex-1 text-sm font-medium">
          You're still in room <span className="font-bold tracking-[0.08em]">{room.code}</span>
        </span>
        <button className="press h-11 rounded-control bg-primary px-4 text-sm font-bold text-primary-ink" onClick={() => navigate(`/room/${room.code}`)}>
          Return
        </button>
        <button className="h-11 rounded-control px-3 text-sm font-semibold text-ink-2 hover:bg-surface-3" onClick={() => client.leave()}>
          Leave
        </button>
      </div>
    </div>
  );
}

function EventToasts() {
  const toast = useToast();
  const { t } = useSettings();
  const onEvent = useCallback(
    (e: RoomEvent) => {
      switch (e.type) {
        case "joined":
          // A computer player appears in the player list the moment it's added (often automatically, as in Quick Start);
          // a notice for it only stacks up over the game's turn banner.
          if (e.bot) return;
          return toast({ text: t("joinedToast", { name: e.name }), tone: "success", lead: <Avatar face={e.face} color={e.color} size={24} /> });
        case "left":
          return toast({ text: t("leftToast", { name: e.name }), tone: "neutral", icon: "logout" });
        case "host":
          return toast({ text: t("hostLeftToast", { old: e.oldName, new: e.newName }), tone: "info", icon: "crown" });
        case "dropped":
          return toast({ text: t("playerDroppedToast", { name: e.name }), tone: "warning", icon: "wifiOff" });
        case "back":
          return toast({ text: t("playerBackToast", { name: e.name }), tone: "success", icon: "wifi" });
        case "rejected":
          return toast({ text: e.reason, tone: "warning", icon: "info" });
        case "ludo.auto":
          return toast({ text: `${e.name} ran out of time. The computer moved for them.`, tone: "info", icon: "clock" });
        case "party.skipped":
          return toast({ text: `Skipped ${gameById(e.game).name}: ${e.reason}`, tone: "warning", icon: "info" });
        case "achievement":
          // Badges are earned when a match or a Game Party ends, and are shown on that results screen
          // ("New badges") or in the party finale's awards. A pop-up here would only cover those results.
          return;
        default:
          return;
      }
    },
    [toast, t],
  );
  useRoomEvents(onEvent);
  return null;
}

/** A crash shows a recoverable screen, never a blank page. Phase 3 reports these to logging. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-bold">Something went wrong on this screen</h1>
        <p className="text-ink-2">Your seat in the room is kept. Reload to jump back in.</p>
        <button className="press lip-accent font-display h-12 rounded-control bg-accent px-6 font-bold text-accent-ink" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
