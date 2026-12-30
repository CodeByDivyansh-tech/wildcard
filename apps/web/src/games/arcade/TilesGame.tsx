import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as T from "@toli/shared/games/tiles";
import { Button } from "../../design/Button";
import { levelOf, readLevel, saveBest, setLevel, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import { LevelButton } from "./Levels";
import type { ArcadeProps } from "./types";
import { FitBox } from "../../design/GameShell";
import { Thing, thingName, usePicture } from "../../design/pictures";
import { useCalmMotion } from "../../lib/motion";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * The tray's picture is 127 × 100. A tile's face is 1 × 1.18; its picture also
 * shows the front side below the face. Six tiles stand side by side, four rows.
 */
const TRAY_W = 127, TRAY_H = 100, SIDE = 18.2, FACE = SIDE * 1.18, TALL = SIDE * 1.34;
/** The rack's picture: 147 × 27, with a place every 20. */
const RACK_W = 147, RACK_H = 27;
const pc = (a: number, of: number) => `${(a / of) * 100}%`;

/** One tile: bone in front, bamboo behind, a painted picture on its face. */
function TileFace({ t, ready }: { t: number; ready: boolean }) {
  return (
    <span className="absolute inset-0" style={ready ? { background: "url(/cards/tile.webp) center / 100% 100%" } : { background: "linear-gradient(#fbf3e2 88%, #2f8a5d 88%)", borderRadius: "14%", boxShadow: "inset 0 0 0 1.5px rgb(60 40 20 / .5)" }}>
      {t < 0 ? (
        // A hidden face: you see what it is once nothing lies on it.
        <span className="font-display absolute inset-x-0 top-[10%] bottom-[14%] grid place-items-center text-[clamp(16px,5vmin,38px)] font-extrabold text-[#8a7f6c]" aria-hidden>
          ?
        </span>
      ) : (
        <Thing i={t} emoji={T.TILE_ICONS[t]} className="absolute top-[12.5%] left-[9%] w-[82%]" />
      )}
    </span>
  );
}

const about = (n: number) => {
  const L = T.tileLevel(n), tiles = T.SHAPES[L.shape].layers.flat().join("").replace(/[^#]/g, "").length;
  return `${tiles} tiles, ${T.SHAPES[L.shape].layers.length} layers${L.hidden ? ", some faces hidden" : ""}`;
};

/**
 * Tile Trio. Tiles that something covers look darker and can't be tapped.
 * The list of tiles you tapped is all a challenge sends; the server replays it.
 */
export function TilesGame({ seed: first, mode, spec, deadline, onDone, onRestart }: ArcadeProps) {
  const kinds = spec?.kinds ?? 12;
  const [seed, setSeed] = useState(first);
  const [picks, setPicks] = useState<number[]>([]);
  // Solo: the level you are on. In a room the server says which board it is.
  const [solo, setSolo] = useState(() => readLevel("tiles").at);
  const level = mode === "challenge" ? spec?.level : solo;
  const s = useMemo(() => T.replayTiles(seed, kinds, picks, level).state, [seed, kinds, picks, level]);
  const [start] = useState(Date.now());
  const [startAt, setStartAt] = useState(start);
  const [now, setNow] = useState(Date.now());
  const [sent, setSent] = useState(false);
  const [isBest, setIsBest] = useState(false);
  /** Three alike, still shown in the rack for a moment before they go. */
  const [trio, setTrio] = useState<{ tray: number[]; from: number } | null>(null);
  const picture = usePicture("cards/tile");
  const calm = useCalmMotion();
  const rack = useRef<HTMLDivElement>(null);
  const flight = useRef<{ box: DOMRect; to: number } | null>(null);
  const done = T.tilesDone(s);
  const over = done || s.lost;
  const store = useArcade();
  const best = store.best.tiles;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const send = () => {
    if (sent || mode !== "challenge") return;
    setSent(true);
    onDone?.({ game: "tiles", picks, level }, done ? "Cleared" : `${s.cleared}/${s.tiles.length} cleared`);
  };

  useEffect(() => {
    if (!over) return;
    if (done) {
      sfx.win();
      if (mode !== "challenge") {
        const ms = Date.now() - startAt;
        // A higher level beats a lower one; on the same level, the faster clear.
        setIsBest(saveBest("tiles", solo * 1e7 - Math.min(ms, 9e6), `Level ${solo} cleared in ${fmt(ms)}`));
        if (solo === levelOf(store, "tiles").open) setLevel("tiles", solo + 1);
      }
    } else sfx.lose();
    send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useEffect(() => {
    if (mode === "challenge" && deadline && !sent && now > deadline - 2000) send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const tap = (id: number) => {
    if (over || sent) return;
    const r = T.pick(s, id);
    if (!r.ok) return sfx.bad();
    const kind = s.tiles.find((x) => x.id === id)!.t, at = s.tray.lastIndexOf(kind) + 1 || s.tray.length;
    const box = document.querySelector(`[data-testid=tiles-game] [data-tile="${id}"]`)?.getBoundingClientRect();
    flight.current = box ? { box, to: at } : null;
    setPicks((p) => [...p, id]);
    if (r.cleared) {
      sfx.home();
      setTrio(calm ? null : { tray: [...s.tray.slice(0, at), kind, ...s.tray.slice(at)], from: at - 2 });
    } else {
      setTrio(null);
      sfx.tap();
    }
  };

  useEffect(() => {
    if (!trio) return;
    const t = setTimeout(() => setTrio(null), 500);
    return () => clearTimeout(t);
  }, [trio]);
  // The tile you took flies from the stack to its place in the rack.
  useLayoutEffect(() => {
    const f = flight.current, el = f && rack.current?.querySelector(`[data-slot="${f.to}"]`);
    flight.current = null;
    if (!f || !el || calm) return;
    const to = el.getBoundingClientRect();
    el.animate?.([{ transform: `translate(${f.box.left - to.left}px, ${f.box.top - to.top}px) scale(${f.box.width / to.width})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], { duration: 190, easing: "cubic-bezier(.3,.6,.3,1)" });
  }, [picks, calm]);

  const again = (to = solo) => {
    setSolo(to);
    setLevel("tiles", to);
    setTrio(null);
    setSeed(onRestart ? onRestart() : seed + 1);
    setPicks([]);
    setStartAt(Date.now());
    setIsBest(false);
  };

  const left = mode === "challenge" && deadline ? Math.max(0, deadline - now) : now - startAt;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3" data-testid="tiles-game">
      <div className="flex items-center justify-between text-sm font-bold">
        {mode !== "challenge" ? (
          <span className="font-display tabular text-xl" aria-label="Time elapsed">
            {fmt(over ? Date.now() - startAt : left)}
          </span>
        ) : (
          <span>{level ? T.tileLevel(level).name : ""}</span>
        )}
        {mode !== "challenge" && <LevelButton game="tiles" count={T.SHAPES.length} name={(n) => T.tileLevel(n).name} about={about} onGo={again} />}
        <span data-testid="tiles-left">{T.tilesLeft(s)} tiles left</span>
      </div>
      {/* Fits width and height, so the rack always stays on screen. */}
      <FitBox ratio={TRAY_W / TRAY_H} max={680} className="min-h-[180px]">
        <div className="relative isolate h-full w-full rounded-[4%]" style={{ background: "url(/cards/tray.webp) center / 100% 100%, #22404f", filter: "drop-shadow(0 10px 12px rgb(20 10 4 / .28))" }}>
          {[...s.tiles]
            .sort((a, b) => a.z - b.z || a.y - b.y)
            .map((t) => {
              if (t.gone) return null;
              const free = T.isFree(s, t), hidden = T.isHidden(s, t, level);
              return (
                <button
                  key={t.id}
                  onClick={() => tap(t.id)}
                  disabled={!free || over}
                  aria-label={free ? `Tile: ${thingName(t.t)}` : hidden ? "Covered tile, face hidden" : "Covered tile"}
                  data-tile={t.id}
                  data-free={free ? "1" : "0"}
                  className={cn("absolute transition-[transform,filter] duration-200 enabled:hover:-translate-y-[4%] enabled:active:translate-y-[2%]", !free && "brightness-[.7] saturate-[.85]")}
                  style={{
                    left: pc((TRAY_W - 6 * SIDE) / 2 + (t.x / 2) * SIDE, TRAY_W),
                    top: pc(6.4 + (t.y / 2) * FACE - t.z * 1.35, TRAY_H),
                    width: pc(SIDE, TRAY_W),
                    height: pc(TALL, TRAY_H),
                    zIndex: t.z * 10 + t.y,
                  }}
                >
                  <span className="absolute inset-x-[4%] top-[16%] bottom-[1%] rounded-[16%]" style={{ boxShadow: `${1 + t.z}px ${3 + t.z * 4}px ${5 + t.z * 6}px rgb(4 10 16 / .55)` }} aria-hidden />
                  <TileFace t={hidden ? -1 : t.t} ready={picture} />
                </button>
              );
            })}
        </div>
      </FitBox>
      {/* The rack */}
      <div ref={rack} className="relative mx-auto w-full shrink-0 [@media(max-height:479px)]:max-w-[270px]" style={{ aspectRatio: `${RACK_W} / ${RACK_H}`, background: "url(/cards/rack.webp) center / 100% 100%, #4a2817", borderRadius: "18px" }} role="group" aria-label={`Tray: ${s.tray.length} of ${T.TRAY} places taken`} data-testid="tiles-tray">
        {(trio?.tray ?? s.tray).map((t, i) => (
          <div
            key={i}
            data-slot={i}
            className="absolute"
            style={{ left: pc(3.5 + i * 20 + 2, RACK_W), top: pc(2.9, RACK_H), width: pc(16, RACK_W), height: pc(21.44, RACK_H) }}
          >
            <span className={cn("absolute inset-0", trio && i >= trio.from && i < trio.from + 3 && "anim-gone")}>
              <TileFace t={t} ready={picture} />
            </span>
          </div>
        ))}
      </div>
      {over && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="tiles-over">
          <p className="font-display text-3xl font-extrabold">{done ? (mode === "challenge" ? "Board clear!" : `Level ${solo} clear!`) : "Tray full"}</p>
          <p>{done ? `Cleared in ${fmt(Date.now() - startAt)}` : `${s.cleared} of ${s.tiles.length} tiles cleared`}</p>
          {isBest ? <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p> : best && mode !== "challenge" && <p className="text-sm">Your best: {best.label}</p>}
          {mode !== "challenge" ? (
            <div className="flex flex-wrap justify-center gap-2">
              {done && (
                <Button variant="outline" icon="chevronRight" onClick={() => again(solo + 1)} data-testid="tiles-next">
                  Level {solo + 1}: {T.tileLevel(solo + 1).name}
                </Button>
              )}
              <button onClick={() => again()} className="h-11 px-4 text-sm font-bold underline underline-offset-4" data-testid="tiles-again">
                {done ? "Play this level again" : "Try again with a new board"}
              </button>
            </div>
          ) : (
            <p className="text-sm">Result sent for checking.</p>
          )}
        </div>
      )}
    </div>
  );
}
