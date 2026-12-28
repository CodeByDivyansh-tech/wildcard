import { useSyncExternalStore } from "react";
import { GAME_INFO, LIVE_GAME_IDS, type GameId } from "@toli/shared";

/**
 * A tiny hash router. Hash routes keep the prototype working on any static
 * host (and inside a preview frame) with no server rewrites.
 * Phase 3 can swap this for real paths: /r/ABC234 needs a server route anyway
 * for WhatsApp link previews.
 */
export type Route =
  | { name: "landing" }
  | { name: "games"; players?: "1" }
  | { name: "partyBuilder"; add?: GameId; games?: GameId[]; create?: boolean }
  | { name: "game"; id: GameId }
  | { name: "arcade"; id: GameId; daily: boolean; local: boolean }
  | { name: "quick"; id: GameId; level: "easy" | "medium" | "hard" }
  | { name: "guest"; next: string }
  | { name: "create"; game?: GameId }
  | { name: "join"; code?: string }
  | { name: "lobby"; code: string }
  | { name: "party"; code: string }
  | { name: "play"; code: string }
  | { name: "results"; code: string };

/** Increments on every navigation, so a screen can reset itself when you navigate to it again. */
let navCount = 0;
window.addEventListener("hashchange", () => navCount++);
export const navKey = () => navCount;

function read(): string {
  return window.location.hash.replace(/^#/, "") || "/";
}

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export function parse(path: string): Route {
  const [p, q = ""] = path.split("?");
  const parts = p.split("/").filter(Boolean);
  const params = new URLSearchParams(q);
  switch (parts[0]) {
    case undefined:
      return { name: "landing" };
    case "games":
      return { name: "games", players: params.get("players") === "1" ? "1" : undefined };
    case "party": {
      const add = params.get("add") as GameId | null;
      // A whole hand of games, from the homepage: /party?games=race,carrom,ludo
      const games = [...new Set((params.get("games") ?? "").split(","))].filter((g): g is GameId => LIVE_GAME_IDS.includes(g as GameId)).slice(0, 6);
      return { name: "partyBuilder", games: games.length ? games : undefined, add: add && LIVE_GAME_IDS.includes(add) ? add : undefined, create: params.get("create") === "1" };
    }
    case "game": {
      const id = parts[1] as GameId;
      return GAME_INFO[id] ? { name: "game", id } : { name: "games" };
    }
    case "arcade": {
      const id = parts[1] as GameId;
      if (!GAME_INFO[id]?.live) return { name: "games" };
      const local = params.get("local") === "1" && GAME_INFO[id].modes.includes("local");
      if (!local && !GAME_INFO[id].modes.some((m) => m === "solo" || m === "trial")) return { name: "game", id };
      return { name: "arcade", id, daily: params.get("daily") === "1" && GAME_INFO[id].modes.includes("daily"), local };
    }
    case "quick": {
      const id = parts[1] as GameId;
      if (!GAME_INFO[id]) return { name: "games" };
      if (!GAME_INFO[id].modes.includes("cpu")) return { name: "game", id };
      const l = params.get("level");
      return { name: "quick", id, level: l === "easy" || l === "hard" ? l : "medium" };
    }
    case "guest":
      return { name: "guest", next: params.get("next") || "/create" };
    case "create": {
      const g = params.get("game");
      return { name: "create", game: g && LIVE_GAME_IDS.includes(g as GameId) ? (g as GameId) : undefined };
    }
    case "join":
      return { name: "join", code: parts[1] };
    // An invite link opened by someone who already has a name joins straight away.
    case "room": {
      const code = (parts[1] || "").toUpperCase();
      const sub = parts[2];
      if (sub === "party") return { name: "party", code };
      if (sub === "play") return { name: "play", code };
      if (sub === "results") return { name: "results", code };
      return { name: "lobby", code };
    }
    default:
      return { name: "landing" };
  }
}

export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, read, () => "/");
  return parse(path);
}

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const url = `#${path}`;
  try {
    if (opts.replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } catch {
    // Some sandboxed frames refuse the History API; plain hash changes still work there.
    if (opts.replace) window.location.replace(url);
    else window.location.hash = path;
  }
  window.scrollTo(0, 0);
}

/** The link a host shares. In production this becomes https://toli.in/r/ABC234. */
export function inviteLink(code: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/join/${code}`;
}
