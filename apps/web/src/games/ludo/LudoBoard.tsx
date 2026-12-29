import { useEffect, useRef, useState } from "react";
import { Ludo, type LudoMatch } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import type { Player } from "../../room/types";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { Pawn, seatPawn, usePicture } from "../../design/pictures";
import { HOME_CELLS, SAFE_CELLS, START_CELLS, TRACK_CELLS, YARD_ORIGIN, tokenSpot, walkPath } from "./geometry";

const SEAT_VAR = ["var(--seat0)", "var(--seat1)", "var(--seat2)", "var(--seat3)"];
const STEP_MS = 125;
/** Width of the wooden frame round the 15 × 15 squares. */
const EDGE = 0.42;
const SIDE = 15 + 2 * EDGE;
/** Where pawns that share a square stand, back row first. */
const TOGETHER: Record<number, Array<[number, number]>> = {
  2: [[-0.21, 0], [0.21, 0]],
  3: [[-0.21, -0.13], [0.21, -0.13], [0, 0.17]],
  4: [[-0.21, -0.14], [0.21, -0.14], [-0.21, 0.17], [0.21, 0.17]],
};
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
  const [hop, setHop] = useState(0);
  const [burst, setBurst] = useState<{ id: number; at: [number, number]; seat: number } | null>(null);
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
          setHop((n) => n + 1);
          sfx.step();
        }, (i + 1) * STEP_MS),
      );
    });
    const done = (steps.length + 1) * STEP_MS;
    timers.current.push(
      window.setTimeout(() => {
        if (mv.captured.length || mv.to === Ludo.HOME) setBurst({ id: s.turnNo, at: steps[steps.length - 1] ?? final[key], seat: mv.captured[0]?.seat ?? mv.seat });
        if (mv.captured.length) sfx.capture();
        if (mv.to === Ludo.HOME) sfx.home();
        setPos(final);
        setWalking(null);
      }, done),
    );
  }, [s.turnNo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  return { pos, walking, hop, burst };
}

export function LudoBoard({ match, players, mySeat, onMove, movable }: { match: LudoMatch; players: Player[]; mySeat: number; onMove: (token: number) => void; movable: number[] }) {
  const s = match.state;
  const { pos, walking, hop, burst } = useAnimatedTokens(match);
  const photo = usePicture("ludo");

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
    const [sx, sy] = (TOGETHER[Math.min(4, g.length)] ?? TOGETHER[4])[g.indexOf(key) % 4];
    return [sx, sy, 0.72];
  };

  const playerAt = (seat: number) => players.find((p) => p.id === match.seatPlayers[seat]);

  return (
    <div className="relative h-full w-full">
      <svg viewBox={`${-EDGE} ${-EDGE} ${SIDE} ${SIDE}`} className="h-full w-full drop-shadow-[0_14px_22px_rgba(0,0,0,0.32)]" role="img" aria-label="Ludo board">
        {photo ? <image href="/boards/ludo.webp" x={-EDGE} y={-EDGE} width={SIDE} height={SIDE} /> : <PlainBoard />}

        {/* Whose turn it is, and the corners nobody plays */}
        {[0, 1, 2, 3].map((seat) => {
          const [ox, oy] = YARD_ORIGIN[seat];
          if (!s.seats.includes(seat)) return <rect key={seat} x={ox + 0.05} y={oy + 0.05} width={5.9} height={5.9} rx={0.32} fill="#e9dcc0" opacity={0.66} />;
          if (s.turn !== seat || s.winner !== null) return null;
          return (
            <g key={seat} fill="none" className="anim-pulse">
              <rect x={ox + 0.14} y={oy + 0.14} width={5.72} height={5.72} rx={0.3} stroke="#1c120a" strokeOpacity={0.5} strokeWidth={0.3} />
              <rect x={ox + 0.14} y={oy + 0.14} width={5.72} height={5.72} rx={0.3} stroke="#fff6dc" strokeWidth={0.18} />
            </g>
          );
        })}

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
                <g style={{ transform: `scale(${progress === Ludo.HOME && walking !== key ? 0.56 : scale})`, transition: "transform 200ms", ["--hop" as string]: "-0.26px" }}>
                  {canMove && (
                    <g className="anim-pulse" fill="none">
                      <ellipse cy={0.18} rx={0.5} ry={0.4} stroke="#1c120a" strokeOpacity={0.55} strokeWidth={0.17} />
                      <ellipse cy={0.18} rx={0.5} ry={0.4} stroke="#fff6dc" strokeWidth={0.1} />
                    </g>
                  )}
                  {canMove && <circle r={0.75} fill="transparent" />}
                  <g className={walking === key ? (hop % 2 ? "anim-hop-a" : "anim-hop-b") : undefined}>
                    <Pawn index={seatPawn(seat)} size={1.06} plain={SEAT_VAR[seat]} />
                  </g>
                </g>
              </g>
            );
          }),
        )}
        {burst && (
          <g key={burst.id} transform={`translate(${burst.at[0]} ${burst.at[1]})`} pointerEvents="none">
            <Burst colour={SEAT_VAR[burst.seat]} />
          </g>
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
            style={{ left: `${((ox + 3 + EDGE) / SIDE) * 100}%`, top: `${((y + EDGE) / SIDE) * 100}%` }}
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

/** The board drawn in flat colours, shown until its picture has arrived. */
function PlainBoard() {
  return (
    <g>
        <rect x={-EDGE} y={-EDGE} width={SIDE} height={SIDE} rx={0.5} fill="#4a2817" />
        <rect x={0} y={0} width={15} height={15} rx={0.35} fill="var(--board-cell)" />

        {/* Yards */}
        {[0, 1, 2, 3].map((seat) => {
          const [ox, oy] = YARD_ORIGIN[seat];
          return (
            <g key={seat}>
              <rect x={ox + 0.08} y={oy + 0.08} width={5.84} height={5.84} rx={0.45} fill={SEAT_VAR[seat]} />
              <rect x={ox + 0.9} y={oy + 0.9} width={4.2} height={4.2} rx={0.5} fill="var(--board-cell)" />
              {[0, 1, 2, 3].map((t) => {
                const [cx, cy] = [ox + [1.9, 4.1][t % 2], oy + [1.9, 4.1][Math.floor(t / 2)]];
                return <circle key={t} cx={cx} cy={cy} r={0.6} fill={SEAT_VAR[seat]} opacity={0.28} />;
              })}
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
    </g>
  );
}

/** A quick ring of sparks where a pawn was sent home, or got home. */
function Burst({ colour }: { colour: string }) {
  return (
    <g className="anim-burst" aria-hidden>
      <circle r={0.95} fill="none" stroke="#fff6dc" strokeWidth={0.12} />
      <circle r={0.78} fill="none" stroke={colour} strokeWidth={0.1} />
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2, r = i % 2 ? 1.25 : 1.05;
        return <circle key={i} cx={Math.cos(a) * r} cy={Math.sin(a) * r} r={i % 2 ? 0.07 : 0.1} fill={i % 2 ? "#fff6dc" : colour} />;
      })}
    </g>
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
