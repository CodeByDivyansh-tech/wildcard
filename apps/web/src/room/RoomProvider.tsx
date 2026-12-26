import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Face } from "../design/Avatar";
import { LazyRoomClient } from "./LazyRoomClient";
import type { GuestProfile, RoomClient, RoomEvent, RoomState } from "./types";

/** Screens talk to the room only through the RoomClient interface. */
const lazy = new LazyRoomClient();
const client: RoomClient = lazy;
/** Warm up the network client before it is needed. */
export const preloadRoomClient = () => lazy.preload();
const Ctx = createContext<RoomClient>(client);

export function RoomProvider({ children }: { children: ReactNode }) {
  return <Ctx.Provider value={client}>{children}</Ctx.Provider>;
}

export function useRoomClient() {
  return useContext(Ctx);
}

export function useRoom(): RoomState | null {
  const c = useContext(Ctx);
  return useSyncExternalStore(c.subscribe, c.getState, c.getState);
}

/** Subscribe to one-off room events. The callback may change every render. */
export function useRoomEvents(cb: (e: RoomEvent) => void) {
  const c = useContext(Ctx);
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => c.onEvent((e) => ref.current(e)), [c]);
}

/** Server time now, ticking. Use for turn timers and countdowns so every phone agrees. */
export function useServerNow(offset: number, everyMs = 250) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() + offset), everyMs);
    return () => window.clearInterval(id);
  }, [offset, everyMs]);
  return now;
}

/* Guest profile: name + face, kept on this device only. */
const PROFILE_KEY = "toli.guest";

export function loadProfile(): GuestProfile | null {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? (JSON.parse(raw) as GuestProfile) : null;
  } catch {
    return null;
  }
}

export function useProfile(): [GuestProfile | null, (p: GuestProfile) => void] {
  const [p, setP] = useState<GuestProfile | null>(loadProfile);
  const save = (x: GuestProfile) => {
    setP(x);
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(x));
    } catch {
      /* ignore */
    }
  };
  return [p, save];
}

export const DEFAULT_FACE: Face = "smile";
