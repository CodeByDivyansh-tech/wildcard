import { Client, type Room } from "@colyseus/sdk";
import type { GameId, JoinCheck, PartyDraft, Rumble, Sky, RoomState as ServerRoomState } from "@toli/shared";
import { serverUrl } from "../lib/server";
import type { GuestProfile, JoinFailure, JoinResult, RaceSnapshot, RoomClient, RoomEvent, RoomState } from "./types";

function session(key: string, value?: string | null): string | null {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* storage can be unavailable */
  }
  return null;
}

/**
 * A guest id for this browser tab. It lets the server give you your own seat
 * back after a refresh. Kept per tab, so two tabs on one laptop are two players.
 */
/**
 * One identity per browser (localStorage), so the same person in two tabs, or
 * coming back after closing the tab, gets their own seat back instead of a
 * second one. Reconnection tokens stay per tab (sessionStorage).
 */
function guestId(): string {
  let id: string | null = null;
  try {
    id = localStorage.getItem("toli.guestId") ?? sessionStorage.getItem("toli.guestId");
  } catch {
    /* storage can be unavailable */
  }
  if (!id) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  try {
    localStorage.setItem("toli.guestId", id);
  } catch {
    session("toli.guestId", id);
  }
  return id;
}

const reasonFromError = (e: unknown): JoinFailure => {
  const msg = String((e as { message?: string })?.message ?? e);
  if (/wrong_password/.test(msg)) return "wrong_password";
  if (/full|maxClients|locked/i.test(msg)) return "full";
  if (/removed/.test(msg)) return "removed";
  if (/not found|not_found|invalid/i.test(msg)) return "not_found";
  if (/fetch|network|ECONN|Failed/i.test(msg)) return "network";
  return "not_found";
};

export class ColyseusRoomClient implements RoomClient {
  private client = new Client(serverUrl());
  private room: Room | null = null;
  private state: RoomState | null = null;
  private subs = new Set<() => void>();
  private eventSubs = new Set<(e: RoomEvent) => void>();
  private snapSubs = new Set<(s: RaceSnapshot) => void>();
  private rumbleSubs = new Set<(s: Rumble.Snap) => void>();
  private skySubs = new Set<(s: Sky.Snap) => void>();
  private leaving = false;

  getState = () => this.state;
  subscribe = (cb: () => void) => {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  };
  onEvent = (cb: (e: RoomEvent) => void) => {
    this.eventSubs.add(cb);
    return () => void this.eventSubs.delete(cb);
  };
  onRaceSnap = (cb: (s: RaceSnapshot) => void) => {
    this.snapSubs.add(cb);
    return () => void this.snapSubs.delete(cb);
  };
  onSkySnap = (cb: (s: Sky.Snap) => void) => {
    this.skySubs.add(cb);
    return () => void this.skySubs.delete(cb);
  };
  onRumbleSnap = (cb: (s: Rumble.Snap) => void) => {
    this.rumbleSubs.add(cb);
    return () => void this.rumbleSubs.delete(cb);
  };

  private emit() {
    for (const cb of this.subs) cb();
  }
  private set(patch: Partial<RoomState> | null) {
    this.state = patch === null ? null : ({ ...this.state, ...patch } as RoomState);
    this.emit();
  }

  async createRoom(opts: { name: string; maxPlayers: number; password?: string; me: GuestProfile; game?: GameId; partyDraft?: PartyDraft }) {
    try {
      const r = await fetch(`${serverUrl()}/api/rooms`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: opts.name, maxPlayers: opts.maxPlayers, password: opts.password || undefined, partyDraft: opts.partyDraft }),
      });
      const body = (await r.json()) as { ok: boolean; code?: string; reason?: string };
      if (!body.ok || !body.code) return { ok: false as const, reason: (body.reason === "rate_limited" ? "rate_limited" : "network") as JoinFailure };
      const joined = await this.connect(body.code, opts.me, opts.password);
      if (!joined.ok) return joined;
      if (opts.game && opts.game !== "ludo") this.send("select", { game: opts.game });
      return { ok: true as const, code: body.code };
    } catch {
      return { ok: false as const, reason: "network" as const };
    }
  }

  async joinRoom(code: string, me: GuestProfile, password?: string): Promise<JoinResult> {
    try {
      const r = await fetch(`${serverUrl()}/api/rooms/${encodeURIComponent(code)}`);
      const check = (await r.json()) as JoinCheck;
      // Our own seat is still there after a refresh even when the room looks full.
      if (!check.ok && !(check.reason === "full" && this.hadSeat(code))) return { ok: false, reason: check.reason, seats: check.maxPlayers };
      // Ask for the password before trying, rather than failing a join.
      if (check.ok && check.hasPassword && !password) return { ok: false, reason: "wrong_password" };
    } catch {
      return { ok: false, reason: "network" };
    }
    return this.connect(code, me, password);
  }

  async resume(code: string, me: GuestProfile | null) {
    if (this.state?.code === code && this.room) return { ok: true as const };
    const token = session(`toli.rt.${code}`);
    if (token) {
      try {
        const room = await this.client.reconnect(token);
        this.attach(room, code);
        return { ok: true as const };
      } catch {
        session(`toli.rt.${code}`, null);
      }
    }
    if (!me) return { ok: false as const, reason: "need_profile" as const };
    return this.joinRoom(code, me, session(`toli.pw.${code}`) ?? undefined);
  }

  private hadSeat(code: string) {
    return !!session(`toli.rt.${code}`);
  }

  private async connect(code: string, me: GuestProfile, password?: string): Promise<JoinResult> {
    if (this.room) this.leave();
    try {
      const room = await this.client.joinById(code, { name: me.name, face: me.face, guestId: guestId(), password: password || undefined });
      if (password) session(`toli.pw.${code}`, password);
      this.attach(room, code);
      await this.firstState();
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: reasonFromError(e) };
    }
  }

  private firstState() {
    return new Promise<void>((resolve) => {
      if (this.state?.players) return resolve();
      const off = this.subscribe(() => {
        if (this.state?.players) {
          off();
          resolve();
        }
      });
      setTimeout(() => {
        off();
        resolve();
      }, 4000);
    });
  }

  private attach(room: Room, code: string) {
    this.room = room;
    this.leaving = false;
    session(`toli.rt.${code}`, room.reconnectionToken);
    room.onMessage("state", (s: ServerRoomState) => {
      // The message that travelled fastest gives the truest clock. A slow one must not shift every countdown.
      const seen = s.serverNow - Date.now();
      const was = this.state?.clockOffset;
      const clockOffset = was === undefined || Math.abs(seen - was) > 3000 ? seen : Math.max(seen, was);
      this.set({ ...s, connection: "online", clockOffset });
    });
    room.onMessage("event", (e: RoomEvent) => {
      for (const cb of this.eventSubs) cb(e);
    });
    room.onMessage("race.snap", (s: RaceSnapshot) => {
      for (const cb of this.snapSubs) cb(s);
    });
    room.onMessage("sky.snap", (s: Sky.Snap) => {
      for (const cb of this.skySubs) cb(s);
    });
    room.onMessage("rumble.snap", (s: Rumble.Snap) => {
      for (const cb of this.rumbleSubs) cb(s);
    });
    // Reconnect automatically however soon after joining the connection drops (the SDK's default
    // skips rooms joined less than 5 s ago), and keep trying across the server's 45 s seat window.
    room.reconnection.minUptime = 0;
    room.reconnection.maxRetries = 20;
    room.onDrop(() => {
      if (this.state) this.set({ connection: "reconnecting" });
    });
    room.onReconnect(() => {
      session(`toli.rt.${code}`, room.reconnectionToken);
      if (this.state) this.set({ connection: "online" });
    });
    room.onLeave((closeCode: number) => {
      if (this.room !== room) return;
      this.room = null;
      if (this.leaving) return;
      // Removed by the host, opened in another tab, or closed by the host: say so, never retry.
      const why = closeCode === 4001 ? "kicked" : closeCode === 4002 ? "elsewhere" : closeCode === 4003 ? "closed" : null;
      if (why) {
        session(`toli.rt.${code}`, null);
        return this.set({ closed: why, connection: "offline" });
      }
      // The server closed the room, or we could not get back in time.
      this.set(this.state ? { connection: "offline" } : null);
    });
  }

  leave() {
    const code = this.state?.code;
    this.leaving = true;
    const room = this.room;
    this.room = null;
    if (code) {
      session(`toli.rt.${code}`, null);
      session(`toli.pw.${code}`, null);
    }
    room?.leave(true).catch(() => {});
    this.set(null);
  }

  send(type: string, payload: Record<string, unknown> = {}) {
    this.room?.send(type, payload);
  }

  sendRaceInput(input: Parameters<RoomClient["sendRaceInput"]>[0]) {
    this.room?.send("race.input", input);
  }

  sendSkyInput(input: Parameters<RoomClient["sendSkyInput"]>[0]) {
    this.room?.send("sky.input", input);
  }
  sendRumbleInput(input: Parameters<RoomClient["sendRumbleInput"]>[0]) {
    this.room?.send("rumble.input", input);
  }
}
