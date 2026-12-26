import { useEffect, useRef, useState } from "react";
import { Button } from "../design/Button";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { FavouritesPanel } from "../party/Favourites";
import type { BuilderDraft } from "../party/favourites";
import { PartyBuilder } from "../party/PartyBuilder";
import { useRoomClient } from "../room/RoomProvider";
import type { RoomState } from "../room/types";
import { ActionBar, ConnectionBanner, RoomHeader } from "./layout";

/**
 * Where the host picks tonight's games. Every change goes to the room as a
 * draft, so friends see the playlist grow in the lobby. Done goes back there:
 * the lobby has the one Start button. Guests never need this screen.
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
  const lobby = () => navigate(`/room/${room.code}`);

  useEffect(() => {
    if (!me.isHost) navigate(`/room/${room.code}`, { replace: true });
  }, [me.isHost, room.code]);

  // Wait for a pause in typing before sending, and never lose the last change when leaving.
  const unsent = useRef<BuilderDraft | null>(null);
  const change = (d: BuilderDraft) => {
    setDraft(d);
    unsent.current = d;
  };
  useEffect(() => {
    const send = () => {
      const d = unsent.current;
      unsent.current = null;
      if (d) client.send("partySetup", { title: d.title, queue: d.queue, targetMinutes: d.targetMinutes });
    };
    const timer = setTimeout(send, 250);
    return () => clearTimeout(timer);
  }, [draft, client]);
  useEffect(
    () => () => {
      const d = unsent.current;
      if (d) client.send("partySetup", { title: d.title, queue: d.queue, targetMinutes: d.targetMinutes });
    },
    [client],
  );

  if (!me.isHost) return null;
  const shown = { ...draft, players: n };

  return (
    <div className="flex min-h-dvh flex-col" data-testid="party-editor">
      <RoomHeader room={room} onLeave={lobby} />
      <ConnectionBanner room={room} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-32 lg:px-6 lg:pb-8">
        <h1 className="mb-5 text-2xl leading-tight font-extrabold">{t("tonightsGames")}</h1>
        <PartyBuilder
          draft={shown}
          onChange={change}
          playersFixed
          side={
            <>
              <ActionBar>
                <Button variant="primary" size="lg" full icon="check" onClick={lobby} data-testid="party-done">
                  {t("done")}
                </Button>
              </ActionBar>
              <FavouritesPanel draft={shown} onLoad={(p) => change({ title: p.title, queue: p.queue, targetMinutes: p.targetMinutes, players: n, mood: p.mood, editing: p.id })} />
            </>
          }
        />
      </main>
    </div>
  );
}
