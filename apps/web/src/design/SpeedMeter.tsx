import { useEffect, useRef } from "react";
import { perf } from "../lib/perf";
import { useSettings } from "../lib/settings";

/** Small live numbers a player can switch on, to tell a slow phone from a slow connection. */
export function SpeedMeter() {
  const { showSpeed } = useSettings();
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!showSpeed) return;
    const id = window.setInterval(() => {
      const r = perf.log.read();
      if (el.current && r)
        el.current.textContent = `${Math.round(r.fps)} fps of ${Math.round(1000 / perf.target)} · slowest ${Math.round(r.worst)} ms · page ${perf.work.toFixed(1)} ms${perf.network ? ` · network ${Math.round(perf.network)} ms` : ""}${perf.look ? ` · ${perf.look}` : ""}${perf.tilt ? ` · ${perf.tilt}` : ""}`;
    }, 500);
    return () => window.clearInterval(id);
  }, [showSpeed]);
  if (!showSpeed) return null;
  return <p ref={el} className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-black/70 px-2 py-0.5 text-center text-[11px] leading-tight font-semibold text-white" data-testid="speed-meter" />;
}
