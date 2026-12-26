import { useEffect, useRef, useState } from "react";
import * as Imposter from "@toli/shared/games/imposter";
import { Avatar } from "../../design/Avatar";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { MaskArt } from "../../design/MaskArt";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { ImposterMatch, RoomState } from "../../room/types";
import { StatusPill, TimeBar, secondsLeft } from "../common";

const PHASE_TOTAL: Record<string, number> = {
  reveal: 7000,
  clues: Imposter.CLUE_MS,
  discuss: Imposter.DISCUSS_MS,
  vote: Imposter.VOTE_MS,
  result: 6000,
};

/**
 * Imposter. Your role comes only in your own `secret` (the server never puts
 * roles or the word in the shared match). The card is hidden until you tap
 * it, so a friend glancing at your phone doesn't see it.
 */
export function ImposterView({
  room,
  match,
}: {
  room: RoomState;
  match: ImposterMatch;
}) {
  const { t } = useSettings();
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 250);
  const me = room.players.find((p) => p.isYou)!;
  const secret = room.secret?.game === "imposter" ? room.secret : null;
  const alive = match.alive.includes(me.id);
  const playing = match.players.includes(me.id);
  const byId = (id: string) => room.players.find((p) => p.id === id);
  const [clue, setClue] = useState("");
  const [peek, setPeek] = useState(false);
  const [vote, setVote] = useState<string | null>(null);
  const done = match.done.includes(me.id);
  const left = secondsLeft(match.deadline, now);

  const phaseRef = useRef(match.phase);
  useEffect(() => {
    if (phaseRef.current !== match.phase) {
      phaseRef.current = match.phase;
      if (match.phase === "vote") setVote(null);
      if (match.phase === "clues") setClue("");
      if (match.phase === "result" || match.phase === "over") sfx.beep();
      else sfx.turn();
    }
  }, [match.phase]);

  const heading: Record<ImposterMatch["phase"], string> = {
    reveal: "Check your role",
    clues: `Round ${match.round}: clues`,
    discuss: `Round ${match.round}: talk it over`,
    vote: `Round ${match.round}: vote`,
    result: `Round ${match.round}: result`,
    over:
      match.winner === "civilians"
        ? "Civilians win!"
        : match.imposterCount > 1
          ? "The imposters win!"
          : "The imposter wins!",
  };

  return (
    <div
      className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:py-2 [@media(orientation:landscape)_and_(max-height:520px)]:grid [@media(orientation:landscape)_and_(max-height:520px)]:max-w-none [@media(orientation:landscape)_and_(max-height:520px)]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [@media(orientation:landscape)_and_(max-height:520px)]:items-stretch"
      data-testid="imposter-view"
    >
      <div className="flex shrink-0 flex-col gap-4 [@media(max-height:700px)]:gap-2 [@media(orientation:landscape)_and_(max-height:520px)]:min-h-0 [@media(orientation:landscape)_and_(max-height:520px)]:overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 [@media(max-height:700px)]:gap-1">
          <h2
            className="font-display text-2xl font-extrabold [@media(max-height:700px)]:text-lg"
            data-testid="imposter-phase"
          >
            {heading[match.phase]}
          </h2>
          <span className="rounded-full bg-rani-soft px-3 py-1 text-sm font-bold text-rani-text [@media(max-height:700px)]:py-0.5 [@media(max-height:700px)]:text-xs">
            {t("categoryIs", { c: match.category })} · {match.imposterCount}{" "}
            imposter{match.imposterCount > 1 ? "s" : ""}
          </span>
        </div>
        {match.phase !== "over" && (
          <div className="flex items-center gap-3">
            <TimeBar
              deadline={match.deadline}
              now={now}
              total={PHASE_TOTAL[match.phase] ?? 10000}
              tone="rani"
            />
            <span className="font-display tabular w-10 text-right font-extrabold">
              {left}s
            </span>
          </div>
        )}

        {/* Secret card */}
        {playing && secret && match.phase !== "over" && (
          <button
            onClick={() => setPeek((v) => !v)}
            className={cn(
              "press relative overflow-hidden rounded-[24px] border-2 p-5 text-left [@media(max-height:700px)]:rounded-[18px] [@media(max-height:700px)]:p-3",
              peek || match.phase === "reveal"
                ? secret.role === "imposter"
                  ? "border-marigold bg-marigold-soft"
                  : "border-accent bg-accent-soft"
                : "border-line bg-surface",
            )}
            aria-expanded={peek}
            data-testid="secret-card"
          >
            {peek || match.phase === "reveal" ? (
              <div className="flex items-center gap-4">
                <span className="h-16 w-20 shrink-0 [@media(max-height:700px)]:h-10 [@media(max-height:700px)]:w-12">
                  {secret.role === "imposter" ? (
                    <MaskArt />
                  ) : (
                    <Icon name="eye" size={56} className="text-accent-text" />
                  )}
                </span>
                <div>
                  <div className="font-display text-xl font-extrabold [@media(max-height:700px)]:text-base">
                    {secret.role === "imposter"
                      ? t("youAreImposter")
                      : t("youAreCivilian")}
                  </div>
                  {secret.role === "imposter" ? (
                    <p className="text-ink-2 [@media(max-height:700px)]:text-sm">
                      You don't know the word. The category is {secret.category}
                      . Blend in.
                    </p>
                  ) : (
                    <p className="text-ink-2 [@media(max-height:700px)]:text-sm">
                      {t("secretWord")}:{" "}
                      <span
                        className="font-display text-2xl [@media(max-height:700px)]:text-xl font-extrabold text-ink"
                        data-testid="secret-word"
                      >
                        {secret.word}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 font-bold text-ink-2 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:text-sm">
                <Icon name="lock" size={22} /> Tap to peek at your role (keep
                your screen to yourself)
              </div>
            )}
            {(peek || match.phase === "reveal") && (
              <span className="absolute right-4 bottom-3 text-xs font-semibold text-ink-3">
                Tap to hide
              </span>
            )}
          </button>
        )}
        {!playing && (
          <p className="rounded-[16px] bg-surface-2 p-3 text-sm font-semibold text-ink-2">
            You joined after this round started: you're watching. Roles stay
            secret.
          </p>
        )}

        {/* Clue input */}
        {match.phase === "clues" && alive && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!clue.trim() || done) return;
              client.send("imposter.clue", { text: clue.trim() });
            }}
          >
            <input
              value={clue}
              onChange={(e) => setClue(e.target.value.slice(0, 20))}
              disabled={done}
              placeholder={
                done ? "Clue sent. Waiting for the others…" : t("giveClue")
              }
              aria-label={t("giveClue")}
              className="h-14 min-w-0 flex-1 rounded-[16px] border-2 border-line-strong bg-surface px-4 text-lg font-bold outline-none focus:border-ink disabled:opacity-60 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:text-base"
              data-testid="clue-input"
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={done || !clue.trim()}
              data-testid="clue-send"
            >
              {done ? <Icon name="check" size={20} /> : t("sendClue")}
            </Button>
          </form>
        )}

        {/* Discussion: host can move on */}
        {match.phase === "discuss" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-rani-soft p-3 [@media(max-height:700px)]:p-2">
            <p className="text-sm font-semibold text-ink-2">
              Talk it over out loud or with reactions. Whose clue didn't fit?
            </p>
            {me.isHost && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => client.send("imposter.next")}
                data-testid="imposter-next"
              >
                Start voting now
              </Button>
            )}
          </div>
        )}

        {match.phase === "result" && match.lastOut && (
          <div
            className="rounded-[20px] border-2 border-line bg-surface p-4 text-center [@media(max-height:700px)]:p-2.5"
            aria-live="polite"
            data-testid="imposter-result"
          >
            {match.lastOut.id ? (
              <p className="font-display text-xl font-extrabold [@media(max-height:700px)]:text-base">
                {byId(match.lastOut.id)?.name} is out…{" "}
                {match.lastOut.imposter
                  ? "and was an imposter!"
                  : "and was NOT an imposter."}
              </p>
            ) : (
              <p className="font-display text-xl font-extrabold [@media(max-height:700px)]:text-base">
                No clear majority: nobody goes this round.
              </p>
            )}
            {match.tally?.skip ? (
              <p className="text-sm text-ink-3">{match.tally.skip} skipped</p>
            ) : null}
          </div>
        )}

        {match.phase === "over" && match.reveal && (
          <div
            className="flex flex-col items-center gap-2 rounded-[24px] bg-[#242824] p-5 text-center text-[#f5f3ed] [@media(max-height:700px)]:p-3"
            data-testid="imposter-over"
          >
            <StatusPill
              tone={match.winner === "civilians" ? "accent" : "marigold"}
            >
              {heading.over}
            </StatusPill>
            <p>
              The word was{" "}
              <span className="font-display text-2xl font-extrabold">
                {match.reveal.word}
              </span>
            </p>
            <p className="opacity-80">
              {match.reveal.imposters.length > 1 ? "Imposters" : "Imposter"}:{" "}
              {match.reveal.imposters
                .map((id) => byId(id)?.name ?? "—")
                .join(" & ")}
            </p>
          </div>
        )}
      </div>

      {/* Players: clues so far, votes, who's out. Scrolls on its own (with many players), never pushing the controls away. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <ul
          className="grid min-h-0 grid-cols-2 content-start gap-2 overflow-y-auto overscroll-contain [@media(max-height:700px)]:gap-1.5"
          aria-label="Players and clues"
          data-testid="imposter-players"
        >
          {match.players.map((id) => {
            const p = byId(id);
            if (!p) return null;
            const out = match.eliminated.find((e) => e.id === id);
            const votable =
              match.phase === "vote" && alive && !done && !out && id !== me.id;
            const imp = match.reveal?.imposters.includes(id);
            return (
              <li key={id}>
                <button
                  disabled={!votable}
                  onClick={() => {
                    setVote(id);
                    client.send("imposter.vote", { target: id });
                  }}
                  data-vote={p.name}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-[18px] border-2 bg-surface p-2.5 text-left [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:rounded-[14px] [@media(max-height:700px)]:p-2",
                    votable
                      ? "press border-line-strong hover:border-marigold"
                      : "border-line",
                    vote === id && "border-marigold",
                    out && "opacity-55",
                    imp && "border-marigold bg-marigold-soft",
                  )}
                >
                  <Avatar
                    face={p.face}
                    color={p.color}
                    size={32}
                    dimmed={!!out}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-bold [@media(max-height:700px)]:text-sm">
                      <span className="truncate">
                        {p.isYou ? `${p.name} (you)` : p.name}
                      </span>
                      {match.done.includes(id) && match.phase !== "result" && (
                        <Icon
                          name="check"
                          size={15}
                          className="text-accent-text"
                        />
                      )}
                      {imp && (
                        <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-extrabold text-marigold-ink">
                          IMPOSTER
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1 [@media(max-height:700px)]:mt-0.5">
                      {match.clues.map((r, i) =>
                        r[id] ? (
                          <span
                            key={i}
                            className="max-w-full truncate rounded-full bg-surface-2 px-2 py-0.5 text-sm font-semibold [@media(max-height:700px)]:text-xs"
                            title={`Round ${i + 1}`}
                          >
                            {r[id]}
                          </span>
                        ) : null,
                      )}
                      {match.clues.length === 0 && (
                        <span className="text-xs text-ink-3">No clues yet</span>
                      )}
                    </div>
                    {out && (
                      <div className="mt-1 text-xs font-bold text-ink-3">
                        Voted out in round {out.round} ·{" "}
                        {out.imposter ? "was an imposter" : "was a civilian"}
                      </div>
                    )}
                    {match.phase === "result" && match.tally?.[id] ? (
                      <div className="mt-1 text-xs font-bold text-marigold-text">
                        {match.tally[id]} vote{match.tally[id] > 1 ? "s" : ""}
                      </div>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>

        {match.phase === "vote" && alive && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink-2" aria-live="polite">
              {done
                ? `Vote in. ${match.alive.length - match.done.length} still voting.`
                : t("voteOut")}
            </p>
            <Button
              variant="outline"
              size="sm"
              disabled={done}
              onClick={() => {
                setVote("skip");
                client.send("imposter.vote", { target: "skip" });
              }}
              data-testid="vote-skip"
            >
              {t("skipVote")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
