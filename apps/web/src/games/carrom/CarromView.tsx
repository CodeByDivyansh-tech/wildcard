import { useCallback, useEffect, useRef, useState } from "react";
import * as Carrom from "@toli/shared/games/carrom";
import { Button } from "../../design/Button";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { CarromMatch, RoomState } from "../../room/types";
import { PlayerRow, StatusPill, TimeBar } from "../common";
import { FitBox } from "../../design/GameShell";
import { boardImage, piece } from "./carromArt";
import { useMedia } from "../../lib/useMedia";

const S = Carrom.SIZE;
const C = Carrom.C;
const M = 34; // wooden frame around the playing surface
type Disc = Carrom.Disc;

/**
 * Carrom. The server runs the physics; this screen replays the very same
 * shot (shared deterministic code, same rounded start) to animate it, then
 * snaps to the server's result. The board turns so your baseline is at the
 * bottom. Aim by dragging back from the striker like a slingshot, or with
 * the sliders.
 */
export function CarromView({ room, match }: { room: RoomState; match: CarromMatch }) {
  const { t, lowData } = useSettings();
  const client = useRoomClient();
  const now = useServerNow(room.clockOffset, 250);
  const s = match.state;
  const canvas = useRef<HTMLCanvasElement>(null);
  const meSeat = s.seats.findIndex((id) => room.players.find((p) => p.id === id)?.isYou);
  const mySide = meSeat >= 0 ? s.sides[meSeat] : 0;
  const myTurn = meSeat >= 0 && s.turn === meSeat && s.winner === null;
  const players = s.seats.map((id) => room.players.find((p) => p.id === id));

  const [pos, setPos] = useState(0);
  const [angle, setAngle] = useState(0);
  const [power, setPower] = useState(0.6);
  const [fine, setFine] = useState(false);
  const wide = useMedia("(min-width: 768px)");
  const [animating, setAnimating] = useState(false);
  const frames = useRef<Float32Array[] | null>(null);
  const frameAt = useRef(0);
  const replayFrom = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(s.turnNo);
  const dragging = useRef<null | "aim" | "slide">(null);

  const ok = myTurn && Carrom.placementOk(s, s.sides[s.turn], pos);

  /* -------- replay the last shot when a new one arrives -------- */
  useEffect(() => {
    if (s.turnNo === lastTurn.current) return;
    lastTurn.current = s.turnNo;
    const l = s.last;
    if (!l) return;
    sfx.strike(l.shot.power);
    if (lowData) return;
    const sim = Carrom.simulate(Carrom.discsFromStart(l.start), s.sides[l.seat], l.shot, 2);
    frames.current = sim.frames ?? null;
    frameAt.current = 0;
    setAnimating(true);
    let pocketSound = 0;
    let raf = 0;
    let lastClick = 0;
    const t0 = performance.now();
    replayFrom.current = t0;
    const n = sim.frames?.[0]?.length ? sim.frames[0].length / 2 : 0;
    const total = sim.frames?.length ?? 0;
    const tick = () => {
      // Time-based (frames are 1/60 s apart), so the replay runs at the same speed on any screen.
      const prev = frameAt.current;
      frameAt.current = Math.floor(((performance.now() - t0) / 1000) * 60);
      // Replay progress (frames shown / total), read by the browser tests to check the speed on any screen.
      rootRef.current?.setAttribute("data-replay", `${Math.min(frameAt.current, total)}/${total}`);
      const pocketed = sim.pocketed.filter((p) => p.step <= frameAt.current * 2).length;
      if (pocketed > pocketSound) {
        pocketSound = pocketed;
        sfx.drop();
      }
      // A click when two pieces meet.
      const fr = frames.current;
      if (fr && frameAt.current < fr.length && frameAt.current > prev && performance.now() - lastClick > 70) {
        const a = fr[frameAt.current], b = fr[Math.max(0, frameAt.current - 1)];
        const lim = (2 * Carrom.COIN_R + 2) ** 2;
        outer: for (let i = 0; i < n; i++)
          for (let j = i + 1; j < n; j++) {
            const d = (a[i * 2] - a[j * 2]) ** 2 + (a[i * 2 + 1] - a[j * 2 + 1]) ** 2;
            const e = (b[i * 2] - b[j * 2]) ** 2 + (b[i * 2 + 1] - b[j * 2 + 1]) ** 2;
            if (d < lim * (i === 0 ? 1.5 : 1) && e >= lim * (i === 0 ? 1.5 : 1)) {
              sfx.click(1);
              lastClick = performance.now();
              break outer;
            }
          }
      }
      if (!frames.current || frameAt.current >= frames.current.length) {
        rootRef.current?.removeAttribute("data-replay");
        frames.current = null;
        setAnimating(false);
        if (l.foul) sfx.bad();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      rootRef.current?.removeAttribute("data-replay");
      frames.current = null;
      setAnimating(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.turnNo]);

  useEffect(() => {
    if (myTurn) {
      sfx.turn();
      setAngle(0);
    }
  }, [myTurn]);

  /* -------- drawing -------- */
  const draw = useCallback(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth;
    if (cv.width !== Math.round(w * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(w * dpr);
    }
    const k = (w * dpr) / (S + 2 * M);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, S + 2 * M, S + 2 * M);
    ctx.translate(M + C, M + C);
    ctx.rotate((-mySide * Math.PI) / 2);
    ctx.translate(-C, -C);

    // Board (cached per size; it is symmetric, so the turn for your side doesn't change it)
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate((w * dpr) / 2, (w * dpr) / 2);
    ctx.rotate((-mySide * Math.PI) / 2);
    ctx.translate(-(w * dpr) / 2, -(w * dpr) / 2);
    ctx.drawImage(boardImage(k), 0, 0);
    ctx.restore();

    // Discs: replay frame, or the server state
    const all = frames.current;
    let f: ArrayLike<number> | undefined;
    if (all?.length) {
      // Between two saved positions, so the pieces glide on any screen.
      const at = Math.max(0, ((performance.now() - replayFrom.current) / 1000) * 60);
      const i = Math.min(Math.floor(at), all.length - 1);
      const a = all[i], b = all[Math.min(i + 1, all.length - 1)], part = Math.min(1, at - i);
      f = a.map((x, k) => (Number.isNaN(b[k]) ? x : x + (b[k] - x) * part));
    }
    const discs: Disc[] = s.discs.map((d, i) => (f ? { ...d, x: f[i * 2], y: f[i * 2 + 1], on: !Number.isNaN(f[i * 2]) } : d));
    for (const d of discs) {
      if (!d.on || d.id === 0) continue;
      piece(ctx, d.x, d.y, d.kind);
    }
    // Striker: animated, or placed for the shooter
    const strikerOnBoard = f && !Number.isNaN(f[0]);
    if (strikerOnBoard) piece(ctx, f![0], f![1], "s");
    else if (s.winner === null && !animating) {
      const side = s.sides[s.turn];
      const showPos = myTurn ? pos : 0;
      const sp = Carrom.strikerSpot(side, showPos);
      const valid = !myTurn || ok;
      piece(ctx, sp.x, sp.y, "s", valid ? "#315c45" : "#c4302c", myTurn ? 1 : 0.55);
      if (myTurn) {
        // Aim guide
        const dx = sp.fx * Math.cos(angle) - sp.fy * Math.sin(angle);
        const dy = sp.fx * Math.sin(angle) + sp.fy * Math.cos(angle);
        const len = 80 + power * 260;
        ctx.setLineDash([10, 10]);
        ctx.strokeStyle = "rgba(36,40,36,0.75)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(sp.x + dx * 26, sp.y + dy * 26);
        ctx.lineTo(sp.x + dx * len, sp.y + dy * len);
        ctx.stroke();
        ctx.setLineDash([]);
        // Power arc behind the striker
        ctx.strokeStyle = power > 0.8 ? "#e58a42" : "#315c45";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(sp.x - dx * 26, sp.y - dy * 26);
        ctx.lineTo(sp.x - dx * (26 + power * 70), sp.y - dy * (26 + power * 70));
        ctx.stroke();
      }
    }
  }, [s, mySide, myTurn, pos, angle, power, ok, animating]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [draw]);

  /* -------- pointer: slide the striker, or pull back to aim -------- */
  const toBoard = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * (S + 2 * M) - M - C;
    let y = ((e.clientY - r.top) / r.height) * (S + 2 * M) - M - C;
    for (let i = 0; i < mySide; i++) [x, y] = [-y, x]; // undo the view rotation
    return { x: x + C, y: y + C };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!myTurn || animating) return;
    const p = toBoard(e);
    const sp = Carrom.strikerSpot(s.sides[s.turn], pos);
    const d = Math.hypot(p.x - sp.x, p.y - sp.y);
    // Near the baseline (but not on the striker): slide. On or behind the striker: aim.
    const along = (p.x - sp.x) * sp.fy * -1 + (p.y - sp.y) * sp.fx; // sideways distance
    const ahead = (p.x - sp.x) * sp.fx + (p.y - sp.y) * sp.fy;
    dragging.current = d < 60 || ahead < -10 ? "aim" : Math.abs(ahead) < 40 && Math.abs(along) < 300 ? "slide" : null;
    if (dragging.current) (e.target as Element).setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const p = toBoard(e);
    const side = s.sides[s.turn];
    if (dragging.current === "slide") {
      const a = Carrom.strikerSpot(side, -1), b = Carrom.strikerSpot(side, 1);
      const tt = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
      setPos(Math.round(Math.max(-1, Math.min(1, tt * 2 - 1)) * 100) / 100);
    } else {
      const sp = Carrom.strikerSpot(side, pos);
      const bx = sp.x - p.x, by = sp.y - p.y; // pulled back: shot goes the other way
      const dist = Math.hypot(bx, by);
      if (dist < 8) return;
      const cross = sp.fx * by - sp.fy * bx;
      const dot = sp.fx * bx + sp.fy * by;
      const a = Math.atan2(cross, dot);
      setAngle(Math.max(-1.45, Math.min(1.45, a)));
      setPower(Math.max(0.05, Math.min(1, dist / 220)));
    }
  };
  const onUp = () => {
    dragging.current = null;
  };

  const shoot = () => {
    if (!ok || animating) return sfx.bad();
    client.send("carrom.shot", { shot: { pos, angle, power }, turnNo: s.turnNo });
  };

  const teamName = (t: number) => (t === 0 ? "White" : "Black");
  const myTeam = meSeat >= 0 ? s.teams[meSeat] : null;
  const turnP = players[s.turn];
  const l = s.last;

  const status =
    s.winner !== null ? (
      <StatusPill tone="accent">{s.winner === "draw" ? "It's a draw" : `${teamName(s.winner)} wins!`}</StatusPill>
    ) : animating ? (
      <StatusPill>Shot in play…</StatusPill>
    ) : myTurn ? (
      <StatusPill tone="accent">
        {t("yourTurn")} · {teamName(myTeam!)}
      </StatusPill>
    ) : (
      <StatusPill>{turnP?.isBot ? `${turnP.name} is lining up…` : `${turnP?.name}'s turn`}</StatusPill>
    );
  const sliders = (
    <div className="flex flex-col gap-2.5">
      <Slider label="Striker position" value={pos} min={-1} max={1} step={0.02} onChange={setPos} display={ok ? "" : "blocked"} testid="carrom-pos" />
      <Slider label="Aim" value={angle} min={-1.45} max={1.45} step={0.01} onChange={setAngle} display={`${Math.round((angle * 180) / Math.PI)}°`} testid="carrom-aim" />
      <Slider label="Power" value={power} min={0.05} max={1} step={0.01} onChange={setPower} display={`${Math.round(power * 100)}%`} testid="carrom-power" />
    </div>
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-5 md:px-5 md:py-4" data-testid="carrom-view" ref={rootRef} data-turn={s.turn} data-turn-no={s.turnNo} data-coins={`${Carrom.coinsLeft(s, 0)},${Carrom.coinsLeft(s, 1)}`} data-queen={s.queen.owner ?? ""} data-winner={s.winner ?? ""} data-my-turn={myTurn && !animating ? "1" : "0"}>
      {/* Phones: a slim score bar above the board. */}
      {!wide && <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
        {[0, 1].map((team) => (
          <span key={team} className={cn("flex h-9 items-center gap-1.5 rounded-full border px-2.5 text-sm font-bold", myTeam === team ? "border-accent bg-accent-soft" : "border-line bg-surface")}>
            <span className="h-3 w-3 rounded-full border border-[#242824]" style={{ background: team === 0 ? "#fbf6e9" : "#3a3226" }} />
            <span className="tabular">{9 - Carrom.coinsLeft(s, team)}/9</span>
            {s.queen.owner === team && <span className="text-xs text-marigold-text">+Q</span>}
          </span>
        ))}
        <span className="ml-auto min-w-0 truncate">{status}</span>
      </div>}

      <div className="flex min-h-0 flex-1 flex-col px-2 py-2 md:p-0">
        <FitBox ratio={1} max={760} testId="carrom-fit">
          <canvas
            ref={canvas}
            className={cn("block h-full w-full touch-none rounded-[20px] shadow-2", myTurn && !animating ? "cursor-crosshair" : "")}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            role="img"
            aria-label={`Carrom board. White has ${Carrom.coinsLeft(s, 0)} coins left, black ${Carrom.coinsLeft(s, 1)}.`}
          />
        </FitBox>
      </div>

      {/* Phones: one compact shot bar. Wider screens: the side panel below. */}
      {!wide && <div className="safe-bottom shrink-0 border-t border-line bg-surface px-3 pt-2 pb-2">
        {s.coverDue && myTurn && <p className="mb-2 rounded-[10px] bg-marigold-soft px-3 py-1.5 text-center text-sm font-bold text-marigold-text">Cover the queen: pocket one of yours now!</p>}
        {myTurn && !animating ? (
          <div className="flex flex-col gap-2" data-testid="carrom-controls">
            {fine && sliders}
            <div className="flex items-center gap-2">
              <button className="press h-12 shrink-0 rounded-[14px] border border-line bg-surface-2 px-3 text-sm font-bold" aria-expanded={fine} onClick={() => setFine((f) => !f)} data-testid="carrom-fine">
                {fine ? "Done" : "Fine-tune"}
              </button>
              <span className="tabular w-14 shrink-0 text-center text-sm font-bold text-ink-2" aria-label="Power">{Math.round(power * 100)}%</span>
              <Button variant="primary" size="lg" full disabled={!ok} onClick={shoot} data-testid="carrom-shoot">
                {ok ? t("shoot") : "Coin in the way"}
              </Button>
            </div>
            {!fine && <p className="text-center text-xs text-ink-3">Drag along your baseline to move the striker. Pull back from it to aim and set power.</p>}
          </div>
        ) : (
          l && (
            <p className="py-2 text-center text-sm font-semibold text-ink-2" data-testid="carrom-last">
              {players[l.seat]?.isYou ? "You" : players[l.seat]?.name}: {l.events.length ? l.events.join(", ") : "nothing pocketed"}
              {l.again && !l.foul ? " · shoots again" : ""}
            </p>
          )
        )}
        {s.winner === null && (
          <div className="mt-1.5">
            <TimeBar deadline={match.turnDeadline} now={now} total={30_000} />
          </div>
        )}
      </div>}

      {wide && <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-4 [@media(max-height:480px)]:gap-1.5 [@media(max-height:480px)]:p-3">
          <div className="text-center" aria-live="polite">
            {status}
          </div>
          {s.coverDue && myTurn && <p className="rounded-[12px] bg-marigold-soft px-3 py-2 text-center text-sm font-bold text-marigold-text">Cover the queen: pocket one of yours now!</p>}
          {myTurn && !animating && (
            <div className="flex flex-col gap-3" data-testid="carrom-controls">
              {sliders}
              <Button variant="primary" size="lg" full disabled={!ok} onClick={shoot} data-testid="carrom-shoot">
                {ok ? t("shoot") : "Move the striker: a coin is in the way"}
              </Button>
              <p className="text-xs text-ink-3 [@media(max-height:480px)]:hidden">Drag along your baseline to slide the striker, or pull back from it to aim and set power.</p>
            </div>
          )}
          {s.winner === null && <TimeBar deadline={match.turnDeadline} now={now} total={30_000} />}
          {l && (
            <p className="text-center text-sm font-semibold text-ink-2" data-testid="carrom-last">
              {players[l.seat]?.isYou ? "You" : players[l.seat]?.name}: {l.events.length ? l.events.join(", ") : "nothing pocketed"}
              {l.again && !l.foul ? " · shoots again" : ""}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((team) => (
            <div key={team} className={cn("rounded-[16px] border-2 p-3 text-center", myTeam === team ? "border-accent" : "border-line", "bg-surface")}>
              <div className="flex items-center justify-center gap-1.5 text-sm font-bold">
                <span className="h-3.5 w-3.5 rounded-full border-2 border-[#242824]" style={{ background: team === 0 ? "#fbf6e9" : "#3a3226" }} />
                {teamName(team)}
              </div>
              <div className="font-display tabular text-2xl font-extrabold">{9 - Carrom.coinsLeft(s, team)}/9</div>
              <div className="text-xs font-semibold text-ink-3">{s.queen.owner === team ? "+ queen" : " "}</div>
            </div>
          ))}
        </div>
        <ul className="flex flex-col gap-1.5">
          {players.map((p, i) =>
            p ? <PlayerRow key={p.id} p={p} active={s.turn === i && s.winner === null} sub={`${teamName(s.teams[i])}${s.seats.length === 4 ? " team" : ""}`} /> : null,
          )}
        </ul>
      </aside>}
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, display, testid }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; display: string; testid: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-sm font-semibold">
        {label}
        <span className={cn("tabular text-ink-3", display === "blocked" && "text-danger")}>{display}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-[var(--accent)]" data-testid={testid} />
    </label>
  );
}

