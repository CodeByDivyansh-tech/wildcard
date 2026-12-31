import { useEffect, useMemo, useRef, useState } from "react";
import { Sky as R, type SkyMatch } from "@toli/shared";
import { HelpSpot } from "../../design/HowTo";
import { Icon } from "../../design/Icon";
import { SpeedMeter } from "../../design/SpeedMeter";
import { cn } from "../../lib/cn";
import { perf } from "../../lib/perf";
import { useSettings } from "../../lib/settings";
import { useMuted } from "../../lib/sound";
import { useRoomClient } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";
import { hasWebGL } from "../../three/support";
import { letGo, turnSideways, usePhoneSideways, usePhoneUpright } from "../race/sideways";
import { No3D } from "./No3D";
import { startSky, type SkyHandle } from "./play";
import { SkyStore } from "./store";

const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

/**
 * Sky Rush with friends. The phone sends only controls. Every hit, every
 * shark and the finish come from the server.
 */
export default function SkyView({ room, match }: { room: RoomState; match: SkyMatch }) {
  const client = useRoomClient(), { lowData, graphics } = useSettings(), [muted] = useMuted(), sideways = usePhoneSideways(), upright = usePhoneUpright();
  const box = useRef<HTMLDivElement>(null), game = useRef<SkyHandle | null>(null), store = useRef<SkyStore | null>(null);
  const [bars, setBars] = useState(false), [lost, setLost] = useState(false), [loading, setLoading] = useState(true);
  const me = room.players.find((p) => p.isYou)!, mine = match.planes.indexOf(me.id), can3D = hasWebGL() && !lost, key = match.planes.join();
  const names = useMemo(() => match.planes.map((id) => { const p = room.players.find((x) => x.id === id); return p ? (p.isYou ? "You" : p.name.replace(" (CPU)", "")) : (R.EXTRA_NAMES[Number(id.split(":")[1])] ?? "Computer"); }),
    // The planes don't change during a race.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]);
  const live = useRef({ match, offset: room.clockOffset }), look = useRef(graphics);
  live.current = { match, offset: room.clockOffset };
  look.current = lowData ? "low" : graphics;

  useEffect(() => {
    if (!can3D || !box.current) { if (mine >= 0) client.send("sky.ready"); return; }
    let left = false, off = () => {};
    const g = (game.current = startSky(box.current, { files: `${import.meta.env.BASE_URL}sky/`, solo: false, look: () => look.current, muted, onLost: () => setLost(true), onFrame: (dt) => { if (dt > 0 && dt < 0.3) perf.log.add(dt * 1000); if (game.current) { perf.look = game.current.pace; perf.network = game.current.delay; } } }));
    g.ready.then(() => {
      if (left) return;
      const { match: m } = live.current, s = R.newRace(R.makeCourse(0, m.seed, m.level), m.planes.length, m.armed), st = (store.current = new SkyStore(s, mine, me.id));
      st.onStep = (c, q) => client.sendSkyInput({ q, c: R.packControls(c) });
      off = client.onSkySnap((n) => st.onSnap(n));
      g.join({ store: st, names, now: (at) => {
        const { match: n, offset } = live.current, on = n.stage === "playing"; st.frame(at, on);
        return { stage: on ? "play" : n.stage === "countdown" ? "count" : "still", count: n.waitingFor ? 5 : (n.goAt - Date.now() - offset) / 1000 };
      } });
      setLoading(false);
      if (mine >= 0) client.send("sky.ready");
    }).catch(() => { if (!left && mine >= 0) client.send("sky.ready"); });
    return () => { left = true; off(); game.current = store.current = null; g.dispose(); letGo(); };
    // One world for the whole race; settings are passed on below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, can3D, match.startedAt]);

  useEffect(() => game.current?.setMuted(muted), [muted]);
  useEffect(() => game.current?.setLook(), [graphics, lowData]);

  const waiting = (match.waitingFor ?? []).filter((id) => id !== me.id).map((id) => names[match.planes.indexOf(id)]), done = match.stage === "finished" && store.current ? R.ranking(store.current.s).map((f) => f.id) : [];
  return (
    <div className={cn("overflow-hidden", sideways && !bars ? "fixed inset-0 z-[31]" : "relative h-[calc(100dvh-64px)] w-full")} data-testid="sky-view" data-stage={match.stage} data-armed={match.armed || undefined} data-loaded={!loading || undefined}>
      <div ref={box} className="no-callout absolute inset-0" />
      {!can3D && <No3D lost={lost} />}
      {sideways && !bars && <HelpSpot className="top-2 right-[66px] h-11 w-11 bg-[#102a38]/70 text-[#f6f3ea]" />}
      {sideways && (
        <button type="button" onClick={() => setBars((v) => !v)} aria-expanded={bars} aria-label={bars ? "Hide the menu bar" : "Show the menu bar"} className="absolute top-2 right-3 z-10 grid h-11 w-12 place-items-center rounded-full bg-[#102a38]/70 text-[#f6f3ea]" data-testid="sky-bars">
          <Icon name="chevronDown" size={20} className={cn(bars && "rotate-180")} />
        </button>
      )}
      {match.stage === "countdown" && can3D && (loading || waiting.length > 0 || upright) && (
        <div className="pointer-events-none absolute inset-x-0 top-[34%] flex justify-center px-4">
          <div className="max-w-md rounded-[20px] bg-[#102a38]/90 px-6 py-4 text-center text-[#f6f3ea]" data-testid="sky-intro">
            <p className="font-display text-2xl leading-tight font-extrabold">{match.armed ? "Armed race" : "Speed race"}</p>
            <p className="mt-1 text-[15px] text-[#d5dfe2]">{loading ? "Getting the river ready…" : waiting.length ? `Waiting for ${waiting.slice(0, 3).join(", ")}` : "First at the sea wins."}</p>
            {upright && document.fullscreenEnabled && <button type="button" onClick={() => void turnSideways()} className="press pointer-events-auto mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-marigold px-5 font-bold text-marigold-ink"><Icon name="expand" size={18} /> Play sideways</button>}
          </div>
        </div>
      )}
      {done.length > 0 && (
        <div className="absolute inset-0 grid place-items-center overflow-auto bg-black/25 p-3">
          <div className="anim-pop w-full max-w-md rounded-[22px] bg-surface p-4 text-ink shadow-3" data-testid="sky-scores">
            <h2 className="font-display text-2xl leading-tight font-extrabold">{mine < 0 ? "The race is over" : done[0] === mine ? "You won!" : `You came ${ORD[done.indexOf(mine)]}`}</h2>
            <ol className="mt-2 grid gap-1">
              {done.map((i, n) => { const f = store.current!.s.flyers[i]; return (
                <li key={match.planes[i]} className={cn("grid grid-cols-[24px_1fr_auto] items-center gap-2 rounded-lg px-2 py-1 font-semibold", i === mine && "bg-marigold-soft")}>
                  <span>{n + 1}</span><span className="truncate">{names[i]}</span><span className="tabular">{f.done ? R.clock(f.done) : `${(Math.max(0, f.d) / 1000).toFixed(1)} km`}</span>
                </li>
              ); })}
            </ol>
          </div>
        </div>
      )}
      {mine < 0 && !done.length && <p className="pointer-events-none absolute inset-x-0 bottom-6 text-center"><span className="rounded-full bg-[#102a38]/85 px-4 py-2 text-sm font-semibold text-[#f6f3ea]">You're watching this one</span></p>}
      <SpeedMeter />
    </div>
  );
}
