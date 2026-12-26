import { useEffect, useState } from "react";
import { useSettings } from "./settings";

/** True when the system asks for less motion or the player turned on low-data mode. */
export function useCalmMotion(): boolean {
  const { lowData } = useSettings();
  const [reduce, setReduce] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce || lowData;
}

/** A very short tap on phones that support it. Never on low-data or reduced motion. */
export function buzz(ms = 8) {
  try {
    if (document.documentElement.dataset.lowdata === "1") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
}
