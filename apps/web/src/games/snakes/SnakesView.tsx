import { useEffect, useMemo, useRef, useState } from "react";
import * as Snakes from "@toli/shared/games/snakes";
import { Button } from "../../design/Button";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RoomState, SnakesMatch } from "../../room/types";
import { Dice3D } from "../ludo/Dice3D";
import { PlayerRow, StatusPill, TimeBar, secondsLeft } from "../common";
import { FitBox } from "../../design/GameShell";
import { Avatar } from "../../design/Avatar";
import { Pawn, playerPawn, usePicture } from "../../design/pictures";
import { useCalmMotion } from "../../lib/motion";
import { ALL_BODIES } from "./bodies";
import { useMedia } from "../../lib/useMedia";

/** Centre of square n (1–100) on a 1000×1000 board: 1 is bottom-left, rows snake back and forth. */
function xy(n: number): [number, number] {
  const k = Math.max(1, Math.min(100, n)) - 1;
  const row = Math.floor(k / 10);
  const col = row % 2 === 0 ? k % 10 : 9 - (k % 10);
  return [col * 100 + 50, (9 - row) * 100 + 50];
}

/** The two options, on the board and on the buttons. */
const PICK_COLORS = ["#0b6b70", "#c01f5d"];
/** Width of the wooden frame round the 1000 × 1000 board. */
const EDGE = 30;
const SNAKE_COLORS = ["#3fbf78", "#ff786e", "#9a8afb", "#39b8ad", "#f3c65d"];

/**
 * Snakes & Ladders. You roll two dice and choose which one to use; the board
 * shows where each would take you. The server rolls and moves; this screen
 * walks each counter square by square, then plays the climb or the slide.
 */
export function SnakesView({ room, match }: { room: RoomState; match: SnakesMatch }) {
  const { t, lowData } = useSettings();
  const wide = useMedia("(min-width: 768px)");
  const calm = useCalmMotion();
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 200);
  const s = match.state;
  const at = s.board ?? 0, board = Snakes.boardOf(s), sheet = at ? `snakes-${at + 1}` : "snakes";
  const photo = usePicture(sheet);
  const players = s.seats.map((id) => room.players.find((p) => p.id === id));
  const meSeat = s.seats.findIndex((id) => room.players.find((p) => p.id === id)?.isYou);
  const myTurn = meSeat >= 0 && s.turn === meSeat && s.winner === null;

  // Shown positions, walked towards the server's positions.
  const [shown, setShown] = useState<number[]>(() => [...s.pos]);
  const [hop, setHop] = useState(0);
  const [mover, setMover] = useState(-1);
  const pawnRefs = useRef<Array<SVGGElement | null>>([]);
  const [busy, setBusy] = useState(false);
  const [settling, setSettling] = useState(false);
  const lastRoll = useRef(s.rollNo);
  useEffect(() => {
    if (s.rollNo === lastRoll.current) return;
    lastRoll.current = s.rollNo;
    sfx.dice();
    if (lowData) return;
    // Let the dice stop before asking for a choice.
    setSettling(true);
    const t = window.setTimeout(() => setSettling(false), 650);
    return () => window.clearTimeout(t);
  }, [s.rollNo, lowData]);
  const lastMove = useRef(s.moveNo);
  const rollAtMove = useRef(s.rollNo);
  // Runs only when a counter has moved (state messages also come for timers).
  useEffect(() => {
    if (s.moveNo === lastMove.current) return;
    lastMove.current = s.moveNo;
    // Two the same: the dice were rolled and played at once, so wait for them to stop.
    const both = !!s.last && s.last.dice === s.last.other && s.rollNo !== rollAtMove.current;
    rollAtMove.current = s.rollNo;
    const wait = both ? 750 : 60;
    const l = s.last;
    if (!l || l.bounced || lowData) {
      setShown([...s.pos]);
      return;
    }
    setBusy(true);
    setMover(l.seat);
    const timers: number[] = [];
    let raf = 0;
    const pawn = pawnRefs.current[l.seat];
    let step = 0;
    for (let sq = l.from + 1; sq <= l.landed; sq++) {
      const at = sq;
      timers.push(window.setTimeout(() => {
        setShown((p) => p.map((v, i) => (i === l.seat ? Math.max(at, 1) : v)));
        setHop((n) => n + 1);
        sfx.step();
      }, wait + step++ * 110));
    }
    const arrive = () => {
      if (pawn) pawn.style.transition = "";
      setShown([...s.pos]);
      setBusy(false);
      setMover(-1);
    };
    timers.push(
      window.setTimeout(() => {
        if (l.via) l.via === "ladder" ? sfx.home() : sfx.capture();
        if (!l.via || calm || !pawn) return arrive();
        // Down the snake you can see, or up the ladder rung by rung.
        const way = l.via === "snake" ? ALL_BODIES[at][l.landed] : [xy(l.landed), xy(l.to)], up = l.via === "ladder";
        if (!way) return arrive();
        const long = way.slice(1).reduce((d, [x, y], i) => d + Math.hypot(x - way[i][0], y - way[i][1]), 0);
        const ms = up ? 380 + long * 0.9 : 340 + long * 0.75, t0 = performance.now();
        pawn.style.transition = "none";
        // The first frame can carry a time from just before `t0`.
        const slide = (now2: number) => {
          const f = Math.min(1, Math.max(0, (now2 - t0) / ms)), e = up ? f : f * f * (3 - 2 * f);
          const at = e * (way.length - 1), k = Math.min(way.length - 2, Math.floor(at)), g = at - k;
          const x = way[k][0] + (way[k + 1][0] - way[k][0]) * g, y = way[k][1] + (way[k + 1][1] - way[k][1]) * g;
          pawn.style.transform = `translate(${x}px, ${y - (up ? Math.abs(Math.sin((e * long * Math.PI) / 46)) * 7 : 0)}px)`;
          if (f < 1) raf = requestAnimationFrame(slide);
          else arrive();
        };
        raf = requestAnimationFrame(slide);
      }, wait + step * 110 + (l.via ? 250 : 0)),
    );
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      if (pawn) {
        // Back to where the page itself says it is.
        pawn.style.transition = "";
        pawn.style.transform = pawn.dataset.at ?? "";
      }
      setShown([...s.pos]);
      setBusy(false);
      setMover(-1);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.moveNo]);

  const prevTurn = useRef(false);
  useEffect(() => {
    if (myTurn && !prevTurn.current) sfx.turn();
    prevTurn.current = myTurn;
  }, [myTurn]);

  const canRoll = myTurn && !busy && !s.options;
  const roll = () => {
    if (!canRoll) return;
    sfx.tap();
    client.send("snakes.roll", { turnNo: s.turnNo });
  };
  // The two places you could go. Shown to everyone; only the person whose turn it is can choose.
  const choices = s.options && !settling ? s.options.map((d) => ({ d, ...Snakes.preview(s.pos[s.turn], d, at) })) : null;
  const choose = (which: 0 | 1) => {
    if (!myTurn || !choices) return;
    sfx.tap();
    client.send("snakes.choose", { which, turnNo: s.turnNo });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space" && myTurn) {
        e.preventDefault();
        roll();
      }
      if (e.key === "1") choose(0);
      if (e.key === "2") choose(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const cells = useMemo(() => {
    const out = [];
    for (let n = 1; n <= 100; n++) {
      const [x, y] = xy(n);
      const row = Math.floor((n - 1) / 10);
      out.push(
        <g key={n}>
          <rect x={x - 50} y={y - 50} width="100" height="100" fill={(row + n) % 2 ? "var(--surface)" : "var(--accent-soft)"} />
          <text x={x - 42} y={y - 30} fontSize="22" fontWeight="800" fill="var(--ink-3)" fontFamily="Outfit Variable, sans-serif">
            {n}
          </text>
        </g>,
      );
    }
    return out;
  }, []);

  const ladders = Object.entries(board.ladders).map(([a, b]) => {
    const [x1, y1] = xy(Number(a));
    const [x2, y2] = xy(b);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const nx = ((y2 - y1) / len) * 18, ny = (-(x2 - x1) / len) * 18;
    const rungs = Math.floor(len / 55);
    return (
      <g key={`l${a}`} stroke="#a5643a" strokeLinecap="round">
        <path d={`M${x1 + nx} ${y1 + ny}L${x2 + nx} ${y2 + ny}M${x1 - nx} ${y1 - ny}L${x2 - nx} ${y2 - ny}`} strokeWidth="9" />
        {Array.from({ length: rungs }, (_, i) => {
          const f = (i + 0.5) / rungs;
          const cx = x1 + (x2 - x1) * f, cy = y1 + (y2 - y1) * f;
          return <path key={i} d={`M${cx + nx} ${cy + ny}L${cx - nx} ${cy - ny}`} strokeWidth="6" />;
        })}
      </g>
    );
  });
  const snakes = Object.entries(board.snakes).map(([a, b], i) => {
    const [x1, y1] = xy(Number(a));
    const [x2, y2] = xy(b);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const dx = x2 - x1, dy = y2 - y1;
    const c1 = `${mx - dy * 0.25 + dx * -0.15} ${my + dx * 0.25 - dy * 0.15}`;
    const c2 = `${mx + dy * 0.25 + dx * 0.15} ${my - dx * 0.25 + dy * 0.15}`;
    const col = SNAKE_COLORS[i % SNAKE_COLORS.length];
    return (
      <g key={`s${a}`}>
        <path d={`M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`} stroke="#242824" strokeWidth="22" fill="none" strokeLinecap="round" opacity="0.9" />
        <path d={`M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`} stroke={col} strokeWidth="15" fill="none" strokeLinecap="round" />
        <path d={`M${x1} ${y1}C${c1} ${c2} ${x2} ${y2}`} stroke="#242824" strokeWidth="3" fill="none" strokeDasharray="4 14" opacity="0.35" />
        <circle cx={x1} cy={y1} r="20" fill={col} stroke="#242824" strokeWidth="4" />
        <circle cx={x1 - 7} cy={y1 - 4} r="4" fill="#242824" />
        <circle cx={x1 + 7} cy={y1 - 4} r="4" fill="#242824" />
      </g>
    );
  });

  const turnPlayer = players[s.turn];
  const left = secondsLeft(match.turnDeadline, now);
  const l = s.last;
  const lastText = l
    ? `${players[l.seat]?.isYou ? "You" : players[l.seat]?.name ?? "—"} moved ${l.dice}${l.bounced ? `: needs exactly ${100 - l.from}` : l.via === "ladder" ? `: ladder ${l.landed} → ${l.to}!` : l.via === "snake" ? `: snake! ${l.landed} → ${l.to}` : ` → ${l.to}`}`
    : `${board.name} board. Roll two dice, use one. First to 100 wins.`;

  const shownDice = s.options ?? (l ? [l.dice, l.other] : [null, null]);
  const dice = (size: number) => (
    <div className="flex shrink-0 items-center">
      {([0, 1] as const).map((i) => (
        <Dice3D key={i} size={size} value={shownDice[i]} rollKey={s.rollNo} enabled={canRoll} onRoll={roll} label={canRoll ? "Roll the dice" : shownDice[i] ? `Dice shows ${shownDice[i]}` : "Dice"} />
      ))}
    </div>
  );
  const status =
    s.winner !== null ? (
      <StatusPill tone="accent">{players[s.winner]?.isYou ? "You reached 100!" : `${players[s.winner]?.name} reaches 100!`}</StatusPill>
    ) : myTurn ? (
      <StatusPill tone="accent">{s.options ? "Choose one" : `${t("yourTurn")}: roll`}</StatusPill>
    ) : (
      <StatusPill>{s.options ? `${turnPlayer?.name} is choosing…` : turnPlayer?.isBot ? `${turnPlayer.name} is rolling…` : `${turnPlayer?.name}'s turn`}</StatusPill>
    );
  /** Your two options, as two plain buttons: the die, where it goes, and what happens there. */
  const pickers = myTurn && choices && (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choose a die">
      {choices.map((c, i) => (
        <button
          key={i}
          onClick={() => choose(i as 0 | 1)}
          data-testid={`snakes-pick-${i}`}
          data-to={c.to}
          className="press lip-line flex min-h-14 items-center gap-2.5 rounded-card border-2 bg-surface px-3 text-left"
          style={{ borderColor: PICK_COLORS[i] }}
        >
          <span className="font-display grid h-9 w-9 shrink-0 place-items-center rounded-control text-lg font-extrabold text-white" style={{ background: PICK_COLORS[i] }}>
            {c.d}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block font-bold">{c.bounced ? "Stay" : `To ${c.to}`}</span>
            <span className={cn("block text-sm", c.via === "snake" ? "text-danger" : c.via === "ladder" ? "text-success" : "text-ink-3")}>
              {c.bounced ? "Too far" : c.via === "ladder" ? "Ladder up" : c.via === "snake" ? "Snake down" : c.d === 6 && s.sixes < Snakes.MAX_EXTRA ? "Roll again" : `${c.d} step${c.d > 1 ? "s" : ""}`}
            </span>
          </span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_300px] md:gap-5 md:px-5 md:py-4" data-testid="snakes-view" data-positions={s.pos.join(",")} data-turn={s.turn} data-rolls={s.rollNo}>
      {!wide && (
        <ul className="flex shrink-0 items-center justify-center gap-3 px-3 pt-2" aria-label="Positions">
          {players.map((p, i) =>
            p ? (
              <li key={p.id} className={cn("flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-0.5 text-sm font-bold", s.turn === i && s.winner === null ? "border-accent bg-accent-soft" : "border-line bg-surface")}>
                <Avatar face={p.face} color={p.color} size={26} label={p.name} />
                <span className="tabular">{s.pos[i] || "–"}</span>
              </li>
            ) : null,
          )}
        </ul>
      )}
      <div className="flex min-h-0 flex-1 flex-col px-2 py-2 md:p-0">
      <FitBox ratio={1} max={760} testId="snakes-fit">
        <svg viewBox={`${-EDGE} ${-EDGE} ${1000 + 2 * EDGE} ${1000 + 2 * EDGE}`} className="h-full w-full rounded-[3%] bg-[#4a2817] shadow-2" role="img" data-board={board.name} aria-label={`Snakes and Ladders, ${board.name} board. ${players.map((p, i) => `${p?.name}: square ${s.pos[i]}`).join(", ")}`}>
          {photo ? (
            <image href={`/boards/${sheet}.webp`} x={-EDGE} y={-EDGE} width={1000 + 2 * EDGE} height={1000 + 2 * EDGE} />
          ) : (
            <>
              <g>{cells}</g>
              {ladders}
              {snakes}
            </>
          )}
          {choices?.map((c, i) => {
            if (c.bounced) return null;
            const [x, y] = xy(c.to);
            const same = choices[0].to === choices[1].to && i === 1;
            return (
              <g key={`c${i}`} transform={`translate(${x} ${y})`} data-choice={c.to}>
                <rect x={same ? -34 : -45} y={same ? -34 : -45} width={same ? 68 : 90} height={same ? 68 : 90} rx="12" fill={PICK_COLORS[i]} fillOpacity="0.16" stroke="#fff8e6" strokeWidth="14" />
                <rect x={same ? -34 : -45} y={same ? -34 : -45} width={same ? 68 : 90} height={same ? 68 : 90} rx="12" fill="none" stroke={PICK_COLORS[i]} strokeWidth="9" className="anim-pulse" />
              </g>
            );
          })}
          {shown.map((pos, i) => {
            if (pos === 0) return null;
            const p = players[i];
            const same = shown.map((v, k) => [v, k] as const).filter(([v]) => v === pos);
            const idx = same.findIndex(([, k]) => k === i);
            const n = same.length, off = n > 1 ? (idx - (n - 1) / 2) * Math.min(34, 72 / n) : 0;
            const [x, y] = xy(pos);
            const at = `translate(${x + off}px, ${y}px)`;
            return (
              <g key={i} ref={(el) => { pawnRefs.current[i] = el; }} data-at={at} style={{ transform: at, transition: "transform 200ms cubic-bezier(.3,.7,.3,1)" }}>
                <g style={{ transform: `scale(${n > 1 ? 0.8 : 1})`, transition: "transform 200ms", ["--hop" as string]: mover === i ? "-22px" : "-7px" }}>
                  {s.turn === i && s.winner === null && mover !== i && (
                    <g fill="none" className="anim-pulse">
                      <ellipse cy="15" rx="46" ry="37" stroke="#1c120a" strokeOpacity="0.55" strokeWidth="13" />
                      <ellipse cy="15" rx="46" ry="37" stroke="#fff6dc" strokeWidth="7" />
                    </g>
                  )}
                  <g className={mover === i ? (hop % 2 ? "anim-hop-a" : "anim-hop-b") : undefined}>
                    <Pawn index={playerPawn(p?.color ?? 1)} size={94} plain={`var(--p${p?.color ?? 1})`} />
                  </g>
                </g>
              </g>
            );
          })}
        </svg>
      </FitBox>
      </div>

      {!wide && (
        <div className="safe-bottom flex min-h-[128px] shrink-0 flex-col justify-center gap-2 border-t border-line bg-surface px-3 pt-2 pb-2">
          <p className="truncate text-center text-xs font-semibold text-ink-2" aria-live="polite">{lastText}</p>
          <div className="flex items-center gap-2">
            {dice(40)}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-center [&_span]:max-w-full [&_span]:!rounded-[14px] [&_span]:!px-2 [&_span]:text-[13px] [&_span]:leading-tight" aria-live="polite">
              <div>{status}</div>
              {s.winner === null && <TimeBar deadline={match.turnDeadline} now={now} total={15_000} />}
            </div>
            {!pickers && (
              <Button variant="primary" size="lg" icon="dice" disabled={!canRoll} onClick={roll} data-testid="snakes-roll" className="!px-4">
                Roll
              </Button>
            )}
          </div>
          {pickers}
        </div>
      )}

      {wide && <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <div className="flex flex-col items-center gap-3 rounded-[22px] border border-line bg-surface p-4">
          <div aria-live="polite" className="text-center">
            {status}
          </div>
          {dice(62)}
          {pickers || (
            <Button variant="primary" size="lg" full icon="dice" disabled={!canRoll} onClick={roll} data-testid="snakes-roll">
              {t("rollDice")}
            </Button>
          )}
          {s.winner === null && <TimeBar deadline={match.turnDeadline} now={now} total={15_000} />}
          <p className="text-center text-sm font-semibold text-ink-2">
            {lastText}
            {s.winner === null && left <= 8 && myTurn ? ` · ${left}s` : ""}
          </p>
        </div>
        <ul className="flex flex-col gap-1.5" aria-label="Positions">
          {players
            .map((p, i) => ({ p, i }))
            .sort((a, b) => s.pos[b.i] - s.pos[a.i])
            .map(({ p, i }) =>
              p ? (
                <PlayerRow
                  key={p.id}
                  p={p}
                  active={s.turn === i && s.winner === null}
                  sub={`${s.climbs[i]} ladders · ${s.slides[i]} snakes`}
                  right={<span className={cn("font-display tabular text-lg font-extrabold", s.pos[i] === 100 && "text-accent-text")}>{s.pos[i] || "Start"}</span>}
                />
              ) : null,
            )}
        </ul>
      </aside>}
    </div>
  );
}
