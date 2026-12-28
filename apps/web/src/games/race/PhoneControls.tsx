import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Icon } from "../../design/Icon";
import { useMotionState } from "../../design/SteerSettings";
import { cn } from "../../lib/cn";
import { perf } from "../../lib/perf";
import type { Sense, Steer } from "../../lib/settings";
import { motion, TiltSteering } from "./tilt";

/** What the player's thumbs and hands are asking for right now. */
export interface Hands {
  brake: boolean;
  gas: boolean;
  /** -1 (left) to 1 (right). */
  steer: number;
}
export const NO_HANDS: Hands = { brake: false, gas: false, steer: 0 };

/** A thumb slides this far for full lock, px. */
const SLIDE: Record<Sense, number> = { low: 105, medium: 74, high: 50 };
const TAUGHT = "toli.raceTaught";

const taught = () => {
  try {
    return localStorage.getItem(TAUGHT) === "1";
  } catch {
    return false;
  }
};

/** Fill the screen and stop the picture from turning over while you tilt. Phones that can't simply carry on. */
export async function fillScreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.(screen.orientation.type);
  } catch {
    /* not on this phone */
  }
}

/**
 * Kerb Rush on a phone, without buttons over the road: hold the right side to
 * go, the left side to brake, both to drift. Steer by tilting, or by sliding
 * the same thumb. Every finger is followed on its own, and losing one for any
 * reason (a call, a swipe from the edge, the page hidden) lets go of its side.
 */
export function PhoneControls({ hands, steer, sense, tiltFull, autoGas, goAt, now, children }: { hands: RefObject<Hands>; steer: Exclude<Steer, "buttons">; sense: Sense; tiltFull: number; autoGas: boolean; goAt: number; now: () => number; children: ReactNode }) {
  const pad = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const sensor = useMotionState();
  const tilting = steer === "tilt" && sensor === "on";
  const live = useRef({ tilting, sense });
  live.current = { tilting, sense };
  const [teach, setTeach] = useState(() => !taught());
  const [offer, setOffer] = useState(true);
  const [waiting, setWaiting] = useState(() => now() < goAt);
  const [full, setFull] = useState(() => !!document.fullscreenElement);

  /* ---------- tilt ---------- */
  useEffect(() => {
    if (steer !== "tilt") return;
    const t = new TiltSteering(tiltFull);
    let raf = 0, last = 0, settle = 0, wrote = 0, heard = motion.heard;
    const turned = () => {
      // The screen turned over: what was straight no longer is.
      t.forget();
      settle = performance.now() + 350;
    };
    const center = () => t.center();
    screen.orientation?.addEventListener?.("change", turned);
    window.addEventListener("orientationchange", turned);
    window.addEventListener("wildcard:center", center);
    const stop = motion.use((lean) => t.hear(lean));
    // The wheel moves with every picture. Readings come unevenly, and not at all while the phone is held still.
    const tick = (at: number) => {
      raf = requestAnimationFrame(tick);
      const v = t.step(last ? (at - last) / 1000 : 0);
      last = at;
      if (motion.state !== "on") return;
      // Until the lights go green, however you hold the phone is straight ahead.
      const early = now() < goAt || at < settle;
      if (early) t.center();
      hands.current.steer = early ? 0 : v;
      if (at - wrote > 500) {
        perf.tilt = `tilt ${t.tilt.toFixed(1)}° = ${Math.round(v * 100)}% · ${Math.round(((motion.heard - heard) * 1000) / (at - wrote))} readings/s`;
        heard = motion.heard;
        wrote = at;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      stop();
      perf.tilt = "";
      hands.current.steer = 0;
      screen.orientation?.removeEventListener?.("change", turned);
      window.removeEventListener("orientationchange", turned);
      window.removeEventListener("wildcard:center", center);
    };
  }, [steer, tiltFull, goAt, now, hands]);
  useEffect(() => {
    if (!tilting) hands.current.steer = 0; // the sensor went away: straight on until a thumb slides
  }, [tilting, hands]);

  /* ---------- thumbs ---------- */
  useEffect(() => {
    const el = pad.current!;
    const fingers = new Map<number, { side: "gas" | "brake"; x: number }>();
    const show = () => {
      const h = hands.current;
      h.gas = h.brake = false;
      for (const f of fingers.values()) h[f.side] = true;
      el.toggleAttribute("data-gas", h.gas);
      el.toggleAttribute("data-brake", h.brake);
      if (!fingers.size && !live.current.tilting) h.steer = 0;
    };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest("button")) return;
      const r = el.getBoundingClientRect();
      fingers.set(e.pointerId, { side: e.clientX - r.left < r.width / 2 ? "brake" : "gas", x: e.clientX });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the finger is already gone */
      }
      show();
    };
    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f || live.current.tilting) return;
      const reach = SLIDE[live.current.sense], dx = e.clientX - f.x;
      // Past full lock the middle follows the thumb, so steering back answers at once.
      if (Math.abs(dx) > reach) f.x = e.clientX - Math.sign(dx) * reach;
      const k = Math.max(0, Math.min(1, (Math.abs(dx) - 5) / (reach - 5)));
      hands.current.steer = Math.sign(dx) * k ** 1.15;
    };
    const up = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId)) show();
    };
    const drop = () => {
      fingers.clear();
      show();
    };
    const hidden = () => document.visibilityState === "hidden" && drop();
    const still = (e: Event) => e.cancelable && !(e.target as Element).closest("button") && e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) el.addEventListener(n, up);
    // No scrolling, zooming, or long-press menus while driving.
    for (const n of ["touchstart", "touchmove", "contextmenu"]) el.addEventListener(n, still, { passive: false });
    window.addEventListener("blur", drop);
    window.addEventListener("pagehide", drop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      drop();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) el.removeEventListener(n, up);
      for (const n of ["touchstart", "touchmove", "contextmenu"]) el.removeEventListener(n, still);
      window.removeEventListener("blur", drop);
      window.removeEventListener("pagehide", drop);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [hands]);

  /* ---------- the little steering line, and the lesson that goes once you've driven a little ---------- */
  useEffect(() => {
    let raf = 0, driven = 0, last = performance.now();
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const v = hands.current.steer;
      if (dot.current) dot.current.style.transform = `translateX(${(v * 52).toFixed(1)}px)`;
      if (fill.current) fill.current.style.transform = `scaleX(${v.toFixed(3)})`;
      if (now() >= goAt) setWaiting(false);
      if (now() > goAt && (hands.current.gas || autoGas)) driven += t - last;
      last = t;
      if (now() > goAt + 4000) setOffer(false); // by now it would only be in the way; the menu still has it
      if (driven > 3500) {
        driven = -1e9;
        setTeach(false);
        try {
          localStorage.setItem(TAUGHT, "1");
        } catch {
          /* shown again next time */
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hands, goAt, now, autoGas]);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const word = "font-display text-sm font-extrabold tracking-wide text-white/75 [text-shadow:0_1px_3px_rgba(0,0,0,.6)]";
  const lesson = "rounded-[16px] bg-[#171a1f]/80 px-3 py-2 text-center text-sm font-semibold text-[#f5f2e9]";
  return (
    <div ref={pad} className="race-pad absolute inset-0 touch-none select-none" data-testid="race-pad" data-steer={tilting ? "tilt" : "drag"}>
      <span className="race-side race-brake" aria-hidden />
      <span className="race-side race-gas" aria-hidden />
      {teach && (
        <div className="pointer-events-none absolute inset-x-3 bottom-[22%] mx-auto grid max-w-lg grid-cols-2 gap-3" data-testid="race-lesson">
          <p className={lesson}>
            <b className="block text-base">Hold to brake</b>left side
          </p>
          <p className={lesson}>
            <b className="block text-base">{autoGas ? "Hold to drift" : "Hold to go"}</b>right side
          </p>
          <p className={cn(lesson, "col-span-2 justify-self-center")}>
            {tilting ? "Tilt the phone to steer" : "Slide a thumb left or right to steer"}
            {!autoGas && ". Hold both sides to drift"}
          </p>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-4 pb-3 safe-bottom">
        <span className={word}>BRAKE</span>
        <div className="flex flex-col items-center gap-2">
          {tilting && waiting && <span className="rounded-full bg-[#171a1f]/80 px-3 py-1 text-xs font-bold whitespace-nowrap text-[#f5f2e9]" data-testid="race-calibrate">Hold it comfortably. This is straight ahead</span>}
          <button type="button" disabled={!tilting} onClick={() => window.dispatchEvent(new Event("wildcard:center"))} aria-label="Set this as straight ahead" className={cn("grid h-9 w-36 place-items-center rounded-full", tilting && "pointer-events-auto")} data-testid="race-wheel">
            <span className="relative block h-1.5 w-[118px] rounded-full bg-black/35 ring-1 ring-white/30" aria-hidden>
              <span ref={fill} className="absolute inset-y-0 left-1/2 w-[52px] origin-left rounded-full bg-marigold" style={{ transform: "scaleX(0)" }} />
              <span className="absolute -top-1 left-1/2 -ml-px h-3.5 w-0.5 bg-white/60" />
              <span ref={dot} className="absolute -top-1 left-1/2 -ml-[7px] h-3.5 w-3.5 rounded-full bg-white shadow-1 will-change-transform" />
            </span>
          </button>
          <div className="flex items-center gap-1.5">
            {children}
            {!full && document.fullscreenEnabled && (
              <button type="button" onClick={() => void fillScreen()} aria-label="Full screen" className="pointer-events-auto grid h-8 w-8 place-items-center rounded-full bg-[#171a1f]/80 text-[#f5f2e9]" data-testid="race-full">
                <Icon name="expand" size={16} />
              </button>
            )}
          </div>
        </div>
        <span className={word}>{autoGas ? "DRIFT" : "GAS"}</span>
      </div>
      {offer && steer === "tilt" && sensor === "asking" && (
        <div className="pointer-events-none absolute inset-x-0 top-[24%] flex justify-center">
          <button type="button" onClick={() => void motion.allow()} className="pointer-events-auto rounded-full bg-accent px-5 py-3 font-bold text-accent-ink shadow-2" data-testid="race-tilt-allow">
            Tap to steer by tilting
          </button>
        </div>
      )}
    </div>
  );
}
