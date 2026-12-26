import { useEffect, useState } from "react";
import type { GameId } from "@toli/shared";

/**
 * Real play counts from the game server (matches started in rooms, plus solo
 * games devices reported), counted since the server last started. If the
 * server can't be reached, there are simply no counts: nothing is invented.
 */
export interface PlayStats {
  since: number;
  plays: Partial<Record<GameId, number>>;
}

/** Same rule as the room client: env override, the dev server, or this origin. */
function base() {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env.replace(/\/$/, "");
  if (import.meta.env.DEV) return `${location.protocol}//${location.hostname}:2567`;
  return location.origin;
}
let cached: PlayStats | null = null;

export function usePlayStats(): PlayStats | null {
  const [s, set] = useState<PlayStats | null>(cached);
  useEffect(() => {
    let live = true;
    fetch(`${base()}/api/stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((x: PlayStats | null) => {
        if (!live || !x || typeof x.plays !== "object") return;
        cached = x;
        set(x);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return s;
}

/** Tell the server a solo game started, so popularity reflects real use. Best effort. */
export function reportSoloPlay(game: GameId) {
  fetch(`${base()}/api/plays`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ game }) }).catch(() => {});
}

export const fmtPlays = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
