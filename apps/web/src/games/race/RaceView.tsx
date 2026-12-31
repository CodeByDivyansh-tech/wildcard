import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Race } from "@toli/shared";
import { buzz } from "../../lib/motion";
import { Avatar } from "../../design/Avatar";
import { HelpSpot } from "../../design/HowTo";
import { Icon } from "../../design/Icon";
import { Spinner } from "../../design/primitives";
import { cn } from "../../lib/cn";
import { perf } from "../../lib/perf";
import { useSettings } from "../../lib/settings";
import { isTouch } from "../../design/SteerSettings";
import { SpeedMeter } from "../../design/SpeedMeter";
import { NO_HANDS, PhoneControls, type Hands } from "./PhoneControls";
import { NO_KEYS, RaceButtons, type Keys } from "./RaceButtons";
import { letGo, TurnPhone, usePhoneSideways, usePhoneUpright } from "./sideways";
import { meadowRestarted, saveBest, useArcade } from "../../lib/arcadeStore";
import { engine, sfx, useMuted } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RaceMatch, RoomState } from "../../room/types";
import { hasWebGL } from "../../three/support";
import { LOOKS } from "./looks";
import { RaceStore } from "./raceStore";
import type { RacerLook } from "./RaceCanvas3D";
import { GHOST, type RaceLink, type Referee } from "./trial";

const RaceCanvas3D = lazy(() => import("./RaceCanvas3D"));
const RaceCanvas2D = lazy(() => import("./RaceCanvas2D"));

const ORD = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
/** Turning back in a time trial: this long to get your thumbs in place, ms. */
const RESUME_MS = 2600;
let mounted = 0;
export const clock = (ms: number) => {
  const m = Math.floor(Math.max(0, ms) / 60000);
  const s = (Math.max(0, ms) % 60000) / 1000;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
};

/**
 * Kerb Rush: the race screen. Your phone sends only controls; positions,
 * laps, checkpoints and the finishing order all come from the server.
 */
export function RaceView({ room, match, trial }: { room: Pick<RoomState, "players" | "clockOffset">; match: RaceMatch; trial?: Trial }) {
  const roomClient = useRoomClient();
  const client: RaceLink = trial?.referee ?? roomClient;
  const { lowData, graphics, autoGas, steer: steerBy, steerSense, tiltFull } = useSettings();
  const [touch] = useState(isTouch);
  const byHand = touch && steerBy !== "buttons";
  const hands = useRef<Hands>({ ...NO_HANDS });
  const [muted] = useMuted();
  const upright = usePhoneUpright(), sideways = usePhoneSideways();
  const [bars, setBars] = useState(false);
  // The next race may open at once, and then the screen should stay as it is.
  useEffect(() => {
    mounted += 1;
    return () => {
      mounted -= 1;
      window.setTimeout(() => !mounted && letGo(), 500);
    };
  }, []);
  const me = room.players.find((p) => p.isYou)!;
  const racing = match.grid.includes(me.id);
  const store = useMemo(() => new RaceStore(racing ? me.id : null, Race.TRACKS[match.track], Race.SPECS[me.car.model]), [racing, me.id, match.track, me.car.model]);
  store.local = !!trial;
  store.onIdle = () => client.idle?.();
  const follow = racing ? me.id : null;
  const nextCheckpoint = useRef(1);
  const [failed3D, setFailed3D] = useState(false);
  const use3D = !lowData && !failed3D && hasWebGL();
  const offset = useRef(room.clockOffset);
  offset.current = room.clockOffset;
  const serverNow = useCallback(() => Date.now() + offset.current, []);
  const toGo = useCallback(() => match.goAt - (Date.now() + offset.current), [match.goAt]);
  const fail3D = useCallback(() => setFailed3D(true), []);

  const racers: RacerLook[] = useMemo(
    () =>
      match.grid.map((id) => {
        const p = room.players.find((x) => x.id === id);
        return { id, model: p?.car.model ?? "sprinter", color: p?.car.color ?? 1, name: p?.name ?? "—", ghost: id === GHOST };
      }),
    // The grid and the cars don't change during a race.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match.grid.join(",")],
  );

  // What React draws. Speed and drift charge change on every frame, so those are written straight to the page instead.
  const [hud, setHud] = useState({ order: [] as string[], lap: 0, ready: false, boost: false, wrongWay: false, off: false });
  const speedEl = useRef<HTMLSpanElement>(null);
  const chargeEl = useRef<HTMLSpanElement>(null);
  useEffect(() => client.onRaceSnap((s) => store.onSnapshot(s)), [client, store]);

  const reset = useCallback(() => {
    if (racing) store.reset();
    window.dispatchEvent(new Event("wildcard:center"));
  }, [racing, store]);

  // Keyboard, buttons, and tilt or drag each write their own; every step reads them together.
  const keys = useRef<Keys>({ ...NO_KEYS });
  const pads = useRef<Keys>({ ...NO_KEYS });
  // A time trial also waits while somebody reads how to play.
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (!trial) return;
    const stop = () => setReading(true), go = () => setReading(false);
    window.addEventListener("wildcard:pause", stop);
    window.addEventListener("wildcard:resume", go);
    return () => {
      window.removeEventListener("wildcard:pause", stop);
      window.removeEventListener("wildcard:resume", go);
    };
  }, [trial]);
  const blocked = racing && (upright || reading);
  const [resumeAt, setResumeAt] = useState(0);
  const wasBlocked = useRef(blocked);
  // Before the next picture: a frame driven between the notice and the count would cost time.
  useLayoutEffect(() => {
    // Only a time trial can wait. It starts again with a short count.
    if (wasBlocked.current && !blocked && trial && Date.now() > match.goAt - RESUME_MS) setResumeAt(Date.now() + RESUME_MS);
    wasBlocked.current = blocked;
  }, [blocked, trial, match.goAt]);
  // The server holds the lights until everyone's phone is the right way round (or ten seconds have passed).
  useEffect(() => {
    if (racing && !trial && !blocked && match.stage === "countdown") client.send("race.ready");
  }, [racing, trial, blocked, match.stage, client]);
  const steer = useRef(0);
  useEffect(() => {
    const map: Record<string, keyof typeof keys.current> = {
      ArrowLeft: "left",
      KeyA: "left",
      ArrowRight: "right",
      KeyD: "right",
      ArrowUp: "gas",
      KeyW: "gas",
      ArrowDown: "brake",
      KeyS: "brake",
      Space: "drift",
      ShiftLeft: "drift",
      ShiftRight: "drift",
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "KeyR") return reset();
      const k = map[e.code];
      if (!k) return;
      e.preventDefault();
      keys.current[k] = true;
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.code];
      if (k) keys.current[k] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    const blur = () => (keys.current = { ...NO_KEYS });
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [reset]);

  // Read the controls, drive our car and send each step to the server.
  const live = useRef({ stage: match.stage, goAt: match.goAt, offset: room.clockOffset, finished: false, muted, autoGas, blocked, resumeAt });
  const over = useCallback(() => live.current.finished, []);
  live.current = { stage: match.stage, goAt: match.goAt, offset: room.clockOffset, finished: match.finishers.some((f) => f.id === me.id), muted, autoGas, blocked, resumeAt };
  useEffect(() => {
    const driving = () => {
      const l = live.current;
      return racing && l.stage === "racing" && Date.now() + l.offset >= l.goAt && !l.finished && !l.blocked && Date.now() >= l.resumeAt;
    };
    let input: Race.CarInput = Race.NO_INPUT;
    store.controls = () => (driving() ? input : null);
    store.onStep = (used, q, wasReset) => {
      if (wasReset) client.send("race.reset");
      client.sendRaceInput({ ...used, q });
      readKeys();
    };
    // The wheel turns quickly but not instantly, so a tap is a small correction.
    const readKeys = () => {
      const a = keys.current, p = pads.current, k = { left: a.left || p.left, right: a.right || p.right, gas: a.gas || p.gas, brake: a.brake || p.brake, drift: a.drift || p.drift };
      const want = (k.right ? 1 : 0) - (k.left ? 1 : 0), h = hands.current;
      // Tilting and sliding are already smooth; keys are eased.
      if (!want && (h.steer || h.gas || h.brake)) steer.current = h.steer;
      else steer.current += (want - steer.current) * (want === 0 ? 0.5 : 0.34);
      if (!h.steer && Math.abs(steer.current) < 0.02) steer.current = 0;
      const auto = live.current.autoGas;
      // Both sides held together is a drift. With automatic gas the right side is only for drifting.
      const drift = k.drift || (h.gas && (h.brake || auto)), brake = k.brake || (h.brake && !drift);
      input = { t: k.gas || h.gas || (auto && !brake) ? 1 : 0, b: brake ? 1 : 0, s: Math.round(steer.current * 100) / 100, d: drift ? 1 : 0 };
    };
    let raf = 0, last: number | null = null, stuckFor = 0, wrote = 0, hitSeen = store.hits.at(-1)?.no ?? 0, atWall = false, vWas = 0;
    const louder = (v: number, near = 1) => {
      sfx.thud(Math.min(1, v / 14) * near);
      if (near === 1) buzz(Math.round(12 + Math.min(1, v / 14) * 34));
    };
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - (last ?? now)) / 1000);
      last = now;
      store.frame(now);
      const on = driving();
      if (on && !live.current.muted) {
        engine.start();
        const c = store.pred, side = c ? Race.edge(store.track, c) : 0, moving = c ? Math.abs(c.v) : 0;
        engine.set(moving / Race.PHYS.maxSpeed, input.t === 1, {
          kerb: side > 0.86 && side <= 1.02 ? 1 : 0,
          rough: side > 1 ? 1 : 0,
          scrape: c && moving > 3 && Race.atBarrier(store.track, c) ? 1 : 0,
          tow: Math.min(1, c?.tow ?? 0),
        });
      } else engine.set(0, false);
      // Bumps the server saw. Your own you hear and feel; ones close by you only hear.
      for (const h of store.hits) {
        if (h.no <= hitSeen) continue;
        hitSeen = h.no;
        if (h.a === me.id || h.b === me.id) louder(h.v);
        else {
          const a = store.pose(h.a), b = store.pose(follow ?? store.latest()?.order[0] ?? "");
          const far = a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 99;
          if (far < 40) louder(h.v, 0.5 * (1 - far / 40));
        }
      }
      if (store.pred && on) {
        const wall = Race.atBarrier(store.track, store.pred);
        if (wall && !atWall && vWas > 7) louder(vWas * 0.6);
        atWall = wall;
        vWas = Math.abs(store.pred.v);
      }

      const car = store.pred;
      const order = store.latest()?.order;
      if (car) {
        const t = store.track.tan[car.idx];
        const fwd = Math.sin(car.h) * t.x + Math.cos(car.h) * t.z;
        const wrongWay = fwd < -0.35 && Math.abs(car.v) > 3;
        stuckFor = on && Math.abs(car.v) < 1.5 && input.t === 1 ? stuckFor + dt : 0;
        nextCheckpoint.current = car.next;
        // Ten times a second is plenty for numbers, and leaves a phone's time to the road.
        const write = now - wrote > 95;
        if (write) wrote = now;
        const speed = `${Math.round(Math.abs(store.pose(me.id)?.v ?? car.v) * 3.6)} km/h`;
        if (write && speedEl.current && speedEl.current.textContent !== speed) speedEl.current.textContent = speed;
        const charge = Math.min(1, Math.abs(car.charge) / Race.PHYS.chargeMin);
        if (write && chargeEl.current) chargeEl.current.style.transform = `scaleX(${charge.toFixed(2)})`;
        const n = { order: order ?? [], lap: car.lap, ready: charge >= 1, boost: car.boost > 0, wrongWay, off: car.off || stuckFor > 2 };
        setHud((h) => (n.lap === h.lap && n.ready === h.ready && n.boost === h.boost && n.wrongWay === h.wrongWay && n.off === h.off && n.order.join() === h.order.join() ? h : n));
      } else if (order) setHud((h) => (order.join() === h.order.join() ? h : { ...h, order }));
      perf.network = store.local ? 0 : store.delay;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      engine.stop();
    };
  }, [client, store, racing, me.id, follow]);

  // A drift that's ready, and the push when you let go.
  const was = useRef({ ready: false, boost: false });
  useEffect(() => {
    const { ready } = hud;
    if (ready && !was.current.ready) sfx.beep();
    if (hud.boost && !was.current.boost) sfx.boost();
    was.current = { ready, boost: hud.boost };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.ready, hud.boost]);

  // Your best lap on each circuit, kept on this device.
  const mine = match.lapTimes[me.id];
  const best = useArcade().best[`race:${match.track}`];
  const [newBest, setNewBest] = useState(false);
  useEffect(() => {
    if (!mine) return;
    if (saveBest(`race:${match.track}`, mine.last, clock(mine.last), (a, b) => a < b)) {
      setNewBest(true);
      const t = window.setTimeout(() => setNewBest(false), 2600);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mine?.last, hud.lap]);

  // Lap sound
  const lastLap = useRef(0);
  useEffect(() => {
    if (hud.lap > lastLap.current) sfx.lap();
    lastLap.current = hud.lap;
  }, [hud.lap]);

  const myFinish = match.finishers.find((f) => f.id === me.id);
  const myPos = hud.order.indexOf(me.id) + 1;
  /** Speed, with the drift charge filling up behind it, and the small buttons. */
  const gauges = (
    <>
      <span className={cn("relative min-w-[86px] overflow-hidden rounded-full px-2.5 py-1 text-center font-display text-base font-extrabold whitespace-nowrap tabular", hud.boost ? "bg-marigold text-marigold-ink" : "bg-[#171a1f]/80 text-[#f5f2e9]")}>
        <span ref={chargeEl} className={cn("absolute inset-0 origin-left", hud.ready ? "bg-marigold/60" : "bg-white/25")} style={{ transform: "scaleX(0)" }} aria-hidden />
        <span ref={speedEl} className="relative">0 km/h</span>
      </span>
      <Pill onClick={reset}>Reset</Pill>
      {trial && (
        <Pill onClick={trial.onRestart} testId="trial-restart">
          Restart
        </Pill>
      )}
    </>
  );

  return (
    <div className={cn("race-view no-callout overflow-hidden", sideways && !bars ? "fixed inset-0 z-[31]" : "relative h-[calc(100dvh-64px)] w-full")} style={{ background: LOOKS[Race.placeOf(match.track)].sky }} data-testid="race-view" data-track={match.track} data-full={sideways && !bars ? "" : undefined}>
      {blocked && !reading && !match.finishers.some((f) => f.id === me.id) && <TurnPhone note={trial ? (match.stage === "racing" ? "Your time is stopped until you turn back." : "The clock starts when you do.") : match.stage === "racing" ? "The race is running. Your car waits for you." : "Everyone starts together when you are ready."} />}
      <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={36} /></div>}>
        {use3D ? <RaceCanvas3D store={store} racers={racers} follow={follow} nextCheckpoint={nextCheckpoint} trackId={match.track} graphics={graphics} toGo={toGo} over={over} onFail={fail3D} /> : <RaceCanvas2D store={store} racers={racers} follow={follow} trackId={match.track} />}
      </Suspense>

      {/* HUD: top */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="flex gap-2">
          {racing && !trial && (
            <HudBox label="Pos">
              <span data-testid="race-pos">{myFinish ? ORD(match.finishers.findIndex((f) => f.id === me.id) + 1) : myPos ? ORD(myPos) : "–"}</span>
              <span className="text-sm text-ink-3">/{match.grid.length}</span>
            </HudBox>
          )}
          {racing && (
            <HudBox label="Lap">
              <span data-testid="race-lap">{Math.min(hud.lap + 1, match.laps)}</span>
              <span className="text-sm text-ink-3">/{match.laps}</span>
            </HudBox>
          )}
          <HudBox label="Time">
            <span className="tabular">{myFinish ? clock(myFinish.ms) : trial ? <TrialClock referee={trial.referee} /> : <RaceClock from={match.goAt} offset={room.clockOffset} />}</span>
          </HudBox>
          {trial?.referee.hasGhost && (
            <HudBox label="Gap">
              <Gap referee={trial.referee} />
            </HudBox>
          )}
        </div>
        {sideways && !bars && <HelpSpot className="top-2 left-[calc(50%+34px)] h-9 w-11 bg-[#171a1f]/70 text-[#f5f2e9]" />}
        {sideways && (
          <button type="button" onClick={() => setBars((v) => !v)} aria-expanded={bars} aria-label={bars ? "Hide the menu bar" : "Show the menu bar"} className="pointer-events-auto absolute top-2 left-1/2 z-10 grid h-9 w-14 -translate-x-1/2 place-items-center rounded-full bg-[#171a1f]/70 text-[#f5f2e9]" data-testid="race-bars">
            <Icon name="chevronDown" size={20} className={cn(bars && "rotate-180")} />
          </button>
        )}
        <MiniMap store={store} racers={racers} me={me.id} />
      </div>

      {/* Standings */}
      <ol className={cn("pointer-events-none absolute top-24 left-3 hidden flex-col gap-1 [@media(max-height:480px)]:!hidden", !trial && "sm:flex")} aria-label="Positions">
        {hud.order.slice(0, 8).map((id, i) => {
          const p = room.players.find((x) => x.id === id);
          if (!p) return null;
          return (
            <li key={id} className={cn("flex items-center gap-2 rounded-full bg-[#171a1f]/85 py-1 pr-3 pl-1 text-sm font-semibold text-[#f5f2e9]", id === me.id && "ring-2 ring-accent")}>
              <span className="w-5 text-center text-xs font-bold">{i + 1}</span>
              <Avatar face={p.face} color={p.color} size={22} />
              <span className="max-w-[110px] truncate">{p.isYou ? "You" : p.name}</span>
              {match.finishers.some((f) => f.id === id) && <Icon name="flag" size={14} />}
            </li>
          );
        })}
      </ol>

      {/* Countdown */}
      {(match.stage === "countdown" || Date.now() + room.clockOffset - match.goAt < 3000) && <Countdown goAt={match.goAt} offset={room.clockOffset} name={Race.TRACK_NAMES[match.track]} waiting={(match.waitingFor ?? []).filter((id) => id !== me.id).map((id) => room.players.find((p) => p.id === id)?.name ?? "").filter(Boolean)} best={racing ? best?.label : undefined} note={racing && !best && match.track === "meadow" && meadowRestarted() ? "New S-bend, so best laps start again here" : undefined} />}

      {trial && resumeAt > 0 && !blocked && <Resume until={resumeAt} />}

      {/* Warnings */}
      {racing && !myFinish && match.stage === "racing" && (hud.wrongWay || hud.off) && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
          <span className="rounded-full bg-marigold px-5 py-2 font-display text-lg font-extrabold text-marigold-ink shadow-2">{hud.wrongWay ? "Wrong way!" : "Off the road. Tap Reset"}</span>
        </div>
      )}

      {racing && !myFinish && newBest && (
        <div className="pointer-events-none absolute inset-x-0 top-1/4 flex justify-center">
          <span className="anim-pop rounded-full bg-marigold px-5 py-2 font-display text-lg font-extrabold text-marigold-ink shadow-2">New best lap: {best?.label}</span>
        </div>
      )}

      {/* Finish */}
      {myFinish && trial?.finish}
      {myFinish && !trial && (
        <div className="pointer-events-none absolute inset-x-0 top-1/4 flex justify-center px-4">
          <div className="anim-pop rounded-[24px] bg-[#171a1f]/92 px-6 py-5 text-center text-[#f5f2e9] shadow-3">
            <div className="eyebrow !text-accent">Finished</div>
            <div className="font-display text-4xl font-extrabold">{ORD(match.finishers.findIndex((f) => f.id === me.id) + 1)}</div>
            <div className="tabular text-lg">{clock(myFinish.ms)}</div>
            <div className="mt-1 text-sm text-[#cdc9bf]">{match.finishers.length < match.grid.length ? "Waiting for the others…" : "Results coming up"}</div>
          </div>
        </div>
      )}
      {!racing && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center">
          <span className="rounded-full bg-[#171a1f]/85 px-4 py-2 text-sm font-semibold text-[#f5f2e9]">You're watching this race</span>
        </div>
      )}
      {match.endsAt && !myFinish && racing && match.stage === "racing" && (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center">
          <span className="rounded-full bg-marigold px-4 py-1.5 text-sm font-bold text-marigold-ink">Leader finished · <SecondsLeft until={match.endsAt} offset={room.clockOffset} />s to cross the line</span>
        </div>
      )}

      {/* Controls */}
      {racing && !myFinish && byHand && (
        <PhoneControls hands={hands} steer={steerBy} sense={steerSense} tiltFull={tiltFull} autoGas={autoGas} goAt={match.goAt} now={serverNow}>
          {gauges}
        </PhoneControls>
      )}
      <SpeedMeter />
      {racing && !myFinish && !byHand && touch && (
        <RaceButtons keys={pads} autoGas={autoGas} ready={hud.ready} blocked={blocked}>
          <div className="flex items-center gap-1.5 max-[420px]:absolute max-[420px]:bottom-full max-[420px]:left-1/2 max-[420px]:-translate-x-1/2 max-[420px]:pb-2">{gauges}</div>
        </RaceButtons>
      )}
      {racing && !myFinish && !touch && <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 p-5">{gauges}</div>}
    </div>
  );
}

/** Three, two, one after turning the phone back. */
function Resume({ until }: { until: number }) {
  const left = until - useServerNow(0, 60);
  if (left <= 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" data-testid="race-resume">
      <span className="font-display text-[110px] font-extrabold text-[#f5f2e9] drop-shadow-[0_6px_0_rgba(0,0,0,0.35)]">{Math.ceil(left / 900)}</span>
    </div>
  );
}

function Pill({ onClick, testId, children }: { onClick: () => void; testId?: string; children: React.ReactNode }) {
  return (
    <button type="button" data-plain="" onClick={onClick} className="pointer-events-auto h-9 rounded-full bg-[#171a1f]/80 px-3 text-xs font-bold whitespace-nowrap text-[#f5f2e9]" data-testid={testId}>
      {children}
    </button>
  );
}

/** A time trial: the referee on this device, and what to show at the end. */
export interface Trial {
  referee: Referee;
  finish: React.ReactNode;
  onRestart: () => void;
}

function HudBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-[64px] flex-col rounded-[14px] bg-[#171a1f]/88 px-3 py-1.5 text-[#f5f2e9] shadow-2">
      <span className="text-[10px] font-bold tracking-[0.14em] text-[#9a968d] uppercase">{label}</span>
      <span className="font-display text-2xl leading-tight font-extrabold">{children}</span>
    </div>
  );
}

/* These tick by themselves, so the rest of the race screen doesn't have to. */
function RaceClock({ from, offset }: { from: number; offset: number }) {
  return <>{clock(useServerNow(offset, 100) - from)}</>;
}
/** The trial's own clock counts the steps driven, so a phone that stutters or a hidden tab can't cost you time. */
function useTicking(ms: number) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}
function TrialClock({ referee }: { referee: Referee }) {
  useTicking(100);
  return <>{clock(referee.me.ms)}</>;
}
/** How far ahead of (−) or behind (+) your best run you are, at this spot on the circuit. */
function Gap({ referee }: { referee: Referee }) {
  useTicking(250);
  const g = referee.gap() ?? 0;
  return (
    <span className={cn("tabular", g < -0.04 ? "text-accent" : g > 0.04 && "text-marigold")} data-testid="trial-gap">
      {g > 0.04 ? "+" : g < -0.04 ? "−" : ""}
      {Math.abs(g).toFixed(1)}
    </span>
  );
}
function SecondsLeft({ until, offset }: { until: number; offset: number }) {
  return <>{Math.max(0, Math.ceil((until - useServerNow(offset, 200)) / 1000))}</>;
}

function Countdown({ goAt, offset, name, best, note, waiting = [] }: { goAt: number; offset: number; name: string; best?: string; note?: string; /** Friends whose phones are not ready yet. */ waiting?: string[] }) {
  const toGo = goAt - useServerNow(offset, 50);
  const n = toGo > 0 ? Math.ceil(toGo / 1000) : 0;
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (last.current === n) return;
    last.current = n;
    if (n > 0 && n <= 3) sfx.beep();
    if (n === 0) sfx.go();
  }, [n]);
  if (toGo < -700) return null;
  const label = n > 3 || waiting.length ? "Get ready" : n > 0 ? String(n) : "GO!";
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-live="assertive">
      <span key={label} className={cn("anim-count font-display font-extrabold drop-shadow-[0_6px_0_rgba(0,0,0,0.35)]", n > 3 || waiting.length ? "text-5xl text-[#f5f2e9]" : n > 0 ? "text-[120px] text-[#f5f2e9]" : "text-[120px] text-accent")}>
        {label}
      </span>
      {n > 0 && (
        <p className="absolute top-[24%] rounded-control bg-[#171a1f]/88 px-4 py-2 text-center font-display text-xl font-extrabold text-[#f5f2e9]" data-testid="race-track">
          {name}
          {best && <span className="block font-sans text-sm font-semibold text-[#cdc9bf]">Your best lap: {best}</span>}
          {waiting.length > 0 && <span className="block font-sans text-sm font-semibold text-[#ffd978]" data-testid="race-waiting">Waiting for {waiting.join(", ")}</span>}
          {note && <span className="block font-sans text-sm font-semibold text-[#cdc9bf]">{note}</span>}
        </p>
      )}
    </div>
  );
}

function MiniMap({ store, racers, me }: { store: RaceStore; racers: RacerLook[]; me: string }) {
  const { pts } = store.track;
  const box = useMemo(() => {
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const k = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 290, (Math.max(...zs) - Math.min(...zs)) / 215), pad = 10 * k;
    return { k, minX: Math.min(...xs) - pad, maxX: Math.max(...xs) + pad, minZ: Math.min(...zs) - pad, maxZ: Math.max(...zs) + pad };
  }, [pts]);
  const d = useMemo(() => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join("") + "Z", [pts]);
  const dots = useRef<Record<string, SVGCircleElement | null>>({});
  useEffect(() => {
    let raf = 0, last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 62) return; // sixteen times a second: every change here is redrawn over the race
      last = now;
      for (const r of racers) {
        const p = store.pose(r.id);
        const el = dots.current[r.id];
        if (p && el) {
          el.setAttribute("cx", p.x.toFixed(1));
          el.setAttribute("cy", p.z.toFixed(1));
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [store, racers]);
  return (
    <svg viewBox={`${box.minX} ${box.minZ} ${box.maxX - box.minX} ${box.maxZ - box.minZ}`} className="h-[84px] w-[110px] rounded-[14px] bg-[#171a1f]/88 p-1.5 sm:h-[110px] sm:w-[144px]" data-testid="mini-map" aria-hidden>
      <path d={d} fill="none" stroke="#464e5b" strokeWidth={14 * box.k} strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#cdc9bf" strokeWidth={2 * box.k} strokeLinejoin="round" />
      {racers.map((r) => (
        <circle
          key={r.id}
          ref={(el) => {
            dots.current[r.id] = el;
          }}
          data-me={r.id === me ? "" : undefined}
          r={(r.id === me ? 7 : 5) * box.k}
          fill={r.ghost ? "#dfeaf5" : `var(--p${r.color})`}
          opacity={r.ghost ? 0.7 : 1}
          stroke={r.id === me ? "#d5fa57" : "#171a1f"}
          strokeWidth={(r.id === me ? 3 : 2) * box.k}
        />
      ))}
    </svg>
  );
}
