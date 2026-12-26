import { useEffect, useRef, useState } from "react";
import { validatePlaylist } from "@toli/shared";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { gameById } from "../data/games";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { FavouritesPanel } from "../party/Favourites";
import type { BuilderDraft } from "../party/favourites";
import { PartyBuilder } from "../party/PartyBuilder";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { BottomBar, ConnectionBanner, RoomHeader } from "./layout";
import { BotPanel, InviteCard, PlayerGrid } from "./Lobby";

/**
 * The Game Party screen inside a room. The host edits the playlist (sent to
 * the server as a draft) and starts the party; everyone else sees the same
 * playlist, the rules and who's ready. The server checks the playlist again
 * when the host presses Start.
 */
export function PartyMode({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const n = room.players.length;
  const server = room.partyDraft;
  const [draft, setDraft] = useState<BuilderDraft>(() => ({
    title: server?.title ?? "",
    queue: server?.queue ?? [],
    targetMinutes: server?.targetMinutes ?? 30,
    players: n,
    mood: "mixed",
  }));
  // Guests follow the host's playlist as it changes.
  const shown: BuilderDraft = me.isHost ? { ...draft, players: n } : { title: server?.title ?? "", queue: server?.queue ?? [], targetMinutes: server?.targetMinutes ?? 30, players: n, mood: "mixed" };

  // Send the host's edits to the room (debounced), so everyone sees the playlist live.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!me.isHost) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => client.send("partySetup", { title: draft.title, queue: draft.queue, targetMinutes: draft.targetMinutes }), 250);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft.title, draft.queue, draft.targetMinutes, me.isHost, client]);

  const errors = validatePlaylist(shown.queue, n);
  const guestsNotReady = room.players.filter((p) => !p.isBot && !p.isHost && !p.ready).length;
  const offline = room.players.some((p) => !p.isBot && p.connection !== "online");
  const canStart = me.isHost && errors.length === 0 && guestsNotReady === 0 && !offline && draft.queue.join() === (server?.queue ?? []).join();
  const hint = errors.length
    ? errors[0]
    : offline
      ? "Waiting for everyone to reconnect"
      : guestsNotReady
        ? t("waitingFor", { n: guestsNotReady })
        : `${shown.queue.length} games · one room · first up: ${shown.queue[0] ? gameById(shown.queue[0]).name : "—"}`;

  const actions = me.isHost ? (
    <div className="flex flex-col gap-2">
      <Button variant="party" size="lg" full icon="trophy" disabled={!canStart} onClick={() => client.send("startParty")} data-testid="start-party">
        {t("startParty")}
      </Button>
      <p className="text-center text-sm font-semibold text-ink-3" aria-live="polite" data-testid="party-hint">
        {hint}
      </p>
    </div>
  ) : (
    <div className="flex flex-col gap-2">
      <Button variant={me.ready ? "outline" : "primary"} size="lg" full icon={me.ready ? "check" : undefined} onClick={() => client.send("ready", { ready: !me.ready })} aria-pressed={me.ready} data-testid="ready">
        {me.ready ? t("ready") : t("imReady")}
      </Button>
      <p className="text-center text-sm font-semibold text-ink-3">{t("hostWillStart")}</p>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col" data-testid="party-room">
      <RoomHeader
        room={room}
        onLeave={() => navigate(`/room/${room.code}`)}
        center={
          <>
            <div className="flex items-center gap-1.5 text-base leading-tight font-bold">
              <Icon name="trophy" size={16} className="text-rani-text" /> {t("partyShort")}
            </div>
            <div className="truncate text-xs font-semibold text-ink-3">
              {room.name} · <span className="font-display tracking-[0.12em] text-accent-text">{room.code}</span>
            </div>
          </>
        }
      />
      <ConnectionBanner room={room} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-8 lg:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl leading-tight font-extrabold">{shown.title || (me.isHost ? t("builderTitle") : "Tonight's Game Party")}</h1>
            <p className="text-ink-2">{t("partyTagline")}</p>
          </div>
          <Button variant="ghost" icon="chevronLeft" onClick={() => navigate(`/room/${room.code}`)}>
            Single game instead
          </Button>
        </div>
        <PartyBuilder
          draft={shown}
          onChange={setDraft}
          playersFixed
          readOnly={!me.isHost}
          side={
            <>
              <div className="hidden lg:block">{actions}</div>
              <InviteCard room={room} />
              {me.isHost && <FavouritesPanel draft={shown} onLoad={(p) => setDraft({ title: p.title, queue: p.queue, targetMinutes: p.targetMinutes, players: n, mood: p.mood, editing: p.id })} />}
            </>
          }
        />
        <section aria-labelledby="pp-h" className="mt-8">
          <h2 id="pp-h" className="mb-3 text-xl font-extrabold">
            {t("players")} <span className="text-ink-3">{n}/{room.maxPlayers}</span>
          </h2>
          <PlayerGrid room={room} isHost={me.isHost} />
          <BotPanel room={room} isHost={me.isHost} />
        </section>
      </main>
      <div className="lg:hidden">
        <BottomBar>{actions}</BottomBar>
      </div>
    </div>
  );
}
