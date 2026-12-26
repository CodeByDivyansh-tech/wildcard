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
  } catch {
    cache = { ...empty };
  }
  return cache!;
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

/** Today's date on this device, for daily deals. */
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
