import { useEffect, useState } from "react";

/** Where the game server lives. Same origin in production; port 2567 next to the Vite dev server. */
export function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env.replace(/\/$/, "");
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:2567`;
  return location.origin;
}

/**
 * Free hosting puts an idle server to sleep, and waking it can take a minute.
 * Knock as soon as someone opens the site, so it is usually awake by the time
 * they press Create or Join. Best effort: nothing waits for the answer.
 */
let knocked = 0;
export function wakeServer() {
  if (Date.now() - knocked < 5 * 60_000) return;
  knocked = Date.now();
  fetch(`${serverUrl()}/api/health`).catch(() => {
    knocked = 0;
  });
}

/** True once something has been waiting on the server for a few seconds, so the screen can say why. */
export function useSlowServer(waiting: boolean, after = 4000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const t = setTimeout(() => setSlow(true), after);
    return () => clearTimeout(t);
  }, [waiting, after]);
  return slow;
}
