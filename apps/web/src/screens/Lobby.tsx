import { validatePlaylist } from "@toli/shared";
import { useEffect, useState } from "react";
import { Backdrop } from "../design/Backdrop";
import { Button } from "../design/Button";
import { HandArt } from "../design/Suit";
import { Icon } from "../design/Icon";
import { Modal } from "../design/primitives";
import { catOf, gameById, type GameId } from "../data/games";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { useRoomClient } from "../room/RoomProvider";
import type { Player, RoomState } from "../room/types";
import { GameGrid } from "./GameLibrary";
import { ActionBar, ConnectionBanner, RoomHeader } from "./layout";
import { CarPicker } from "./lobby/CarPicker";
import { RaceMap } from "./lobby/RaceMap";
import { Invite } from "./lobby/Invite";
import { RoomOptions, VotePanel, tonight } from "./lobby/Options";
import { Playlist, TableCentre } from "./lobby/Plan";
import { Seats } from "./lobby/Seats";
import { Tonight } from "./lobby/Tonight";
import { leaveRoom } from "./RoomGate";

/**
 * The room before a game: friends around a table with tonight's game (or Game
 * Party) in the middle, one way to invite, and one button to start.
 */
export function Lobby({ room }: { room: RoomState }) {
  // Warm up the game screen while people get ready, so Start feels instant.
  useEffect(() => void import("./GameScreen"), []);
  const { t } = useSettings();
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const isHost = me.isHost;
  const party = !!room.partyDraft?.queue.length;
  const [pickOpen, setPickOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const color = party ? "var(--rani)" : catOf(gameById(room.selectedGame)).color;
  const hasRace = tonight(room).includes("race");

  return (
    <div className="on-art flex min-h-dvh flex-col" data-testid={party ? "party-room" : "lobby-room"}>
      <Backdrop id={room.selectedGame} />
      <RoomHeader room={room} onLeave={() => setLeaveOpen(true)} />
      <ConnectionBanner room={room} />
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-start gap-4 lg:grid-rows-[auto_auto_1fr] px-3 pt-4 pb-32 min-[380px]:px-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-6 lg:px-6 lg:pt-6 lg:pb-8">
        <div className="lg:col-span-2">
          <Invite room={room} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Seats room={room} isHost={isHost} color={color}>
            <TableCentre room={room} isHost={isHost} onChange={() => setPickOpen(true)} />
          </Seats>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 lg:row-span-2">
          <ActionBar>
            <StartBar room={room} me={me} />
          </ActionBar>
          {room.voteOpen && <VotePanel room={room} />}
          {party && <Playlist room={room} />}
          {!party && isHost && (
            <button onClick={() => navigate(`/room/${room.code}/party`)} className="press lip-rani flex items-center gap-3 rounded-card bg-rani p-3 text-left text-rani-ink" data-testid="lobby-party">
              <HandArt className="h-12 w-[74px] shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="font-display block font-extrabold">{t("makeParty")}</span>
                <span className="block text-sm">{t("makePartyBody")}</span>
              </span>
              <Icon name="chevronRight" size={20} />
            </button>
          )}
          <div className="grid gap-2">
            <Button variant="outline" full icon="settings" onClick={() => setOptionsOpen(true)} data-testid="open-options">
              {t("roomOptions")}
            </Button>
            {party && isHost && (
              <Button variant="ghost" full onClick={() => setPickOpen(true)} data-testid="change-game">
                {t("oneGame")}
              </Button>
            )}
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          {hasRace && <RaceMap room={room} isHost={isHost} />}
          {hasRace && <CarPicker me={me} />}
          <WarmUp />
          <Tonight room={room} />
        </div>
      </main>

      <RoomOptions room={room} isHost={isHost} open={optionsOpen} onClose={() => setOptionsOpen(false)} />

      <Modal open={pickOpen} onClose={() => setPickOpen(false)} title={t("chooseGame")}>
        <GameGrid
          mode="single"
          selected={party ? [] : [room.selectedGame]}
          players={room.players.length}
          onSelect={(id: GameId) => {
            client.send("select", { game: id });
            setPickOpen(false);
          }}
        />
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave this room?"
        footer={
          <>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>
              Stay
            </Button>
            {isHost && room.players.some((p) => !p.isBot && !p.isYou) && (
              <Button variant="outline" icon="x" onClick={() => client.send("closeRoom")} data-testid="close-room">
                Close room for everyone
              </Button>
            )}
            <Button variant="danger" icon="logout" onClick={() => leaveRoom(client)}>
              {t("leave")}
            </Button>
          </>
        }
      >
        <p className="text-ink-2">
          {isHost
            ? "You're the host. If you leave, the person who joined earliest becomes host. Closing the room sends everyone out and retires the code."
            : "You can rejoin with the same code while the room is open."}
        </p>
      </Modal>
    </div>
  );
}

/** One button: Start for the host, Ready for everyone else, and one line saying what we're waiting for. */
function StartBar({ room, me }: { room: RoomState; me: Player }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const queue = room.partyDraft?.queue ?? [];
  const party = queue.length > 0;
  const game = gameById(room.selectedGame);
  const humans = room.players.filter((p) => !p.isBot);
  const total = room.players.length;
  const waiting = humans.filter((p) => !p.isHost && !p.ready).length;
  const offline = humans.some((p) => p.connection !== "online");
  const wrong = party && total >= 2 ? validatePlaylist(queue, total)[0] : null;
  const canStart = party ? !wrong && total >= 2 && !waiting && !offline : room.phase === "READY";

  const seats =
    !party && total > game.maxPlayers
      ? `${game.name} seats ${game.maxPlayers}: the first ${game.maxPlayers} to join play, the rest watch.`
      : !party && game.exact && total >= 2 && !game.exact.includes(total)
        ? `${game.name} needs exactly ${game.exact.join(" or ")} players. Add or remove a computer player.`
        : null;
  const hint = total < 2 ? t("needSomeone") : wrong ? wrong : offline ? "Waiting for everyone to reconnect" : waiting ? t("waitingFor", { n: waiting }) : (seats ?? t("everyoneReady"));

  return (
    <div className="flex flex-col gap-2">
      {me.isHost ? (
        <Button variant={party ? "party" : "primary"} size="lg" full icon="play" disabled={!canStart} onClick={() => client.send(party ? "startParty" : "start")} data-testid={party ? "start-party" : "start"}>
          {party ? t("startParty") : t("startGame", { game: game.name })}
        </Button>
      ) : (
        <Button
          variant={me.ready ? "outline" : "primary"}
          size="lg"
          full
          icon={me.ready ? "check" : undefined}
          className={cn(me.ready && "!border-success !text-success")}
          aria-pressed={me.ready}
          onClick={() => client.send("ready", { ready: !me.ready })}
          data-testid="ready"
        >
          {me.ready ? t("ready") : t("imReady")}
        </Button>
      )}
      <p className={cn("text-center text-sm font-semibold", me.isHost && (wrong || seats) ? "text-warning" : "text-ink-3")} aria-live="polite" data-testid={party ? "party-hint" : "start-hint"}>
        {me.isHost ? hint : room.phase === "READY" ? `${t("everyoneReady")}. ${t("hostWillStart")}` : t("hostWillStart")}
      </p>
    </div>
  );
}

/** Something to do until everyone is here. The match brings you back when it starts. */
function WarmUp() {
  const { t } = useSettings();
  return (
    <p className="rounded-card border border-line bg-surface px-3 text-center text-sm text-ink-2">
      {t("warmUp")}{" "}
      <a href="#/games?players=1" className="inline-flex min-h-11 items-center font-bold text-accent-text underline underline-offset-4" data-testid="warm-up">
        {t("warmUpCta")}
      </a>
    </p>
  );
}
