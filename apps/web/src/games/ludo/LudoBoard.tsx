import { useEffect, useRef, useState } from "react";
import { Ludo, type LudoMatch } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import type { Player } from "../../room/types";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { HOME_CELLS, SAFE_CELLS, START_CELLS, TRACK_CELLS, YARD_ORIGIN, tokenSpot, walkPath } from "./geometry";

const SEAT_VAR = ["var(--seat0)", "var(--seat1)", "var(--seat2)", "var(--seat3)"];
const STEP_MS = 125;
type Pos = Record<string, [number, number]>;

function targetPositions(s: Ludo.LudoState): Pos {
  const out: Pos = {};
  for (const seat of s.seats) s.tokens[seat].forEach((p, i) => (out[`${seat}-${i}`] = tokenSpot(seat, i, p)));
  return out;
}

/**
 * Animates tokens square by square when the server reports a move, then
 * sends captured tokens home. Any newer state arriving mid-walk snaps
 * everything into place, so the board can never drift from the server.
 */
function useAnimatedTokens(match: LudoMatch) {
  const s = match.state;
  const [pos, setPos] = useState<Pos>(() => targetPositions(s));
  const [walking, setWalking] = useState<string | null>(null);
  const lastTurnNo = useRef(s.turnNo);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const prevTurn = lastTurnNo.current;
    lastTurnNo.current = s.turnNo;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    const final = targetPositions(s);
    const mv = s.lastMove;
    if (s.lastEvent !== "move" || !mv || s.turnNo !== prevTurn + 1) {
      setPos(final);
      setWalking(null);
      return;
    }
    const key = `${mv.seat}-${mv.token}`;
    const steps = walkPath(mv.seat, mv.token, mv.from, mv.to);
    setWalking(key);
    // Everything except the mover and anyone it captured is already in place.
    setPos((cur) => {
      const n = { ...final };
      n[key] = cur[key] ?? final[key];
      for (const c of mv.captured) n[`${c.seat}-${c.token}`] = cur[`${c.seat}-${c.token}`] ?? final[`${c.seat}-${c.token}`];
      return n;
    });
    steps.forEach((spot, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setPos((cur) => ({ ...cur, [key]: spot }));
          sfx.step();
        }, (i + 1) * STEP_MS),
      );
    });
    const done = (steps.length + 1) * STEP_MS;
    timers.current.push(
      window.setTimeout(() => {
        if (mv.captured.length) sfx.capture();
        if (mv.to === Ludo.HOME) sfx.home();
        setPos(final);
        setWalking(null);
      }, done),
    );
  }, [s.turnNo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  return { pos, walking };
}

export function LudoBoard({ match, players, mySeat, onMove, movable }: { match: LudoMatch; players: Player[]; mySeat: number; onMove: (token: number) => void; movable: number[] }) {
  const s = match.state;
  const { pos, walking } = useAnimatedTokens(match);

  // Tokens that share a square are fanned out so each can be tapped.
  const groups = new Map<string, string[]>();
  for (const [key, [x, y]] of Object.entries(pos)) {
    const k = `${x.toFixed(2)},${y.toFixed(2)}`;
    groups.set(k, [...(groups.get(k) ?? []), key]);
  }
  const offsetOf = (key: string): [number, number, number] => {
    const [x, y] = pos[key];
    const g = groups.get(`${x.toFixed(2)},${y.toFixed(2)}`) ?? [key];
    if (g.length < 2) return [0, 0, 1];
    const i = g.indexOf(key);
    const a = (i / g.length) * Math.PI * 2;
    return [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.72];
  };

  const playerAt = (seat: number) => players.find((p) => p.id === match.seatPlayers[seat]);

  return (
    <div className="relative h-full w-full" style={{ perspective: 1400 }}>
      <svg viewBox="-0.3 -0.3 15.6 15.6" className="h-full w-full drop-shadow-[0_18px_30px_rgba(0,0,0,0.35)] md:[transform:rotateX(10deg)]" role="img" aria-label="Ludo board">
        <defs>
          <radialGradient id="ludo-shine" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0.05" />
            <stop offset="1" stopColor="#000" stopOpacity="0.32" />
          </radialGradient>
        </defs>
        <rect x={-0.3} y={-0.3} width={15.6} height={15.6} rx={0.6} fill="var(--surface-3)" />
        <rect x={0} y={0} width={15} height={15} rx={0.35} fill="var(--board-cell)" />

        {/* Yards */}
        {[0, 1, 2, 3].map((seat) => {
          const [ox, oy] = YARD_ORIGIN[seat];
          const active = s.seats.includes(seat);
          const turn = s.turn === seat && s.winner === null;
          return (
            <g key={seat} opacity={active ? 1 : 0.35}>
              <rect x={ox + 0.08} y={oy + 0.08} width={5.84} height={5.84} rx={0.45} fill={SEAT_VAR[seat]} />
              <rect x={ox + 0.9} y={oy + 0.9} width={4.2} height={4.2} rx={0.5} fill="var(--board-cell)" />
              {[0, 1, 2, 3].map((t) => {
                const [cx, cy] = [ox + [1.9, 4.1][t % 2], oy + [1.9, 4.1][Math.floor(t / 2)]];
                return <circle key={t} cx={cx} cy={cy} r={0.6} fill={SEAT_VAR[seat]} opacity={0.28} />;
              })}
              {turn && <rect x={ox + 0.08} y={oy + 0.08} width={5.84} height={5.84} rx={0.45} fill="none" stroke="var(--accent)" strokeWidth={0.22} className="anim-pulse" />}
            </g>
          );
        })}

        {/* Shared track */}
        {TRACK_CELLS.map(([c, r], i) => {
          const key = `${c},${r}`;
          const startSeat = START_CELLS.indexOf(key);
          return (
            <g key={i}>
              <rect x={c + 0.03} y={r + 0.03} width={0.94} height={0.94} rx={0.12} fill={startSeat >= 0 ? SEAT_VAR[startSeat] : "var(--board-cell)"} stroke="var(--board-line)" strokeWidth={0.04} />
              {SAFE_CELLS.has(key) && startSeat < 0 && <Star x={c + 0.5} y={r + 0.5} />}
            </g>
          );
        })}
        {/* Home columns */}
        {HOME_CELLS.map((cells, seat) =>
          cells.map(([c, r], i) => <rect key={`${seat}-${i}`} x={c + 0.03} y={r + 0.03} width={0.94} height={0.94} rx={0.12} fill={SEAT_VAR[seat]} stroke="var(--board-line)" strokeWidth={0.04} />),
        )}
        {/* Centre */}
        <g>
          <path d="M6 6L7.5 7.5L6 9Z" fill={SEAT_VAR[0]} />
          <path d="M6 6L9 6L7.5 7.5Z" fill={SEAT_VAR[1]} />
          <path d="M9 6L9 9L7.5 7.5Z" fill={SEAT_VAR[2]} />
          <path d="M6 9L9 9L7.5 7.5Z" fill={SEAT_VAR[3]} />
          <circle cx={7.5} cy={7.5} r={0.42} fill="var(--board-cell)" />
        </g>

        {/* Tokens */}
        {s.seats.flatMap((seat) =>
          s.tokens[seat].map((progress, t) => {
            const key = `${seat}-${t}`;
            const at = pos[key];
            if (!at) return null;
            const [dx, dy, scale] = offsetOf(key);
            const canMove = seat === mySeat && movable.includes(t) && !walking;
            return (
              <g
                key={key}
                style={{ transform: `translate(${at[0] + dx}px, ${at[1] + dy}px)`, transition: `transform ${walking === key ? STEP_MS - 15 : 260}ms cubic-bezier(0.3, 0.7, 0.3, 1)` }}
                className={cn(canMove && "cursor-pointer")}
                onClick={canMove ? () => onMove(t) : undefined}
                role={canMove ? "button" : undefined}
                tabIndex={canMove ? 0 : undefined}
                aria-label={canMove ? `Move token ${t + 1}` : `${playerAt(seat)?.name ?? "Token"} token ${t + 1}${progress === Ludo.HOME ? ", home" : progress === Ludo.YARD ? ", in the yard" : ""}`}
                data-token={key}
                data-movable={canMove ? "1" : undefined}
                onKeyDown={(e) => {
                  if (canMove && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onMove(t);
                  }
                }}
              >
                <g style={{ transform: `scale(${scale})`, transition: "transform 200ms" }}>
                  {canMove && <circle r={0.55} fill="none" stroke="var(--accent)" strokeWidth={0.12} className="anim-pulse" />}
                  {canMove && <circle r={0.75} fill="transparent" />}
                  {/* A turned wooden pawn, lit from the top left: body, shine, raised knob. */}
                  <ellipse cx={0.06} cy={0.24} rx={0.38} ry={0.16} fill="#000" opacity={0.28} />
                  <circle r={0.37} fill={SEAT_VAR[seat]} stroke="rgba(0,0,0,0.45)" strokeWidth={0.045} />
                  <circle r={0.37} fill="url(#ludo-shine)" />
                  <circle r={0.27} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth={0.03} />
                  <circle cy={-0.03} r={0.17} fill={SEAT_VAR[seat]} stroke="rgba(0,0,0,0.35)" strokeWidth={0.03} />
                  <circle cy={-0.03} r={0.17} fill="url(#ludo-shine)" />
                  <ellipse cx={-0.1} cy={-0.14} rx={0.08} ry={0.045} fill="#fff" opacity={0.7} transform="rotate(-30 -0.1 -0.14)" />
                </g>
              </g>
            );
          }),
        )}
      </svg>

      {/* Player name tags on the outer band of each yard, clear of the tokens */}
      {s.seats.map((seat) => {
        const p = playerAt(seat);
        if (!p) return null;
        const [ox, oy] = YARD_ORIGIN[seat];
        const home = s.tokens[seat].filter((x) => x === Ludo.HOME).length;
        const y = seat < 2 ? oy + 0.5 : oy + 5.5;
        return (
          <div
            key={seat}
            className="pointer-events-none absolute flex max-w-[34%] -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-[#242824]/88 py-0.5 pr-2 pl-0.5"
            style={{ left: `${((ox + 3 + 0.3) / 15.6) * 100}%`, top: `${((y + 0.3) / 15.6) * 100}%` }}
          >
            <Avatar face={p.face} color={p.color} size={18} dimmed={p.connection !== "online" && !p.isBot} />
            <span className="truncate text-[10px] font-bold text-[#f5f3ed] sm:text-xs">
              {p.isYou ? "You" : p.name}
              {home > 0 ? ` · ${home} home` : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Star({ x, y }: { x: number; y: number }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.14 : 0.32;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(x + Math.cos(a) * r).toFixed(3)},${(y + Math.sin(a) * r).toFixed(3)}`);
  }
  return <polygon points={pts.join(" ")} fill="none" stroke="var(--ink-3)" strokeWidth={0.06} strokeLinejoin="round" />;
}
