import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion, TiltSteering } from "../games/race/tilt";
import { useSettings } from "../lib/settings";
import { Button } from "./Button";
import { Segmented } from "./primitives";

export const isTouch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const useMotionState = () => useSyncExternalStore(motion.subscribe, motion.get, motion.get);

/** How this phone steers in Kerb Rush, with a needle that moves as you tilt. Not shown on a computer. */
export function SteerSettings() {
  const { steer, setSteer, steerSense, setSteerSense } = useSettings();
  const [touch] = useState(isTouch);
  if (!touch) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="steer-settings">
      <div className="font-semibold">Kerb Rush steering</div>
      <Segmented label="Steering" options={["tilt", "drag", "buttons"] as const} value={steer} onChange={setSteer} format={(v) => ({ tilt: "Tilt", drag: "Drag", buttons: "Buttons" })[v]} />
      <p className="text-sm text-ink-3">
        {steer === "buttons" ? "Arrows and pedals on the screen." : `${steer === "tilt" ? "Tilt the phone to steer." : "Slide your thumb left and right to steer."} Hold the right side to go, the left side to brake, both to drift.`}
      </p>
      {steer !== "buttons" && (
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
  const { steerSense } = useSettings();
  const state = useMotionState();
  const needle = useRef<HTMLSpanElement>(null);
  const tilt = useRef(new TiltSteering());
  tilt.current.sensitivity = steerSense;
  useEffect(() => {
    let last = 0, n = 0;
    return motion.use((lean, now) => {
      const v = tilt.current.feed(lean, last ? (now - last) / 1000 : 0.016);
      last = now;
      if (++n === 20) tilt.current.center();
      if (needle.current) needle.current.style.transform = `translateX(${(v * 48).toFixed(0)}%)`;
    });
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
    </div>
  );
}
