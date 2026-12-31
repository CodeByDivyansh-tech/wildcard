import { useEffect, useMemo, useRef, useState } from "react";
import { Rumble as R, type RumbleMatch } from "@toli/shared";
import { HelpSpot } from "../../design/HowTo";
import { Icon } from "../../design/Icon";
import { SpeedMeter } from "../../design/SpeedMeter";
import { cn } from "../../lib/cn";
import { perf } from "../../lib/perf";
import { useSettings } from "../../lib/settings";
import { useMuted } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { RoomState } from "../../room/types";
import { hasWebGL } from "../../three/support";
import { letGo, turnSideways, usePhoneSideways, usePhoneUpright } from "../race/sideways";
import { PAINTS, paintsFor } from "./paints";
import { Play } from "./play";
import { RumbleStore } from "./store";

const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const BADGE: Record<R.BadgeId, string> = { hits: "Most hits", steal: "Biggest steal", late: "Won a round at the last second" };

/**
 * Rust Rumble: the game screen. The phone sends only controls. Every hit,
 * every piece of scrap and the result come from the server.
 */
export default function RumbleView({ room, match }: { room: RoomState; match: RumbleMatch }) {
  const client = useRoomClient();
  const { lowData, graphics, rumbleGas } = useSettings();
  const [muted] = useMuted();
  const sideways = usePhoneSideways(), upright = usePhoneUpright();
  const [bars, setBars] = useState(false);
  const [lost, setLost] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const play = useRef<Play | null>(null);
  const me = room.players.find((p) => p.isYou)!, mine = match.trucks.indexOf(me.id);
  const nameOf = (id: string) => { const p = room.players.find((x) => x.id === id); return p ? (p.isYou ? "You" : p.name.replace(" (CPU)", "")) : (R.EXTRA_NAMES[Number(id.split(":")[1])] ?? "Computer"); };
  const names = match.trucks.map(nameOf), key = match.trucks.join();
  // The trucks and their paint don't change during a match.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const paints = useMemo(() => paintsFor(match.trucks.map((id, i) => room.players.find((p) => p.id === id)?.color ?? i + 1)), [key]);
  const store = useMemo(() => Object.assign(new RumbleStore(mine), { id: me.id }), [mine, me.id, match.startedAt]);
  const live = useRef({ match, offset: room.clockOffset });
  live.current = { match, offset: room.clockOffset };
  const can3D = hasWebGL() && !lost;

  useEffect(() => () => letGo(), []);
  useEffect(() => {
    if (!can3D || !box.current) return;
    const p = (play.current = new Play(box.current, { me: mine, names, paints, graphics: lowData ? "low" : graphics, autoGas: rumbleGas, muted, files: `${import.meta.env.BASE_URL}rumble/`, onLost: () => setLost(true) }));
    p.ready.catch(() => setLost(true));
    const running = () => { const { match: m, offset } = live.current; return m.stage === "playing" && Date.now() + offset >= m.goAt; };
    store.controls = () => { const c = p.controls(); return mine >= 0 && !store.s?.over ? c : null; };
    store.onStep = (c, q) => client.sendRumbleInput({ q, s: c.steer, g: c.go, r: c.ram ? 1 : 0 });
    store.onEvent = (e) => store.s && p.told(e, store.s);
    const off = client.onRumbleSnap((n) => store.onSnap(n, live.current.match.round));
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const { match: m, offset } = live.current, on = running(), dt = store.frame(now, on);
      perf.network = store.delay;
      if (dt > 0 && dt < 0.3) perf.log.add(dt * 1000);
      if (p.look) perf.look = `${p.smoothness.graphics} ${Math.round(p.sharp * 100)}%`;
      if (store.s) p.paint({ s: store.s, at: store.at(), dt, stage: on ? "play" : m.stage === "countdown" || m.stage === "playing" ? "count" : "still", count: m.waitingFor ? 9 : (m.goAt - Date.now() - offset) / 1000 });
    });
    return () => { cancelAnimationFrame(raf); off(); p.dispose(); play.current = null; };
    // One arena for the whole match; settings are passed on below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, store, can3D]);

  // Each round: the same start on every phone, then tell the server that ours can see it.
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const s = R.roundOf(match, match.round), p = play.current; let left = false;
    store.begin(s); setLoading(true);
    if (!p) { if (mine >= 0) client.send("rumble.ready", { round: match.round }); return; }
    p.letGo(); p.setTitle(match.places.length > 1 ? `Round ${match.round + 1} of ${match.places.length}: ${s.plan.name}` : s.plan.name);
    p.enter(s.plan).then(() => { if (left) return; setLoading(false); client.send("rumble.ready", { round: match.round }); }).catch(() => {});
    return () => { left = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, match.round, match.startedAt, can3D]);
  // Back after a lost connection: ask for all the scrap again.
  useEffect(() => { if (room.connection === "online") client.send("rumble.ready", { round: live.current.match.round }); }, [room.connection, client]);

  useEffect(() => play.current?.setGraphics(lowData ? "low" : graphics), [graphics, lowData]);
  useEffect(() => play.current?.setMuted(muted), [muted]);
  useEffect(() => play.current?.setAutoGas(rumbleGas), [rumbleGas]);
  useEffect(() => { if (match.stage === "between" || match.stage === "finished") { play.current?.horn(); play.current?.letGo(); } }, [match.stage]);

  const total = match.trucks.map((_, i) => match.scores.reduce((a, r) => a + r[i], 0)), last = match.scores[match.scores.length - 1], list = match.trucks.map((_, i) => i).sort((a, b) => total[b] - total[a]), done = match.stage === "between" || match.stage === "finished";
  const place = last ? [...last].sort((a, b) => b - a).indexOf(last[mine]) + 1 : 0, next = match.stage === "between" ? R.PLACES[match.places[match.round + 1]] : null, plan = R.PLACES[match.places[match.round]];
  const waiting = (match.waitingFor ?? []).filter((id) => id !== me.id).map(nameOf);
  return (
    <div className={cn("no-callout overflow-hidden", sideways && !bars ? "fixed inset-0 z-[31]" : "relative h-[calc(100dvh-64px)] w-full")} data-testid="rumble-view" data-stage={match.stage} data-place={plan.place} data-loaded={!loading || undefined}>
      <div ref={box} className="absolute inset-0" />
      {!can3D && (
        <div className="absolute inset-0 grid place-items-center bg-[#22262a] p-6 text-center text-[#f6f3ea]" role="alert">
          <p className="max-w-sm">{lost ? "This phone ran out of graphics memory. Close other tabs, choose Performance in the game menu and open the game again." : "Rust Rumble needs 3D graphics, and this browser has none. Try Chrome or Safari."}</p>
        </div>
      )}
      {sideways && !bars && <HelpSpot className="top-2 left-[calc(50%+164px)] h-11 w-11 bg-[#22262a]/70 text-[#f6f3ea]" />}
      {sideways && (
        <button type="button" onClick={() => setBars((v) => !v)} aria-expanded={bars} aria-label={bars ? "Hide the menu bar" : "Show the menu bar"} className="absolute top-2 left-[calc(50%+110px)] z-10 grid h-11 w-12 place-items-center rounded-full bg-[#22262a]/70 text-[#f6f3ea]" data-testid="rumble-bars">
          <Icon name="chevronDown" size={20} className={cn(bars && "rotate-180")} />
        </button>
      )}
      {match.stage === "countdown" && can3D && (
        <div className="pointer-events-none absolute inset-x-0 top-[34%] flex justify-center px-4">
          <div className="max-w-md rounded-[20px] bg-[#22262a]/90 px-6 py-4 text-center text-[#f6f3ea]" data-testid="rumble-intro">
            <p className="font-display text-2xl leading-tight font-extrabold">{plan.name}</p>
            <p className="mt-1 text-[15px] text-[#d8d3c6]">{loading ? "Getting the place ready…" : waiting.length ? `Waiting for ${waiting.slice(0, 3).join(", ")}` : plan.how}</p>
            {upright && document.fullscreenEnabled && <button type="button" onClick={() => void turnSideways()} className="press pointer-events-auto mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-marigold px-5 font-bold text-marigold-ink"><Icon name="expand" size={18} /> Play sideways</button>}
          </div>
        </div>
      )}
      {done && (
        <div className="absolute inset-0 grid place-items-center overflow-auto bg-black/25 p-3">
          <div className="anim-pop w-full max-w-lg rounded-[22px] bg-surface p-4 text-ink shadow-3 sm:p-5 [@media(max-height:430px)]:max-w-2xl [@media(max-height:430px)]:p-3" data-testid="rumble-scores">
            <h2 className="font-display text-2xl leading-tight font-extrabold">{mine < 0 ? "Scores" : match.stage === "finished" && match.places.length > 1 ? (list[0] === mine ? "You hold the most scrap!" : `You came ${ORD[list.indexOf(mine)]}`) : `Round ${match.round + 1}: you came ${ORD[Math.max(0, place - 1)]}`}</h2>
            <ol className="mt-2 grid gap-1 [@media(max-height:430px)]:grid-cols-2">
              {list.map((i, n) => (
                <li key={match.trucks[i]} className={cn("grid grid-cols-[20px_14px_1fr_auto_52px] items-center gap-2 rounded-lg px-2 py-1 font-semibold", i === mine && "bg-marigold-soft")}>
                  <span>{n + 1}</span><i className="h-3.5 w-3.5 rounded" style={{ background: PAINTS[paints[i]] }} aria-hidden /><span className="truncate">{names[i]}</span><span className="text-sm text-ink-2">+{last?.[i] ?? 0}</span><b className="text-right text-lg tabular">{total[i]}</b>
                </li>
              ))}
            </ol>
            {match.badges.length > 0 && <ul className="mt-3 flex flex-wrap gap-1.5" data-testid="rumble-badges">{match.badges.map((b) => <li key={b.id} className="rounded-full bg-surface-2 px-3 py-1 text-sm"><b>{BADGE[b.id]}</b> {names[b.truck]}{b.id !== "late" && `, ${b.n}`}</li>)}</ul>}
            {next && match.until && <p className="mt-3"><b>Next, {next.name}</b> in <Until at={match.until} offset={room.clockOffset} />. {next.how}</p>}
          </div>
        </div>
      )}
      {mine < 0 && !done && <p className="pointer-events-none absolute inset-x-0 bottom-6 text-center"><span className="rounded-full bg-[#22262a]/85 px-4 py-2 text-sm font-semibold text-[#f6f3ea]">You're watching this one</span></p>}
      <SpeedMeter />
    </div>
  );
}

function Until({ at, offset }: { at: number; offset: number }) {
  return <span className="tabular">{Math.max(0, Math.ceil((at - useServerNow(offset, 250)) / 1000))} s</span>;
}
