import { partyFit, planBench, playlistMinutes, type GameId } from "@toli/shared";
import { useState } from "react";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { Poster } from "../../design/Posters";
import { Modal } from "../../design/primitives";
import { gameById, minutesLabel, playersLabel } from "../../data/games";
import { cn } from "../../lib/cn";
import { navigate } from "../../lib/router";
import { useSettings } from "../../lib/settings";
import type { RoomState } from "../../room/types";
import { HowToPlay } from "../GameLibrary";

/** One card, or a fan of up to three, lying on the table. */
function Cards({ games }: { games: GameId[] }) {
  const shown = games.slice(0, 3);
  const mid = (shown.length - 1) / 2;
  return (
    <div className={cn("relative shrink-0 sm:h-[164px]", shown.length > 1 ? "h-[92px] w-[136px] sm:w-[230px]" : "h-[124px] w-[93px] sm:w-[123px]")} aria-hidden>
      {shown.map((id, i) => (
        <span
          key={id}
          className="anim-pop absolute inset-y-0 left-1/2 block aspect-[3/4] rounded-control border border-line-strong bg-white p-1 shadow-2 transition-transform"
          style={{ translate: `calc(-50% + ${(i - mid) * 38}%) ${Math.abs(i - mid) * 5}%`, rotate: `${(i - mid) * 9}deg`, zIndex: i }}
        >
          <Poster id={id} className="h-full w-full rounded-[8px]" />
        </span>
      ))}
    </div>
  );
}

/** The middle of the table: the chosen game, or tonight's Game Party. */
export function TableCentre({ room, isHost, onChange }: { room: RoomState; isHost: boolean; onChange: () => void }) {
  const { t } = useSettings();
  const [help, setHelp] = useState(false);
  const queue = room.partyDraft?.queue ?? [];
  const party = queue.length > 0;
  const game = gameById(room.selectedGame);
  return (
    <div className="flex items-center justify-center gap-4 sm:gap-7" data-testid="lobby-game">
      <Cards games={party ? queue : [game.id]} />
      <div className="flex min-w-0 max-w-[260px] flex-col items-start gap-1">
        <h1 className="text-xl leading-tight font-extrabold break-words sm:text-2xl" data-testid={party ? "party-name" : "selected-game"}>
          {party ? room.partyDraft!.title || t("partyShort") : game.name}
        </h1>
        <p className="text-sm text-ink-2">{party ? `${queue.length} games, about ${playlistMinutes(queue)} min` : `${playersLabel(game)}, ${minutesLabel(game)}`}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {party
            ? isHost && (
                <Button variant="outline" size="sm" icon="cards" onClick={() => navigate(`/room/${room.code}/party`)} data-testid="lobby-party">
                  {t("editGames")}
                </Button>
              )
            : isHost && (
                <Button variant="outline" size="sm" onClick={onChange} data-testid="change-game">
                  {t("changeGame")}
                </Button>
              )}
          {!party && (
            <Button variant="ghost" size="sm" onClick={() => setHelp(true)}>
              How to play
            </Button>
          )}
        </div>
      </div>
      <Modal open={help} onClose={() => setHelp(false)} title={game.name}>
        <HowToPlay game={game} />
      </Modal>
    </div>
  );
}

/** Who sits out each game, as the server will plan it for the people here now. */
export const benchFor = (room: RoomState, queue: GameId[]) => planBench(queue, room.players);

/** Tonight's games in order: who rests, and which one counts double. */
export function Playlist({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const queue = room.partyDraft?.queue ?? [];
  const n = room.players.length;
  const bench = benchFor(room, queue);
  // Your own name comes first, as "You": it's the one you're looking for.
  const names = (ids: string[]) => room.players.filter((p) => ids.includes(p.id)).sort((a, b) => Number(b.isYou) - Number(a.isYou)).map((p) => (p.isYou ? t("you") : p.name)).join(", ");
  return (
    <section aria-labelledby="pl-h" className="rounded-card border border-line bg-surface p-4" data-testid="playlist">
      <h2 id="pl-h" className="mb-3 text-lg font-bold">
        {t("tonightsGames")}
      </h2>
      <ol className="flex flex-col gap-3">
        {queue.map((id, i) => {
          const g = gameById(id);
          const why = n >= 2 ? partyFit(id, n) : null;
          return (
            <li key={id} className="flex items-center gap-3" data-item={id}>
              <Poster id={id} className="h-14 w-[42px] shrink-0 rounded-[8px]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-bold">{g.name}</span>
                  {i === queue.length - 1 && <span className="shrink-0 text-sm font-semibold text-marigold-text">{t("countsDouble")}</span>}
                </div>
                <p className={cn("text-sm", why ? "font-semibold text-warning" : "text-ink-2")} data-rest={bench[i].length}>
                  {why ?? (n < 2 ? minutesLabel(g) : bench[i].length ? t("restsNow", { names: names(bench[i]) }) : t("everyonePlays"))}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {bench.some((b) => b.length > 0) && (
        <p className="mt-3 flex gap-2 text-sm text-ink-3">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" /> {t("restRule")}
        </p>
      )}
    </section>
  );
}
