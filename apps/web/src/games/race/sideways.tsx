import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "../../design/Icon";
import { isTouch } from "../../design/SteerSettings";

/**
 * Kerb Rush is played sideways on a phone. Browsers let a page turn itself
 * only in full screen, and iPhones not at all, so the picture asks, offers to
 * do it where that works, and simply waits otherwise.
 */
const upright = () => window.innerHeight > window.innerWidth;
/** A phone, not a tablet or a laptop with a touch screen. */
export const isPhone = () => isTouch() && Math.min(screen.width, screen.height) < 600;

const listen = (f: () => void) => {
  window.addEventListener("resize", f);
  window.addEventListener("orientationchange", f);
  return () => {
    window.removeEventListener("resize", f);
    window.removeEventListener("orientationchange", f);
  };
};
/** True while a phone is held upright. */
export const usePhoneUpright = () => useSyncExternalStore(listen, () => isPhone() && upright(), () => false);
/** True on a phone held sideways, where the race fills the whole screen. */
export const usePhoneSideways = () => useSyncExternalStore(listen, () => isPhone() && !upright(), () => false);

/** Fill the screen and turn it sideways. Must come from a tap. True if the browser did turn it. */
export async function turnSideways(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    /* no full screen here */
  }
  try {
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    return !!(screen.orientation as unknown as { lock?: unknown }).lock;
  } catch {
    return false;
  }
}
/** Leaving the race: let the phone turn as it likes again. */
export function letGo() {
  try {
    screen.orientation?.unlock?.();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  } catch {
    /* it was never locked */
  }
}

/** Over the race while a phone is upright. */
export function TurnPhone({ note }: { note: string }) {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    // Still upright after a while: most likely the phone's own rotation lock.
    const t = window.setTimeout(() => setStuck(true), 6000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="absolute inset-0 z-40 flex touch-none flex-col items-center justify-center gap-5 bg-[#14181d] px-7 text-center text-[#f5f2e9]" role="alert" data-testid="turn-phone">
      <svg viewBox="0 0 200 170" className="h-40 w-48" aria-hidden>
        <path d="M34 62A72 72 0 0 1 128 20" fill="none" stroke="#f0b429" strokeWidth="5" strokeLinecap="round" />
        <path d="M118 8l14 13-17 10" fill="none" stroke="#f0b429" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <g className="turn-phone">
          <rect x="66" y="32" width="68" height="122" rx="13" fill="#f5f2e9" />
          <rect x="72" y="41" width="56" height="104" rx="5" fill="#5f9c5a" />
          {/* The race on its screen: sky, road, a car. */}
          <rect x="72" y="41" width="22" height="104" rx="3" fill="#8fc3e0" />
          <path d="M128 60v66L94 97v-8z" fill="#3b3f45" />
          <path d="M124 92h-26" stroke="#f5f2e9" strokeWidth="2.500" strokeDasharray="6 5" />
          <rect x="106" y="83" width="13" height="20" rx="4" fill="#e2452f" />
          <rect x="103" y="84" width="4" height="18" rx="2" fill="#17191c" />
        </g>
      </svg>
      <div>
        <p className="font-display text-2xl leading-tight font-extrabold text-balance">Rotate your phone to play</p>
        <p className="mt-1.5 text-[15px] text-[#cdc9bf]">{note}</p>
      </div>
      {document.fullscreenEnabled && (
        <button type="button" onClick={() => void turnSideways()} className="press flex h-12 items-center gap-2 rounded-full bg-marigold px-6 font-bold text-marigold-ink" data-testid="turn-now">
          <Icon name="expand" size={18} /> Full screen
        </button>
      )}
      {stuck && <p className="max-w-xs text-sm text-[#cdc9bf]">Nothing happens when you turn it? Switch off your phone's portrait lock, then turn it again.</p>}
    </div>
  );
}
