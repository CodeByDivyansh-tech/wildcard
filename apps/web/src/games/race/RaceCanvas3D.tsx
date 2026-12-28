import { memo, useEffect, useRef, type MutableRefObject } from "react";
import type { CarModel, Race } from "@toli/shared";
import { prefersReducedMotion } from "../../three/support";
import type { RaceStore } from "./raceStore";
import { Pacer } from "../../lib/pacer";
import { perf } from "../../lib/perf";
import type { Graphics } from "../../lib/settings";
import { autoLevel, drawsInSoftware, rememberSlow } from "./scene/quality";
import { createWorld, type World } from "./scene/world";

export interface RacerLook {
  id: string;
  model: CarModel;
  color: number;
  name: string;
  /** Your best run in a time trial: seen, never touched. */
  ghost?: boolean;
}

interface Props {
  store: RaceStore;
  racers: RacerLook[];
  follow: string | null;
  nextCheckpoint: MutableRefObject<number>;
  trackId: Race.TrackId;
  graphics: Graphics;
  /** Milliseconds until GO. */
  toGo: () => number;
  /** The player has finished. */
  over: () => boolean;
  /** 3D can't run here after all. */
  onFail: () => void;
}

/**
 * Puts the 3D race on the page and keeps it drawing. React has nothing to do
 * during a race: the world reads every car's place straight from the store.
 */
export default memo(function RaceCanvas3D({ store, racers, follow, nextCheckpoint, trackId, graphics, toGo, over, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ follow, toGo, over, onFail });
  live.current = { follow, toGo, over, onFail };

  useEffect(() => {
    const el = host.current!;
    const level = graphics === "auto" ? autoLevel() : graphics;
    let world: World;
    try {
      world = createWorld({
        host: el, store, trackId, level, racers,
        follow: () => live.current.follow,
        toGo: () => live.current.toGo(),
        over: () => live.current.over(),
        next: () => nextCheckpoint.current,
        software: drawsInSoftware(),
        calm: prefersReducedMotion(),
        onLost: () => live.current.onFail(),
      });
    } catch (e) {
      console.warn("3D race could not start", e);
      live.current.onFail();
      return;
    }
    el.dataset.level = level;
    if (import.meta.env.DEV) (window as unknown as { __race?: World }).__race = world;
    const touch = matchMedia("(pointer: coarse)").matches, software = drawsInSoftware();
    const pacer = new Pacer(touch);
    perf.reset();
    const look = () => {
      perf.look = `${level} ${world.info().sharp.toFixed(1)}x`;
    };
    let raf = 0, last: number | null = null;
    // Watch the rhythm: a softer picture that moves evenly beats a sharp one that stutters.
    let time = 0, frames = 0, late = 0, seconds = 0, slow = 0, told = false;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!pacer.tick(now)) return;
      const gap = last === null ? 0 : (now - last) / 1000;
      last = now;
      const from = performance.now();
      world.frame(Math.min(0.1, Math.max(0, gap)));
      if (gap > 0.3 || document.visibilityState === "hidden") return; // loading, or the tab was away
      perf.log.add(gap * 1000);
      perf.work += (performance.now() - from - perf.work) * 0.05;
      perf.target = pacer.target;
      time += gap;
      frames += 1;
      if (gap * 1000 > pacer.target * 1.45) late += 1;
      if (time < 1) return;
      const share = late / frames;
      time = frames = late = 0;
      if (++seconds <= 1) return; // the first second is spent getting ready
      // One picture in eight coming late is something you can feel.
      if (share < 0.12) return void (slow = Math.max(0, slow - 1));
      slow += 1;
      if (slow % 2) return; // once can be a message arriving; twice is the phone
      if (world.lighten()) return look();
      if (graphics === "auto" && !told) {
        told = true;
        rememberSlow(level);
      }
      if (touch) pacer.slower();
    };
    let gone = false;
    void world
      .prepare()
      .then(() => (software ? undefined : world.tune(touch ? 10.5 : 13)))
      .then(() => {
        if (gone) return;
        look();
        el.dataset.ready = "1";
        raf = requestAnimationFrame(tick);
      });
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      world.dispose();
    };
  }, [store, racers, trackId, graphics, nextCheckpoint]);

  return <div ref={host} className="h-full w-full" data-testid="race-3d" />;
});
