import { useEffect, useRef, useState } from "react";
import * as Quiz from "@toli/shared/games/quiz";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { QuizMatch, RoomState } from "../../room/types";
import { TimeBar, secondsLeft } from "../common";

/** Each answer's tile colour, with the text colour made to be read on it (both themes). */
const OPTION_TONES = [
  { bg: "var(--accent)", ink: "var(--accent-ink)" },
  { bg: "var(--marigold)", ink: "var(--marigold-ink)" },
  { bg: "var(--rani)", ink: "var(--rani-ink)" },
  { bg: "var(--leaf)", ink: "var(--leaf-ink)" },
];
const LETTERS = ["A", "B", "C", "D"];

/**
 * Quiz Battle. Everyone gets the question at the same moment. Your choice is
 * locked when you tap; nobody (including you) learns the right answer until
 * the question closes, because the server only sends it then.
 */
export function QuizView({
  room,
  match,
}: {
  room: RoomState;
  match: QuizMatch;
}) {
  const { t } = useSettings();
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 100);
  const me = room.players.find((p) => p.isYou)!;
  const playing = me.id in match.scores;
  const [picked, setPicked] = useState<{
    index: number;
    choice: number;
  } | null>(null);
  const myChoice =
    picked && picked.index === match.index
      ? picked.choice
      : (match.picks?.[me.id]?.choice ?? null);
  const answered =
    match.answered.includes(me.id) || picked?.index === match.index;
  const ask = match.stage === "ask";

  const choose = (choice: number) => {
    if (!ask || answered || !playing) return;
    sfx.tap();
    setPicked({ index: match.index, choice });
    client.send("quiz.answer", { index: match.index, choice });
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 4) choose(n - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const revealed = useRef(-1);
  useEffect(() => {
    if (
      match.stage === "reveal" &&
      match.correct !== null &&
      revealed.current !== match.index
    ) {
      revealed.current = match.index;
      const mine = match.picks?.[me.id];
      if (mine && mine.points > 0) sfx.home();
      else if (playing) sfx.bad();
    }
  }, [match.stage, match.correct, match.index, match.picks, me.id, playing]);

  const ranked = Object.keys(match.scores)
    .map((id) => ({
      p: room.players.find((x) => x.id === id),
      id,
      score: match.scores[id],
    }))
    .sort((a, b) => b.score - a.score);
  const left = secondsLeft(match.deadline, now);

  if (match.index < 0)
    return (
      <div className="grid flex-1 place-items-center p-10 text-center">
        <p className="font-display text-2xl font-extrabold">Get ready…</p>
      </div>
    );

  return (
    <div
      className="grid w-full grid-cols-1 gap-4 px-3 py-4 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:py-2 md:px-5 [@media(min-width:768px)_and_(min-height:601px)]:grid-cols-[minmax(0,1fr)_290px]"
      data-testid="quiz-view"
    >
      <div className="flex flex-col gap-4 [@media(max-height:700px)]:gap-2">
        {/* Phones and short screens: scores as one compact row, so the question and answers fit without scrolling. */}
        <ol
          className="flex gap-1.5 overflow-x-auto [@media(min-width:768px)_and_(min-height:601px)]:hidden"
          aria-label="Scores"
          data-testid="quiz-score-strip"
        >
          {ranked.map(({ p, id, score }) =>
            p ? (
              <li
                key={id}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full border-2 bg-surface py-0.5 pr-2.5 pl-0.5",
                  p.isYou ? "border-accent" : "border-line",
                )}
              >
                <Avatar face={p.face} color={p.color} size={24} />
                <span className="max-w-[72px] truncate text-xs font-bold">
                  {p.isYou ? "You" : p.name}
                </span>
                {ask && match.answered.includes(id) && (
                  <Icon
                    name="check"
                    size={13}
                    className="text-accent-text"
                    aria-label="answered"
                  />
                )}
                <span className="font-display tabular text-sm font-extrabold">
                  {score.toLocaleString("en-IN")}
                </span>
              </li>
            ) : null,
          )}
        </ol>
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-rani-soft px-3 py-1 text-sm font-bold text-rani-text">
            {Quiz.QUIZ_CATEGORIES[match.question.cat]}
          </span>
          <span className="font-display tabular text-sm font-bold text-ink-3">
            {match.double ? <span className="rounded-full bg-marigold px-3 py-1 text-marigold-ink" data-testid="quiz-double">Last question: double points</span> : `Question ${match.index + 1} of ${match.total}`}
          </span>
        </div>
        <section
          className="rounded-[26px] border-2 border-line bg-surface p-5 shadow-1 sm:p-7 [@media(max-height:700px)]:rounded-[20px] [@media(max-height:700px)]:p-3.5"
          aria-live="polite"
        >
          <h2
            className="font-display text-[22px] leading-snug font-bold sm:text-[28px] [@media(max-height:700px)]:text-[19px]"
            data-testid="quiz-question"
          >
            {match.question.q}
          </h2>
          <div className="mt-4 flex items-center gap-3 [@media(max-height:700px)]:mt-2">
            {ask ? (
              <TimeBar
                deadline={match.deadline}
                now={now}
                total={Quiz.QUESTION_MS}
                tone="rani"
              />
            ) : (
              <div className="h-2 flex-1" />
            )}
            <span
              className={cn(
                "font-display tabular w-10 text-right text-lg font-extrabold",
                left <= 5 && ask && "text-marigold-text",
              )}
            >
              {ask ? `${left}s` : ""}
            </span>
          </div>
        </section>
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 [@media(max-height:600px)]:gap-2 [@media(orientation:portrait)_and_(max-height:700px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:480px)]:grid-cols-4 [@media(orientation:landscape)_and_(max-height:480px)]:gap-2"
          role="group"
          aria-label="Answers"
        >
          {match.question.options.map((opt, i) => {
            const isMine = myChoice === i;
            const isRight = match.correct === i;
            const reveal = match.stage === "reveal";
            const others = reveal
              ? Object.entries(match.picks ?? {})
                  .filter(([, v]) => v.choice === i)
                  .map(([id]) => room.players.find((p) => p.id === id))
              : [];
            return (
              <button
                key={i}
                onClick={() => choose(i)}
                disabled={!ask || answered || !playing}
                data-option={i}
                className={cn(
                  "press relative flex min-h-[72px] items-center gap-3 rounded-[18px] border-[3px] bg-surface p-3 text-left text-[17px] font-bold [@media(max-height:700px)]:min-h-[56px] [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:p-2 [@media(max-height:700px)]:text-[15px] [@media(max-height:700px)]:leading-tight transition-[opacity,border-color] disabled:cursor-default",
                  reveal
                    ? isRight
                      ? "border-success bg-success-soft"
                      : isMine
                        ? "border-danger opacity-90"
                        : "border-line opacity-60"
                    : isMine
                      ? "border-ink"
                      : "border-line enabled:hover:border-line-strong",
                  ask && answered && !isMine && "opacity-50",
                )}
                style={{
                  boxShadow:
                    ask && !answered ? `0 4px 0 ${OPTION_TONES[i].bg}` : undefined,
                }}
              >
                <span
                  className="font-display grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-lg font-extrabold [@media(max-height:700px)]:h-8 [@media(max-height:700px)]:w-8 [@media(max-height:700px)]:rounded-[10px] [@media(max-height:700px)]:text-base"
                  style={{ background: OPTION_TONES[i].bg, color: OPTION_TONES[i].ink }}
                >
                  {LETTERS[i]}
                </span>
                <span className="flex-1">{opt}</span>
                {reveal && isRight && (
                  <Icon name="check" size={24} className="text-success" />
                )}
                {reveal && isMine && !isRight && (
                  <Icon name="x" size={22} className="text-danger" />
                )}
                {others.length > 0 && (
                  <span className="absolute -top-3 right-3 flex -space-x-2">
                    {others
                      .slice(0, 5)
                      .map(
                        (p) =>
                          p && (
                            <Avatar
                              key={p.id}
                              face={p.face}
                              color={p.color}
                              size={24}
                              className="rounded-full ring-2 ring-surface"
                            />
                          ),
                      )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p
          className="text-center text-sm font-semibold text-ink-2"
          aria-live="polite"
          data-testid="quiz-status"
        >
          {!playing
            ? "You're watching this quiz."
            : match.stage === "reveal"
              ? (() => {
                  const mine = match.picks?.[me.id];
                  if (!mine || mine.choice === null) return t("timeUp");
                  return mine.points > 0
                    ? `Right! +${mine.points} (${(mine.ms / 1000).toFixed(1)}s)`
                    : "Not this time.";
                })()
              : answered
                ? `${t("lockedIn")} · waiting for ${Object.keys(match.scores).length - match.answered.length} more`
                : "Tap your answer (or press 1–4)"}
        </p>
      </div>
      <aside className="hidden [@media(min-width:768px)_and_(min-height:601px)]:block">
        <h2 className="eyebrow mb-2">Scores</h2>
        <ol className="flex flex-col gap-1.5" data-testid="quiz-scores">
          {ranked.map(({ p, id, score }, i) =>
            p ? (
              <li
                key={id}
                className={cn(
                  "flex items-center gap-2.5 rounded-[14px] border-2 bg-surface px-2.5 py-2",
                  p.isYou ? "border-accent" : "border-transparent",
                )}
              >
                <span className="font-display w-5 text-center font-extrabold text-ink-3">
                  {i + 1}
                </span>
                <Avatar face={p.face} color={p.color} size={30} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {p.isYou ? "You" : p.name}
                </span>
                {ask && match.answered.includes(id) && (
                  <Icon
                    name="check"
                    size={16}
                    className="text-accent-text"
                    aria-label="answered"
                  />
                )}
                {!ask && (match.picks?.[id]?.points ?? 0) > 0 && (
                  <span className="text-xs font-extrabold text-success">
                    +{match.picks![id].points}
                  </span>
                )}
                <span className="font-display tabular font-extrabold">
                  {score.toLocaleString("en-IN")}
                </span>
              </li>
            ) : null,
          )}
        </ol>
      </aside>
    </div>
  );
}
