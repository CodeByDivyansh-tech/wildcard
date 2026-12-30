import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
    // A dark room. One lamp hangs over the table; everything else is in the dark.
    <div className="flex min-h-0 flex-1 flex-col bg-[#120c09] text-[#f5f0e4]" style={{ backgroundImage: "radial-gradient(90% 60% at 50% 72%, rgb(150 92 40 / .28), transparent 70%)" }}>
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
          <span className="rounded-full bg-[#f5f0e4] px-3 py-1 text-sm font-bold text-[#7a1238] [@media(max-height:700px)]:py-0.5 [@media(max-height:700px)]:text-xs">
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
              tone="marigold"
              className="!bg-white/15"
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
              "press relative overflow-hidden rounded-[24px] border-2 p-5 text-left text-ink shadow-[0_10px_24px_rgb(0_0_0/.5)] [@media(max-height:700px)]:rounded-[18px] [@media(max-height:700px)]:p-3",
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
              <span className="mt-1 block text-right text-xs font-semibold text-ink-3">
                Tap to hide
              </span>
            )}
          </button>
        )}
        {!playing && (
          <p className="rounded-[16px] bg-white/10 p-3 text-sm font-semibold">
            You're watching this one. Roles stay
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
              className="h-14 min-w-0 flex-1 rounded-[16px] border-2 border-line-strong bg-surface px-4 text-lg font-bold text-ink outline-none focus:border-ink disabled:opacity-60 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:text-base"
              data-testid="clue-input"
            />
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="!bg-marigold !text-marigold-ink"
              disabled={done || !clue.trim()}
              data-testid="clue-send"
            >
              {done ? <Icon name="check" size={20} /> : t("sendClue")}
            </Button>
          </form>
        )}

        {/* Discussion: host can move on */}
        {match.phase === "discuss" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[#f5f0e4] p-3 [@media(max-height:700px)]:p-2">
            <p className="min-w-0 flex-1 text-sm font-semibold text-[#3a3128]">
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
            className={cn("anim-pop rounded-[20px] border-2 p-4 text-center text-[#242824] shadow-[0_10px_24px_rgb(0_0_0/.5)] [@media(max-height:700px)]:p-2.5", match.lastOut.imposter ? "border-[#ffd766] bg-[#ffeeb8]" : "border-[#f5f0e4] bg-[#f5f0e4]")}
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
              <p className="text-sm font-semibold text-[#5b5146]">{match.tally.skip} skipped</p>
            ) : null}
          </div>
        )}

        {match.phase === "over" && match.reveal && (
          <div
            className="flex flex-col items-center gap-2 rounded-[24px] bg-black/45 p-5 text-center text-[#f5f3ed] [@media(max-height:700px)]:p-3"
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

      {/* Everyone round the table: clues so far, votes, who's out. Where there is no room for a table, the same cards in two rows; with many players only they scroll, never pushing the controls away. */}
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <Seats
          room={room}
          match={match}
          votable={(id) => match.phase === "vote" && alive && !done && id !== me.id && !match.eliminated.some((e) => e.id === id)}
          vote={match.phase === "vote" || match.phase === "result" ? vote : null}
          onVote={(id) => {
            setVote(id);
            client.send("imposter.vote", { target: id });
          }}
        />

        {match.phase === "vote" && alive && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold" aria-live="polite">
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
    </div>
  );
}

type SeatProps = { room: RoomState; match: ImposterMatch; votable: (id: string) => boolean; vote: string | null; onVote: (id: string) => void };

/** Around a real table if it fits, otherwise in rows. */
function Seats(props: SeatProps) {
  const { match } = props;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = match.players.length, { w, h } = size;
  // Every seat needs about 104 × 106 px, and nobody may sit on somebody else.
  const spots = seatSpots(n, w, h);
  return (
    <div ref={box} className="relative flex min-h-0 flex-1 flex-col">
      {w > 0 && (spots ? <Table {...props} spots={spots} w={w} h={h} /> : <Rows {...props} />)}
    </div>
  );
}

const SEAT = { w: 104, h: 106 };
/** The widest the oval ever gets, from its middle. */
const RADIUS = { x: 330, y: 250 };
/** The same place, worked out by the page itself: when the box changes size, nobody is outside it, not even for a frame. */
const seatAt = (part: number, most: number, size: number) => `calc(50% - ${size / 2}px + ${part.toFixed(4)} * min(${most}px, (100% - ${size}px) / 2))`;
/** The middle of each seat on an oval round the table (in pixels, then as a part of the oval), or null if they would touch. */
export function seatSpots(n: number, w: number, h: number): Array<[number, number, number, number]> | null {
  if (w < 300 || h < 290) return null;
  const rx = Math.min(RADIUS.x, (w - SEAT.w) / 2), ry = Math.min(RADIUS.y, (h - SEAT.h) / 2);
  // Evenly along the oval itself, not by angle, so the long sides get their share.
  const walk: Array<[number, number, number]> = [];
  let long = 0;
  for (let i = 0; i <= 720; i++) {
    const a = (i / 720) * 2 * Math.PI, x = Math.sin(a) * rx, y = Math.cos(a) * ry;
    if (i) long += Math.hypot(x - walk[i - 1][0], y - walk[i - 1][1]);
    walk.push([x, y, long]);
  }
  const spots = Array.from({ length: n }, (_, k): [number, number, number, number] => {
    const at = walk.find((p) => p[2] >= (long * k) / n - 1e-6)!;
    return [w / 2 + at[0], h / 2 + at[1], at[0] / rx, at[1] / ry];
  });
  for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) if (Math.abs(spots[a][0] - spots[b][0]) < SEAT.w - 2 && Math.abs(spots[a][1] - spots[b][1]) < SEAT.h - 2) return null;
  return spots;
}

/** You sit at the bottom; the others go round from your left. The last clue lies in front of each player. */
function Table({ room, match, votable, vote, onVote, spots, w, h }: SeatProps & { spots: Array<[number, number, number, number]>; w: number; h: number }) {
  const mine = Math.max(0, match.players.findIndex((id) => room.players.find((p) => p.id === id)?.isYou));
  const order = [...match.players.slice(mine), ...match.players.slice(0, mine)];
  const disc = Math.min(w * 0.86, h * 0.86, 560), out = match.phase === "result" ? match.lastOut : null, gone = out?.id ? room.players.find((p) => p.id === out.id) : null;
  const waiting = match.phase === "clues" ? "clues in" : match.phase === "vote" ? "votes in" : null;
  return (
    <>
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {/* The table is 56% of the picture. */}
        <span className="anim-glow absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: disc / 0.8, height: disc / 0.8, background: "url(/stage/room.webp) center / 100% 100%, radial-gradient(circle, #a9672f 0 28%, transparent 28.5%)", maskImage: "radial-gradient(circle, #000 56%, transparent 70%)" }} />
        <span className="absolute top-1/2 left-1/2 grid w-[42%] max-w-[230px] -translate-x-1/2 -translate-y-1/2 place-items-center text-center">
          {match.phase === "over" && match.reveal ? (
            <span className="anim-slam w-[74%]"><MaskArt /></span>
          ) : gone ? (
            <span className="anim-slam relative">
              <Avatar face={gone.face} color={gone.color} size={76} />
              <span className="absolute inset-x-[-14px] top-1/2 -translate-y-1/2 -rotate-12 rounded-md border-2 border-[#fff] bg-[#b32c26] px-1 py-0.5 text-center text-sm font-extrabold tracking-wide text-white">{out!.imposter ? "IMPOSTER" : "INNOCENT"}</span>
            </span>
          ) : waiting ? (
            <span className="font-display rounded-[16px] bg-black/45 px-3 py-1.5 leading-tight font-extrabold">
              <span className="tabular block text-3xl">
                {match.done.length}/{match.alive.length}
              </span>
              <span className="text-sm">{waiting}</span>
            </span>
          ) : null}
        </span>
      </div>
      <ul className="relative min-h-0 flex-1" aria-label="Players and clues" data-testid="imposter-players" data-shape="table">
        {order.map((id, k) => {
          const p = room.players.find((x) => x.id === id);
          if (!p) return null;
          const gone2 = match.eliminated.find((e) => e.id === id), can = votable(id), imp = match.reveal?.imposters.includes(id);
          const clues = match.clues.map((r) => r[id]).filter(Boolean), last = clues.at(-1);
          const votes = match.phase === "result" ? match.tally?.[id] : 0;
          return (
            <li key={id} className="absolute" style={{ left: seatAt(spots[k][2], RADIUS.x, SEAT.w), top: seatAt(spots[k][3], RADIUS.y, SEAT.h), width: SEAT.w, height: SEAT.h }}>
              <button
                disabled={!can}
                onClick={() => onVote(id)}
                data-vote={p.name}
                className={cn("relative flex h-full w-full flex-col items-center justify-start rounded-[18px] pt-0.5 text-center", can && "press bg-white/10 ring-2 ring-[#ffd766]", vote === id && "bg-[#ffd766]/25 ring-4 ring-[#ffd766]", gone2 && "opacity-60")}
              >
                <span className="relative">
                  <Avatar face={p.face} color={p.color} size={40} dimmed={!!gone2} />
                  {match.done.includes(id) && match.phase !== "result" && (
                    <span className="anim-slam absolute -right-1.5 -bottom-1 grid h-5 w-5 place-items-center rounded-full bg-[#23804a] text-white">
                      <Icon name="check" size={13} />
                    </span>
                  )}
                  {votes ? <span className="anim-slam tabular absolute -top-1.5 -right-3 grid h-6 min-w-6 place-items-center rounded-full bg-[#b32c26] px-1 text-sm font-extrabold text-white" aria-label={`${votes} vote${votes > 1 ? "s" : ""}`}>{votes}</span> : null}
                </span>
                <span className="mt-0.5 max-w-full shrink-0 truncate px-1 text-[13px] leading-tight font-bold [text-shadow:0_1px_3px_#000]">{p.isYou ? "You" : p.name}</span>
                {imp ? (
                  <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-extrabold text-marigold-ink">IMPOSTER</span>
                ) : gone2 ? (
                  <span className="text-[11px] font-bold">{gone2.imposter ? "was an imposter" : "voted out"}</span>
                ) : last ? (
                  <span className="anim-pop mt-0.5 max-w-full shrink-0 truncate rounded-[5px] bg-[#fffaf0] px-2 py-px text-[13px] leading-[18px] font-extrabold text-[#242824] shadow-[0_3px_5px_rgb(0_0_0/.5)]" style={{ rotate: `${((k * 37) % 7) - 3}deg`}} title={clues.join(", ")}>
                    {last}
                  </span>
                ) : null}
                {clues.length > 1 && !gone2 && !imp && <span className="mt-0.5 max-w-full shrink-0 truncate px-1 text-[11px] leading-tight opacity-90 [text-shadow:0_1px_3px_#000]">{clues.slice(0, -1).join(", ")}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The same people in two rows of cards. */
function Rows({ room, match, votable, vote, onVote }: SeatProps) {
  return (
    <ul
      className="grid min-h-0 grid-cols-2 content-start gap-2 overflow-y-auto overscroll-contain text-ink [@media(max-height:700px)]:gap-1.5"
      aria-label="Players and clues"
      data-testid="imposter-players"
      data-shape="rows"
    >
      {match.players.map((id) => {
        const p = room.players.find((x) => x.id === id);
        if (!p) return null;
        const out = match.eliminated.find((e) => e.id === id), can = votable(id), imp = match.reveal?.imposters.includes(id);
        return (
          <li key={id}>
            <button
              disabled={!can}
              onClick={() => onVote(id)}
              data-vote={p.name}
              className={cn(
                "flex w-full items-start gap-2.5 rounded-[18px] border-2 bg-surface p-2.5 text-left [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:rounded-[14px] [@media(max-height:700px)]:p-2",
                can ? "press border-line-strong hover:border-marigold" : "border-line",
                vote === id && "border-marigold",
                out && "opacity-55",
                imp && "border-marigold bg-marigold-soft",
              )}
            >
              <Avatar face={p.face} color={p.color} size={32} dimmed={!!out} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-bold [@media(max-height:700px)]:text-sm">
                  <span className="truncate">{p.isYou ? `${p.name} (you)` : p.name}</span>
                  {match.done.includes(id) && match.phase !== "result" && <Icon name="check" size={15} className="text-accent-text" />}
                  {imp && <span className="rounded-full bg-marigold px-2 py-0.5 text-[11px] font-extrabold text-marigold-ink">IMPOSTER</span>}
                </div>
                <div className="mt-1 flex flex-wrap gap-1 [@media(max-height:700px)]:mt-0.5">
                  {match.clues.map((r, i) =>
                    r[id] ? (
                      <span key={i} className="max-w-full truncate rounded-full bg-surface-2 px-2 py-0.5 text-sm font-semibold [@media(max-height:700px)]:text-xs" title={`Round ${i + 1}`}>
                        {r[id]}
                      </span>
                    ) : null,
                  )}
                  {match.clues.length === 0 && <span className="text-xs text-ink-3">No clues yet</span>}
                </div>
                {out && (
                  <div className="mt-1 text-xs font-bold text-ink-3">
                    Voted out in round {out.round} · {out.imposter ? "was an imposter" : "was a civilian"}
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
  );
}
