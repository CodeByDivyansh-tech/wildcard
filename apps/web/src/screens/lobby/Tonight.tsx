import { ACHIEVEMENTS } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { gameById } from "../../data/games";
import { useSettings } from "../../lib/settings";
import type { RoomState } from "../../room/types";

/**
 * What has happened in this room so far. Nothing is shown until something has
 * been played, and it lasts only as long as the room.
 */
export function Tonight({ room }: { room: RoomState }) {
  const { t } = useSettings();
  if (!room.history?.length) return null;
  const rows = room.players
    .filter((p) => room.stats[p.id]?.played)
    .sort((a, b) => (room.partyWins[b.id] ?? 0) - (room.partyWins[a.id] ?? 0) || room.stats[b.id].wins - room.stats[a.id].wins);
  return (
    <section aria-labelledby="tonight-h" className="rounded-card border border-line bg-surface p-4" data-testid="room-history">
      <h2 id="tonight-h" className="mb-3 text-lg font-bold">
        {t("sessionStats")}
      </h2>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <ul className="flex flex-col gap-2.5" data-testid="session-panel">
          {rows.map((p) => {
            const st = room.stats[p.id];
            const parties = room.partyWins[p.id] ?? 0;
            return (
              <li key={p.id} className="flex items-start gap-2.5">
                <Avatar face={p.face} color={p.color} size={30} />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-bold">{p.isYou ? "You" : p.name}</span>
                    <span className="shrink-0 text-ink-2">
                      {st.wins} of {st.played} won
                    </span>
                  </div>
                  {parties > 0 && (
                    <p className="flex items-center gap-1 font-semibold text-marigold-text">
                      <Icon name="crown" size={14} /> {parties === 1 ? "Party champion" : `Party champion ${parties} times`}
                    </p>
                  )}
                  {(room.achievements[p.id] ?? []).length > 0 && (
                    <p className="text-ink-3" title={room.achievements[p.id].map((a) => ACHIEVEMENTS[a]?.detail).join(". ")}>
                      {room.achievements[p.id].map((a) => ACHIEVEMENTS[a]?.title ?? a).join(", ")}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <ol className="flex flex-col divide-y divide-line" aria-label="Games played">
          {room.history.slice(0, 8).map((h) => (
            <li key={h.matchNo} className="flex items-baseline justify-between gap-3 py-1.5 text-sm first:pt-0">
              <span className="shrink-0 font-semibold">{gameById(h.game)?.name ?? h.game}</span>
              <span className="min-w-0 truncate text-ink-2">{h.draw ? "Draw" : h.winners.length ? `${h.winners.join(" & ")} won` : "No winner"}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
