import { useEffect, useMemo, useRef, useState } from "react";
import { CAR_MODELS, Race, type CarModel, type Player } from "@toli/shared";
import type { PlayerColor } from "../../design/Avatar";
import { Button } from "../../design/Button";
import { Icon } from "../../design/Icon";
import { isTouch, TiltCheck } from "../../design/SteerSettings";
import { cn } from "../../lib/cn";
import { useSettings } from "../../lib/settings";
import { sfx } from "../../lib/sound";
import { loadProfile } from "../../room/RoomProvider";
import { isPhone, TurnPhone, turnSideways, usePhoneUpright } from "./sideways";
import { clock, RaceView } from "./RaceView";
import { CarChooser, CarColours } from "./CarChooser";
import { CAR_INFO, keepCar, keepColour, lastCar, lastColour } from "./garage";
import { TrackPicker } from "./TrackPicker";
import { GHOST, keepRun, loadRun, loadRuns, ME, MEDALS, medalFor, Referee, trialMatch, type Medal, type SavedRun } from "./trial";

const MEDAL_HEX: Record<Medal, string> = { gold: "#e2b33c", silver: "#b9c0c7", bronze: "#c08552" };
const MEDAL_ORDER: Medal[] = ["gold", "silver", "bronze"];
const precise = (ms: number) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(2).padStart(5, "0")}`;

function MedalDot({ medal, size = 18 }: { medal: Medal; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" className="shrink-0" aria-hidden>
      <circle cx="10" cy="10" r="9" fill={MEDAL_HEX[medal]} stroke="#171a1f" strokeWidth="1.5" />
      <path d="M10 5l1.5 3.2 3.4.4-2.5 2.3.7 3.4-3.1-1.7-3.1 1.7.7-3.4-2.5-2.3 3.4-.4z" fill="#171a1f" opacity=".7" />
    </svg>
  );
}

function pick(): { track: Race.TrackId; model: CarModel } {
  try {
    const x = JSON.parse(localStorage.getItem("wildcard.trial.pick") || "{}");
    return { track: Race.TRACK_IDS.includes(x.track) ? x.track : "meadow", model: lastCar() ?? (CAR_MODELS.includes(x.model) ? x.model : "sprinter") };
  } catch {
    return { track: "meadow", model: lastCar() ?? "sprinter" };
  }
}

/** The next place on the list; after the last one the same places the other way round. */
export const nextMap = (track: Race.TrackId) => Race.TRACK_IDS[(Race.TRACK_IDS.indexOf(track) + 1) % Race.TRACK_IDS.length];

/** Kerb Rush alone: choose a map and a car, drive, chase your own ghost. */
export default function TimeTrial() {
  const [{ track, model }, choose] = useState(pick);
  const [color, paint] = useState(lastColour);
  const [run, setRun] = useState(0);
  useEffect(() => {
    try {
      localStorage.setItem("wildcard.trial.pick", JSON.stringify({ track, model }));
    } catch {
      /* not remembered, that's all */
    }
  }, [track, model]);
  const upright = usePhoneUpright();
  // A run opens only once the phone is sideways; turning it back later pauses the run.
  const [begun, begin] = useState(0);
  useEffect(() => {
    if (run && !upright) begin(run);
  }, [run, upright]);
  if (run && begun !== run)
    return (
      <div className="relative min-h-0 flex-1">
        <TurnPhone note="The clock starts when you do." />
      </div>
    );
  if (run) return <Run key={run} track={track} model={model} color={color} again={() => setRun((n) => n + 1)} leave={() => setRun(0)} onward={() => { choose((was) => ({ ...was, track: nextMap(was.track) })); setRun((n) => n + 1); }} />;
  return <Choose track={track} model={model} color={color} paint={(c) => { keepColour(c); paint(c); }} choose={(x) => choose((was) => ({ ...was, ...x }))} start={() => setRun(1)} />;
}

function Choose({ track, model, color, paint, choose, start }: { track: Race.TrackId; model: CarModel; color: PlayerColor; paint: (c: PlayerColor) => void; choose: (x: { track?: Race.TrackId; model?: CarModel }) => void; start: () => void }) {
  const saved = useMemo(() => loadRuns(), []);
  const { steer } = useSettings();
  const [touch] = useState(isTouch);
  const best = useMemo(() => loadRun(track), [track]);
  const medal = best && medalFor(track, best.ms);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5" data-testid="trial-choose">
      <p className="text-ink-2">{Race.isLong(track) ? "One long lap" : "Three laps"}, no traffic. Your best run comes back as a ghost to chase.</p>
      <section aria-labelledby="trial-map" className="flex flex-col gap-2">
        <h2 id="trial-map" className="font-bold">
          Map
        </h2>
        <TrackPicker
          value={track}
          onChange={(v) => v !== "random" && choose({ track: v })}
          extra={(id) => {
            const run = saved[id], m = run && medalFor(id, run.ms);
            return (
              run && (
                <span className="tabular inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-2">
                  {m && <MedalDot medal={m} size={15} />}
                  {precise(run.ms)}
                </span>
              )
            );
          }}
        />
      </section>
      <section aria-labelledby="trial-car" className="flex flex-col gap-2">
        <h2 id="trial-car" className="font-bold">
          Car
        </h2>
        <CarChooser
          model={model}
          color={color}
          onChange={(m) => {
            keepCar(m);
            choose({ model: m });
          }}
        >
          <CarColours value={color} onChange={paint} />
        </CarChooser>
      </section>
      <Targets track={track} medal={medal} />
      {touch && steer === "tilt" && <TiltCheck />}
      <div className="sticky bottom-0 z-10 -mx-4 bg-bg px-4 py-3 safe-bottom">
        <p className="mb-2 text-center text-sm font-semibold text-ink-2" data-testid="trial-pick">
          {Race.TRACK_NAMES[track]}, {CAR_INFO[model].name}
        </p>
      <Button
        variant="primary"
        size="lg"
        icon="play"
        full
        onClick={() => {
          // From this tap an Android phone can fill the screen and turn sideways by itself.
          if (isPhone()) void turnSideways();
          start();
        }} data-testid="trial-start">
        {best ? `Beat ${precise(best.ms)}` : "Start"}
      </Button>
      </div>
    </div>
  );
}

function Targets({ track, medal }: { track: Race.TrackId; medal?: Medal | null }) {
  const times = MEDALS[Race.placeOf(track)];
  return (
    <ul className="flex justify-between gap-2 rounded-card border border-line bg-surface px-4 py-3 text-sm" aria-label="Medal times">
      {MEDAL_ORDER.map((m) => (
        <li key={m} className="flex items-center gap-1.5">
          <MedalDot medal={m} />
          <span className="sr-only">{m}: </span>
          <span className={cn("tabular", medal === m && "font-bold")}>{precise(times[m])}</span>
        </li>
      ))}
    </ul>
  );
}

function Run({ track, model, color, again, leave, onward }: { track: Race.TrackId; model: CarModel; color: PlayerColor; again: () => void; leave: () => void; onward: () => void }) {
  const [rival] = useState<SavedRun | null>(() => loadRun(track));
  const [referee] = useState(() => new Referee(Race.TRACKS[track], rival, model));
  const [goAt] = useState(() => Date.now() + 3800);
  const [, refresh] = useState(0);
  const racing = useRef(false);
  const beaten = useRef(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      racing.current = true;
      refresh((n) => n + 1);
    }, Math.max(0, goAt - Date.now()));
    referee.onLap = () => {
      if (referee.me.done && !beaten.current && (!rival || referee.me.ms < rival.ms)) {
        beaten.current = true;
        keepRun(track, referee.saved(model, color));
        sfx.win();
      }
      refresh((n) => n + 1);
    };
    return () => window.clearTimeout(t);
  }, [referee, goAt, rival, track, model, color]);

  const profile = useMemo(() => loadProfile(), []);
  const players = useMemo<Player[]>(() => {
    const base = { isHost: false, ready: true, connection: "online" as const, isBot: false, playing: true, face: profile?.face ?? ("smile" as const) };
    return [
      { ...base, id: ME, name: profile?.name ?? "You", color, isYou: true, car: { model, color } },
      { ...base, id: GHOST, name: "Your best run", color, isYou: false, car: { model: rival?.model ?? model, color } },
    ];
  }, [profile, model, color, rival]);
  const room = useMemo(() => ({ players, clockOffset: 0 }), [players]);
  const match = trialMatch(track, goAt, referee, racing.current);
  return <RaceView room={room} match={match} trial={{ referee, onRestart: again, finish: <Finish referee={referee} rival={rival} track={track} again={again} leave={leave} onward={onward} /> }} />;
}

function Finish({ referee, rival, track, again, leave, onward }: { referee: Referee; rival: SavedRun | null; track: Race.TrackId; again: () => void; leave: () => void; onward: () => void }) {
  if (!referee.me.done) return null;
  const { ms } = referee.me, medal = medalFor(track, ms), laps = referee.lapTimes();
  const better = rival ? rival.ms - ms : 0;
  const next = [...MEDAL_ORDER].reverse().find((m) => ms > MEDALS[Race.placeOf(track)][m]);
  return (
    <div className="absolute inset-x-0 bottom-0 flex justify-center p-3 safe-bottom sm:bottom-6">
      <div className="anim-pop w-full max-w-md rounded-[24px] bg-[#171a1f]/94 px-5 py-4 text-[#f5f2e9] shadow-3" data-testid="trial-finish">
        <div className="flex items-center gap-3">
          {medal ? <MedalDot medal={medal} size={44} /> : <Icon name="flag" size={32} />}
          <div className="min-w-0 flex-1">
            <div className="tabular font-display text-3xl font-extrabold" data-testid="trial-time">{precise(ms)}</div>
            <div className="text-sm text-[#cdc9bf]" data-testid="trial-verdict">
              {!rival ? "Your first time here. It's your ghost now." : better > 0 ? `New best, by ${(better / 1000).toFixed(2)} s` : better === 0 ? "Exactly your best time" : `${(-better / 1000).toFixed(2)} s behind your best`}
            </div>
          </div>
        </div>
        <p className="tabular mt-2 text-sm text-[#cdc9bf]">
          {laps.length > 1 && <>Laps {laps.map((l) => clock(l)).join(" · ")}</>}
          {next && <span className="block">{next[0].toUpperCase() + next.slice(1)} is {precise(MEDALS[Race.placeOf(track)][next])}</span>}
        </p>
        <Button variant="primary" icon="flag" full className="mt-3 !bg-marigold !text-marigold-ink" onClick={onward} data-testid="trial-next">
          Next map: {Race.TRACK_NAMES[nextMap(track)]}
        </Button>
        <div className="mt-2 flex gap-2">
          <Button variant="primary" icon="refresh" full className="!bg-accent !text-accent-ink" onClick={again} data-testid="trial-again">
            Race again
          </Button>
          <button type="button" onClick={leave} className="press h-12 shrink-0 rounded-control border-2 border-white/20 px-4 font-bold" data-testid="trial-change">
            Change map or car
          </button>
        </div>
      </div>
    </div>
  );
}
