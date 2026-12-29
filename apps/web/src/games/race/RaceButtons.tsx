import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "../../lib/cn";

export type Keys = { left: boolean; right: boolean; gas: boolean; brake: boolean; drift: boolean };
export const NO_KEYS: Keys = { left: false, right: false, gas: false, brake: false, drift: false };
export type Control = "left" | "right" | "gas" | "brake";

/** What the fingers on the four buttons ask for together. Gas and brake at once is a drift, never both pedals. */
export function pressed(fingers: Iterable<Control>, autoGas = false): Keys {
  const on = new Set(fingers), drift = on.has("gas") && (on.has("brake") || autoGas);
  return { left: on.has("left"), right: on.has("right"), gas: on.has("gas") && !drift, brake: on.has("brake") && !drift, drift };
}

/**
 * The four buttons a phone drives with: steering under the left thumb, pedals
 * under the right. Every finger is followed by itself, so any mix of buttons
 * works at once, and a thumb can roll from one button to the one beside it
 * without lifting. Whatever takes a finger away (a call, a hidden page, the
 * edge of the screen) lets go of its button.
 */
export function RaceButtons({ keys, autoGas, ready, blocked, children }: { keys: RefObject<Keys>; autoGas: boolean; /** A drift is worth letting go. */ ready: boolean; /** Paused: nothing counts. */ blocked: boolean; children: ReactNode }) {
  const pad = useRef<HTMLDivElement>(null);
  const live = useRef({ autoGas, blocked });
  live.current = { autoGas, blocked };
  const drop = useRef(() => {});

  useEffect(() => {
    const el = pad.current!;
    const buttons = [...el.querySelectorAll<HTMLElement>("[data-control]")];
    const fingers = new Map<number, Control>();
    const show = () => {
      keys.current = live.current.blocked ? { ...NO_KEYS } : pressed(fingers.values(), live.current.autoGas);
      const on = new Set(fingers.values());
      for (const b of buttons) b.toggleAttribute("data-on", on.has(b.dataset.control as Control));
      el.toggleAttribute("data-drift", keys.current.drift);
    };
    /** The button under this spot, or the nearest one of the same pair, so a thumb that wanders keeps its hold. */
    const near = (x: number, y: number, pair?: Control[]) => {
      let best: Control | null = null, d = pair ? 90 : 14;
      for (const b of buttons) {
        const c = b.dataset.control as Control, r = b.getBoundingClientRect();
        if (pair && !pair.includes(c)) continue;
        const away = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (away < d) [best, d] = [c, away];
      }
      return best;
    };
    const PAIR: Record<Control, Control[]> = { left: ["left", "right"], right: ["left", "right"], gas: ["gas", "brake"], brake: ["gas", "brake"] };
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest("[data-plain]")) return;
      const c = near(e.clientX, e.clientY);
      if (!c) return;
      e.preventDefault();
      fingers.set(e.pointerId, c);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the finger is already gone */
      }
      show();
    };
    const move = (e: PointerEvent) => {
      const c = fingers.get(e.pointerId);
      if (!c) return;
      const n = near(e.clientX, e.clientY, PAIR[c]);
      if (n === c) return;
      if (n) fingers.set(e.pointerId, n);
      else fingers.delete(e.pointerId); // far off the buttons: let go
      show();
    };
    const up = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId)) show();
    };
    drop.current = () => {
      fingers.clear();
      show();
    };
    const all = () => drop.current(), hidden = () => document.visibilityState === "hidden" && drop.current();
    const still = (e: Event) => e.cancelable && !(e.target as Element).closest("[data-plain]") && e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) el.addEventListener(n, up);
    for (const n of ["touchstart", "touchmove", "contextmenu"]) el.addEventListener(n, still, { passive: false });
    window.addEventListener("blur", all);
    window.addEventListener("pagehide", all);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      drop.current();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      for (const n of ["pointerup", "pointercancel", "lostpointercapture"] as const) el.removeEventListener(n, up);
      for (const n of ["touchstart", "touchmove", "contextmenu"]) el.removeEventListener(n, still);
      window.removeEventListener("blur", all);
      window.removeEventListener("pagehide", all);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [keys, autoGas]);
  useEffect(() => {
    if (blocked) drop.current();
  }, [blocked]);

  return (
    <div ref={pad} className="race-buttons absolute inset-x-0 bottom-0 flex touch-none items-end justify-between select-none" data-testid="race-buttons">
      <div className="race-pair" role="group" aria-label="Steering">
        <Key control="left" label="Steer left"><Turn /></Key>
        <Key control="right" label="Steer right"><Turn flip /></Key>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-2 pb-1">{children}</div>
      <div className="race-pair" role="group" aria-label="Pedals">
        <Key control="gas" label={autoGas ? "Drift" : "Accelerate"} name={autoGas ? "DRIFT" : "GAS"} className={cn("race-key-gas", ready && "race-key-ready")}><Pedal wide={false} /></Key>
        <Key control="brake" label="Brake" name="BRAKE" className="race-key-brake"><Pedal wide /></Key>
      </div>
    </div>
  );
}

function Key({ control, label, name, className, children }: { control: Control; label: string; name?: string; className?: string; children: ReactNode }) {
  return (
    <button type="button" tabIndex={-1} aria-label={label} data-control={control} className={cn("race-key", className)}>
      {children}
      {name && <span className="font-display text-[13px] leading-none font-extrabold tracking-wide">{name}</span>}
    </button>
  );
}
/** A road sign's bend: up, and round to the side. */
function Turn({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-[52%] w-[52%]", flip && "-scale-x-100")} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M30 34V25a11 11 0 0 0-11-11H7" />
      <path d="M15 5L6 14l9 9" />
    </svg>
  );
}
/** The two pedals as they look in a car: a tall narrow one and a short wide one, both ribbed. */
function Pedal({ wide }: { wide: boolean }) {
  const x = wide ? 7 : 13, y = wide ? 9 : 3, w = 40 - 2 * x, h = wide ? 21 : 33;
  return (
    <svg viewBox="0 0 40 40" className="h-[44%] w-[44%]" aria-hidden>
      <rect x={x} y={y} width={w} height={h} rx="4.500" fill="currentColor" />
      {Array.from({ length: wide ? 4 : 3 }, (_, i) => (wide ? <path key={i} d={`M${x + 5 + i * 5.3} ${y + 4.5}v${h - 9}`} stroke="#14181d" strokeWidth="2.200" strokeLinecap="round" /> : <path key={i} d={`M${x + 4} ${y + 8 + i * 8}h${w - 8}`} stroke="#14181d" strokeWidth="2.200" strokeLinecap="round" />))}
    </svg>
  );
}
