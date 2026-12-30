import { useEffect, useRef, useState } from "react";
import * as Quiz from "@toli/shared/games/quiz";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { QuizMatch, RoomState } from "../../room/types";
import { Beams, curtain, ReadyLamps, TOPIC_DYE, TopicArt } from "../../design/stage";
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
  const streak = match.streaks?.[me.id] ?? 0, top = Math.max(1, ...Object.values(match.scores));

  if (match.index < 0)
    return (
      <div className="flex min-h-0 flex-1 p-3">
        <div className="relative grid flex-1 place-items-center overflow-hidden rounded-[26px] p-6 text-center text-[#f8f5ec]" style={curtain("#a02a44")}>
          <Beams />
          <div className="relative flex flex-col items-center gap-5">
            <p className="anim-slam font-display text-5xl font-extrabold">Quiz Battle</p>
            <p className="text-lg font-semibold">{match.total} questions, easy to hard</p>
            <ReadyLamps />
          </div>
        </div>
      </div>
    );

  return (
    <div
      className="grid min-h-0 w-full flex-1 grid-cols-1 gap-4 px-3 py-4 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:py-2 md:px-5 [@media(min-width:768px)_and_(min-height:601px)]:grid-cols-[minmax(0,1fr)_290px]"
      data-testid="quiz-view"
    >
      <div className="flex min-h-0 flex-col gap-4 [@media(max-height:700px)]:gap-2">
        {/* Phones and short screens: scores as one compact row, so the question and answers fit without scrolling. */}
        <ol
          className="flex shrink-0 gap-1.5 overflow-x-auto [@media(min-width:768px)_and_(min-height:601px)]:hidden"
          aria-label="Scores"
          data-testid="quiz-score-strip"
        >
          {/* You first: with many players the rest is a swipe away. */}
          {[...ranked.filter((r) => r.p?.isYou), ...ranked.filter((r) => !r.p?.isYou)].map(({ p, id, score }) =>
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
        {/* The stage: a curtain in the colour of the category, its picture, and the question in the light. */}
        <section
          className="relative flex flex-1 shrink-0 flex-col overflow-hidden rounded-[26px] p-4 text-[#f8f5ec] shadow-2 [container-type:inline-size] sm:p-6 [@media(max-height:700px)]:rounded-[20px] [@media(max-height:700px)]:p-3 [@media(orientation:landscape)_and_(max-height:480px)]:min-h-[112px]"
          style={curtain(TOPIC_DYE[match.question.cat])}
          aria-live="polite"
        >
          <Beams />
          <div className="relative flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate rounded-full bg-[#f8f5ec] px-3 py-1 text-sm font-extrabold text-[#242824]">{Quiz.QUIZ_CATEGORIES[match.question.cat]}</span>
              {match.question.hard && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-xs font-extrabold text-[#ffd766]" data-testid="quiz-hard">
                  <Icon name="bolt" size={13} /> Hard
                </span>
              )}
            </span>
            <span className="font-display tabular shrink-0 text-sm font-bold">
              {match.double ? <span className="rounded-full bg-marigold px-3 py-1 text-marigold-ink" data-testid="quiz-double">Last question: double points</span> : `Question ${match.index + 1} of ${match.total}`}
            </span>
          </div>
          <div key={match.index} className="relative flex flex-1 flex-col items-center justify-center gap-3 py-3 text-center [@media(max-height:700px)]:py-1.5">
            <TopicArt cat={match.question.cat} className="anim-slam hidden w-[min(32cqw,17vh,160px)] shrink-0 [@media(min-height:820px)]:block [@media(min-width:768px)_and_(min-height:680px)]:block" />
            <h2
              className="anim-rise font-display max-w-2xl text-[24px] leading-snug font-bold text-balance [text-shadow:0_2px_6px_rgb(0_0_0/.55)] sm:text-[30px] [@media(max-height:700px)]:text-[19px]"
              data-testid="quiz-question"
            >
              {match.question.q}
            </h2>
          </div>
          <div className="relative flex h-7 shrink-0 items-center gap-3">
            {ask ? (
              <TimeBar
                deadline={match.deadline}
                now={now}
                total={Quiz.QUESTION_MS}
                tone="marigold"
                className="!bg-black/40"
              />
            ) : (
              <div className="h-2 flex-1" />
            )}
            <span
              className={cn(
                "font-display tabular w-10 text-right text-lg font-extrabold",
                left <= 5 && ask && "text-[#ffd766]",
              )}
            >
              {ask ? `${left}s` : ""}
            </span>
          </div>
          {/* Right or wrong: told over the whole stage, for as long as the answer shows. */}
          {match.stage === "reveal" && playing && match.picks?.[me.id] && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-2 [@media(max-height:700px)]:bottom-1.5" aria-hidden data-testid="quiz-verdict">
              {(match.picks[me.id].points ?? 0) > 0 ? (
                <>
                  <span className="anim-slam rounded-full bg-[#23804a] px-4 py-1.5 text-lg font-extrabold text-white shadow-2">+{match.picks[me.id].points}</span>
                  {streak >= 2 && <span className="anim-slam rounded-full bg-[#ffd766] px-3 py-1.5 text-lg font-extrabold text-[#242824] shadow-2" style={{ animationDelay: "160ms" }}>{streak} in a row!</span>}
                </>
              ) : (
                <span className="anim-slam rounded-full bg-[#b32c26] px-4 py-1.5 text-lg font-extrabold text-white shadow-2">{match.picks[me.id].choice === null ? "Too late" : "Wrong"}</span>
              )}
            </div>
          )}
        </section>
        <div
          className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 [@media(max-height:600px)]:gap-2 [@media(orientation:portrait)_and_(max-height:700px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:480px)]:grid-cols-4 [@media(orientation:landscape)_and_(max-height:480px)]:gap-2"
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
                      ? "anim-pair border-success bg-success-soft"
                      : isMine
                        ? "anim-no border-danger opacity-90"
                        : "border-line opacity-60"
                    : isMine
                      ? "translate-y-[3px] border-ink bg-surface-2"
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
                {ask && isMine && (
                  <span className="anim-slam flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-extrabold text-bg" aria-hidden>
                    <Icon name="lock" size={12} /> LOCKED
                  </span>
                )}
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
          className="shrink-0 text-center text-sm font-semibold text-ink-2"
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
                  "relative flex items-center gap-2.5 overflow-hidden rounded-[14px] border-2 bg-surface px-2.5 py-2",
                  p.isYou ? "border-accent" : "border-transparent",
                )}
              >
                <span className="absolute inset-x-0 bottom-0 h-1" aria-hidden>
                  <span className="block h-full transition-[width] duration-700" style={{ width: `${(score / top) * 100}%`, background: `var(--p${p.color})` }} />
                </span>
                <span className="font-display w-5 text-center font-extrabold text-ink-3">
                  {i + 1}
                </span>
                <Avatar face={p.face} color={p.color} size={30} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {p.isYou ? "You" : p.name}
                  {(match.streaks?.[id] ?? 0) >= 2 && <span className="ml-1.5 text-xs font-extrabold text-marigold-text">{match.streaks![id]} in a row</span>}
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
