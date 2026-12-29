import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as Pool from "@toli/shared/games/pool";
import { Icon } from "../../design/Icon";
import { cn } from "../../lib/cn";
import { buzz } from "../../lib/motion";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { PoolRenderer, toScreen, toTable, type View } from "./render";

type Ball = Pool.Ball;
export interface Replay {
  key: number;
  start: Ball[];
  shot: Pool.Shot;
}

/**
 * The playable table: canvas, aiming, ball in hand, cue stick, spin and the
 * pull-to-shoot power bar. Used by online/computer matches and practice.
 *
 * Controls
 * - Aim: press and drag anywhere on the cloth; the cue points at your finger.
 *   ‹ › nudge the aim a fraction of a degree (hold to keep turning).
 * - Power: drag the bar; let go to shoot. Drag back to zero to cancel.
 * - Spin: tap the cue-ball button and pick where the tip hits.
 * - Ball in hand: drag the cue ball.
 * - Keyboard: ← → aim (Shift = faster), ↑ ↓ power, Space shoots.
 */
export function PoolTable({
  balls,
  replay,
  onReplayDone,
  canShoot,
  ballInHand,
  kitchen,
  legal,
  onShoot,
  status,
  top,
}: {
  balls: Ball[];
  replay: Replay | null;
  onReplayDone?: () => void;
  canShoot: boolean;
  ballInHand: boolean;
  kitchen: boolean;
  legal: number[];
  onShoot: (shot: Pool.Shot) => void;
  status: ReactNode;
  top?: ReactNode;
}) {
  const { lowData } = useSettings();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<PoolRenderer | null>(null);
  const shown = useRef<Ball[]>(balls);
  const doneRef = useRef(onReplayDone);
  doneRef.current = onReplayDone;
  const anim = useRef<{ frames: Float32Array[]; ids: number[]; t0: number; pocketed: Pool.SimResult["pocketed"]; dropped: Set<number>; key: number } | null>(null);
  const [animating, setAnimating] = useState(false);
  const cueBall = balls.find((b) => b.id === 0)!;
  const [aim, setAim] = useState<[number, number]>(() => initialAim(balls));
  const [power, setPower] = useState(0);
  const [spin, setSpin] = useState({ a: 0, b: 0 });
  const [spinOpen, setSpinOpen] = useState(false);
  const [place, setPlace] = useState<{ x: number; y: number }>(() => defaultSpot(balls, kitchen));
  const mode = useRef<null | "aim" | "place">(null);
  const live = canShoot && !animating;
  const cuePos = ballInHand ? place : { x: cueBall.x, y: cueBall.y };
  const placeOk = !ballInHand || okSpot(balls, place.x, place.y, kitchen);

  // New turn: sensible default aim and cue spot.
  const turnKey = `${canShoot}:${ballInHand}:${replay?.key ?? 0}`;
  useEffect(() => {
    if (!canShoot) return;
    setPower(0);
    if (ballInHand) setPlace(defaultSpot(balls, kitchen));
    setAim(initialAim(balls, ballInHand ? defaultSpot(balls, kitchen) : undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey]);

  /* ---------------------------------------------- replay of the last shot */
  // Only shots that arrive while this screen is open are replayed (not the one before you joined).
  const seenKey = useRef(replay?.key ?? -1);
  useEffect(() => {
    if (!replay) {
      shown.current = balls;
      return;
    }
    if (replay.key === seenKey.current) return;
    seenKey.current = replay.key;
    if (lowData) {
      shown.current = balls;
      onReplayDone?.();
      return;
    }
    const sim = Pool.simulate(replay.start, replay.shot, 8);
    anim.current = { frames: sim.frames!, ids: replay.start.map((b) => b.id), t0: performance.now(), pocketed: sim.pocketed, dropped: new Set(), key: replay.key };
    setAnimating(true);
    sfx.strike(replay.shot.power);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay?.key]);

  useEffect(() => {
    if (!animating) shown.current = balls;
  }, [balls, animating]);

  /* ----------------------------------------------------------- draw loop */
  const state = useRef({ live, aim, power, spin, cuePos, ballInHand, placeOk, legal, balls });
  state.current = { live, aim, power, spin, cuePos, ballInHand, placeOk, legal, balls };

  useLayoutEffect(() => {
    const cv = canvas.current!, box = wrap.current!;
    renderer.current = new PoolRenderer(cv);
    const size = () => {
      renderer.current!.resize(box.clientWidth, box.clientHeight);
      // Public drawing transform (table mm → screen px), for accessibility tooling and browser tests.
      const v = renderer.current!.view;
      cv.dataset.view = JSON.stringify({ portrait: v.portrait, scale: v.scale, ox: v.ox, oy: v.oy });
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(box);
    let raf = 0;
    let lastClick = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const r = renderer.current!;
      let list = shown.current;
      const a = anim.current;
      if (a) {
        const at = ((performance.now() - a.t0) / 1000) * 62.5;
        const idx = Math.min(a.frames.length - 1, Math.floor(at));
        const f = a.frames[idx];
        const prev = idx > 0 ? a.frames[idx - 1] : f;
        // Between two saved positions, so the balls glide on any screen.
        const to = a.frames[Math.min(idx + 1, a.frames.length - 1)], part = Math.min(1, at - idx);
        const mix = (k: number) => (Number.isNaN(to[k]) ? f[k] : f[k] + (to[k] - f[k]) * part);
        list = a.ids.map((id, i) => ({ id, x: mix(i * 2), y: mix(i * 2 + 1), on: !Number.isNaN(f[i * 2]) }));
        // Pocket drops and clicks, from the frames themselves.
        for (const p of a.pocketed) {
          if (a.dropped.has(p.id) || p.step > idx * 8) continue;
          a.dropped.add(p.id);
          const i = a.ids.indexOf(p.id);
          let k = Math.max(0, idx - 1);
          while (k > 0 && Number.isNaN(a.frames[k][i * 2])) k--;
          r.drop(p.id, a.frames[k][i * 2], a.frames[k][i * 2 + 1], p.pocket);
          sfx.drop();
          buzz(8);
        }
        if (performance.now() - lastClick > 70) {
          outer: for (let i = 0; i < a.ids.length; i++)
            for (let j = i + 1; j < a.ids.length; j++) {
              const dx = f[i * 2] - f[j * 2], dy = f[i * 2 + 1] - f[j * 2 + 1];
              const px = prev[i * 2] - prev[j * 2], py = prev[i * 2 + 1] - prev[j * 2 + 1];
              const lim = (2 * Pool.R + 3) ** 2;
              if (dx * dx + dy * dy < lim && px * px + py * py >= lim) {
                const sp = Math.sqrt((f[i * 2] - prev[i * 2]) ** 2 + (f[i * 2 + 1] - prev[i * 2 + 1]) ** 2);
                sfx.click(sp / 60);
                lastClick = performance.now();
                break outer;
              }
            }
        }
        if (idx >= a.frames.length - 1) {
          anim.current = null;
          shown.current = state.current.balls;
          list = shown.current;
          setAnimating(false);
          doneRef.current?.();
        }
      }
      r.advance(list);
      const st = state.current;
      const drawn = st.ballInHand && st.live ? list.map((b) => (b.id === 0 ? { ...b, ...st.cuePos, on: true } : b)) : list;
      r.draw(drawn, st.live ? (ctx, v) => drawAim(ctx, v, drawn, st) : undefined);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------------------------------- table pointer */
  const tablePoint = (e: React.PointerEvent) => {
    const rc = canvas.current!.getBoundingClientRect();
    return toTable(renderer.current!.view, e.clientX - rc.left, e.clientY - rc.top);
  };
  const onDown = (e: React.PointerEvent) => {
    if (!live) return;
    const [x, y] = tablePoint(e);
    const d2 = (x - cuePos.x) ** 2 + (y - cuePos.y) ** 2;
    mode.current = ballInHand && d2 < (Pool.R * 2.6) ** 2 ? "place" : "aim";
    (e.target as Element).setPointerCapture(e.pointerId);
    onMove(e);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!mode.current || !live) return;
    const [x, y] = tablePoint(e);
    if (mode.current === "place") {
      const lim = kitchen ? Pool.HEAD_X : Pool.L - Pool.R;
      setPlace({ x: clamp(x, Pool.R, lim), y: clamp(y, Pool.R, Pool.W - Pool.R) });
    } else {
      const dx = x - cuePos.x, dy = y - cuePos.y;
      if (dx * dx + dy * dy > 100) setAim(norm(dx, dy));
    }
  };
  const onUp = () => {
    mode.current = null;
  };

  const fire = useCallback(
    (p: number) => {
      if (!live || p < 0.02) return;
      if (!placeOk) {
        sfx.bad();
        return;
      }
      buzz(12);
      onShoot({ dx: aim[0], dy: aim[1], power: Math.min(1, p), a: spin.a, b: spin.b, ...(ballInHand ? { cue: place } : {}) });
      setPower(0);
    },
    [live, placeOk, aim, spin, ballInHand, place, onShoot],
  );

  // Keyboard: ← → aim, ↑ ↓ power, Space / Enter to shoot.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!live) return;
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.closest?.("[role=dialog]")) return;
      const step = e.shiftKey ? 0.02 : 0.0035;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        setAim((a) => turn(a, e.key === "ArrowLeft" ? -step : step));
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        setPower((p) => clamp(p + (e.key === "ArrowUp" ? 0.05 : -0.05), 0, 1));
      } else if ((e.key === " " || e.key === "Enter") && t.getAttribute?.("role") !== "slider") {
        e.preventDefault();
        fire(power || 0.5);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [live, fire, power]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-[#1b1f1c] text-[#f2efe6]" data-testid="pool-view">
      {top}
      <div ref={wrap} className="relative min-h-0 flex-1">
        <canvas
          ref={canvas}
          className={cn("absolute inset-0 h-full w-full touch-none", live && "cursor-crosshair")}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          role="img"
          aria-label={`Pool table. ${balls.filter((b) => b.on && b.id !== 0).length} object balls on the table.`}
          data-testid="pool-canvas"
          data-aim={`${aim[0].toFixed(4)},${aim[1].toFixed(4)}`}
          data-cue={`${cuePos.x.toFixed(1)},${cuePos.y.toFixed(1)}`}
          data-live={live ? "1" : "0"}
        />
      </div>
      <div className="safe-bottom shrink-0 border-t border-white/10 bg-[#202521] px-3 pt-2 pb-2">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          <div className="min-h-5 truncate text-center text-sm font-semibold text-[#cfcbc0]" aria-live="polite" data-testid="pool-status">
            {ballInHand && live ? (placeOk ? "Ball in hand: drag the cue ball, then shoot" : kitchen ? "Place the cue ball behind the line" : "The cue ball can't go there") : status}
          </div>
          <div className="flex items-center gap-2">
            <SpinButton spin={spin} setSpin={setSpin} open={spinOpen} setOpen={setSpinOpen} disabled={!live} />
            <PowerBar power={power} setPower={setPower} onRelease={fire} disabled={!live} />
            <Nudge icon="chevronLeft" label="Turn aim left" onStep={() => setAim((a) => turn(a, -0.0025))} disabled={!live} testId="pool-aim-left" />
            <Nudge icon="chevronRight" label="Turn aim right" onStep={() => setAim((a) => turn(a, 0.0025))} disabled={!live} testId="pool-aim-right" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- overlays */

function drawAim(ctx: CanvasRenderingContext2D, v: View, balls: Ball[], st: { aim: [number, number]; power: number; spin: { a: number; b: number }; cuePos: { x: number; y: number }; placeOk: boolean; legal: number[]; ballInHand: boolean }) {
  const c = st.cuePos;
  const ray = Pool.aimRay(balls, c, st.aim[0], st.aim[1]);
  const [sx, sy] = toScreen(v, c.x, c.y);
  const [gx, gy] = toScreen(v, ray.x, ray.y);
  const r = Pool.R * v.scale;
  const bad = ray.ball !== null && !st.legal.includes(ray.ball);
  ctx.save();
  // Guide line to the first contact only.
  ctx.strokeStyle = bad ? "rgba(255,140,120,0.85)" : "rgba(255,255,255,0.8)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(gx, gy);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(gx, gy, r, 0, Math.PI * 2);
  ctx.stroke();
  if (ray.ball !== null && !bad) {
    // Where the object ball goes, and where the cue ball deflects: short stubs, like a real guide.
    const b = balls.find((x) => x.id === ray.ball)!;
    const [bx, by] = toScreen(v, b.x, b.y);
    const [ex, ey] = toScreen(v, b.x + ray.nx * 190, b.y + ray.ny * 190);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const dot = st.aim[0] * ray.nx + st.aim[1] * ray.ny;
    const tx = st.aim[0] - dot * ray.nx, ty = st.aim[1] - dot * ray.ny;
    const tl = Math.sqrt(tx * tx + ty * ty);
    if (tl > 0.05) {
      const [qx, qy] = toScreen(v, ray.x + (tx / tl) * 110 * tl, ray.y + (ty / tl) * 110 * tl);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(qx, qy);
      ctx.stroke();
    }
  } else if (bad) {
    ctx.strokeStyle = "rgba(255,140,120,0.95)";
    ctx.lineWidth = 2;
    const k = r * 0.55;
    ctx.beginPath();
    ctx.moveTo(gx - k, gy - k);
    ctx.lineTo(gx + k, gy + k);
    ctx.moveTo(gx + k, gy - k);
    ctx.lineTo(gx - k, gy + k);
    ctx.stroke();
  }
  // Ball in hand: a ring around the cue ball.
  if (st.ballInHand) {
    ctx.strokeStyle = st.placeOk ? "rgba(255,255,255,0.9)" : "rgba(255,110,90,0.95)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // The cue: a tapered maple shaft and dark butt, pulled back with power.
  const back = Pool.R + 14 + st.power * 210;
  const len = 1460;
  const ax = -st.aim[0], ay = -st.aim[1];
  const at = (d: number) => toScreen(v, c.x + ax * d, c.y + ay * d);
  const [t1x, t1y] = at(back), [t2x, t2y] = at(back + len);
  const px = -(t2y - t1y), py = t2x - t1x;
  const pl = Math.sqrt(px * px + py * py) || 1;
  const nx = px / pl, ny = py / pl;
  const w0 = 6.5 * v.scale, w1 = 14 * v.scale;
  /** One length of the cue: round, so darker towards both edges with a line of light along it. */
  const seg = (d0: number, d1: number, color: string, shine = 0.35, grow = 0) => {
    const [ax0, ay0] = at(back + d0), [ax1, ay1] = at(back + d1);
    const wa = w0 + (w1 - w0) * (d0 / len) + grow, wb = w0 + (w1 - w0) * (d1 / len) + grow;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(ax0 + nx * wa, ay0 + ny * wa);
      ctx.lineTo(ax1 + nx * wb, ay1 + ny * wb);
      ctx.lineTo(ax1 - nx * wb, ay1 - ny * wb);
      ctx.lineTo(ax0 - nx * wa, ay0 - ny * wa);
      ctx.closePath();
    };
    path();
    ctx.fillStyle = color;
    ctx.fill();
    if (!shine) return;
    const round = ctx.createLinearGradient(ax0 + nx * wb, ay0 + ny * wb, ax0 - nx * wb, ay0 - ny * wb);
    round.addColorStop(0, "rgba(0,0,0,.55)");
    round.addColorStop(0.28, "rgba(0,0,0,.06)");
    round.addColorStop(0.42, `rgba(255,246,225,${shine})`);
    round.addColorStop(0.58, "rgba(0,0,0,.04)");
    round.addColorStop(1, "rgba(0,0,0,.6)");
    ctx.fillStyle = round;
    ctx.fill();
  };
  // Its shadow on the cloth, soft at the edges.
  ctx.save();
  ctx.translate(6 * v.scale + 3, 9 * v.scale + 4);
  ctx.globalAlpha = 0.1;
  for (const w of [3.5, 1.5, 0]) seg(0, len, "#000", 0, w);
  ctx.restore();
  seg(0, 9, "#3b6796", 0.15); // chalked tip
  seg(9, 32, "#f3efe2"); // ferrule
  seg(32, 880, "#dcb77c", 0.4); // maple shaft
  seg(880, 892, "#c9a14a", 0.6); // brass joint
  seg(892, 910, "#17120e");
  seg(910, 1130, "#6f3a1d"); // forearm
  // Four long points let into the forearm; two of them face you.
  for (const side of [-0.45, 0.45]) {
    const [bx, by] = at(back + 1130), [px1, py1] = at(back + 950), w = w0 + (w1 - w0) * 0.75;
    ctx.fillStyle = "#e6cfa0";
    ctx.beginPath();
    ctx.moveTo(px1 + nx * w * side, py1 + ny * w * side);
    ctx.lineTo(bx + nx * w * (side + 0.3), by + ny * w * (side + 0.3));
    ctx.lineTo(bx + nx * w * (side - 0.3), by + ny * w * (side - 0.3));
    ctx.closePath();
    ctx.fill();
  }
  seg(1130, 1136, "#c9a14a", 0.6);
  seg(1136, 1380, "#23211f", 0.14); // linen wrap
  seg(1380, 1386, "#c9a14a", 0.6);
  seg(1386, 1446, "#5b2d18");
  seg(1446, len, "#121110", 0.2);
  ctx.restore();
}

/* ------------------------------------------------------------- controls */

function PowerBar({ power, setPower, onRelease, disabled }: { power: number; setPower: (p: number) => void; onRelease: (p: number) => void; disabled: boolean }) {
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const val = useRef(0);
  const at = (e: React.PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Shot power: drag and let go to shoot"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(power * 100)}
      aria-disabled={disabled}
      className={cn("relative h-12 min-w-0 flex-1 touch-none overflow-hidden rounded-[14px] border border-white/15 bg-[#141714] outline-none select-none focus-visible:ring-2 focus-visible:ring-[#8cc3a1]", disabled ? "opacity-45" : "cursor-ew-resize")}
      data-testid="pool-power"
      onPointerDown={(e) => {
        if (disabled) return;
        (e.target as Element).setPointerCapture(e.pointerId);
        setDrag(true);
        val.current = at(e);
        setPower(val.current);
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        val.current = at(e);
        setPower(val.current);
      }}
      onPointerUp={() => {
        if (!drag) return;
        setDrag(false);
        onRelease(val.current);
      }}
      onPointerCancel={() => {
        setDrag(false);
        setPower(0);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") setPower(clamp(power + 0.05, 0, 1));
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") setPower(clamp(power - 0.05, 0, 1));
        else if (e.key === "Enter" || e.key === " ") onRelease(power || 0.5);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="absolute inset-y-0 left-0" style={{ width: `${power * 100}%`, background: `linear-gradient(90deg, #5f9a78, ${power > 0.75 ? "#e58a42" : "#8cc3a1"})` }} />
      {[0.25, 0.5, 0.75].map((t) => (
        <span key={t} className="absolute inset-y-2 w-px bg-white/15" style={{ left: `${t * 100}%` }} />
      ))}
      <span className="absolute inset-0 grid place-items-center text-sm font-bold text-[#f2efe6]">{drag ? `Let go to shoot · ${Math.round(power * 100)}%` : power > 0 ? `${Math.round(power * 100)}% · Enter to shoot` : "Drag to set power"}</span>
    </div>
  );
}

function SpinButton({ spin, setSpin, open, setOpen, disabled }: { spin: { a: number; b: number }; setSpin: (s: { a: number; b: number }) => void; open: boolean; setOpen: (o: boolean) => void; disabled: boolean }) {
  const big = useRef<HTMLDivElement>(null);
  const R = 60, K = (R * 0.82) / 0.5;
  const set = (e: React.PointerEvent) => {
    const r = big.current!.getBoundingClientRect();
    let a = (e.clientX - (r.left + R)) / K, b = -(e.clientY - (r.top + R)) / K;
    const l = Math.sqrt(a * a + b * b);
    if (l > 0.5) {
      a = (a / l) * 0.5;
      b = (b / l) * 0.5;
    }
    setSpin({ a: Math.round(a * 100) / 100, b: Math.round(b * 100) / 100 });
  };
  return (
    <div className="relative">
      <button
        type="button"
        className="press grid h-12 w-12 place-items-center rounded-[14px] border border-white/15 bg-[#141714] disabled:opacity-45"
        aria-label={`Cue ball spin: ${spinText(spin)}`}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        data-testid="pool-spin"
      >
        <span className="relative h-8 w-8 rounded-full bg-[#f2efe6] shadow-[inset_-3px_-4px_6px_rgba(0,0,0,0.25)]">
          <span className="absolute h-2 w-2 rounded-full bg-[#c4302c]" style={{ left: `calc(50% - 4px + ${spin.a * 24}px)`, top: `calc(50% - 4px - ${spin.b * 24}px)` }} />
        </span>
      </button>
      {open && !disabled && (
        <div role="dialog" aria-label="Choose spin" className="absolute bottom-[calc(100%+10px)] left-0 z-30 flex w-[210px] flex-col items-center gap-2 rounded-[18px] border border-white/10 bg-[#262b27] p-3 shadow-3">
          <p className="text-xs font-bold tracking-wide text-[#cfcbc0] uppercase">Where the cue hits</p>
          <div
            ref={big}
            className="relative touch-none rounded-full bg-[#f2efe6] shadow-[inset_-8px_-10px_18px_rgba(0,0,0,0.25)]"
            style={{ width: R * 2, height: R * 2 }}
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture(e.pointerId);
              set(e);
            }}
            onPointerMove={(e) => e.buttons && set(e)}
          >
            <span className="absolute rounded-full border border-dashed border-[#242824]/25" style={{ inset: R - R * 0.82 }} />
            <span className="absolute h-4 w-4 rounded-full bg-[#c4302c] ring-2 ring-white" style={{ left: R - 8 + spin.a * K, top: R - 8 - spin.b * K }} />
          </div>
          <p className="text-center text-xs text-[#cfcbc0]">{spinText(spin)}</p>
          <div className="flex w-full gap-2">
            <button className="press h-10 flex-1 rounded-[12px] border border-white/15 text-sm font-bold" onClick={() => setSpin({ a: 0, b: 0 })}>
              Centre
            </button>
            <button className="press h-10 flex-1 rounded-[12px] bg-[#5f9a78] text-sm font-bold text-[#0f1a13]" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Nudge({ icon, label, onStep, disabled, testId }: { icon: "chevronLeft" | "chevronRight"; label: string; onStep: () => void; disabled: boolean; testId: string }) {
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      className="press grid h-12 w-11 shrink-0 place-items-center rounded-[14px] border border-white/15 bg-[#141714] disabled:opacity-45"
      data-testid={testId}
      onPointerDown={(e) => {
        e.preventDefault();
        if (disabled) return;
        onStep();
        // Hold to keep turning: slow at first, then faster.
        let n = 0;
        const rep = () => {
          onStep();
          n++;
          timer.current = window.setTimeout(rep, n > 12 ? 25 : 70);
        };
        timer.current = window.setTimeout(rep, 320);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.detail === 0 && !disabled && onStep()}
    >
      <Icon name={icon} size={22} strokeWidth={2.6} />
    </button>
  );
}

/* --------------------------------------------------------------- helpers */

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
function norm(dx: number, dy: number): [number, number] {
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  return [dx / l, dy / l];
}
function turn([x, y]: [number, number], t: number): [number, number] {
  const c = Math.cos(t), s = Math.sin(t);
  return norm(x * c - y * s, x * s + y * c);
}
function spinText({ a, b }: { a: number; b: number }) {
  if (Math.abs(a) < 0.05 && Math.abs(b) < 0.05) return "Centre ball";
  const v = b > 0.05 ? "Topspin (follow)" : b < -0.05 ? "Backspin (draw)" : "";
  const h = a > 0.05 ? "right side" : a < -0.05 ? "left side" : "";
  return [v, h].filter(Boolean).join(", ").replace(/^r/, "R").replace(/^l/, "L");
}
function okSpot(balls: Ball[], x: number, y: number, kitchen: boolean) {
  if (!(x >= Pool.R && x <= Pool.L - Pool.R && y >= Pool.R && y <= Pool.W - Pool.R)) return false;
  if (kitchen && x > Pool.HEAD_X) return false;
  return balls.every((b) => !b.on || b.id === 0 || (b.x - x) ** 2 + (b.y - y) ** 2 >= 4 * Pool.R * Pool.R + 1);
}
function defaultSpot(balls: Ball[], kitchen: boolean) {
  const cue = balls.find((b) => b.id === 0)!;
  if (cue.on && okSpot(balls, cue.x, cue.y, kitchen)) return { x: cue.x, y: cue.y };
  for (let i = 0; i < 40; i++) {
    const x = Pool.HEAD_X - 80 - (i % 5) * 60, y = Pool.W / 2 + (Math.floor(i / 5) % 2 ? 1 : -1) * Math.floor(i / 10) * 80;
    if (okSpot(balls, x, y, kitchen)) return { x, y };
  }
  return { x: Pool.HEAD_X - 80, y: Pool.W / 2 };
}
function initialAim(balls: Ball[], from?: { x: number; y: number }): [number, number] {
  const cue = from ?? balls.find((b) => b.id === 0)!;
  const targets = balls.filter((b) => b.on && b.id !== 0);
  if (!targets.length) return [1, 0];
  const t = targets.reduce((a, b) => ((a.x - cue.x) ** 2 + (a.y - cue.y) ** 2 < (b.x - cue.x) ** 2 + (b.y - cue.y) ** 2 ? a : b));
  return norm(t.x - cue.x, t.y - cue.y);
}
