import { useEffect, useState, type RefObject } from "react";
import { useSettings } from "../lib/settings";

let webgl: boolean | null = null;

/** Can this browser draw WebGL at all? Checked once. */
export function hasWebGL(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement("canvas");
    webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    webgl = false;
  }
  return webgl;
}

export function prefersReducedMotion(): boolean {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Should decorative 3D run? Not in low-data mode and not without WebGL.
 * (Game screens that NEED 3D have their own 2D fallback.)
 */
export function useDecorative3D(): boolean {
  const { lowData } = useSettings();
  return !lowData && hasWebGL();
}

/** True while the element is on screen: 3D scenes stop drawing when you scroll past them. */
export function useOnScreen(ref: RefObject<Element | null>, rootMargin = "100px"): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);
  return on;
}

/** Pause drawing when the tab is hidden. */
export function usePageVisible(): boolean {
  const [v, setV] = useState(() => document.visibilityState !== "hidden");
  useEffect(() => {
    const on = () => setV(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return v;
}
