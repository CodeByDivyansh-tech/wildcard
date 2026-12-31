import { useEffect, useRef, useState } from "react";
import { GAME_INFO } from "@toli/shared";
import { Button } from "../design/Button";
import { Spinner } from "../design/primitives";
import { gameById, type GameId } from "../data/games";
import { navigate } from "../lib/router";
import { loadProfile, useRoom, useRoomClient } from "../room/RoomProvider";
import { FlowHeader, SlowServerNote } from "./layout";

/** How many computer players each game gets for "Play vs computer". */
const OPPONENTS: Partial<Record<GameId, number>> = { ludo: 3, race: 3, pool: 1, carrom: 1, snakes: 3, quiz: 3, four: 1, clash: 3, rumble: 5, wild: 3 };

/**
 * Play vs computer: makes a private room just for you, adds computer players
 * at the chosen level and starts. It's a normal room underneath, so the
 * server runs the game exactly as with friends.
 */
export function QuickStart({ id, level }: { id: GameId; level: "easy" | "medium" | "hard" }) {
  const client = useRoomClient();
  const room = useRoom();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const stage = useRef<"create" | "bots" | "start" | "done">("create");
  const profile = loadProfile();
  const g = gameById(id);
  const n = OPPONENTS[id] ?? 1;

  useEffect(() => {
    if (!profile) return navigate(`/guest?next=${encodeURIComponent(`/quick/${id}?level=${level}`)}`, { replace: true });
    if (started.current) return;
    started.current = true;
    (async () => {
      const res = await client.createRoom({ name: `${profile.name} vs computer`, maxPlayers: Math.min(GAME_INFO[id].max, n + 1), me: profile, game: id });
      if (!res.ok) return setError(res.reason === "rate_limited" ? "Too many rooms in a short time. Try again in a few minutes." : "Can't reach the game server.");
      client.send("settings", { settings: { botLevel: level } });
      for (let i = 0; i < n; i++) client.send("addBot");
      stage.current = "bots";
    })();
  }, [client, id, level, n, profile]);

  // Start as soon as the computers are seated, then go to the game.
  useEffect(() => {
    if (!room) return;
    if (stage.current === "start" && (room.phase === "STARTED" || room.phase === "PLAYING")) {
      stage.current = "done";
      navigate(`/room/${room.code}/play`, { replace: true });
      return;
    }
    if (stage.current !== "bots") return;
    if (room.players.filter((p) => p.isBot).length >= n && room.phase === "READY") {
      stage.current = "start";
      client.send("start");
    }
  }, [room, client, n]);

  return (
    <div className="min-h-dvh">
      <FlowHeader back={`/game/${id}`} />
      <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 pt-16 text-center" role="status" data-testid="quick-start">
        {error ? (
          <>
            <p className="font-bold text-danger">{error}</p>
            <Button variant="outline" onClick={() => navigate(`/game/${id}`)}>
              Back to {g.name}
            </Button>
          </>
        ) : (
          <>
            <Spinner size={36} />
            <h1 className="text-2xl font-extrabold">Setting up {g.name}</h1>
            <p className="text-ink-2">
              A private room with {n} computer player{n > 1 ? "s" : ""} on {level}. Nobody else can join without the code.
            </p>
            <SlowServerNote waiting />
          </>
        )}
      </main>
    </div>
  );
}
