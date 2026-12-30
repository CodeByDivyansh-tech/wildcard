import { useSyncExternalStore } from "react";
import type { GameId } from "@toli/shared";

/**
 * What this browser remembers about your games: favourites, recently played,
 * personal bests and a game in progress. All of it lives in localStorage on
 * this device only and is never uploaded. Play counts shown on the site come
 * from the server instead (see usePlayStats).
 */
export interface Best {
  value: number;
  label: string;
  at: number;
}
export interface InProgress {
  game: GameId;
  label: string;
  at: number;
  data: unknown;
}
interface Data {
  favourites: GameId[];
  recent: Array<{ id: GameId; at: number }>;
  best: Partial<Record<string, Best>>;
  progress: Partial<Record<string, InProgress>>;
  /** Games with levels: the one you are on, and the furthest you have opened. */
  levels?: Partial<Record<string, { at: number; open: number }>>;
}

const KEY = "wildcard.arcade.v1";
const empty: Data = { favourites: [], recent: [], best: {}, progress: {} };
let cache: Data | null = null;
const listeners = new Set<() => void>();

function read(): Data {
  if (cache) return cache;
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || "null");
    cache = x && typeof x === "object" ? { ...empty, ...x } : { ...empty };
    newMeadow(cache!);
    newTerraces(cache!);
  } catch {
    cache = { ...empty };
  }
  return cache!;
}

/** Meadow Loop has a new bend, so a best lap on the old shape can't be compared: it goes, once, and the race says so. */
const MEADOW = "wildcard.race.meadow2";
function newMeadow(d: Data) {
  if (localStorage.getItem(MEADOW)) return;
  const had = !!d.best["race:meadow"];
  if (had) {
    const { "race:meadow": _old, ...best } = d.best;
    d.best = best;
    localStorage.setItem(KEY, JSON.stringify(d));
  }
  localStorage.setItem(MEADOW, had ? "tell" : "1");
}
/** Terrace Dash has new rules and a multiplier, so an old best can't be compared: it is kept beside the new one. */
const TERRACE = "wildcard.runner.rules2";
function newTerraces(d: Data) {
  if (localStorage.getItem(TERRACE)) return;
  if (d.best.runner) {
    const { runner, ...best } = d.best;
    d.best = { ...best, "runner:old": runner };
    localStorage.setItem(KEY, JSON.stringify(d));
  }
  localStorage.setItem(TERRACE, "1");
}
/** True while someone whose old Meadow Loop best was cleared hasn't set a new one. */
export function meadowRestarted(): boolean {
  read();
  try {
    return localStorage.getItem(MEADOW) === "tell";
  } catch {
    return false;
  }
}

function write(next: Data) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage can be unavailable; the session still works */
  }
  listeners.forEach((l) => l());
}

export function useArcade(): Data {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => empty,
  );
}

export function toggleFavourite(id: GameId) {
  const d = read();
  write({ ...d, favourites: d.favourites.includes(id) ? d.favourites.filter((x) => x !== id) : [id, ...d.favourites] });
}

export function markPlayed(id: GameId) {
  const d = read();
  write({ ...d, recent: [{ id, at: Date.now() }, ...d.recent.filter((r) => r.id !== id)].slice(0, 12) });
}

/** Keep a personal best. `better` decides whether the new value beats the old one. */
export function saveBest(key: string, value: number, label: string, better: (a: number, b: number) => boolean = (a, b) => a > b): boolean {
  const d = read();
  const old = d.best[key];
  if (old && !better(value, old.value)) return false;
  write({ ...d, best: { ...d.best, [key]: { value, label, at: Date.now() } } });
  if (key === "race:meadow")
    try {
      localStorage.setItem(MEADOW, "1");
    } catch {
      /* nothing to clear */
    }
  return true;
}

export function saveProgress(key: string, p: InProgress | null) {
  const d = read();
  const progress = { ...d.progress };
  if (p) progress[key] = p;
  else delete progress[key];
  write({ ...d, progress });
}

export function loadProgress<T>(key: string): (InProgress & { data: T }) | null {
  return (read().progress[key] as InProgress & { data: T }) ?? null;
}

/** Where someone is in a game with levels. Everyone starts at level 1. */
export const levelOf = (d: Data, game: string) => d.levels?.[game] ?? { at: 1, open: 1 };
export const readLevel = (game: string) => levelOf(read(), game);
/** Go to a level. A level that is reached stays open. */
export function setLevel(game: string, at: number) {
  const d = read(), now = levelOf(d, game);
  write({ ...d, levels: { ...d.levels, [game]: { at, open: Math.max(now.open, at) } } });
}

/** Today's date on this device, for daily deals. */
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
