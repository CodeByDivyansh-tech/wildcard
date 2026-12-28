import { LIVE_GAME_IDS, Race, incompatibility } from "@toli/shared";
import { QUIZ_CATEGORIES, type QuizCategory } from "@toli/shared/games/quizCategories";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { Modal, Segmented, Toggle } from "../../design/primitives";
import { catOf, gameById, type GameId } from "../../data/games";
import { TrackShape } from "../../games/race/TrackShape";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { useRoomClient } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";

export const LEVEL_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
const HAS_SETTINGS: GameId[] = ["race", "ludo", "quiz", "imposter"];

/** The games on the table tonight: the playlist, or the one chosen game. */
export const tonight = (room: RoomState): GameId[] => (room.partyDraft?.queue.length ? room.partyDraft.queue : [room.selectedGame]);

/** Everything that can be changed about the room, in one place. */
export function RoomOptions({ room, isHost, open, onClose }: { room: RoomState; isHost: boolean; open: boolean; onClose: () => void }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const games = tonight(room).filter((g) => HAS_SETTINGS.includes(g));
  const c = room.challenge;
  return (
    <Modal open={open} onClose={onClose} title={t("roomOptions")} footer={<Button variant="primary" onClick={onClose} data-testid="options-done">{t("done")}</Button>}>
      <div className="flex flex-col gap-6" data-testid="room-options">
        {!isHost && <p className="text-sm text-ink-2">Only the host can change these.</p>}
        {games.map((id) => (
          <section key={id} aria-label={gameById(id).name} className="flex flex-col gap-3">
            <h3 className="font-bold">{gameById(id).name}</h3>
            <GameSettings id={id} room={room} isHost={isHost} />
          </section>
        ))}
        <section aria-label="Computer players" className="flex flex-col gap-2">
          <h3 className="font-bold">Computer players</h3>
          <Segmented
            label="Computer difficulty"
            options={["easy", "medium", "hard"] as const}
            value={room.settings.botLevel}
            onChange={(v) => client.send("settings", { settings: { botLevel: v } })}
            format={(v) => LEVEL_LABEL[v]}
            disabled={!isHost}
          />
        </section>
        {isHost && !room.partyDraft?.queue.length && <Toggle checked={room.voteOpen} onChange={(v) => client.send("askVote", { open: v })} label="Ask friends to vote" help="Everyone picks the game they want next. You still decide." />}
        <section aria-label={t("dailyChallenge")} className="rounded-card bg-surface-2 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink-2">{t("dailyChallenge")}</h3>
            <span className="font-display tabular font-extrabold">
              {c.progress}/{c.goal}
            </span>
          </div>
          <p className="font-bold">{c.title}</p>
          <p className="text-sm text-ink-2">{c.detail}</p>
        </section>
      </div>
    </Modal>
  );
}

/** The choices one game has. Only the host can change them; everyone can see them. */
function GameSettings({ id, room, isHost }: { id: GameId; room: RoomState; isHost: boolean }) {
  const client = useRoomClient();
  const set = (settings: Record<string, unknown>) =>
    client.send("settings", { settings });
  if (id === "ludo")
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Tokens each</span>
        <Segmented
          label="Tokens each"
          options={[2, 4] as const}
          value={room.settings.ludoTokens}
          onChange={(v) => set({ ludoTokens: v })}
          format={(v) => (v === 2 ? "2 · Quick" : "4 · Classic")}
          disabled={!isHost}
        />
      </div>
    );
  if (id === "race") {
    const track = room.settings.raceTrack;
    const back = track !== "random" && Race.isReversed(track);
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Laps</span>
        <Segmented
          label="Laps"
          options={[1, 2, 3] as const}
          value={room.settings.raceLaps}
          onChange={(v) => set({ raceLaps: v })}
          format={(v) => `${v} lap${v > 1 ? "s" : ""}`}
          disabled={!isHost}
        />
        <span className="mt-2 text-sm font-semibold">Circuit</span>
        <div role="radiogroup" aria-label="Circuit" className="grid grid-cols-2 gap-2">
          {(["random", ...Race.PLACE_IDS] as const).map((id) => {
            const on = track === "random" ? id === track : Race.placeOf(track) === id;
            return (
              <button key={id} role="radio" aria-checked={on} disabled={!isHost} onClick={() => set({ raceTrack: id !== "random" && back ? `${id}-r` : id })} className={cn("flex h-14 items-center gap-2 rounded-control border-2 px-2 text-left text-sm font-semibold disabled:opacity-60", on ? "border-ink bg-surface-2" : "border-line")}>
                {id === "random" ? <Icon name="shuffle" size={22} className="mx-2.5 shrink-0" /> : <TrackShape id={back ? `${id}-r` : id} />}
                {id === "random" ? "Surprise us" : Race.TRACK_NAMES[id]}
              </button>
            );
          })}
        </div>
        {track === "random" ? (
          <p className="text-sm text-ink-3">A different circuit each race, in either direction.</p>
        ) : (
          <>
            <span className="mt-2 text-sm font-semibold">Direction</span>
            <Segmented
              label="Direction"
              options={["normal", "reversed"] as const}
              value={back ? "reversed" : "normal"}
              onChange={(v) => set({ raceTrack: v === "reversed" ? `${Race.placeOf(track)}-r` : Race.placeOf(track) })}
              format={(v) => (v === "normal" ? "Normal" : "Reversed")}
              disabled={!isHost}
            />
          </>
        )}
      </div>
    );
  }
  if (id === "quiz") {
    const cats = room.settings.quizCategories;
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Questions</span>
          <Segmented
            label="Questions"
            options={[5, 8, 10] as const}
            value={room.settings.quizRounds}
            onChange={(v) => set({ quizRounds: v })}
            disabled={!isHost}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Categories</span>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Quiz categories"
          >
            {(
              Object.entries(QUIZ_CATEGORIES) as Array<[QuizCategory, string]>
            ).map(([k, label]) => {
              const on = cats.includes(k);
              return (
                <button
                  key={k}
                  disabled={!isHost || (on && cats.length === 1)}
                  aria-pressed={on}
                  onClick={() =>
                    set({
                      quizCategories: on
                        ? cats.filter((c) => c !== k)
                        : [...cats, k],
                    })
                  }
                  className={cn(
                    "h-9 rounded-full border-2 px-3 text-sm font-semibold disabled:cursor-default",
                    on
                      ? "border-[var(--rani)] bg-rani-soft text-rani-text"
                      : "border-line text-ink-3",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }
  if (id === "imposter")
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Imposters</span>
        <Segmented
          label="Imposters"
          options={[1, 2] as const}
          value={room.settings.imposters}
          onChange={(v) => set({ imposters: v })}
          format={(v) => (v === 1 ? "1" : "2 (6+ players)")}
          disabled={!isHost}
        />
      </div>
    );
  return null;
}

export function VotePanel({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const n = room.players.length;
  const tally: Partial<Record<GameId, number>> = {};
  for (const g of Object.values(room.votes)) tally[g] = (tally[g] ?? 0) + 1;
  const top = (Object.entries(tally) as Array<[GameId, number]>).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const mine = room.votes[me.id];
  const options = LIVE_GAME_IDS.filter(
    (g) => !incompatibility(g, n) || n > gameById(g).maxPlayers,
  );
  return (
    <section
      aria-labelledby="vote-h"
      className="rounded-card border border-line bg-surface p-4"
      data-testid="vote-panel"
    >
      <h2 id="vote-h" className="mb-2 font-bold">
        {t("voteNext")}
      </h2>
      <div className="flex flex-wrap gap-1.5">
        {options.map((g) => (
          <button
            key={g}
            onClick={() => client.send("vote", { game: mine === g ? null : g })}
            aria-pressed={mine === g}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-semibold",
              mine === g
                ? "border-ink bg-surface-2"
                : "border-line text-ink-2 hover:border-line-strong",
            )}
            data-vote-game={g}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: catOf(gameById(g)).color }}
            />
            {gameById(g).name}
            {tally[g] ? (
              <span className="font-display font-extrabold text-ink">
                {tally[g]}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {top && (
        <div className="mt-3 flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-ink-2">
            Most wanted: <b className="text-ink">{gameById(top[0]).name}</b> (
            {top[1]} vote{top[1] > 1 ? "s" : ""})
          </span>
          {me.isHost && room.selectedGame !== top[0] && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => client.send("select", { game: top[0] })}
              data-testid="pick-voted"
            >
              Pick it
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
