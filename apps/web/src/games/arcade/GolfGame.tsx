import { useCallback, useEffect, useRef, useState } from "react";
import * as G from "@toli/shared/games/golf";
import { Button } from "../../design/Button";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";
import { FitBox, StageButton, StageCard } from "../../design/GameShell";
import { useMedia } from "../../lib/useMedia";
import { useCalmMotion } from "../../lib/motion";
import { hasWebGL } from "../../three/support";
import { autoLevel, drawsInSoftware } from "../race/scene/quality";
import type { GolfWorld } from "./golf/world";

const M = 14; // canvas margin around the course

/** Each course has its own ground. */
const LOOK = [
  { rim: "#2f8f6e", floor: "#5cc488", stripe: "#64cd90", sand: "#f0d9a6", wall: "#8a5030", bumper: "#ff786e" },
  { rim: "#2c2f66", floor: "#6a72cc", stripe: "#727ad4", sand: "#c9cdf2", wall: "#242857", bumper: "#ffb52b" },
  { rim: "#8f5f36", floor: "#dba968", stripe: "#e0b174", sand: "#f8e9c3", wall: "#6b4a33", bumper: "#c01f5d" },
];
const COURSE_KEY = "wildcard.golf.course";
function lastCourse() {
  try {
    const n = Number(localStorage.getItem(COURSE_KEY));
    return G.COURSES[n] ? n : 0;
  } catch {
    return 0;
  }
}
function keepCourse(n: number) {
  try {
    localStorage.setItem(COURSE_KEY, String(n));
  } catch {
    /* storage can be unavailable; the course just isn't remembered */
  }
}

const spent = new WeakSet<HTMLCanvasElement>();

/** The ball between two points of its path. */
function along(path: Array<[number, number]>, i: number): [number, number] {
  const k = Math.min(Math.floor(i), path.length - 1);
  const a = path[k], b = path[Math.min(k + 1, path.length - 1)], f = Math.min(1, i - k);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/**
 * Mini Golf, in 3D where the device can (a flat drawing of the same course
 * where it can't). Drag back from the ball like a slingshot and let go; or use the
 * sliders. Every shot is rolled by the shared physics, and a challenge sends
 * the list of shots for the server to roll again.
 */
export function GolfGame({ mode, spec, deadline, onDone }: ArcadeProps) {
  const { lowData, graphics } = useSettings();
  const calm = useCalmMotion(), calmRef = useRef(calm);
  calmRef.current = calm;
  const [failed3D, setFailed3D] = useState(false);
  const in3D = !lowData && !failed3D && hasWebGL();
  const world = useRef<GolfWorld | null>(null);
  const [turn, setTurn] = useState(0);
  const [shown, setShown] = useState(-1); // which hole is standing in the 3D picture
  const [course, setCourse] = useState(() => (spec ? 0 : lastCourse()));
  const holes = spec?.holes ?? G.COURSES[course].holes;
  const bestKey = course === 0 ? "golf" : `golf:${course + 1}`; // the first course keeps the old records
  const [hi, setHi] = useState(0);
  const [shots, setShots] = useState<G.Shot[][]>(() => holes.map(() => []));
  const [ball, setBall] = useState(() => ({ ...G.HOLES[holes[0]].tee }));
  const [rolling, setRolling] = useState(false);
  const [aim, setAim] = useState({ dx: 0, dy: -1, power: 0.45 });
  const [holeDone, setHoleDone] = useState<null | { strokes: number; holed: boolean }>(null);
  const [finished, setFinished] = useState(false);
  const [sent, setSent] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [isBest, setIsBest] = useState(false);
  const [fine, setFine] = useState(false);
  const wide = useMedia("(min-width: 768px)");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cv, setCv] = useState<HTMLCanvasElement | null>(null); // the picture appears once its box has been measured
  const anim = useRef<{ path: Array<[number, number]>; i: number } | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const hole = G.HOLES[holes[hi]];
  const strokes = shots[hi].length;
  const waiting = in3D && shown !== holes[hi];
  const best = useArcade().best[bestKey];
  const scores = shots.map((s, i) => (i < hi || (i === hi && holeDone) ? (i === hi ? holeDone!.strokes : Math.min(G.MAX_STROKES, s.length)) : null));
  const total = (holeDone || finished ? scores : scores.slice(0, hi)).reduce<number>((a, b) => a + (b ?? 0), 0);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const send = (final: G.Shot[][]) => {
    if (sent || mode !== "challenge") return;
    setSent(true);
    // Holes you reached; any you didn't play count as the maximum on the server.
    const count = finished || holeDone || final[hi].length ? hi + 1 : hi;
    onDone?.({ game: "golf", shots: final.slice(0, count) }, `${total} strokes`);
  };

  useEffect(() => {
    if (mode === "challenge" && deadline && !sent && now > deadline - 2000) send(shots);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const shoot = () => {
    if (rolling || holeDone || finished || sent || waiting) return;
    const shot = { dx: Math.round(aim.dx * 1e4) / 1e4, dy: Math.round(aim.dy * 1e4) / 1e4, power: Math.round(aim.power * 1e4) / 1e4 };
    const r = G.roll(hole, ball, shot, 2);
    const next = shots.map((s, i) => (i === hi ? [...s, shot] : s));
    setShots(next);
    sfx.tap();
    const end = () => {
      setBall({ x: r.x, y: r.y });
      setRolling(false);
      const n = next[hi].length;
      if (r.holed || n >= G.MAX_STROKES) {
        if (r.holed) sfx.home();
        else sfx.bad();
        setHoleDone({ strokes: r.holed ? n : G.MAX_STROKES, holed: r.holed });
      }
    };
    world.current?.strike();
    if (lowData) return end();
    setRolling(true);
    anim.current = { path: r.path, i: 0 };
    const t0 = performance.now();
    const step = () => {
      const a = anim.current;
      if (!a) return;
      a.i = ((performance.now() - t0) / 1000) * 120; // by the clock, so the ball rolls at the same speed on every screen
      if (a.i >= a.path.length - 1) {
        anim.current = null;
        return end();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const nextHole = () => {
    if (hi + 1 >= holes.length) {
      setFinished(true);
      const t = scores.reduce<number>((a, b) => a + (b ?? 0), 0);
      if (mode !== "challenge") setIsBest(saveBest(bestKey, t, `${t} strokes`, (a, b) => a < b));
      send(shots);
      sfx.win();
      return;
    }
    setHi(hi + 1);
    setBall({ ...G.HOLES[holes[hi + 1]].tee });
    setHoleDone(null);
  };

  const again = (next = course) => {
    const list = spec?.holes ?? G.COURSES[next].holes;
    setCourse(next);
    keepCourse(next);
    setHi(0);
    setShots(list.map(() => []));
    setBall({ ...G.HOLES[list[0]].tee });
    setHoleDone(null);
    setFinished(false);
    setIsBest(false);
  };

  /* ---------- the 3D picture ---------- */
  const live = useRef({ ball, aim, holeDone, finished, sent });
  live.current = { ball, aim, holeDone, finished, sent };
  const index = holes[hi], sign = String(hi + 1);
  const want = useRef({ index, sign });
  want.current = { index, sign };
  useEffect(() => {
    // A canvas can hold one 3D picture in its life: after that a new one takes its place.
    if (!in3D || !cv || spent.has(cv)) return;
    spent.add(cv);
    let raf = 0, off = false, made: GolfWorld | null = null;
    const fail = () => { if (!off) setFailed3D(true); };
    // On a poor connection the flat drawing is better than waiting, above all when the clock is running.
    const late = setTimeout(() => { if (!world.current) fail(); }, mode === "challenge" ? 7000 : 20000);
    const size = () => made?.resize(cv.clientWidth, cv.clientHeight);
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    import("./golf/world")
      .then((m) => (off ? null : m.createGolfWorld(cv, { level: graphics === "auto" ? autoLevel() : graphics, calm: () => calmRef.current, software: drawsInSoftware(), onLost: fail })))
      .then(async (w) => {
        if (!w) return;
        if (off) return w.dispose();
        made = w;
        size();
        const first = want.current.index;
        await w.setHole(first, want.current.sign);
        if (off) return;
        clearTimeout(late);
        world.current = w;
        setShown(first);
        const loop = (t: number) => {
          raf = requestAnimationFrame(loop);
          const s = live.current, a = anim.current, over = !!s.holeDone || s.finished || s.sent;
          w.frame({ ball: a ? along(a.path, a.i) : [s.ball.x, s.ball.y], rolling: !!a, holed: !a && !!s.holeDone?.holed, aim: a || over ? null : s.aim }, t);
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(fail);
    return () => {
      off = true;
      clearTimeout(late);
      cancelAnimationFrame(raf);
      ro.disconnect();
      world.current = null;
      made?.dispose();
      setShown(-1);
      setTurn((n) => n + 1);
    };
  }, [cv, in3D, graphics, mode]);
  useEffect(() => {
    const w = world.current;
    if (!w || shown === index) return;
    let off = false;
    w.setHole(index, sign).then(() => !off && setShown(index)).catch(() => !off && setFailed3D(true));
    return () => { off = true; };
  }, [index, sign, shown]);

  /* ---------- the flat drawing ---------- */
  useEffect(() => {
    if (in3D) return;
    let raf = 0;
    const draw = () => {
      const cv = canvas.current;
      if (cv) {
        const ctx = cv.getContext("2d")!;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = cv.clientWidth;
        if (cv.width !== Math.round(w * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(w * dpr * ((G.H + 2 * M) / (G.W + 2 * M)));
        }
        const k = cv.width / (G.W + 2 * M);
        ctx.setTransform(k, 0, 0, k, 0, 0);
        const look = LOOK[G.courseOf(holes[hi])];
        ctx.fillStyle = look.rim;
        ctx.fillRect(0, 0, G.W + 2 * M, G.H + 2 * M);
        ctx.translate(M, M);
        // Green with stripes
        ctx.fillStyle = look.floor;
        ctx.fillRect(0, 0, G.W, G.H);
        ctx.fillStyle = look.stripe;
        for (let y = 0; y < G.H; y += 32) ctx.fillRect(0, y, G.W, 16);
        for (const s of hole.sand) {
          ctx.fillStyle = look.sand;
          ctx.beginPath();
          ctx.roundRect(s.x, s.y, s.w, s.h, 14);
          ctx.fill();
        }
        for (const r of hole.walls) {
          ctx.fillStyle = look.wall;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = "#242824";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        }
        for (const b of hole.bumpers) {
          ctx.fillStyle = look.bumper;
          ctx.strokeStyle = "#242824";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "rgba(255,255,255,0.45)";
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
        // Cup and flag
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.beginPath();
        ctx.arc(hole.cup.x, hole.cup.y, G.CUP_R + 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#242824";
        ctx.beginPath();
        ctx.arc(hole.cup.x, hole.cup.y, G.CUP_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#242824";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(hole.cup.x, hole.cup.y);
        ctx.lineTo(hole.cup.x, hole.cup.y - 30);
        ctx.stroke();
        ctx.fillStyle = "#ff786e";
        ctx.beginPath();
        ctx.moveTo(hole.cup.x, hole.cup.y - 30);
        ctx.lineTo(hole.cup.x + 16, hole.cup.y - 25);
        ctx.lineTo(hole.cup.x, hole.cup.y - 20);
        ctx.fill();
        // Ball
        const a = anim.current;
        const p = a ? along(a.path, a.i) : [ball.x, ball.y];
        if (!a && !holeDone && !finished) {
          // Aim guide
          const len = Math.sqrt(aim.dx * aim.dx + aim.dy * aim.dy) || 1;
          const ux = aim.dx / len, uy = aim.dy / len;
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = "#f5f3ed";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(p[0] + ux * (24 + aim.power * 90), p[1] + uy * (24 + aim.power * 90));
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = aim.power > 0.75 ? "#ff786e" : "#f3c65d";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(p[0] - ux * 8, p[1] - uy * 8);
          ctx.lineTo(p[0] - ux * (8 + aim.power * 40), p[1] - uy * (8 + aim.power * 40));
          ctx.stroke();
        }
        if (!(holeDone?.holed && !a)) {
          ctx.fillStyle = "rgba(37,52,73,0.3)";
          ctx.beginPath();
          ctx.arc(p[0] + 1.2, p[1] + 1.6, G.BALL_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = "#242824";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p[0], p[1], G.BALL_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [in3D, hole, ball, aim, holeDone, finished]);

  const take = useCallback((el: HTMLCanvasElement | null) => {
    canvas.current = el;
    setCv(el);
  }, []);
  const toCourse = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    if (world.current) return world.current.at((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    return { x: ((e.clientX - r.left) / r.width) * (G.W + 2 * M) - M, y: ((e.clientY - r.top) / r.height) * (G.H + 2 * M) - M };
  };
  const onDown = (e: React.PointerEvent) => {
    if (rolling || holeDone || finished || waiting) return;
    drag.current = toCourse(e);
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const p = toCourse(e);
    const dx = ball.x - p.x, dy = ball.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 6) return;
    setAim({ dx: dx / d, dy: dy / d, power: Math.min(1, Math.max(0.05, d / 120)) });
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    shoot();
  };

  const angleDeg = Math.round((Math.atan2(aim.dx, -aim.dy) * 180) / Math.PI);

  const scorecard = (
    <table className="w-full overflow-hidden rounded-[14px] border border-line bg-surface text-center text-sm text-ink" aria-label="Scorecard">
      <thead>
        <tr className="bg-surface-2 text-xs text-ink-3">
          <th className="py-1">Hole</th>
          {holes.map((_, i) => (
            <th key={i} className={cn(i === hi && !finished && "text-ink")}>
              {i + 1}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="py-1 text-xs font-bold text-ink-3">Par</td>
          {holes.map((h, i) => (
            <td key={i}>{G.HOLES[h].par}</td>
          ))}
        </tr>
        <tr className="font-display font-extrabold">
          <td className="py-1 text-xs font-bold text-ink-3">You</td>
          {scores.map((sc, i) => (
            <td key={i} className={cn(sc !== null && sc < G.HOLES[holes[i]].par && "text-success", sc !== null && sc > G.HOLES[holes[i]].par && "text-marigold-text")}>
              {sc ?? "·"}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
  const sliders = (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        <span className="flex justify-between">
          Aim <span className="text-ink-3">{angleDeg}°</span>
        </span>
        <input
          type="range"
          min={-180}
          max={180}
          value={angleDeg}
          onChange={(e) => {
            const a = (Number(e.target.value) * Math.PI) / 180;
            setAim((x) => ({ ...x, dx: Math.sin(a), dy: -Math.cos(a) }));
          }}
          className="h-8 accent-[var(--accent)]"
          data-testid="golf-aim"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        <span className="flex justify-between">
          Power <span className="text-ink-3">{Math.round(aim.power * 100)}%</span>
        </span>
        <input type="range" min={0.05} max={1} step={0.01} value={aim.power} onChange={(e) => setAim((x) => ({ ...x, power: Number(e.target.value) }))} className="h-8 accent-[var(--accent)]" data-testid="golf-power" />
      </label>
    </div>
  );
  /** Solo, before the first putt: choose a course. */
  const chooser = mode !== "challenge" && hi === 0 && !strokes && !holeDone && !finished && (
    <div role="radiogroup" aria-label="Course" className="grid grid-cols-3 gap-1.5" data-testid="golf-courses">
      {G.COURSES.map((c, i) => (
        <button key={c.name} role="radio" aria-checked={i === course} onClick={() => again(i)} className={cn("min-h-11 rounded-control border-2 px-1 text-sm leading-tight font-semibold", i === course ? "border-ink bg-surface-2" : "border-line bg-surface text-ink-2")}>
          {c.name}
        </button>
      ))}
    </div>
  );
  const holeCard = holeDone && !finished && (
    <StageCard testId="golf-hole-done">
      <p className="text-xs font-bold tracking-wide uppercase opacity-70">
        Hole {hi + 1} · par {hole.par}
      </p>
      <p className="font-display text-3xl font-extrabold">{holeDone.holed ? (holeDone.strokes === 1 ? "Hole in one!" : `In ${holeDone.strokes}`) : `Picked up at ${G.MAX_STROKES}`}</p>
      <StageButton icon="chevronRight" onClick={nextHole} testId="golf-next">
        {hi + 1 < holes.length ? "Next hole" : "See your card"}
      </StageButton>
    </StageCard>
  );
  const finishedCard = finished && (
    <StageCard testId="golf-finished">
      <p className="text-xs font-bold tracking-wide uppercase opacity-70">Round complete</p>
      <p className="font-display text-4xl font-extrabold">{total} strokes</p>
      <p className="text-sm opacity-80">Par {holes.reduce((a, h) => a + G.HOLES[h].par, 0)}</p>
      {isBest ? <p className="rounded-full bg-[#c99a3b] px-3 py-1 text-sm font-extrabold text-[#1f1604]">New personal best</p> : best && mode !== "challenge" && <p className="text-sm">Your best: {best.label}</p>}
      <div className="w-full">{scorecard}</div>
      {mode !== "challenge" ? (
        <>
          <StageButton icon="chevronRight" onClick={() => again((course + 1) % G.COURSES.length)} testId="golf-next-course">
            Play {G.COURSES[(course + 1) % G.COURSES.length].name}
          </StageButton>
          <button onClick={() => again()} className="h-11 px-4 text-sm font-bold underline underline-offset-4" data-testid="golf-again">
            Play this course again
          </button>
        </>
      ) : (
        <p className="text-sm">Card sent for checking.</p>
      )}
    </StageCard>
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col md:mx-auto md:grid md:max-w-5xl md:grid-cols-[minmax(0,1fr)_280px] md:gap-5 md:px-5 md:py-4" data-testid="golf-game">
      {!wide && (
        <div className="flex shrink-0 items-center gap-3 px-3 pt-2 text-sm">
          <span className="font-display font-extrabold">{hole.name}</span>
          <span className="text-ink-3">
            Hole {hi + 1}/{holes.length} · par {hole.par}
          </span>
          <span className="tabular ml-auto font-bold" data-testid="golf-strokes">
            Stroke {strokes} · {total}
          </span>
        </div>
      )}
      {!wide && chooser && <div className="shrink-0 px-3 pt-2">{chooser}</div>}
      <div className="relative flex min-h-0 flex-1 flex-col px-2 py-2 md:p-0">
        <FitBox ratio={in3D && wide ? 1.04 : (G.W + 2 * M) / (G.H + 2 * M)} max={in3D && wide ? 760 : 560} testId="golf-fit">
          <canvas key={in3D ? `3d-${turn}` : "flat"} ref={take} data-view={in3D ? "3d" : "flat"} data-ready={!waiting} className="block h-full w-full touch-none rounded-[18px] bg-surface-2 shadow-2" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} role="img" aria-label={`Hole ${hi + 1}: ${hole.name}`} />
          {waiting && shown < 0 && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-semibold text-ink-2">Setting out the course…</p>}
        </FitBox>
        {holeCard}
        {finishedCard}
      </div>
      {!wide && !holeDone && !finished && (
        <div className="safe-bottom shrink-0 border-t border-line bg-surface px-3 pt-2 pb-2">
          {fine && <div className="mb-2">{sliders}</div>}
          <div className="flex items-center gap-2">
            <button className="press h-12 shrink-0 rounded-[14px] border border-line bg-surface-2 px-3 text-sm font-bold" aria-expanded={fine} onClick={() => setFine((f) => !f)} data-testid="golf-fine">
              {fine ? "Done" : "Fine-tune"}
            </button>
            <span className="tabular w-14 shrink-0 text-center text-sm font-bold text-ink-2" aria-label="Power">
              {Math.round(aim.power * 100)}%
            </span>
            <Button variant="primary" size="lg" full onClick={shoot} disabled={rolling || sent || waiting} data-testid="golf-putt">
              Putt
            </Button>
          </div>
          {!fine && <p className="mt-1.5 text-center text-xs text-ink-3">Drag back from the ball and let go to putt.</p>}
        </div>
      )}
      {wide && (
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto [@media(max-height:480px)]:gap-2">
          {chooser}
          <div className="rounded-[18px] bg-[#242824] p-4 text-[#f5f3ed] [@media(max-height:480px)]:flex [@media(max-height:480px)]:items-baseline [@media(max-height:480px)]:justify-between [@media(max-height:480px)]:px-3 [@media(max-height:480px)]:py-1.5">
            <div className="text-xs font-bold tracking-wide uppercase opacity-70 [@media(max-height:480px)]:hidden">
              Hole {hi + 1} of {holes.length} · par {hole.par}
            </div>
            <div className="font-display text-xl font-extrabold [@media(max-height:480px)]:text-base">{hole.name}</div>
            <div className="mt-1 text-sm [@media(max-height:480px)]:mt-0" data-testid="golf-strokes">
              Stroke {strokes} · total {total}
            </div>
          </div>
          {!holeDone && !finished && (
            <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-surface p-3 [@media(max-height:480px)]:gap-1 [@media(max-height:480px)]:p-2">
              {sliders}
              <Button variant="primary" onClick={shoot} disabled={rolling || sent || waiting} data-testid="golf-putt">
                Putt
              </Button>
              <p className="text-xs text-ink-3 [@media(max-height:480px)]:hidden">Or drag back from the ball and let go.</p>
            </div>
          )}
          <div className={cn(chooser && "[@media(max-height:480px)]:hidden")}>{scorecard}</div>
        </aside>
      )}
    </div>
  );
}
