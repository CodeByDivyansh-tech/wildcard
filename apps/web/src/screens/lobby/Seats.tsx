import { useState, type ReactNode } from "react";
import { Avatar } from "../../design/Avatar";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { Modal } from "../../design/primitives";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { useRoomClient } from "../../room/RoomProvider";
import type { Player, RoomState } from "../../room/types";
import { LEVEL_LABEL } from "./Options";

/**
 * The table: everyone sits around the game you're about to play. Half the
 * seats are above it and half below, with you in the middle of the near side.
 */
export function Seats({ room, isHost, color, children }: { room: RoomState; isHost: boolean; /** The colour that glows on the table: the chosen game's family. */ color: string; children: ReactNode }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const [menu, setMenu] = useState<Player | null>(null);
  const [confirmKick, setConfirmKick] = useState(false);
  const close = () => {
    setMenu(null);
    setConfirmKick(false);
  };

  const total = room.players.length;
  const free = room.maxPlayers - total;
  const seat = (p: Player) => <Seat key={p.id} p={p} canManage={isHost && !p.isYou} onManage={() => (p.isBot ? client.send("removeBot", { id: p.id }) : setMenu(p))} />;
  const open: ReactNode[] = [];
  if (free > 0 && isHost)
    open.push(
      <li key="add" className={SEAT}>
        <button onClick={() => client.send("addBot")} className="press group flex w-full flex-col items-center gap-1.5 rounded-control py-1 text-ink-2 hover:text-ink" data-testid="add-bot">
          <span className="grid h-[52px] w-[52px] place-items-center rounded-full border-2 border-dashed border-line-strong bg-surface/60 group-hover:border-ink">
            <Icon name="plus" size={20} />
          </span>
          <span className="text-xs leading-tight font-semibold">{t("addComputer")}</span>
        </button>
      </li>,
    );
  // Empty chairs until four people are here, so a new room still looks like a table.
  const chairs = Math.max(free && !open.length ? 1 : 0, Math.min(free, 4 - total) - open.length);
  for (let i = 0; i < chairs; i++)
    open.push(
      <li key={`open-${i}`} className={cn(SEAT, "flex flex-col items-center gap-1.5 py-1 text-ink-3")}>
        <span className="h-[52px] w-[52px] rounded-full border-2 border-dashed border-line-strong" />
        <span className="text-xs leading-tight font-semibold">{t("emptySeat")}</span>
      </li>,
    );

  const you = room.players.find((p) => p.isYou)!;
  const others = [...room.players.filter((p) => !p.isYou).map(seat), ...open];
  const far = others.slice(0, Math.ceil(others.length / 2));
  const near = others.slice(far.length);
  near.splice(Math.floor(near.length / 2), 0, seat(you));

  return (
    <section aria-labelledby="players-h" data-theme="dark" className="table-felt relative overflow-hidden rounded-sheet border border-line px-2.5 py-4 text-ink sm:px-6 sm:py-6" style={{ ["--cat" as string]: color }}>
      <h2 id="players-h" className="mb-3 text-center text-sm font-semibold text-ink-2">
        {t("players")} <span className="tabular">{total}/{room.maxPlayers}</span>
      </h2>
      <div className="flex flex-col gap-4 sm:gap-6" aria-live="polite" data-testid="player-list">
        <ul className={ROW}>{far}</ul>
        {children}
        <ul className={ROW}>{near}</ul>
      </div>

      <Modal
        open={!!menu}
        onClose={close}
        title={menu ? (confirmKick ? `Remove ${menu.name}?` : menu.name) : ""}
        footer={
          menu &&
          (confirmKick ? (
            <>
              <Button variant="outline" onClick={() => setConfirmKick(false)}>
                Keep them
              </Button>
              <Button
                variant="danger"
                icon="logout"
                onClick={() => {
                  client.send("kick", { id: menu.id });
                  close();
                }}
                data-testid="kick-confirm"
              >
                Remove
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
          ))
        }
      >
        {menu && !confirmKick && (
          <div className="flex flex-col gap-2" data-testid="player-actions">
            <Button
              variant="outline"
              icon="crown"
              disabled={menu.connection !== "online"}
              onClick={() => {
                client.send("transferHost", { id: menu.id });
                close();
              }}
              data-testid="make-host"
            >
              Make {menu.name} the host
            </Button>
            <Button variant="outline" icon="logout" onClick={() => setConfirmKick(true)} data-testid="kick">
              Remove from the room
            </Button>
          </div>
        )}
        {menu && confirmKick && <p className="text-ink-2">They'll leave the room and can't rejoin it with this code.</p>}
      </Modal>
    </section>
  );
}

const ROW = "flex flex-wrap items-start justify-center gap-x-1.5 gap-y-3 sm:gap-x-3";
const SEAT = "w-[84px] text-center min-[380px]:w-[98px] sm:w-[124px]";

function Seat({ p, canManage, onManage }: { p: Player; canManage: boolean; onManage: () => void }) {
  const { t } = useSettings();
  const offline = !p.isBot && p.connection !== "online";
  const status = offline
    ? { text: t("reconnecting"), icon: "wifiOff" as const, cls: "text-warning" }
    : p.isBot
      ? { text: LEVEL_LABEL[p.botLevel ?? "medium"], icon: "bot" as const, cls: "text-ink-3" }
      : p.isHost
        ? { text: t("host"), icon: "crown" as const, cls: "text-warning" }
        : p.ready
          ? { text: t("ready"), icon: "check" as const, cls: "text-success" }
          : { text: t("notReady"), icon: null, cls: "text-ink-3" };
  const label = p.isBot ? `Remove ${p.name}` : `Options for ${p.name}`;
  return (
    <li className={cn(SEAT, "anim-pop relative flex flex-col items-center gap-1 py-1")} data-player={p.name} data-bot={p.isBot ? "1" : undefined}>
      <span className={cn("grid place-items-center rounded-full p-[3px]", p.isYou ? "bg-ink" : p.ready || p.isHost || p.isBot ? "bg-surface-3" : "bg-transparent")}>
        <Avatar face={p.face} color={p.color} size={46} dimmed={offline} />
      </span>
      {/* Names wrap to a second line and are never cut off (guest names are at most 16 characters). */}
      <span className="line-clamp-2 w-full text-sm leading-tight font-bold break-words" title={p.name}>
        {p.name}
        {p.isYou && <span className="font-semibold text-ink-2"> ({t("you")})</span>}
      </span>
      <span className={cn("inline-flex items-center gap-1 text-xs leading-tight font-semibold", status.cls)}>
        {status.icon && <Icon name={status.icon} size={13} className="shrink-0" />}
        {status.text}
      </span>
      {canManage && (
        <button onClick={onManage} aria-label={label} title={label} className="group absolute -top-1.5 right-0 grid h-11 w-11 place-items-center sm:right-3" data-testid={p.isBot ? "remove-bot" : "player-menu"}>
          <span className="grid h-7 w-7 place-items-center rounded-full border border-line-strong bg-surface text-ink-2 group-hover:bg-surface-3 group-hover:text-ink">
            <Icon name={p.isBot ? "x" : "more"} size={15} />
          </span>
        </button>
      )}
    </li>
  );
}
