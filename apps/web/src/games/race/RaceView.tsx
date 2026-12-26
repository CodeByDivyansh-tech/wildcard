import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Race } from "@toli/shared";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { Spinner } from "../../design/primitives";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { engine, sfx, useMuted } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RaceMatch, RoomState } from "../../room/types";
import { hasWebGL } from "../../three/support";
import { RaceStore } from "./raceStore";
import type { RacerLook } from "./RaceCanvas3D";

const RaceCanvas3D = lazy(() => import("./RaceCanvas3D"));
const RaceCanvas2D = lazy(() => import("./RaceCanvas2D"));

const ORD = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const clock = (ms: number) => {
  const m = Math.floor(Math.max(0, ms) / 60000);
  const s = (Math.max(0, ms) % 60000) / 1000;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
};

/**
 * Kerb Rush: the race screen. Your phone sends only controls; positions,
 * laps, checkpoints and the finishing order all come from the server.
 */
export function RaceView({ room, match }: { room: RoomState; match: RaceMatch }) {
  const client = useRoomClient();
  const { lowData } = useSettings();
  const [muted] = useMuted();
  const me = room.players.find((p) => p.isYou)!;
  const racing = match.grid.includes(me.id);
  const store = useMemo(() => new RaceStore(racing ? me.id : null), [racing, me.id]);
  store.clockOffset = room.clockOffset;
  const nextCheckpoint = useRef(1);
  const use3D = !lowData && hasWebGL();

  const racers: RacerLook[] = useMemo(
    () =>
      match.grid.map((id) => {
        const p = room.players.find((x) => x.id === id);
        return { id, model: p?.car.model ?? "sprinter", color: p?.car.color ?? 1, name: p?.name ?? "—" };
      }),
    // The grid and the cars don't change during a race.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [match.grid.join(",")],
  );

  // Snapshots from the server.
  const [hud, setHud] = useState({ order: [] as string[], lap: 0, next: 1, speed: 0, wrongWay: false, off: false });
  useEffect(() => client.onRaceSnap((s) => store.onSnapshot(s)), [client, store]);

  // Controls: keyboard + touch write into one ref.
  const keys = useRef({ left: false, right: false, gas: false, brake: false });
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
      Space: "brake",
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
    const blur = () => (keys.current = { left: false, right: false, gas: false, brake: false });
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    if (!racing) return;
    client.send("race.reset");
    if (store.pred) Race.respawn(store.pred);
  };

  // 30 Hz local loop: read controls, predict our car, send controls to the server.
  const stageRef = useRef(match.stage);
  stageRef.current = match.stage;
  const goAtRef = useRef(match.goAt);
  goAtRef.current = match.goAt;
  const finishedRef = useRef(false);
  finishedRef.current = match.finishers.some((f) => f.id === me.id);
  useEffect(() => {
    let stuckFor = 0;
    const id = window.setInterval(() => {
      const serverNow = Date.now() + room.clockOffset;
      const k = keys.current;
      const want = (k.right ? 1 : 0) - (k.left ? 1 : 0);
      steer.current += (want - steer.current) * (want === 0 ? 0.35 : 0.25);
      if (Math.abs(steer.current) < 0.02) steer.current = 0;
      const live = racing && stageRef.current === "racing" && serverNow >= goAtRef.current && !finishedRef.current;
      if (live) {
        const input = { t: (k.gas ? 1 : 0) as 0 | 1, b: (k.brake ? 1 : 0) as 0 | 1, s: Math.round(steer.current * 100) / 100 };
        const q = store.stepLocal(input);
        client.sendRaceInput({ ...input, q });
        if (!muted) {
          engine.start();
          engine.set(Math.min(1, Math.abs(store.pred?.v ?? 0) / Race.PHYS.maxSpeed), !!k.gas);
        }
      } else engine.set(0, false);

      const car = store.pred;
      const s = store.latest();
      if (car) {
        const t = Race.TRACK.tan[car.idx];
        const fwd = Math.sin(car.h) * t.x + Math.cos(car.h) * t.z;
        const wrongWay = fwd < -0.35 && Math.abs(car.v) > 3;
        stuckFor = live && Math.abs(car.v) < 1.5 && k.gas ? stuckFor + 1 / 30 : 0;
        nextCheckpoint.current = car.next;
        setHud((h) => {
          const n = { order: s?.order ?? h.order, lap: car.lap, next: car.next, speed: Math.round(Math.abs(car.v) * 3.6), wrongWay, off: car.off || stuckFor > 2 };
          return n.lap === h.lap && n.next === h.next && n.speed === h.speed && n.wrongWay === h.wrongWay && n.off === h.off && n.order.join() === h.order.join() ? h : n;
        });
      } else if (s) setHud((h) => (s.order.join() === h.order.join() ? h : { ...h, order: s.order }));
    }, 1000 / 30);
    return () => {
      window.clearInterval(id);
      engine.stop();
    };
  }, [client, store, racing, room.clockOffset, muted]);

  // Lap sound
  const lastLap = useRef(0);
  useEffect(() => {
    if (hud.lap > lastLap.current) sfx.lap();
    lastLap.current = hud.lap;
  }, [hud.lap]);

  const now = useServerNow(room.clockOffset, 100);
  const toGo = match.goAt - now;
  const elapsed = now - match.goAt;
  const myFinish = match.finishers.find((f) => f.id === me.id);
  const myPos = hud.order.indexOf(me.id) + 1;
  const follow = racing ? me.id : null;

  return (
    <div className="relative h-[calc(100dvh-64px)] w-full overflow-hidden bg-[#9fc7d8] no-callout" data-testid="race-view">
      <Suspense fallback={<div className="grid h-full place-items-center"><Spinner size={36} /></div>}>
        {use3D ? <RaceCanvas3D store={store} racers={racers} follow={follow} nextCheckpoint={nextCheckpoint} /> : <RaceCanvas2D store={store} racers={racers} follow={follow} />}
      </Suspense>

      {/* HUD: top */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="flex gap-2">
          {racing && (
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
            <span className="tabular">{clock(myFinish ? myFinish.ms : toGo > 0 ? 0 : elapsed)}</span>
          </HudBox>
        </div>
        <MiniMap store={store} racers={racers} me={me.id} />
      </div>

      {/* Standings */}
      <ol className="pointer-events-none absolute top-24 left-3 hidden flex-col gap-1 sm:flex" aria-label="Positions">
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
      {match.stage === "countdown" || toGo > -700 ? <Countdown toGo={toGo} /> : null}

      {/* Warnings */}
      {racing && !myFinish && match.stage === "racing" && (hud.wrongWay || hud.off) && toGo < 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
          <span className="rounded-full bg-marigold px-5 py-2 font-display text-lg font-extrabold text-marigold-ink shadow-2">{hud.wrongWay ? "Wrong way!" : "Off the road. Tap Reset"}</span>
        </div>
      )}

      {/* Finish */}
      {myFinish && (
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
          <span className="rounded-full bg-marigold px-4 py-1.5 text-sm font-bold text-marigold-ink">Leader finished · {Math.max(0, Math.ceil((match.endsAt - now) / 1000))}s to cross the line</span>
        </div>
      )}

      {/* Controls */}
      {racing && !myFinish && <TouchControls keys={keys} onReset={reset} speed={hud.speed} />}
    </div>
  );
}

function HudBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-[64px] flex-col rounded-[14px] bg-[#171a1f]/88 px-3 py-1.5 text-[#f5f2e9] shadow-2">
      <span className="text-[10px] font-bold tracking-[0.14em] text-[#9a968d] uppercase">{label}</span>
      <span className="font-display text-2xl leading-tight font-extrabold">{children}</span>
    </div>
  );
}

function Countdown({ toGo }: { toGo: number }) {
  const n = toGo > 0 ? Math.ceil(toGo / 1000) : 0;
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (last.current === n) return;
    last.current = n;
    if (n > 0 && n <= 3) sfx.beep();
    if (n === 0) sfx.go();
  }, [n]);
  if (toGo < -700) return null;
  const label = n > 3 ? "Get ready" : n > 0 ? String(n) : "GO!";
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-live="assertive">
      <span key={label} className={cn("anim-count font-display font-extrabold drop-shadow-[0_6px_0_rgba(0,0,0,0.35)]", n > 3 ? "text-5xl text-[#f5f2e9]" : n > 0 ? "text-[120px] text-[#f5f2e9]" : "text-[120px] text-accent")}>
        {label}
      </span>
    </div>
  );
}

function MiniMap({ store, racers, me }: { store: RaceStore; racers: RacerLook[]; me: string }) {
  const { pts } = Race.TRACK;
  const box = useMemo(() => {
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    return { minX: Math.min(...xs) - 10, maxX: Math.max(...xs) + 10, minZ: Math.min(...zs) - 10, maxZ: Math.max(...zs) + 10 };
  }, [pts]);
  const d = useMemo(() => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join("") + "Z", [pts]);
  const dots = useRef<Record<string, SVGCircleElement | null>>({});
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      for (const r of racers) {
        const p = store.pose(r.id);
        const el = dots.current[r.id];
        if (p && el) {
          el.setAttribute("cx", p.x.toFixed(1));
          el.setAttribute("cy", p.z.toFixed(1));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [store, racers]);
  return (
    <svg viewBox={`${box.minX} ${box.minZ} ${box.maxX - box.minX} ${box.maxZ - box.minZ}`} className="h-[84px] w-[110px] rounded-[14px] bg-[#171a1f]/88 p-1.5 sm:h-[110px] sm:w-[144px]" aria-hidden>
      <path d={d} fill="none" stroke="#464e5b" strokeWidth={14} strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#cdc9bf" strokeWidth={2} strokeLinejoin="round" />
      {racers.map((r) => (
        <circle
          key={r.id}
          ref={(el) => {
            dots.current[r.id] = el;
          }}
          r={r.id === me ? 7 : 5}
          fill={`var(--p${r.color})`}
          stroke={r.id === me ? "#d5fa57" : "#171a1f"}
          strokeWidth={r.id === me ? 3 : 2}
        />
      ))}
    </svg>
  );
}

type Keys = { left: boolean; right: boolean; gas: boolean; brake: boolean };

/** Big thumb controls. Each button tracks its own finger, so steering and gas work together. */
function TouchControls({ keys, onReset, speed }: { keys: React.MutableRefObject<Keys>; onReset: () => void; speed: number }) {
  const hold = (k: keyof Keys, label: string, icon: React.ReactNode, cls: string) => (
    <button
      type="button"
      aria-label={label}
      data-control={k}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        keys.current[k] = true;
        e.currentTarget.dataset.on = "1";
      }}
      onPointerUp={(e) => {
        keys.current[k] = false;
        delete e.currentTarget.dataset.on;
      }}
      onPointerCancel={(e) => {
        keys.current[k] = false;
        delete e.currentTarget.dataset.on;
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={cn("pointer-events-auto grid touch-none place-items-center rounded-[22px] border-2 border-white/15 bg-[#171a1f]/80 text-[#f5f2e9] select-none data-[on]:scale-95 data-[on]:bg-[#171a1f]", cls)}
    >
      {icon}
    </button>
  );
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-1.5 p-2.5 safe-bottom min-[420px]:gap-3 sm:p-5">
      {/* On phones (under 640 px) the speed and Reset sit above the pedals, so the pedals always fit whatever the speed reads. */}
      <div className="flex gap-1.5 min-[420px]:gap-2.5">
        {hold("left", "Steer left", <Icon name="chevronLeft" size={34} />, "h-14 w-14 min-[360px]:h-16 min-[360px]:w-16 min-[420px]:h-[78px] min-[420px]:w-[78px] sm:h-20 sm:w-20")}
        {hold("right", "Steer right", <Icon name="chevronRight" size={34} />, "h-14 w-14 min-[360px]:h-16 min-[360px]:w-16 min-[420px]:h-[78px] min-[420px]:w-[78px] sm:h-20 sm:w-20")}
      </div>
      <div className="flex flex-col items-center gap-2 max-[639px]:absolute max-[639px]:bottom-full max-[639px]:left-1/2 max-[639px]:-translate-x-1/2 max-[639px]:flex-row">
        <span className="min-w-[78px] rounded-full bg-[#171a1f]/80 px-2.5 py-1 text-center font-display text-sm font-bold whitespace-nowrap text-[#f5f2e9] tabular">{speed} km/h</span>
        <button type="button" onClick={onReset} className="pointer-events-auto rounded-full bg-[#171a1f]/80 px-3 py-1.5 text-xs font-bold whitespace-nowrap text-[#f5f2e9]">
          Reset
        </button>
      </div>
      <div className="flex items-end gap-1.5 min-[420px]:gap-2.5">
        {hold("brake", "Brake", <span className="font-display text-sm font-extrabold">BRAKE</span>, "h-14 w-14 min-[360px]:h-16 min-[360px]:w-16 min-[420px]:h-[70px] min-[420px]:w-[70px] sm:h-[76px] sm:w-[76px]")}
        {hold("gas", "Accelerate", <span className="font-display text-sm font-extrabold">GAS</span>, "h-[72px] w-[60px] min-[360px]:h-[84px] min-[360px]:w-[70px] !bg-accent !text-accent-ink data-[on]:!bg-accent min-[420px]:h-[96px] min-[420px]:w-[84px] sm:h-24 sm:w-24")}
      </div>
    </div>
  );
}
