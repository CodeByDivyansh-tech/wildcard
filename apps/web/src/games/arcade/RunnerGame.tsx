import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as Run from "@toli/shared/games/runner";
import { ArcadePad, StageButton } from "../../design/GameShell";
import { Icon } from "../../design/Icon";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { buzz, useCalmMotion } from "../../lib/motion";
import { navigate } from "../../lib/router";
import { sfx } from "../../lib/sound";
import { Pacer } from "../../lib/pacer";
import { perf } from "../../lib/perf";
import { useSettings } from "../../lib/settings";
import { SpeedMeter } from "../../design/SpeedMeter";
import { isTouch } from "../../design/SteerSettings";
import { hasWebGL } from "../../three/support";
import { autoLevel, drawsInSoftware, rememberSlow } from "../race/scene/quality";
import { counts, loadBook, progress, rank, saveBook, settle, type Book } from "./runner/missions";
import type { RunnerWorld } from "./runner/world";
import { newFx, RunnerScene, type Fx } from "./runnerScene";
import type { ArcadeProps } from "./types";

type Phase = "loading" | "ready" | "count" | "run" | "paused" | "ending" | "over";
/** Metres between two clock towers. */
const TOWER = 500;
const TAUGHT = "wildcard.runner.taught";
const POWER_NAME: Record<Run.Power, string> = { kite: "Kite", magnet: "Magnet", umbrella: "Umbrella", double: "Double points" };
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
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<RunnerWorld | null>(null);
  const { lowData, graphics, runPads, motionBlur } = useSettings();
  const blurRef = useRef(motionBlur);
  blurRef.current = motionBlur;
  const [failed3D, setFailed3D] = useState(false);
  const in3D = !lowData && !failed3D && hasWebGL();
  const [touch] = useState(isTouch);
  const scene = useRef<RunnerScene | null>(null);
  const fx = useRef<Fx>(newFx());
  const sim = useRef<Run.RunState>(Run.createRun(seed));
  const inputs = useRef<Run.RunInput[]>([]);
  const queue = useRef<Run.Action[]>([]);
  const [phase, setPhase] = useState<Phase>("loading");
  const phaseRef = useRef<Phase>("loading");
  phaseRef.current = phase;
  const [count, setCount] = useState(3);
  const [final, setFinal] = useState({ score: 0, coins: 0, dist: 0, crashed: false, flow: 1, close: 0, on: null as Run.RunState["crashCell"] });
  const [book, setBook] = useState<Book>(loadBook);
  const goalsMet = useRef(new Set<number>());
  /** What this player still has to be shown once: steering, jumping, sliding. */
  const lesson = useRef<Set<string>>(new Set(loadTaught()));
  const [tip, setTip] = useState<"L" | "R" | "J" | "S" | null>(null);
  const tipRef = useRef<typeof tip>(null);
  const [isBest, setIsBest] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const challenge = mode === "challenge";
  const maxTicks = spec?.maxTicks ?? Run.MAX_TICKS;
  const store = useArcade();
  const best = store.best.runner, oldBest = store.best["runner:old"];
  const resumeAfter = useRef(false);

  // HUD numbers are written straight to the DOM ten times a second: no re-render per frame.
  const hud = {
    score: useRef<HTMLSpanElement>(null),
    dist: useRef<HTMLSpanElement>(null),
    coins: useRef<HTMLSpanElement>(null),
    speed: useRef<HTMLSpanElement>(null),
    road: useRef<HTMLSpanElement>(null),
    time: useRef<HTMLSpanElement>(null),
    times: useRef<HTMLSpanElement>(null),
    chain: useRef<HTMLSpanElement>(null),
    powers: useRef<HTMLDivElement>(null),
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
    if (hud.road.current) hud.road.current.style.transform = `scaleX(${((s.dist % TOWER) / TOWER).toFixed(3)})`;
    const m = Run.multiplier(s);
    if (hud.times.current) hud.times.current.textContent = `×${m}`;
    if (hud.chain.current) hud.chain.current.style.transform = `scaleX(${m === Run.MAX_FLOW ? 1 : ((s.flow % Run.FLOW_STEP) / Run.FLOW_STEP).toFixed(2)})`;
    if (hud.powers.current)
      for (const el of hud.powers.current.children as unknown as HTMLElement[]) {
        const k = el.dataset.power as Run.Power, left = k === "umbrella" ? (s.power.umbrella ? 1 : 0) : s.power[k] / Run.POWER_TICKS[k];
        el.hidden = left <= 0;
        (el.lastElementChild as HTMLElement).style.transform = `scaleX(${left.toFixed(2)})`;
      }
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
  const ready = useCallback(() => setPhase((p) => (p === "loading" ? (challenge ? "count" : "ready") : p)), [challenge]);
  const pacer = useRef(new Pacer(touch));
  useLayoutEffect(() => {
    if (in3D) return;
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
    perf.reset();
    perf.look = "simple view";
    ready();
    return () => {
      ro.disconnect();
      scene.current = null;
    };
  }, [in3D, ready]);
  useEffect(() => {
    // Quality follows low-data / reduced motion; repaint the skyline at the new pixel ratio.
    const st = stage.current;
    if (st && scene.current) scene.current.resize(st.clientWidth, st.clientHeight);
  }, [calm]);

  /* ---------- the 3D rooftops: fetched only here, tested for speed before the first step ---------- */
  useEffect(() => {
    if (!in3D) return;
    let gone = false, made: RunnerWorld | null = null;
    const level = graphics === "auto" ? autoLevel() : graphics;
    perf.reset();
    import("./runner/world")
      .then(async ({ createRunnerWorld }) => {
        if (gone || !host.current) return;
        const software = drawsInSoftware();
        made = createRunnerWorld({ host: host.current, level, software, calm: () => calmRef.current, blur: () => blurRef.current, onLost: () => setFailed3D(true) });
        await made.prepare(sim.current);
        if (!gone && !software) await made.tune(touch ? 10.5 : 13);
        if (gone) return;
        perf.look = `${level} ${made.info().sharp.toFixed(1)}x`;
        world.current = made;
        if (import.meta.env.DEV) (window as unknown as { __run?: unknown }).__run = made;
        ready();
      })
      .catch((e) => {
        console.warn("3D rooftops could not start", e);
        if (!gone) setFailed3D(true);
      });
    return () => {
      gone = true;
      world.current = null;
      made?.dispose();
    };
  }, [in3D, graphics, touch, ready]);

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

  useEffect(() => {
    const stop = () => (phaseRef.current === "run" || phaseRef.current === "count") && !challenge && pause();
    window.addEventListener("wildcard:pause", stop);
    return () => window.removeEventListener("wildcard:pause", stop);
  }, [pause, challenge]);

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

  /* ---------- swipes ---------- */
  const finger = useRef<{ x: number; y: number; id: number; t: number; did?: Run.Action } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("button")) return;
    finger.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const t = finger.current;
    if (!t || t.id !== e.pointerId) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y, far = Math.max(Math.abs(dx), Math.abs(dy));
    // A quick flick counts sooner than a slow drag, and a resting thumb never counts.
    const quick = far / Math.max(1, e.timeStamp - t.t) > 0.45;
    if (far < (quick ? 18 : 30)) return void (e.timeStamp - t.t > 220 && (finger.current = { ...t, x: e.clientX, y: e.clientY, t: e.timeStamp }));
    if (Math.abs(Math.abs(dx) - Math.abs(dy)) < far * 0.18 && far < 46) return; // too close to a diagonal: wait and see
    const a: Run.Action = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "L" : "R") : dy < 0 ? "J" : "S";
    // Start again from here, so up-then-left works without lifting. However long, one swipe one way is one move.
    finger.current = { ...t, x: e.clientX, y: e.clientY, t: e.timeStamp, did: a };
    if (a === t.did) return;
    press(a);
    buzz(5);
  };
  const onPointerEnd = () => (finger.current = null);
  useEffect(() => {
    const el = stage.current!, still = (e: TouchEvent) => e.cancelable && phaseRef.current === "run" && e.preventDefault();
    el.addEventListener("touchmove", still, { passive: false });
    return () => el.removeEventListener("touchmove", still);
  }, []);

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
    let raf = 0, last = performance.now(), drawn: number | null = null, acc = 0, wrote = 0;
    let lastMilestone = Math.floor(sim.current.dist / 500), seconds = 0, time = 0, frames = 0, late = 0, slow = 0, told = false;
    let events: Run.RunEvent[] = [];
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = sim.current, ph = phaseRef.current;
      if (ph === "run" && !s.crashed && s.tick < maxTicks) {
        // The very first time something is in the way, time runs a little slower while the tip is up.
        acc += Math.min(250, now - last) * (tipRef.current && !challenge ? 0.55 : 1);
        while (acc >= 1000 / Run.TPS && !s.crashed && s.tick < maxTicks) {
          acc -= 1000 / Run.TPS;
          while (queue.current.length) {
            const a = queue.current.shift()!;
            inputs.current.push({ t: s.tick, a });
            Run.act(s, a);
            learned(a);
            if (stage.current) stage.current.dataset.moves = (stage.current.dataset.moves ?? "") + a;
          }
          Run.step(s);
          if (s.events.length) {
            events.push(...s.events);
            hear(s, s.events);
            s.events.length = 0;
          }
        }
        const ms = Math.floor(s.dist / 500);
        if (ms > lastMilestone) {
          lastMilestone = ms;
          showToast(`${ms * 500} m`);
        } else if (ms < lastMilestone) lastMilestone = ms;
        if (s.crashed || s.tick >= maxTicks) finish();
      } else acc = 0;
      last = now;
      if (now - wrote > 95) {
        wrote = now;
        writeHud();
        if (phaseRef.current === "run" && !s.crashed) coach(s);
      }
      if (!pacer.current.tick(now)) return;
      const gap = drawn === null ? 16 : now - drawn;
      drawn = now;
      // Draw the part of a step that has passed since the last whole one, or the rooftops shake at any speed but exactly 60.
      const part = ph === "run" && !s.crashed ? acc / (1000 / Run.TPS) : 0;
      const dist = s.dist + (s.speed / Run.TPS) * part;
      const seen = part ? { ...s, dist, laneT: s.laneT + part, y: s.air && !s.power.kite ? Math.max(Run.floorAt(s, s.lane, dist) ?? -9, s.y + (s.vy / Run.TPS) * part) : s.y } : s;
      const from = performance.now(), moving = ph === "run" || ph === "ending";
      if (world.current) world.current.frame(seen, Math.min(0.1, gap / 1000), moving, s, events);
      else scene.current?.draw(seen, fx.current, now, moving);
      events = [];
      if (gap > 300 || ph !== "run") return void (time = frames = late = 0);
      perf.log.add(gap);
      perf.work += (performance.now() - from - perf.work) * 0.05;
      perf.target = pacer.current.target;
      time += gap;
      frames += 1;
      if (gap > pacer.current.target * 1.45) late += 1;
      if (time < 1000) return;
      const share = late / frames;
      time = frames = late = 0;
      if (++seconds <= 1) return;
      if (share < 0.12) return void (slow = Math.max(0, slow - 1));
      if (++slow % 2 || !world.current) return;
      if (world.current.lighten()) return void (perf.look = perf.look.replace(/[\d.]+x/, `${world.current.info().sharp.toFixed(1)}x`));
      if (!told && graphics === "auto") {
        told = true;
        rememberSlow(autoLevel());
      }
      if (touch) pacer.current.slower();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxTicks]);

  /* ---------- sounds and small celebrations ---------- */
  const coinRun = useRef({ n: 0, at: 0 });
  const hear = (s: Run.RunState, events: Run.RunEvent[]) => {
    for (const e of events) {
      if (e === "jump") sfx.whoosh(1);
      else if (e === "slide") sfx.whoosh(0.6);
      else if (e === "land") sfx.step();
      else if (e === "coin") {
        // A row of coins climbs the scale.
        const c = coinRun.current;
        c.n = s.tick - c.at < 40 ? Math.min(11, c.n + 1) : 0;
        c.at = s.tick;
        sfx.coin(c.n);
        if (!world.current) coinPickup(s, 1);
      } else if (e === "close") {
        sfx.whoosh(1.5);
        showToast("Close call!");
      } else if (e === "flow") {
        sfx.lap();
        showToast(`×${Run.multiplier(s)}`);
      } else if (e === "stumble") {
        sfx.thud(0.6);
        buzz(30);
        fx.current.shake = 8;
        showToast("Careful!");
      } else if (e === "saved") {
        sfx.boost();
        buzz(30);
        showToast("Saved by the umbrella");
      } else if (e === "power") {
        sfx.boost();
        const got = s.pickups.filter((p) => p.taken).at(-1);
        if (got) showToast(POWER_NAME[got.kind]);
      }
    }
    // Goals finished along the way.
    if (!challenge)
      for (const g of progress(bookRef.current, counts(s)))
        if (g.done && !goalsMet.current.has(g.i)) {
          goalsMet.current.add(g.i);
          sfx.turn();
          showToast(`Goal done: ${g.text}`);
        }
  };
  const bookRef = useRef(book);
  bookRef.current = book;

  /* ---------- the first time: show the swipe at the moment it is needed ---------- */
  const learned = (a: Run.Action) => {
    const k = a === "R" ? "L" : a;
    if (!lesson.current.has(k)) {
      lesson.current.add(k);
      try {
        localStorage.setItem(TAUGHT, [...lesson.current].join(""));
      } catch {
        /* shown again next time */
      }
    }
    if (tipRef.current) {
      tipRef.current = null;
      setTip(null);
    }
  };
  const coach = (s: Run.RunState) => {
    if (lesson.current.size >= 3) return;
    let want: typeof tip = null;
    const next = s.rows.find((w) => w.z > s.dist), secs = next ? (next.z - s.dist) / s.speed : 9, c = next?.cells[s.lane];
    if (next && secs < 0.95 && !s.air && s.y < 1) {
      if (c === "block" && !lesson.current.has("L")) want = s.lane > 0 && next.cells[s.lane - 1] !== "block" ? "L" : s.lane < 2 && next.cells[s.lane + 1] !== "block" ? "R" : "L";
      else if (c === "low" && !lesson.current.has("J") && secs < 0.6) want = "J";
      else if (c === "high" && !lesson.current.has("S") && secs < 0.6) want = "S";
    }
    if (want !== tipRef.current) {
      tipRef.current = want;
      setTip(want);
    }
  };

  const toastTimer = useRef(0);
  const showToast = (t: string) => {
    setToast(t);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1100);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const coinPickup = (s: Run.RunState, n: number) => {
    if (calmRef.current || !scene.current) return;
    const p = scene.current.coinScreen(s.lane, 0.2, fx.current);
    for (let i = 0; i < 8; i++)
      fx.current.parts.push({ x: p.x, y: p.y, vx: (Math.random() - 0.5) * 260, vy: -120 - Math.random() * 220, life: 0.5, max: 0.5, size: 4 + Math.random() * 3, color: i % 2 ? "#ffe08a" : "#ffffff" });
    fx.current.pops.push({ text: `+${10 * n}`, x: p.x, y: p.y - 10, life: 0.8 });
  };

  const finish = () => {
    const s = sim.current;
    const score = Run.runScore(s);
    setFinal({ score, coins: s.coins, dist: Math.floor(s.dist), crashed: s.crashed, flow: s.stats.bestFlow, close: s.stats.close, on: s.crashCell });
    tipRef.current = null;
    setTip(null);
    if (!challenge) {
      const next = settle(bookRef.current, counts(s));
      saveBook(next);
      setShown(progress(bookRef.current, counts(s)));
      setBook(next);
    }
    if (s.crashed) {
      sfx.thud(1);
      sfx.capture();
      buzz(40);
      fx.current.shake = 16;
      fx.current.flash = 1;
    } else sfx.win?.();
    if (!challenge) setIsBest(saveBest("runner", score, `${score.toLocaleString("en-IN")} pts`));
    onDone?.({ game: "runner", inputs: inputs.current, rules: Run.RULES }, `${score.toLocaleString("en-IN")} pts`);
    // Let the fall play out before the summary comes up.
    setPhase("ending");
    window.setTimeout(() => setPhase((p) => (p === "ending" ? "over" : p)), calmRef.current ? 150 : 900);
  };

  // The camera steps aside for the words before and after a run.
  useEffect(() => {
    world.current?.stepAside(phase === "loading" || phase === "ready" || phase === "over");
  }, [phase]);

  const [shown, setShown] = useState<ReturnType<typeof progress>>([]);
  const again = () => {
    // Today's run stays the same rooftops all day; any other run is a new one.
    sim.current = Run.createRun(mode === "daily" || !onRestart ? seed : onRestart());
    goalsMet.current.clear();
    pacer.current = new Pacer(touch);
    inputs.current = [];
    queue.current = [];
    if (stage.current) stage.current.dataset.moves = "";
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
        style={{ touchAction: "none", container: "runner / size" }}
        data-testid="runner-stage"
      >
        {in3D ? <div ref={host} className="absolute inset-0" role="img" aria-label="Terrace Dash. Swipe, or use the arrow keys." data-testid="runner-3d" /> : <canvas ref={canvas} className="absolute inset-0 block h-full w-full" role="img" aria-label="Terrace Dash. Swipe, or use the arrow keys." />}
        <SpeedMeter />

        {/* HUD */}
        <div className={cn("pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2 transition-opacity duration-300 sm:p-3", (phase === "loading" || phase === "ready" || phase === "over") && "opacity-0")} data-testid="runner-hud">
          <div className="rounded-[14px] bg-[#141614]/60 px-3 py-1.5 text-[#f5f3ed]">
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
            <span className="mt-1 flex items-center gap-1.5" title="To the next clock tower">
              <span className="block h-1 flex-1 overflow-hidden rounded-full bg-white/20">
                <span ref={hud.road} className="block h-full w-full origin-left bg-[#5fd0c0]" style={{ transform: "scaleX(0)" }} />
              </span>
              <Tower className="h-3.5 w-2.5 text-[#f5f3ed]" />
            </span>
          </div>
          <div className="flex flex-wrap items-start justify-end gap-1.5">
            <Chip label="Chain">
              <span ref={hud.times} data-testid="runner-times">
                ×1
              </span>
              <span className="mt-0.5 block h-1 w-8 overflow-hidden rounded-full bg-white/20">
                <span ref={hud.chain} className="block h-full w-full origin-left bg-[#f3c65d]" style={{ transform: "scaleX(0)" }} />
              </span>
            </Chip>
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
                className="pointer-events-auto grid h-11 w-11 place-items-center rounded-[14px] bg-[#141614]/60 text-[#f5f3ed] disabled:opacity-40"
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
        <div ref={hud.powers} className="pointer-events-none absolute top-[104px] left-2 z-10 flex flex-col gap-1 sm:left-3" data-testid="runner-powers">
          {(Object.keys(POWER_NAME) as Run.Power[]).map((k) => (
            <div key={k} data-power={k} hidden className="relative overflow-hidden rounded-[10px] bg-[#141614]/65 px-2.5 py-1 text-xs font-bold text-[#f5f3ed]">
              <span className="relative z-10">{POWER_NAME[k]}</span>
              <span className={cn("absolute inset-0 origin-left opacity-60", { kite: "bg-[#e5533d]", magnet: "bg-[#c23a30]", umbrella: "bg-[#1f9e8f]", double: "bg-[#3a9d55]" }[k])} aria-hidden />
            </div>
          ))}
        </div>
        {tip && (
          <div className="pointer-events-none absolute inset-x-0 top-[34%] z-10 flex flex-col items-center gap-2" data-testid="runner-tip" data-tip={tip}>
            <span className={cn("run-tip grid h-20 w-20 place-items-center rounded-full bg-white/92 text-[#1c2738] shadow-3", `run-tip-${tip}`)}>
              <Icon name={({ L: "chevronLeft", R: "chevronRight", J: "arrowUp", S: "arrowDown" } as const)[tip]} size={44} strokeWidth={3} />
            </span>
            <span className="rounded-full bg-[#141614]/75 px-4 py-1.5 text-base font-bold text-white">
              {touch ? "Swipe" : "Press"} {{ L: "left to go round", R: "right to go round", J: "up to jump", S: "down to slide" }[tip]}
            </span>
          </div>
        )}
        {toast && (
          <div className="pointer-events-none absolute inset-x-0 top-[22%] z-10 flex justify-center" aria-live="polite">
            <span className="anim-rise font-display rounded-full bg-[#f3c65d] px-4 py-1.5 text-lg font-extrabold text-[#242824] shadow-2">{toast}</span>
          </div>
        )}

        {/* States */}
        {phase === "loading" && (
          <Panel testId="runner-loading">
            <Icon name="refresh" size={28} className="anim-spin" />
            <p className="font-bold">Loading the terraces…</p>
          </Panel>
        )}
        {phase === "ready" && (
          <Panel testId="runner-ready">
            <div className="flex w-full items-end justify-between gap-3">
              <p className="font-display text-[34px] leading-[0.95] font-extrabold text-balance sm:text-[44px]">Terrace Dash</p>
              {best && (
                <p className="shrink-0 text-right text-xs leading-tight font-semibold">
                  <span className="opacity-75">Your best</span>
                  <b className="font-display tabular block text-lg text-[#f3c65d]">{best.label.replace(" pts", "")}</b>
                </p>
              )}
            </div>
            <ul className="grid w-full grid-cols-4 gap-1.5 text-center text-xs font-bold">
              <Rule art="low" body="Jump" />
              <Rule art="high" body="Slide" />
              <Rule art="block" body="Go round" />
              <Rule art="coin" body="+10" />
            </ul>
            <p className="w-full text-[13px] leading-snug opacity-85 [@media(max-height:460px)]:hidden">{touch ? "Swipe left, right, up and down." : "Arrow keys or W A S D. Space jumps too."} Clean moves raise your multiplier.</p>
            <Goals list={progress(book, counts(Run.createRun(1)))} title={`Goals · ${rank(book.done)}`} />
            {!best && oldBest && <p className="text-xs opacity-75">New rules, new best to set. Under the old rules: {oldBest.label}</p>}
            <StageButton icon="play" onClick={start} testId="runner-start">
              Start run
            </StageButton>
          </Panel>
        )}
        {phase === "count" && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#141614]/35" data-testid="runner-countdown" aria-live="assertive">
            <span className="anim-rise font-display text-[110px] leading-none font-extrabold text-white drop-shadow-[0_6px_0_rgba(18,27,40,0.6)]" key={count}>
              {count || "GO"}
            </span>
          </div>
        )}
        {phase === "paused" && (
          <Panel testId="runner-paused">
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
            {!challenge && (
              <StageButton variant="ghost" icon="help" onClick={() => window.dispatchEvent(new Event("wildcard:help"))} testId="runner-howto">
                How to play
              </StageButton>
            )}
          </Panel>
        )}
        {phase === "over" && (
          <Panel testId="runner-over">
            <div className="flex w-full items-end justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#f3c65d]">{!final.crashed ? "You made it to the end" : final.on === "gap" ? "Missed the jump" : final.on === "low" ? "Tripped over it" : final.on === "high" ? "Should have slid" : "Ran into it"}</p>
                <p className="font-display tabular text-[54px] leading-[0.95] font-extrabold" data-testid="runner-final">
                  <CountUp to={final.score} still={calm} />
                </p>
                <p className="text-xs font-semibold opacity-75">points</p>
              </div>
              {isBest && <p className="anim-pop mb-1 shrink-0 rounded-full bg-[#f3c65d] px-3 py-1.5 text-sm font-extrabold text-[#242824]">New personal best!</p>}
            </div>
            <Route dist={final.dist} />
            <dl className="grid w-full grid-cols-3 gap-2 text-center">
              <Stat label="Distance" value={`${final.dist} m`} />
              <Stat label="Coins" value={String(final.coins)} />
              <Stat label="Best chain" value={`×${final.flow}`} extra />
              <Stat label="Close calls" value={String(final.close)} extra />
              <Stat label="Time" value={fmtTime(Math.round(sim.current.tick / Run.TPS))} extra />
              <Stat label="Best" value={challenge ? "—" : best ? best.label.replace(" pts", "") : String(final.score)} />
            </dl>
            {!challenge && <Goals list={shown} title={`Goals · ${rank(book.done)}`} />}
            {!challenge ? (
              <div className="grid w-full grid-cols-[1fr_auto] gap-2">
                <StageButton icon="refresh" onClick={again} testId="runner-again">
                  Run again
                </StageButton>
                <button type="button" onClick={() => navigate("/game/runner")} aria-label="Back to game page" className="grid h-full min-h-12 w-14 place-items-center rounded-[16px] border-2 border-white/25 text-[#f5f3ed]">
                  <Icon name="chevronLeft" size={22} />
                </button>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-sm font-semibold opacity-85">
                <Icon name="refresh" size={16} className="anim-spin" /> Sending your run to be checked…
              </p>
            )}
          </Panel>
        )}
      </div>

      {/* For anyone who would rather press than swipe: left thumb steers, right thumb jumps and slides. */}
      {runPads && (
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
      )}
    </div>
  );
}

function Chip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="rounded-[14px] bg-[#141614]/60 px-2.5 py-1.5 text-center text-[#f5f3ed]">
      <span className="block text-[10px] leading-none font-bold tracking-[0.1em] uppercase opacity-70">{label}</span>
      <span className="font-display tabular block text-[17px] leading-tight font-extrabold">{children}</span>
    </span>
  );
}
/** `extra` ones make way on a short screen, so the button that starts the next run is always in sight. */
function Stat({ label, value, extra }: { label: string; value: string; extra?: boolean }) {
  return (
    <div className={cn("rounded-[14px] bg-black/35 px-2 py-2", extra && "[@media(max-height:660px)]:hidden")}>
      <dt className="text-[10px] font-bold tracking-wide uppercase opacity-65">{label}</dt>
      <dd className="font-display tabular text-[17px] font-extrabold">{value}</dd>
    </div>
  );
}
/** Words over the city: along the bottom of a tall screen, down the left of a wide one. The picture stays in view. */
function Panel({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div className="run-panel absolute inset-0 z-20 flex" data-testid={testId}>
      <div className="run-words anim-rise flex max-h-full w-full flex-col items-center gap-2.5 overflow-y-auto text-[#f5f3ed] sm:gap-3.5">{children}</div>
    </div>
  );
}
/** The things themselves, drawn small, in the colours and shapes they have on the roofs. */
const ART: Record<"low" | "high" | "block" | "coin", ReactNode> = {
  low: (
    <>
      <path d="M8 15v13M32 15v13" stroke="#8b9094" strokeWidth="3" />
      <rect x="3" y="12" width="34" height="6" rx="3" fill="#f3b61f" />
      <rect x="3" y="20" width="34" height="4.5" rx="2.2" fill="#d99c12" />
      <path d="M12 12v6M20 12v6M28 12v6" stroke="#22252a" strokeWidth="2.6" />
    </>
  ),
  high: (
    <>
      <path d="M5 3v26M35 3v26" stroke="#8a7460" strokeWidth="2.4" />
      <path d="M5 5h30" stroke="#e9e4d8" strokeWidth="1.2" />
      <path d="M7 5h8l-1 13q-3 2-7 0zM16.500 5h7v14q-4 1.500-7 0zM25 5h8v13q-4 2-7 0z" fill="#8a55d6" />
      <path d="M16.500 5h7v14q-4 1.500-7 0z" fill="#ab82ea" />
    </>
  ),
  block: (
    <>
      <rect x="8" y="6" width="24" height="23" fill="#d8392b" />
      <rect x="6" y="3" width="28" height="4" fill="#efe4d2" />
      <rect x="15" y="13" width="10" height="16" fill="#7d1f17" />
      <circle cx="22.500" cy="21" r="1.100" fill="#e9c25a" />
    </>
  ),
  coin: (
    <>
      <circle cx="20" cy="16" r="11" fill="#c98a14" />
      <circle cx="20" cy="16" r="8.500" fill="#f8c94a" />
      <path d="M16.500 13.500a5 5 0 0 1 5-2.500" stroke="#fff3cf" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
};
function Rule({ art, body }: { art: keyof typeof ART; body: string }) {
  return (
    <li className="flex flex-col items-center gap-1 rounded-[14px] bg-black/35 px-1 py-2">
      <svg viewBox="0 0 40 32" className="h-8 w-10" aria-hidden>
        {ART[art]}
      </svg>
      {body}
    </li>
  );
}
function Tower({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 10 14" className={className} fill="currentColor" aria-hidden>
      <path d="M5 0l3.500 4H8v10H2V4h-.5zM5 5.200a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400z" fillRule="evenodd" />
    </svg>
  );
}
/** How far you came, against the clock towers you passed and the next one. */
function Route({ dist }: { dist: number }) {
  const next = Math.floor(dist / TOWER) + 1, end = next * TOWER;
  return (
    <div className="w-full" data-testid="runner-route">
      <div className="relative h-6">
        <span className="absolute inset-x-0 bottom-1 h-1.5 rounded-full bg-white/20" />
        <span className="run-road absolute bottom-1 left-0 h-1.5 rounded-full bg-[#5fd0c0]" style={{ width: `${(dist / end) * 100}%` }} />
        {Array.from({ length: next }, (_, i) => (
          <span key={i} className={cn("absolute inset-y-0", i === next - 1 ? "text-white" : "text-[#5fd0c0]")} style={{ left: `${((i + 1) / next) * 100}%` }}>
            <Tower className={cn("absolute bottom-2 h-4 w-3", i === next - 1 ? "-left-3" : "-left-1.5")} />
          </span>
        ))}
      </div>
      <p className="text-xs leading-tight font-semibold opacity-80">{end - dist} m to {next === 1 ? "the first clock tower" : `clock tower ${next}`}</p>
    </div>
  );
}
/** The score runs up to its number. */
function CountUp({ to, still }: { to: number; still: boolean }) {
  const [n, setN] = useState(still ? to : 0);
  useEffect(() => {
    if (still) return setN(to);
    let raf = 0;
    const from = performance.now(), tick = (t: number) => {
      const k = Math.min(1, (t - from) / 700);
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, still]);
  return <>{n.toLocaleString("en-IN")}</>;
}

function loadTaught(): string[] {
  try {
    return [...(localStorage.getItem(TAUGHT) ?? "")];
  } catch {
    return [];
  }
}
/** Three goals with how far along they are. */
function Goals({ list, title }: { list: ReturnType<typeof progress>; title: string }) {
  return (
    <div className="w-full rounded-[14px] bg-black/35 px-3 py-2 text-left [@media(max-height:660px)]:hidden" data-testid="runner-goals">
      <p className="text-[11px] font-bold tracking-wide uppercase opacity-70">{title}</p>
      <ul className="mt-1 flex flex-col gap-1.5">
        {list.map((g) => (
          <li key={g.i} className="text-[13px] leading-tight">
            <span className="flex items-baseline justify-between gap-2">
              <span className={cn(g.done && "font-bold text-[#f3c65d]")}>{g.text}</span>
              <span className="tabular shrink-0 text-xs opacity-75">{g.done ? "Done" : `${g.have.toLocaleString("en-IN")}/${g.need.toLocaleString("en-IN")}`}</span>
            </span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/15">
              <span className="block h-full rounded-full bg-[#f3c65d]" style={{ width: `${Math.round((g.have / g.need) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
