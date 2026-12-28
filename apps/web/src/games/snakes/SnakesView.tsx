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
const SNAKE_COLORS = ["#3fbf78", "#ff786e", "#9a8afb", "#39b8ad", "#f3c65d"];

/**
 * Snakes & Ladders. You roll two dice and choose which one to use; the board
 * shows where each would take you. The server rolls and moves; this screen
 * walks each counter square by square, then plays the climb or the slide.
 */
export function SnakesView({ room, match }: { room: RoomState; match: SnakesMatch }) {
  const { t, lowData } = useSettings();
  const wide = useMedia("(min-width: 768px)");
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 200);
  const s = match.state;
  const players = s.seats.map((id) => room.players.find((p) => p.id === id));
  const meSeat = s.seats.findIndex((id) => room.players.find((p) => p.id === id)?.isYou);
  const myTurn = meSeat >= 0 && s.turn === meSeat && s.winner === null;

  // Shown positions, walked towards the server's positions.
  const [shown, setShown] = useState<number[]>(() => [...s.pos]);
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
    const timers: number[] = [];
    let step = 0;
    for (let sq = l.from + 1; sq <= l.landed; sq++) {
      const at = sq;
      timers.push(window.setTimeout(() => {
        setShown((p) => p.map((v, i) => (i === l.seat ? Math.max(at, 1) : v)));
        sfx.step();
      }, wait + step++ * 110));
    }
    timers.push(
      window.setTimeout(() => {
        if (l.via) l.via === "ladder" ? sfx.home() : sfx.capture();
        setShown([...s.pos]);
        setBusy(false);
      }, wait + step * 110 + (l.via ? 250 : 0)),
    );
    return () => {
      timers.forEach(clearTimeout);
      setShown([...s.pos]);
      setBusy(false);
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
  const choices = s.options && !settling ? s.options.map((d) => ({ d, ...Snakes.preview(s.pos[s.turn], d) })) : null;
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

  const ladders = Object.entries(Snakes.LADDERS).map(([a, b]) => {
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
  const snakes = Object.entries(Snakes.SNAKES).map(([a, b], i) => {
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
    : "Roll two dice, use one. First to 100 wins.";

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
        <svg viewBox="-12 -12 1024 1024" className="h-full w-full rounded-[18px] bg-[#242824] shadow-2" role="img" aria-label={`Snakes and Ladders board. ${players.map((p, i) => `${p?.name}: square ${s.pos[i]}`).join(", ")}`}>
          <g>{cells}</g>
          {ladders}
          {snakes}
          {choices?.map((c, i) => {
            if (c.bounced) return null;
            const [x, y] = xy(c.to);
            const same = choices[0].to === choices[1].to && i === 1;
            return (
              <g key={`c${i}`} transform={`translate(${x} ${y})`} data-choice={c.to}>
                <rect x={same ? -36 : -46} y={same ? -36 : -46} width={same ? 72 : 92} height={same ? 72 : 92} rx="16" fill="none" stroke={PICK_COLORS[i]} strokeWidth="9" className="anim-pulse" />
              </g>
            );
          })}
          {shown.map((pos, i) => {
            if (pos === 0) return null;
            const p = players[i];
            const same = shown.map((v, k) => [v, k] as const).filter(([v]) => v === pos);
            const idx = same.findIndex(([, k]) => k === i);
            const off = same.length > 1 ? (idx - (same.length - 1) / 2) * 22 : 0;
            const [x, y] = xy(pos);
            return (
              <g key={i} style={{ transform: `translate(${x + off}px, ${y + 12}px)`, transition: "transform 260ms cubic-bezier(.3,.7,.3,1)" }}>
                <ellipse cx="0" cy="22" rx="22" ry="8" fill="#242824" opacity="0.25" />
                <circle r="24" fill={`var(--p${p?.color ?? 1})`} stroke="#242824" strokeWidth="5" />
                <circle r="9" cx="-6" cy="-7" fill="#fff" opacity="0.45" />
                {s.turn === i && s.winner === null && <circle r="32" fill="none" stroke="#242824" strokeWidth="4" strokeDasharray="8 8" className="anim-spin" style={{ transformOrigin: "0 0", animationDuration: "6s" }} />}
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
