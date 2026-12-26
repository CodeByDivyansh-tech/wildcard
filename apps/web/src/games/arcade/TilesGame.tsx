import { useEffect, useMemo, useState } from "react";
import * as T from "@toli/shared/games/tiles";
import { Button } from "../../design/Button";
import { saveBest, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";
import { sfx } from "../../lib/sound";
import type { ArcadeProps } from "./types";
import { FitBox } from "../../design/GameShell";

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * Tile Trio. Tiles that something covers look darker and can't be tapped.
 * The list of tiles you tapped is all a challenge sends; the server replays it.
 */
export function TilesGame({ seed: first, mode, spec, deadline, onDone, onRestart }: ArcadeProps) {
  const kinds = spec?.kinds ?? 12;
  const [seed, setSeed] = useState(first);
  const [picks, setPicks] = useState<number[]>([]);
  const s = useMemo(() => T.replayTiles(seed, kinds, picks).state, [seed, kinds, picks]);
  const [start] = useState(Date.now());
  const [startAt, setStartAt] = useState(start);
  const [now, setNow] = useState(Date.now());
  const [sent, setSent] = useState(false);
  const [isBest, setIsBest] = useState(false);
  const [pop, setPop] = useState(false);
  const done = T.tilesDone(s);
  const over = done || s.lost;
  const best = useArcade().best.tiles;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const send = () => {
    if (sent || mode !== "challenge") return;
    setSent(true);
    onDone?.({ game: "tiles", picks }, done ? "Cleared" : `${s.cleared}/${s.tiles.length} cleared`);
  };

  useEffect(() => {
    if (!over) return;
    if (done) {
      sfx.win();
      if (mode !== "challenge") {
        const ms = Date.now() - startAt;
        setIsBest(saveBest("tiles", ms, `Cleared in ${fmt(ms)}`, (a, b) => a < b));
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
    setPicks((p) => [...p, id]);
    if (r.cleared) {
      sfx.home();
      setPop(true);
      setTimeout(() => setPop(false), 400);
    } else sfx.tap();
  };

  const again = () => {
    setSeed(onRestart ? onRestart() : seed + 1);
    setPicks([]);
    setStartAt(Date.now());
    setIsBest(false);
  };

  const maxX = Math.max(...s.tiles.map((t) => t.x)) + 2;
  const maxY = Math.max(...s.tiles.map((t) => t.y)) + 2;
  const left = mode === "challenge" && deadline ? Math.max(0, deadline - now) : now - startAt;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col gap-3 px-3 py-3" data-testid="tiles-game">
      <div className="flex items-center justify-between text-sm font-bold">
        {mode !== "challenge" ? (
          <span className="font-display tabular text-xl" aria-label="Time elapsed">
            {fmt(over ? Date.now() - startAt : left)}
          </span>
        ) : (
          <span />
        )}
        <span data-testid="tiles-left">{T.tilesLeft(s)} tiles left</span>
      </div>
      {/* Fits width and height, so the tray always stays on screen. */}
      <FitBox ratio={maxX / (maxY * 1.18)} max={620} className="min-h-[180px]">
      <div className="relative h-full w-full rounded-[24px] bg-[#ffe7c7] p-3">
        {[...s.tiles]
          .sort((a, b) => a.z - b.z)
          .map((t) => {
            if (t.gone) return null;
            const free = T.isFree(s, t);
            return (
              <button
                key={t.id}
                onClick={() => tap(t.id)}
                disabled={!free || over}
                aria-label={free ? `Tile ${T.TILE_ICONS[t.t]}` : "Covered tile"}
                data-tile={t.id}
                data-free={free ? "1" : "0"}
                className={cn("absolute grid place-items-center rounded-[10px] border-[2.5px] border-[#242824] text-[min(6.5vw,30px)] transition-transform duration-150", free ? "press bg-[#fffaf0] shadow-[0_5px_0_#c98a4e] hover:-translate-y-0.5" : "bg-[#d9c7a6] brightness-75 shadow-[0_3px_0_#a5643a]")}
                style={{
                  left: `${(t.x / maxX) * 100}%`,
                  top: `calc(${(t.y / maxY) * 100}% - ${t.z * 6}px)`,
                  width: `${(2 / maxX) * 100}%`,
                  height: `${(2 / maxY) * 100}%`,
                  zIndex: t.z * 10 + t.y,
                }}
              >
                {T.TILE_ICONS[t.t]}
              </button>
            );
          })}
      </div>
      {/* Tray */}
      </FitBox>
      <div className={cn("grid grid-cols-7 gap-1.5 rounded-[18px] bg-[#242824] p-2 transition-transform", pop && "scale-[1.03]")} aria-label="Tray" data-testid="tiles-tray">
        {Array.from({ length: T.TRAY }, (_, i) => (
          <div key={i} className={cn("grid aspect-square place-items-center rounded-[10px] text-[min(6vw,28px)]", s.tray[i] !== undefined ? "bg-[#fffaf0]" : "bg-[#3a4a63]", i >= 5 && s.tray[i] === undefined && "ring-2 ring-marigold/60")}>
            {s.tray[i] !== undefined ? T.TILE_ICONS[s.tray[i]] : ""}
          </div>
        ))}
      </div>
      {over && (
        <div className="flex flex-col items-center gap-2 rounded-[20px] bg-[#242824] p-5 text-center text-[#f5f3ed]" data-testid="tiles-over">
          <p className="font-display text-3xl font-extrabold">{done ? "Board clear!" : "Tray full"}</p>
          <p>{done ? `Cleared in ${fmt(Date.now() - startAt)}` : `${s.cleared} of ${s.tiles.length} tiles cleared`}</p>
          {isBest ? <p className="rounded-full bg-[#f3c65d] px-3 py-1 text-sm font-extrabold text-[#242824]">New personal best!</p> : best && mode !== "challenge" && <p className="text-sm">Your best: {best.label}</p>}
          {mode !== "challenge" ? (
            <Button variant="primary" icon="refresh" onClick={again} data-testid="tiles-again">
              New board
            </Button>
          ) : (
            <p className="text-sm">Result sent for checking.</p>
          )}
        </div>
      )}
    </div>
  );
}
