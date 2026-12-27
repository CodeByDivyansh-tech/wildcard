import { useEffect, useRef, useState } from "react";
import { Ludo, type LudoMatch } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import { Badge, Modal } from "../../design/primitives";
import { FitBox } from "../../design/GameShell";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";
import { Dice3D } from "./Dice3D";
import { LudoBoard } from "./LudoBoard";

const SEAT_NAME = ["Red", "Green", "Yellow", "Blue"];
const SEAT_VAR = [
  "var(--seat0)",
  "var(--seat1)",
  "var(--seat2)",
  "var(--seat3)",
];

export function LudoView({
  room,
  match,
}: {
  room: RoomState;
  match: LudoMatch;
}) {
  const client = useRoomClient();
  const s = match.state;
  const me = room.players.find((p) => p.isYou)!;
  const mySeat = match.seatPlayers.indexOf(me.id);
  const turnPlayer = room.players.find(
    (p) => p.id === match.seatPlayers[s.turn],
  );
  const myTurn = mySeat >= 0 && s.turn === mySeat && s.winner === null;
  const canRoll = myTurn && !s.awaitingMove;
  const movable = myTurn && s.awaitingMove ? Ludo.legalTokens(s) : [];
  const now = useServerNow(room.clockOffset, 200);
  const [wide, setWide] = useState(
    () => matchMedia("(min-width: 1024px)").matches,
  );
  const [info, setInfo] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const roll = () => {
    if (!canRoll) return;
    sfx.tap();
    client.send("ludo.roll", { turnNo: s.turnNo });
  };
  const move = (token: number) => {
    if (!movable.includes(token)) return sfx.bad();
    client.send("ludo.move", { token, turnNo: s.turnNo });
  };

  // Keyboard: Space rolls, 1-4 move.
  const keyRef = useRef({ roll, move });
  keyRef.current = { roll, move };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        keyRef.current.roll();
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 4) keyRef.current.move(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Sounds: every roll, and a ping when it becomes your turn.
  const lastRoll = useRef(s.rollNo);
  useEffect(() => {
    if (s.rollNo > lastRoll.current) sfx.dice();
    lastRoll.current = s.rollNo;
  }, [s.rollNo]);
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    if (myTurn && !wasMyTurn.current) {
      sfx.turn();
      if ("vibrate" in navigator) navigator.vibrate?.(30);
    }
    wasMyTurn.current = myTurn;
  }, [myTurn]);

  const left = Math.max(0, match.turnDeadline - now);
  const total = s.tokensPerPlayer === 2 ? 12_000 : 20_000;
  const thinking = turnPlayer?.isBot;

  let status: string;
  if (s.winner !== null)
    status = `${room.players.find((p) => p.id === match.seatPlayers[s.winner!])?.name ?? "Someone"} wins!`;
  else if (s.lastEvent === "forfeit" && !s.awaitingMove)
    status = "Three 6s in a row: turn over.";
  else if (myTurn && !s.awaitingMove) status = "Your turn: roll!";
  else if (myTurn)
    status =
      movable.length === 1
        ? `Rolled ${s.dice}. Tap the glowing token`
        : `Rolled ${s.dice}. Pick a token to move`;
  else if (thinking) status = `${turnPlayer?.name} is thinking…`;
  else status = `${turnPlayer?.name ?? "—"}'s turn`;

  const players = (
    <ol className="grid grid-cols-1 gap-2">
      {s.seats.map((seat) => {
        const p = room.players.find((x) => x.id === match.seatPlayers[seat]);
        if (!p) return null;
        const home = s.tokens[seat].filter((x) => x === Ludo.HOME).length;
        const out = s.tokens[seat].filter(
          (x) => x !== Ludo.YARD && x !== Ludo.HOME,
        ).length;
        return (
          <li
            key={seat}
            className={cn(
              "flex items-center gap-2 rounded-[16px] border-2 bg-surface p-2",
              s.turn === seat && s.winner === null
                ? "border-accent"
                : "border-line",
            )}
          >
            <span
              className="h-9 w-1.5 shrink-0 rounded-full"
              style={{ background: SEAT_VAR[seat] }}
            />
            <Avatar
              face={p.face}
              color={p.color}
              size={30}
              dimmed={p.connection !== "online" && !p.isBot}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">
                {p.isYou ? "You" : p.name}
              </div>
              <div className="text-xs text-ink-3">
                {home}/{s.tokensPerPlayer} home · {out} out
              </div>
            </div>
            {p.isBot && <Badge icon="bot">CPU</Badge>}
            {!p.isBot && p.connection !== "online" && (
              <Badge tone="warning">
                {p.connection === "reconnecting" ? "Reconnecting" : "Away"}
              </Badge>
            )}
          </li>
        );
      })}
    </ol>
  );
  const fair = (
    <>
      Fair dice: the server published a fingerprint of its dice seed before the
      first roll (
      <span className="font-mono">{match.diceCommit.slice(0, 10)}…</span>). The
      seed is revealed on the results screen so anyone can check every roll.
    </>
  );
  const diceText = (
    <div className="min-w-0 flex-1 lg:text-center">
      <div className="font-display text-base leading-tight font-bold lg:text-lg">
        {canRoll
          ? "Tap to roll"
          : myTurn
            ? "Move a token"
            : "Wait for your turn"}
      </div>
      <p className="text-[13px] leading-snug text-ink-3">
        {canRoll
          ? "Or press Space."
          : myTurn
            ? "Tap a glowing token, or press 1–4."
            : mySeat < 0
              ? "You're watching this match."
              : "Dice are rolled by the server."}
      </p>
    </div>
  );

  return (
    <div
      className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 gap-6 px-3 pt-2 sm:px-4 lg:pb-4"
      data-testid="ludo-view"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {/* Turn banner with the turn timer inside it */}
        <div
          className={cn(
            "relative shrink-0 overflow-hidden rounded-[16px] border-2 px-3 py-2",
            myTurn ? "border-accent bg-accent-soft" : "border-line bg-surface",
          )}
          aria-live="polite"
          data-testid="ludo-status"
        >
          <div className="flex items-center gap-2.5">
            {turnPlayer && (
              <Avatar
                face={turnPlayer.face}
                color={turnPlayer.color}
                size={32}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="font-display truncate text-[16px] leading-tight font-bold">
                {status}
                {thinking && s.winner === null && (
                  <span className="anim-pulse"> ●</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-3">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: SEAT_VAR[s.turn] }}
                />
                {SEAT_NAME[s.turn]}
                {s.dice && <span>· last roll {s.dice}</span>}
              </div>
            </div>
            {s.winner === null && !thinking && (
              <span
                className={cn(
                  "font-display tabular text-lg font-bold",
                  left < 8000 ? "text-marigold-text" : "text-ink-2",
                )}
                aria-label={`${Math.ceil(left / 1000)} seconds left in this turn`}
              >
                {Math.ceil(left / 1000)}s
              </span>
            )}
          </div>
          {s.winner === null && !thinking && (
            <div
              className="absolute inset-x-0 bottom-0 h-1 bg-black/5"
              aria-hidden
            >
              <div
                className={cn(
                  "h-full transition-[width] duration-200",
                  left < 8000 ? "bg-marigold" : "bg-accent",
                )}
                style={{ width: `${Math.min(100, (left / total) * 100)}%` }}
              />
            </div>
          )}
        </div>

        <FitBox ratio={1} max={720} testId="ludo-board-fit">
          <LudoBoard
            match={match}
            players={room.players}
            mySeat={mySeat}
            onMove={move}
            movable={movable}
          />
        </FitBox>

        {/* Phone: dice in the thumb zone */}
        {!wide && (
          <div
            className={cn(
              "safe-bottom-tight flex shrink-0 items-center gap-3 rounded-t-[20px] border-2 border-b-0 bg-surface px-3 pt-2 lg:hidden",
              canRoll ? "border-accent" : "border-line",
            )}
            data-testid="ludo-dock"
          >
            <Dice3D
              size={56}
              value={s.dice}
              rollKey={s.rollNo}
              enabled={canRoll}
              onRoll={roll}
              label={
                canRoll
                  ? "Roll the dice"
                  : s.dice
                    ? `Dice shows ${s.dice}`
                    : "Dice"
              }
            />
            {diceText}
            <button
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2"
              onClick={() => setInfo(true)}
              aria-label="Players and fair dice"
            >
              <Icon name="users" size={20} />
            </button>
          </div>
        )}
      </div>

      {/* Desktop side panel: dice, players, fairness */}
      <aside className="hidden w-[300px] shrink-0 flex-col gap-3 overflow-y-auto pt-0 lg:flex">
        <div
          className={cn(
            "flex flex-col items-center gap-3 rounded-[22px] border-2 bg-surface p-5",
            canRoll ? "border-accent" : "border-line",
          )}
        >
          {wide && (
            <Dice3D
              size={76}
              value={s.dice}
              rollKey={s.rollNo}
              enabled={canRoll}
              onRoll={roll}
              label={
                canRoll
                  ? "Roll the dice"
                  : s.dice
                    ? `Dice shows ${s.dice}`
                    : "Dice"
              }
            />
          )}
          {diceText}
        </div>
        {players}
        <p
          className="rounded-[14px] bg-surface-2 px-3 py-2 text-xs text-ink-3"
          data-testid="dice-commit"
        >
          {fair}
        </p>
      </aside>

      <Modal open={info} onClose={() => setInfo(false)} title="Players">
        {players}
        <p className="mt-3 rounded-[14px] bg-surface-2 px-3 py-2 text-xs text-ink-3">
          {fair}
        </p>
      </Modal>
    </div>
  );
}
