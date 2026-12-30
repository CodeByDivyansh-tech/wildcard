import { useEffect, useRef, useState } from "react";
import {
  CHALLENGE_GOAL,
  INTEGRITY,
  INTEGRITY_TEXT,
  roundNote,
  type Submission,
} from "@toli/shared/games/challenge";
import type { ChallengeMatch } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { Modal } from "../../design/primitives";
import { gameById } from "../../data/games";
import { cn } from "../../lib/cn";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";
import { FreeCellGame } from "./FreeCellGame";
import { GolfGame } from "./GolfGame";
import { MemoryBoard } from "./MemoryGame";
import { RunnerGame } from "./RunnerGame";
import { TilesGame } from "./TilesGame";

const SEEN_KEY = "wildcard.challengeGoalSeen";
const seenGoal = (g: string) => {
  try {
    return (sessionStorage.getItem(SEEN_KEY) ?? "").split(",").includes(g);
  } catch {
    return false;
  }
};
const markGoal = (g: string) => {
  try {
    const s = new Set(
      (sessionStorage.getItem(SEEN_KEY) ?? "").split(",").filter(Boolean),
    );
    s.add(g);
    sessionStorage.setItem(SEEN_KEY, [...s].join(","));
  } catch {
    /* private mode */
  }
};

/**
 * A challenge round inside a room: everyone plays the same challenge on their
 * own screen. Your device sends what you did; the server replays it, and the
 * standings fill in as results are checked.
 */
export function ChallengeView({
  room,
  match,
}: {
  room: RoomState;
  match: ChallengeMatch;
}) {
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 500);
  const me = room.players.find((p) => p.isYou)!;
  const mine = match.players[me.id];
  const [shown, setShown] = useState<string | null>(null);
  const pending = useRef<Submission | null>(null);
  const deadlineLocal = match.deadline - room.clockOffset; // in this device's clock
  const left = Math.max(0, Math.ceil((match.deadline - now) / 1000));
  const g = gameById(match.game);
  const playing = mine?.status === "playing" && !shown;
  const [open, setOpen] = useState(() => !seenGoal(match.game));
  // The fairness note only opens when you ask for it, so the automatic first look stays short and the game doesn't jump.
  const [explain, setExplain] = useState(false);
  const [board, setBoard] = useState(false);

  // The goal shows in full the first time you play this game in a session, then tucks away.
  useEffect(() => {
    markGoal(match.game);
    if (!open) return;
    const t = setTimeout(() => setOpen(false), 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = (sub: Submission, label: string) => {
    setShown(label);
    pending.current = sub;
    client.send("challenge.submit", { sub });
  };
  // If the connection dropped as you finished, send the result again once it's back.
  useEffect(() => {
    if (
      room.connection === "online" &&
      pending.current &&
      mine?.status === "playing"
    )
      client.send("challenge.submit", { sub: pending.current });
    if (mine?.status !== "playing") pending.current = null;
  }, [room.connection, mine?.status, client]);

  const props = {
    seed: match.spec.seed,
    mode: "challenge" as const,
    spec: match.spec,
    deadline: deadlineLocal,
    onDone: done,
  };
  const sec = room.secret?.game === "memory" ? room.secret : null;
  const entries = Object.entries(match.players);
  const finished = entries.filter(([, v]) => v.status !== "playing").length;

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="challenge-view">
      {/* Goal + the one round clock */}
      <div className="shrink-0 px-2 pt-2 sm:px-4">
        <div className="mx-auto flex max-w-6xl items-center gap-1.5 rounded-[16px] bg-rani-soft py-1.5 pr-1.5 pl-2.5">
          <button
            className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
            aria-expanded={open}
            onClick={() => {
              setExplain(!open);
              setOpen((o) => !o);
            }}
            data-testid="challenge-info"
          >
            <Icon name="flag" size={18} className="shrink-0 text-rani-text" />
            <span
              className={cn(
                "min-w-0 text-[13px] leading-snug text-ink-2",
                open ? "" : "truncate",
              )}
            >
              <b className="text-ink">
                {roundNote(match.spec)
                  ? `${roundNote(match.spec)}.`
                  : INTEGRITY[match.game] === "casual"
                    ? "Casual challenge."
                    : "Challenge round."}
              </b>{" "}
              {CHALLENGE_GOAL[match.game]}
              {open && explain && (
                <span
                  className="mt-1 block text-[12px] text-ink-3"
                  data-testid="challenge-integrity"
                >
                  {INTEGRITY_TEXT[INTEGRITY[match.game]]}
                </span>
              )}
            </span>
            <Icon
              name="chevronDown"
              size={16}
              className={cn(
                "shrink-0 text-ink-3 transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
          <button
            className="grid h-11 shrink-0 place-items-center rounded-[12px] bg-surface px-2.5 text-center lg:hidden"
            onClick={() => setBoard(true)}
            aria-label={`Standings: ${finished} of ${entries.length} finished`}
            data-testid="standings-toggle"
          >
            <span className="text-[10px] leading-none font-bold tracking-wide text-ink-3 uppercase">
              Done
            </span>
            <span className="font-display tabular text-[15px] leading-tight font-extrabold">
              {finished}/{entries.length}
            </span>
          </button>
          <span
            className={cn(
              "grid h-11 min-w-[64px] shrink-0 place-items-center rounded-[12px] px-2 text-center",
              left <= 15 ? "bg-marigold text-marigold-ink" : "bg-surface",
            )}
            role="timer"
            aria-label={`Round ends in ${left} seconds`}
          >
            <span className="text-[10px] leading-none font-bold tracking-wide uppercase opacity-70">
              Time left
            </span>
            <span
              className="font-display tabular text-[17px] leading-tight font-extrabold"
              data-testid="challenge-clock"
            >
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </span>
          </span>
        </div>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 gap-4 lg:px-4 lg:pb-4">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {!mine ? (
            <p className="m-3 rounded-[16px] bg-surface-2 p-4 text-sm font-semibold text-ink-2">
              You're watching this round. You'll
              play the next one.
            </p>
          ) : !playing ? (
            <Waiting
              room={room}
              match={match}
              label={
                mine.status === "playing" ? (shown ?? "") : (mine.display ?? "")
              }
              status={mine.status}
            />
          ) : match.game === "memory" ? (
            sec ? (
              <div className="flex min-h-0 flex-1 flex-col px-3 pt-2 pb-3">
                <p
                  className="mb-2 text-center text-sm font-bold"
                  data-testid="memory-progress"
                >
                  {sec.pairs} of {sec.cards.length / 2} pairs · {sec.flips}{" "}
                  flips
                </p>
                <MemoryBoard
                  cards={sec.cards}
                  matched={sec.matched}
                  open={sec.open}
                  swap={sec.swap}
                  flips={sec.flips}
                  onFlip={(i) => client.send("challenge.flip", { i })}
                />
              </div>
            ) : null
          ) : match.game === "runner" ? (
            <RunnerGame {...props} />
          ) : match.game === "freecell" ? (
            <FreeCellGame {...props} />
          ) : match.game === "tiles" ? (
            <TilesGame {...props} />
          ) : (
            <GolfGame {...props} />
          )}
        </div>
        <aside className="hidden w-[290px] shrink-0 flex-col gap-2 pt-3 lg:flex">
          <h2 className="eyebrow">
            {g.name} · {finished} of {entries.length} finished
          </h2>
          <Standings room={room} match={match} testId="challenge-board" />
          <p className="text-xs text-ink-3">
            A result appears once the server has replayed it. Places turn into
            points when time is up or everyone's done.
          </p>
        </aside>
      </div>

      <Modal
        open={board}
        onClose={() => setBoard(false)}
        title={`Standings · ${finished} of ${entries.length} finished`}
      >
        <Standings room={room} match={match} testId="challenge-board-sheet" />
        <p className="mt-3 text-xs text-ink-3">
          Places are provisional until time is up or everyone's done.
        </p>
      </Modal>
    </div>
  );
}

/** Everyone in the round: checked results by place, then who's still playing. */
function Standings({
  room,
  match,
  testId,
}: {
  room: RoomState;
  match: ChallengeMatch;
  testId: string;
}) {
  const rows = Object.entries(match.players)
    .map(([id, v]) => ({ id, v, p: room.players.find((x) => x.id === id) }))
    .filter((r) => r.p)
    .sort((a, b) => (a.v.place ?? 99) - (b.v.place ?? 99));
  return (
    <ol className="flex flex-col gap-1.5" data-testid={testId}>
      {rows.map(({ id, v, p }) => (
        <li
          key={id}
          className={cn(
            "flex items-center gap-2.5 rounded-[14px] border-2 bg-surface px-2.5 py-2",
            p!.isYou ? "border-accent" : "border-line",
          )}
          data-challenger={p!.name}
        >
          <span
            className={cn(
              "font-display grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-extrabold",
              v.status === "playing"
                ? "bg-surface-2 text-ink-3"
                : v.status === "out"
                  ? "bg-danger-soft text-danger"
                  : v.place === 1
                    ? "bg-marigold text-[#242824]"
                    : "bg-surface-2 text-ink",
            )}
            aria-label={v.place ? `Place ${v.place}` : "Still playing"}
          >
            {v.status === "playing" ? (
              <Icon name="refresh" size={14} className="anim-spin" />
            ) : v.status === "out" ? (
              "–"
            ) : (
              v.place
            )}
          </span>
          <Avatar face={p!.face} color={p!.color} size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold">
              {p!.isYou ? "You" : p!.name}
            </div>
            <div
              className={cn(
                "truncate text-xs font-semibold",
                v.status === "done"
                  ? "text-success"
                  : v.status === "out"
                    ? "text-danger"
                    : "text-ink-3",
              )}
            >
              {v.status === "playing"
                ? p!.isBot
                  ? "Computer · playing"
                  : "Still playing"
                : v.display}
            </div>
          </div>
          {v.status === "done" && (
            <Icon
              name="check"
              size={16}
              className="text-success"
              aria-label="verified"
            />
          )}
        </li>
      ))}
    </ol>
  );
}

/** You've finished: your result, whether it checked out, and the standings so far. */
function Waiting({
  room,
  match,
  label,
  status,
}: {
  room: RoomState;
  match: ChallengeMatch;
  label: string;
  status: "playing" | "done" | "out";
}) {
  const checking = status === "playing";
  const left = Object.values(match.players).filter(
    (v) => v.status === "playing",
  ).length;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pt-3 pb-4"
      data-testid="challenge-waiting"
    >
      <div className="flex flex-col items-center gap-1.5 rounded-[22px] bg-[#272b27] px-5 py-5 text-center text-[#f5f3ed]">
        <span
          className={cn(
            "grid h-12 w-12 place-items-center rounded-full",
            checking
              ? "bg-white/10"
              : status === "out"
                ? "bg-marigold text-marigold-ink"
                : "bg-accent text-accent-ink",
          )}
        >
          <Icon
            name={checking ? "refresh" : status === "out" ? "alert" : "check"}
            size={26}
            className={checking ? "anim-spin" : ""}
          />
        </span>
        <p className="font-display text-xl font-extrabold">
          {checking
            ? "Checking your result…"
            : status === "out"
              ? "Not counted"
              : "Result checked"}
        </p>
        <p className="font-display tabular text-lg">{label}</p>
        <p className="text-sm opacity-75">
          {left
            ? `Waiting for ${left} more ${left === 1 ? "player" : "players"}.`
            : "Everyone's in. Final places coming up."}
        </p>
      </div>
      <h2 className="eyebrow px-1 lg:hidden">Standings so far</h2>
      <div className="lg:hidden">
        <Standings room={room} match={match} testId="challenge-board-live" />
      </div>
    </div>
  );
}
