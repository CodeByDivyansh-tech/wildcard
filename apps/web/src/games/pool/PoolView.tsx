import { useEffect, useRef, useState } from "react";
import * as Pool from "@toli/shared/games/pool";
import { Avatar } from "../../design/Avatar";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { PoolMatch, RoomState } from "../../room/types";
import { BALL_COLORS } from "./render";
import { PoolTable, type Replay } from "./PoolTable";

/**
 * 8 Ball Pool in a room (online, against the computer, or in a Game Party).
 * The phone sends a shot intention; the server decides everything else.
 */
export function PoolView({ room, match }: { room: RoomState; match: PoolMatch }) {
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 250);
  const s = match.state;
  const meSeat = s.seats.findIndex((id) => room.players.find((p) => p.id === id)?.isYou);
  const players = s.seats.map((id) => room.players.find((p) => p.id === id));
  const [replaying, setReplaying] = useState(false);
  const myTurn = meSeat >= 0 && s.turn === meSeat && s.winner === null && !replaying;
  const turnP = players[s.turn];

  const replay: Replay | null = s.last ? { key: s.turnNo, start: s.last.start, shot: s.last.shot } : null;
  const seen = useRef(s.turnNo);
  useEffect(() => {
    if (s.turnNo !== seen.current && s.last) {
      seen.current = s.turnNo;
      setReplaying(true);
    }
  }, [s.turnNo, s.last]);
  const prevTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !prevTurn.current) sfx.turn();
    prevTurn.current = myTurn;
  }, [myTurn]);

  const teamGroup = (t: number) => s.groups[t];
  const left = Math.max(0, Math.ceil((match.turnDeadline - now) / 1000));
  const last = s.last;
  const lastWho = last ? (players[last.seat]?.isYou ? "You" : players[last.seat]?.name) : "";
  let status: string;
  if (s.winner !== null) status = s.winner === "draw" ? "It's a draw" : `${s.ending ?? "Game over"}`;
  else if (replaying) status = "Shot in play…";
  else if (myTurn) {
    const g = s.groups[s.teams[meSeat]];
    status = s.breakShot ? "Your break: aim at the rack and hit it hard" : g ? (Pool.groupCleared(s, s.teams[meSeat]) ? "Your shot: pocket the 8" : `Your shot: ${g}`) : "Your shot: the table is open";
    if (last?.foul && last.seat !== meSeat) status = `${lastWho} fouled (${last.foul.toLowerCase()}). ${status}`;
  } else if (meSeat < 0) status = `${turnP?.name}'s shot · you're watching`;
  else status = turnP?.isBot ? `${turnP.name} is lining up…` : `${turnP?.name}'s shot`;
  if (!replaying && last && !myTurn && s.winner === null && last.events.length) status = `${lastWho}: ${last.events.join(" · ")}`;

  const top = (
    <div className="flex shrink-0 items-stretch gap-2 px-2 pt-2" data-testid="pool-players">
      {[0, 1].map((team) => {
        const seats = s.seats.map((_, i) => i).filter((i) => s.teams[i] === team);
        const active = s.winner === null && s.teams[s.turn] === team;
        const g = teamGroup(team);
        const ids = g === "solids" ? [1, 2, 3, 4, 5, 6, 7] : g === "stripes" ? [9, 10, 11, 12, 13, 14, 15] : [];
        return (
          <div key={team} className={cn("flex min-w-0 flex-1 flex-col gap-1 rounded-[14px] border px-2 py-1.5", active ? "border-[#8cc3a1] bg-[#2a332c]" : "border-white/10 bg-[#202521]", team === 1 && "items-end")}>
            <div className={cn("flex min-w-0 items-center gap-1.5", team === 1 && "flex-row-reverse")}>
              {seats.map((i) =>
                players[i] ? <Avatar key={i} face={players[i]!.face} color={players[i]!.color} size={26} ring={s.turn === i && s.winner === null} label={players[i]!.name} /> : null,
              )}
              <span className="min-w-0 truncate text-sm font-bold">{seats.map((i) => (players[i]?.isYou ? "You" : players[i]?.name ?? "—")).join(" & ")}</span>
              {active && <span className="tabular ml-auto shrink-0 text-xs font-bold text-[#cfcbc0]" aria-label="Seconds left for this shot">{left}s</span>}
            </div>
            <div className={cn("flex h-4 items-center gap-0.5", team === 1 && "flex-row-reverse")} aria-label={g ? `${g}: ${Pool.ballsLeft(s, g)} left` : "Open table"}>
              {g ? (
                ids.map((id) => {
                  const on = s.balls.find((b) => b.id === id)?.on;
                  const c = BALL_COLORS[id > 8 ? id - 8 : id];
                  return <span key={id} className={cn("h-3.5 w-3.5 rounded-full border", on ? "border-black/30" : "border-white/10 opacity-20")} style={{ background: id > 8 ? `linear-gradient(#f6f3ea 28%, rgb(${c}) 28% 72%, #f6f3ea 72%)` : `rgb(${c})` }} />;
                })
              ) : (
                <span className="text-xs font-semibold text-[#a19d92]">{s.breakShot ? "Break" : "Open table"}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col" data-state={JSON.stringify({ ...s, last: null })} data-me-seat={meSeat} data-turn-no={s.turnNo}>
    <PoolTable
      balls={s.balls}
      replay={replay}
      onReplayDone={() => setReplaying(false)}
      canShoot={myTurn}
      ballInHand={s.ballInHand}
      kitchen={s.kitchen}
      legal={meSeat >= 0 ? Pool.legalTargets(s, meSeat) : []}
      onShoot={(shot) => client.send("pool.shot", { shot, turnNo: s.turnNo })}
      status={status}
      top={top}
    />
    </div>
  );
}
