import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion, TILT, TiltSteering } from "../games/race/tilt";
import { useSettings } from "../lib/settings";
import { Button } from "./Button";
import { Segmented } from "./primitives";

export const isTouch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const useMotionState = () => useSyncExternalStore(motion.subscribe, motion.get, motion.get);

/** How this phone steers in Kerb Rush, with a needle that moves as you tilt. Not shown on a computer. */
export function SteerSettings() {
  const { steer, setSteer, steerSense, setSteerSense, tiltFull, setTiltFull } = useSettings();
  const [touch] = useState(isTouch);
  if (!touch) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="steer-settings">
      <div className="font-semibold">Kerb Rush steering</div>
      <Segmented label="Steering" options={["buttons", "tilt", "drag"] as const} value={steer} onChange={setSteer} format={(v) => ({ tilt: "Tilt", drag: "Drag", buttons: "Buttons" })[v]} />
      <p className="text-sm text-ink-3">
        {steer === "buttons" ? "Four buttons on the screen: left, right, gas and brake. Gas and brake together drift." : `${steer === "tilt" ? "Tilt the phone to steer." : "Slide your thumb left and right to steer."} Hold the right side to go, the left side to brake, both to drift.`}
      </p>
      {steer === "tilt" && (
        <label className="flex flex-col gap-1">
          <span className="flex justify-between gap-3 text-sm font-semibold">
            <span>Tilt for a full turn</span>
            <span className="tabular" data-testid="tilt-full">{tiltFull}°</span>
          </span>
          <input type="range" min={TILT.min} max={TILT.max} step={TILT.step} value={tiltFull} onChange={(e) => setTiltFull(+e.target.value)} className="h-9 w-full accent-[var(--accent)]" data-testid="tilt-range" />
          <span className="flex justify-between text-sm text-ink-3" aria-hidden>
            <span>Tilt less</span>
            <span>Tilt more</span>
          </span>
        </label>
      )}
      {steer === "drag" && (
        <>
          <span className="text-sm font-semibold">How quickly it steers</span>
          <Segmented label="Steering sensitivity" options={["low", "medium", "high"] as const} value={steerSense} onChange={setSteerSense} format={(v) => ({ low: "Gentle", medium: "Normal", high: "Quick" })[v]} />
        </>
      )}
      {steer === "tilt" && <TiltCheck />}
    </div>
  );
}

/** Shows whether tilting works here, and asks an iPhone for its sensor from a tap. */
export function TiltCheck() {
  const { tiltFull } = useSettings();
  const state = useMotionState();
  const needle = useRef<HTMLSpanElement>(null);
  const says = useRef<HTMLSpanElement>(null);
  const tilt = useRef(new TiltSteering());
  tilt.current.full = tiltFull;
  useEffect(() => {
    const t = tilt.current, stop = motion.use((lean) => t.hear(lean));
    let raf = 0, last = 0, from = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const v = t.step(last ? (now - last) / 1000 : 0);
      last = now;
      // However you hold it as this opens is the middle.
      if (motion.state === "on") {
        from ||= now;
        if (now - from < 400) t.center();
      }
      if (needle.current) needle.current.style.transform = `translateX(${(v * 48).toFixed(1)}%)`;
      if (says.current) says.current.textContent = `${Math.round(Math.abs(v) * 100)}%`;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, []);
  if (state === "asking")
    return (
      <Button variant="primary" onClick={() => void motion.allow()} data-testid="tilt-allow">
        Allow tilt steering
      </Button>
    );
  if (state === "off") return <p className="text-sm font-semibold text-ink-2">This phone or browser isn't sharing its tilt sensor, so Drag is used instead.</p>;
  if (state === "waiting") return <p className="text-sm text-ink-3">Looking for the tilt sensor…</p>;
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <span className="absolute inset-y-0 left-1/2 w-0.5 bg-ink-3" />
        <span ref={needle} className="absolute inset-y-0 left-0 w-full">
          <span className="absolute top-0 left-1/2 -ml-1.5 h-3 w-3 rounded-full bg-accent" />
        </span>
      </div>
      <span ref={says} className="tabular w-11 text-right text-sm font-semibold" data-testid="tilt-says">0%</span>
      <Button size="sm" onClick={() => tilt.current.center()}>Center</Button>
    </div>
  );
}
