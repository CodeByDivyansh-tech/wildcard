import { LIVE_GAME_IDS, type GameId, type Mood, type PartyDraft } from "@toli/shared";

/**
 * Saved parties live in this browser's localStorage only. Nothing is sent to
 * the server until a party room is created, and the server checks the
 * playlist again then. If storage is unavailable (private mode, an embedded
 * frame), saving quietly does nothing and the UI says so.
 */
export interface SavedParty {
  id: string;
  title: string;
  queue: GameId[];
  targetMinutes: number;
  players: number;
  mood: Mood;
  savedAt: number;
}

const KEY = "wildcard.parties.v1";
const DRAFT_KEY = "wildcard.partyDraft.v1";

export function storageWorks(): boolean {
  try {
    localStorage.setItem("wildcard.t", "1");
    localStorage.removeItem("wildcard.t");
    return true;
  } catch {
    return false;
  }
}

function clean(queue: unknown): GameId[] {
  if (!Array.isArray(queue)) return [];
  const seen = new Set<GameId>();
  for (const g of queue) if (typeof g === "string" && LIVE_GAME_IDS.includes(g as GameId)) seen.add(g as GameId);
  return [...seen].slice(0, 6);
}

export function loadFavourites(): SavedParty[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x.id === "string")
      .map((x) => ({
        id: String(x.id),
        title: String(x.title ?? "Game Party").slice(0, 40),
        queue: clean(x.queue),
        targetMinutes: Number(x.targetMinutes) || 30,
        players: Math.min(12, Math.max(2, Number(x.players) || 4)),
        mood: (["competitive", "fun", "mixed"].includes(x.mood) ? x.mood : "mixed") as Mood,
        savedAt: Number(x.savedAt) || Date.now(),
      }));
  } catch {
    return [];
  }
}

function write(list: SavedParty[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30)));
    return true;
  } catch {
    return false;
  }
}

export function saveFavourite(p: Omit<SavedParty, "id" | "savedAt"> & { id?: string }): SavedParty[] {
  const list = loadFavourites();
  const entry: SavedParty = { ...p, id: p.id ?? `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, savedAt: Date.now(), queue: clean(p.queue) };
  const i = list.findIndex((x) => x.id === entry.id);
  if (i >= 0) list[i] = entry;
  else list.unshift(entry);
  write(list);
  return loadFavourites();
}

export function renameFavourite(id: string, title: string) {
  const list = loadFavourites().map((x) => (x.id === id ? { ...x, title: title.trim().slice(0, 40) || x.title } : x));
  write(list);
  return list;
}

export function duplicateFavourite(id: string) {
  const list = loadFavourites();
  const src = list.find((x) => x.id === id);
  if (!src) return list;
  return saveFavourite({ ...src, id: undefined, title: `${src.title} (copy)`.slice(0, 40) });
}

export function deleteFavourite(id: string) {
  const list = loadFavourites().filter((x) => x.id !== id);
  write(list);
  return list;
}

/** The builder's work in progress, so a refresh or a detour to pick a name doesn't lose it. */
export interface BuilderDraft extends PartyDraft {
  players: number;
  mood: Mood;
  editing?: string;
}

export function loadBuilderDraft(): BuilderDraft | null {
  try {
    const x = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (!x) return null;
    return {
      title: String(x.title ?? "").slice(0, 40),
      queue: clean(x.queue),
      targetMinutes: Number(x.targetMinutes) || 30,
      players: Math.min(12, Math.max(2, Number(x.players) || 4)),
      mood: (["competitive", "fun", "mixed"].includes(x.mood) ? x.mood : "mixed") as Mood,
      editing: typeof x.editing === "string" ? x.editing : undefined,
    };
  } catch {
    return null;
  }
}

export function saveBuilderDraft(d: BuilderDraft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* storage unavailable */
  }
}
