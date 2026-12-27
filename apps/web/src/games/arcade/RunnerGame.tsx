import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Run from "@toli/shared/games/runner";
import { ArcadePad, StageButton, StageCard } from "../../design/GameShell";
import { Icon } from "../../design/Icon";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { buzz, useCalmMotion } from "../../lib/motion";
import { navigate } from "../../lib/router";
import { sfx } from "../../lib/sound";
import { newFx, RunnerScene, type Fx } from "./runnerScene";
import type { ArcadeProps } from "./types";

type Phase = "loading" | "ready" | "count" | "run" | "paused" | "ending" | "over";
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

/**
 * Terrace Dash. The run itself is the shared deterministic simulation; this
 * screen draws it and records your inputs with the step they happened on,
 * which is exactly what the server replays in a challenge.
 */
export function RunnerGame({ seed, mode, spec, onDone, onRestart }: ArcadeProps) {
  const calm = useCalmMotion();
  const calmRef = useRef(calm);
  calmRef.current = calm;
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<RunnerScene | null>(null);
  const fx = useRef<Fx>(newFx());
  const sim = useRef<Run.RunState>(Run.createRun(seed));
  const inputs = useRef<Run.RunInput[]>([]);
  const queue = useRef<Run.Action[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const phaseRef = useRef<Phase>("loading");
  phaseRef.current = phase;
  const [count, setCount] = useState(3);
  const [final, setFinal] = useState({ score: 0, coins: 0, dist: 0, crashed: false });
  const [isBest, setIsBest] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const challenge = mode === "challenge";
  const maxTicks = spec?.maxTicks ?? Run.MAX_TICKS;
  const best = useArcade().best.runner;
  const resumeAfter = useRef(false);

  // HUD numbers are written straight to the DOM ten times a second: no re-render per frame.
  const hud = {
    score: useRef<HTMLSpanElement>(null),
    dist: useRef<HTMLSpanElement>(null),
    coins: useRef<HTMLSpanElement>(null),
    speed: useRef<HTMLSpanElement>(null),
    time: useRef<HTMLSpanElement>(null),
  };
  const lastHud = useRef("");
  const writeHud = useCallback(() => {
    const s = sim.current;
    const vals = [Run.runScore(s).toLocaleString("en-IN"), `${Math.floor(s.dist)} m`, String(s.coins), `${Math.round(s.speed * 3.6)}`, fmtTime(Math.ceil((maxTicks - s.tick) / Run.TPS))];
    const key = vals.join("|");
    if (key === lastHud.current) return;
    lastHud.current = key;
    const els = [hud.score, hud.dist, hud.coins, hud.speed, hud.time];
    els.forEach((r, i) => {
      if (r.current) r.current.textContent = vals[i];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxTicks]);

  const press = useCallback((a: Run.Action) => {
    if (phaseRef.current !== "run") return;
    queue.current.push(a);
  }, []);

  const start = useCallback(() => {
    setCount(3);
    setPhase("count");
  }, []);

  const pause = useCallback(() => {
    if (phaseRef.current !== "run" && phaseRef.current !== "count") return;
    setPhase("paused");
  }, []);

  /* ---------- canvas set-up and resizing ---------- */
  useLayoutEffect(() => {
    const cv = canvas.current, st = stage.current;
    if (!cv || !st) return;
    scene.current = new RunnerScene(cv, () => calmRef.current);
    const size = () => {
      const r = st.getBoundingClientRect();
      scene.current?.resize(Math.round(r.width), Math.round(r.height));
      scene.current?.draw(sim.current, fx.current, performance.now(), false);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(st);
    setPhase((p) => (p === "loading" ? (challenge ? "count" : "ready") : p));
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Quality follows low-data / reduced motion; repaint the skyline at the new pixel ratio.
    const st = stage.current;
    if (st && scene.current) scene.current.resize(st.clientWidth, st.clientHeight);
  }, [calm]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const map: Record<string, Run.Action> = { ArrowLeft: "L", KeyA: "L", ArrowRight: "R", KeyD: "R", ArrowUp: "J", KeyW: "J", Space: "J", ArrowDown: "S", KeyS: "S" };
      const a = map[e.code];
      const ph = phaseRef.current;
      if (a && ph === "run") {
        e.preventDefault();
        if (!e.repeat) press(a); // holding a key doesn't repeat the move
        return;
      }
      if ((e.code === "Space" || e.code === "Enter") && ph === "ready") {
        e.preventDefault();
        start();
      }
      if ((e.code === "Escape" || e.code === "KeyP") && (ph === "run" || ph === "count") && !challenge) pause();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [press, start, pause, challenge]);

  /* ---------- leaving the tab pauses; in a challenge the round clock keeps going ---------- */
  useEffect(() => {
    const away = () => {
      if (document.visibilityState === "hidden" && (phaseRef.current === "run" || phaseRef.current === "count")) {
        resumeAfter.current = true;
        setPhase("paused");
      }
    };
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", away);
    };
  }, []);

  /* ---------- swipes on the stage ---------- */
  const touch = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    touch.current = null; // one swipe, one move
    if (Math.abs(dx) > Math.abs(dy)) press(dx < 0 ? "L" : "R");
    else press(dy < 0 ? "J" : "S");
    buzz(5);
  };
  const onPointerEnd = () => (touch.current = null);

  /* ---------- countdown ---------- */
  useEffect(() => {
    if (phase !== "count") return;
    if (count === 0) {
      sfx.go();
      setPhase("run");
      return;
    }
    sfx.beep();
    const t = setTimeout(() => setCount((c) => c - 1), 620);
    return () => clearTimeout(t);
  }, [phase, count]);

  /* ---------- the loop: 60 fixed steps a second whatever the screen's refresh rate ---------- */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lastSpeedBand = Math.floor((sim.current.speed - 11) / 3);
    let lastMilestone = Math.floor(sim.current.dist / 250);
    const loop = (now: number) => {
      const s = sim.current;
      const ph = phaseRef.current;
      if (ph === "run" && !s.crashed && s.tick < maxTicks) {
        acc += Math.min(250, now - last);
        const coinsBefore = s.coins;
        while (acc >= 1000 / Run.TPS && !s.crashed && s.tick < maxTicks) {
          acc -= 1000 / Run.TPS;
          while (queue.current.length) {
            const a = queue.current.shift()!;
            inputs.current.push({ t: s.tick, a });
            Run.act(s, a);
            if (a === "J") sfx.step();
          }
          Run.step(s);
        }
        if (s.coins > coinsBefore) coinPickup(s, s.coins - coinsBefore);
        const band = Math.floor((s.speed - 11) / 3);
        if (band > lastSpeedBand) {
          lastSpeedBand = band;
          showToast("Faster!");
        }
        const ms = Math.floor(s.dist / 250);
        if (ms > lastMilestone) {
          lastMilestone = ms;
          if (!calmRef.current) {
            const c = scene.current?.center();
            if (c) fx.current.pops.push({ text: `${ms * 250} m`, x: c.x, y: c.y, life: 1.2, big: true });
          }
        }
        if (s.crashed || s.tick >= maxTicks) finish();
      } else acc = 0;
      last = now;
      // Draw the part of a step that has passed since the last whole one, or the rooftops shake at any speed but exactly 60.
      const part = ph === "run" && !s.crashed ? acc / (1000 / Run.TPS) : 0;
      const seen = part ? { ...s, dist: s.dist + (s.speed / Run.TPS) * part, laneT: s.laneT + part, jump: s.jump && Math.max(0.01, s.jump - part) } : s;
      scene.current?.draw(seen, fx.current, now, ph === "run" || ph === "ending");
      if (s.tick % 6 === 0 || ph !== "run") writeHud();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxTicks]);

  const toastTimer = useRef(0);
  const showToast = (t: string) => {
    setToast(t);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1100);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const coinPickup = (s: Run.RunState, n: number) => {
    sfx.pop();
    if (calmRef.current || !scene.current) return;
    const p = scene.current.coinScreen(s.lane, 0.2, fx.current);
    for (let i = 0; i < 8; i++)
      fx.current.parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 260, vy: -120 - Math.random() * 220, life: 0.5, max: 0.5, size: 4 + Math.random() * 3, color: i % 2 ? "#ffe08a" : "#ffffff" });
    fx.current.pops.push({ text: `+${10 * n}`, x: p.x, y: p.y - 10, life: 0.8 });
  };

  const finish = () => {
    const s = sim.current;
    const score = Run.runScore(s);
    setFinal({ score, coins: s.coins, dist: Math.floor(s.dist), crashed: s.crashed });
    if (s.crashed) {
      sfx.capture();
      buzz(40);
      fx.current.shake = 16;
      fx.current.flash = 1;
    } else sfx.win?.();
    if (!challenge) setIsBest(saveBest("runner", score, `${score.toLocaleString("en-IN")} pts`));
    onDone?.({ game: "runner", inputs: inputs.current }, `${score.toLocaleString("en-IN")} pts`);
    // Let the fall play out before the summary comes up.
    setPhase("ending");
    window.setTimeout(() => setPhase((p) => (p === "ending" ? "over" : p)), calmRef.current ? 150 : 900);
  };

  const again = () => {
    sim.current = Run.createRun(onRestart ? onRestart() : seed);
    inputs.current = [];
    queue.current = [];
    fx.current = newFx();
    lastHud.current = "";
    setIsBest(false);
    start();
  };

  const resume = () => {
    resumeAfter.current = false;
    start(); // a short 3-2-1 so nobody is caught out
  };

  const running = phase === "run";
  const pads = (
    [
      ["L", "chevronLeft", "Left"],
      ["R", "chevronRight", "Right"],
      ["S", "arrowDown", "Slide"],
      ["J", "arrowUp", "Jump"],
    ] as const
  ).map(([a, icon, label]) => <ArcadePad key={a} icon={icon} label={label} onPress={() => press(a)} disabled={!running} control={a} className="h-full min-h-12 w-full" />);

  return (
    <div className="runner relative flex min-h-0 flex-1 flex-col bg-[#141d2a] sm:px-4 sm:pt-3 lg:px-0 lg:pt-0" data-testid="runner-game">
      <div
        ref={stage}
        className="relative min-h-0 w-full flex-1 overflow-hidden bg-[#22304a] sm:mx-auto sm:max-w-[1100px] sm:rounded-[22px] lg:rounded-none lg:max-w-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{ touchAction: "none" }}
        data-testid="runner-stage"
      >
        <canvas ref={canvas} className="absolute inset-0 block h-full w-full" role="img" aria-label="Terrace Dash. Swipe, use the buttons, or the arrow keys." />

        {/* HUD */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2 sm:p-3" data-testid="runner-hud">
          <div className="rounded-[14px] bg-[#141614]/60 px-3 py-1.5 text-[#f5f3ed] backdrop-blur-[2px]">
            <div className="text-[10px] leading-none font-bold tracking-[0.12em] uppercase opacity-70">Score</div>
            <span ref={hud.score} className="font-display tabular block text-[26px] leading-tight font-extrabold" data-testid="runner-score">
              0
            </span>
            <span className="tabular block text-xs font-semibold whitespace-nowrap opacity-80">
              <span ref={hud.dist} data-testid="runner-distance">
                0 m
              </span>
              {!challenge && (
                <>
                  {" · "}
                  <span ref={hud.time} data-testid="runner-time">
                    3:00
                  </span>{" "}
                  left
                </>
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-start justify-end gap-1.5">
            <Chip label="Coins">
              <span className="mr-1 inline-block h-3 w-3 rounded-full border-2 border-[#c98a14] bg-[#f8c94a] align-[-1px]" aria-hidden />
              <span ref={hud.coins} data-testid="runner-coins">
                0
              </span>
            </Chip>
            <Chip label="km/h">
              <span ref={hud.speed} data-testid="runner-speed">
                40
              </span>
            </Chip>
            {!challenge && (
              <button
                className="pointer-events-auto grid h-11 w-11 place-items-center rounded-[14px] bg-[#141614]/60 text-[#f5f3ed] backdrop-blur-[2px] disabled:opacity-40"
                onClick={pause}
                disabled={!running}
                aria-label="Pause"
                data-testid="runner-pause"
              >
                <Icon name="pause" size={20} strokeWidth={2.6} />
              </button>
            )}
          </div>
        </div>
        {toast && (
          <div className="pointer-events-none absolute inset-x-0 top-[22%] z-10 flex justify-center" aria-live="polite">
            <span className="anim-rise font-display rounded-full bg-[#f3c65d] px-4 py-1.5 text-lg font-extrabold text-[#242824] shadow-2">{toast}</span>
          </div>
        )}

        {/* States */}
        {phase === "loading" && (
          <StageCard testId="runner-loading">
            <Icon name="refresh" size={28} className="anim-spin" />
            <p className="font-bold">Loading the terraces…</p>
          </StageCard>
        )}
        {phase === "ready" && (
          <StageCard testId="runner-ready">
            <p className="font-display text-[28px] leading-none font-extrabold">Terrace Dash</p>
            <ul className="grid w-full grid-cols-2 gap-2 text-left text-[13px] leading-snug">
              <Rule swatch="bg-[#f6c445]" title="Yellow hurdle" body="Jump" />
              <Rule swatch="bg-[#9a8afb]" title="Purple bar" body="Slide" />
              <Rule swatch="bg-[#ef6a5e]" title="Red wall" body="Change lane" />
              <Rule swatch="bg-[#f8c94a] rounded-full" title="Coin" body="+10 points" />
            </ul>
            <p className="text-xs opacity-75">Swipe, tap the buttons, or use the arrow keys.</p>
            {best && <p className="text-sm font-bold text-[#f3c65d]">Your best: {best.label}</p>}
            <StageButton icon="play" onClick={start} testId="runner-start">
              Start run
            </StageButton>
          </StageCard>
        )}
        {phase === "count" && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#141614]/35" data-testid="runner-countdown" aria-live="assertive">
            <span className="anim-rise font-display text-[110px] leading-none font-extrabold text-white drop-shadow-[0_6px_0_rgba(18,27,40,0.6)]" key={count}>
              {count || "GO"}
            </span>
          </div>
        )}
        {phase === "paused" && (
          <StageCard testId="runner-paused">
            <Icon name="pause" size={30} />
            <p className="font-display text-2xl font-extrabold">{challenge ? "You stepped away" : "Paused"}</p>
            {challenge && <p className="text-sm opacity-80">Challenge rounds can't be paused: the round clock kept running.</p>}
            <StageButton icon="play" onClick={resume} testId="runner-resume">
              {challenge ? "Keep running" : "Resume"}
            </StageButton>
            {!challenge && (
              <div className="grid w-full grid-cols-2 gap-2">
                <StageButton variant="ghost" icon="refresh" onClick={again}>
                  Restart
                </StageButton>
                <StageButton variant="ghost" icon="chevronLeft" onClick={() => navigate("/game/runner")}>
                  Quit
                </StageButton>
              </div>
            )}
          </StageCard>
        )}
        {phase === "over" && (
          <StageCard testId="runner-over">
            <p className="eyebrow !text-[#f3c65d]">{final.crashed ? "Crashed" : "Time's up"}</p>
            <p className="font-display tabular text-[52px] leading-none font-extrabold" data-testid="runner-final">
              {final.score.toLocaleString("en-IN")}
            </p>
            <p className="text-xs font-bold tracking-wide uppercase opacity-70">points</p>
            <dl className="grid w-full grid-cols-3 gap-2 text-center">
              <Stat label="Distance" value={`${final.dist} m`} />
              <Stat label="Coins" value={String(final.coins)} />
              <Stat label="Best" value={challenge ? "—" : best ? best.label.replace(" pts", "") : String(final.score)} />
            </dl>
            {isBest && <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p>}
            {!challenge ? (
              <>
                <StageButton icon="refresh" onClick={again} testId="runner-again">
                  Run again
                </StageButton>
                <StageButton variant="ghost" icon="chevronLeft" onClick={() => navigate("/game/runner")}>
                  Back to game page
                </StageButton>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm font-semibold opacity-85">
                <Icon name="refresh" size={16} className="anim-spin" /> Sending your run to be checked…
              </p>
            )}
          </StageCard>
        )}
      </div>

      {/* Arcade controls: left thumb steers, right thumb jumps and slides */}
      <div
        className={cn(
          "runner-controls safe-bottom-tight relative z-10 shrink-0 bg-[#141d2a] px-3 pt-2.5",
          "[@media(orientation:landscape)_and_(max-height:560px)]:pointer-events-none [@media(orientation:landscape)_and_(max-height:560px)]:absolute [@media(orientation:landscape)_and_(max-height:560px)]:inset-x-0 [@media(orientation:landscape)_and_(max-height:560px)]:bottom-0 [@media(orientation:landscape)_and_(max-height:560px)]:bg-transparent",
        )}
        role="group"
        aria-label="Controls"
        data-testid="runner-controls"
      >
        <div className="mx-auto flex h-[clamp(56px,10dvh,76px)] max-w-[560px] items-stretch justify-between gap-3 [@media(orientation:landscape)_and_(max-height:560px)]:max-w-none">
          <div className="pointer-events-auto grid w-[46%] max-w-[230px] grid-cols-2 gap-2">{pads.slice(0, 2)}</div>
          <div className="pointer-events-auto grid w-[46%] max-w-[230px] grid-cols-2 gap-2">{pads.slice(2)}</div>
        </div>
      </div>
    </div>
  );
}

function Chip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="rounded-[14px] bg-[#141614]/60 px-2.5 py-1.5 text-center text-[#f5f3ed] backdrop-blur-[2px]">
      <span className="block text-[10px] leading-none font-bold tracking-[0.1em] uppercase opacity-70">{label}</span>
      <span className="font-display tabular block text-[17px] leading-tight font-extrabold">{children}</span>
    </span>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] bg-white/8 px-2 py-2">
      <dt className="text-[10px] font-bold tracking-wide uppercase opacity-65">{label}</dt>
      <dd className="font-display tabular text-[17px] font-extrabold">{value}</dd>
    </div>
  );
}
function Rule({ swatch, title, body }: { swatch: string; title: string; body: string }) {
  return (
    <li className="flex items-center gap-2 rounded-[12px] bg-white/8 px-2.5 py-2">
      <span className={cn("h-4 w-4 shrink-0 rounded-[4px]", swatch)} aria-hidden />
      <span>
        <b className="block leading-tight">{title}</b>
        <span className="opacity-75">{body}</span>
      </span>
    </li>
  );
}
