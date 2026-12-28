/** How much the race draws. The player can pick; otherwise the phone decides. */
export type Level = "low" | "medium" | "high";

const KEY = "toli.raceLevel";
const ORDER: Level[] = ["low", "medium", "high"];

/** Some computers have no working graphics chip and draw everything on the processor. */
export function drawsInSoftware(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

/** What "Automatic" means on this device: what worked last time, else a careful first guess. */
export function autoLevel(): Level {
  try {
    const known = localStorage.getItem(KEY) as Level | null;
    if (known && ORDER.includes(known)) return known;
  } catch {
    /* storage can be unavailable */
  }
  if (drawsInSoftware()) return "low";
  const touch = matchMedia("(pointer: coarse)").matches;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4;
  if (touch) return cores <= 4 || memory <= 2 ? "low" : "medium";
  return cores >= 8 && memory >= 8 ? "high" : "medium";
}
/** This device struggled: start one level lower next time. */
export function rememberSlow(level: Level) {
  try {
    localStorage.setItem(KEY, ORDER[Math.max(0, ORDER.indexOf(level) - 1)]);
  } catch {
    /* storage can be unavailable */
  }
}
