import type { Rumble, Sky } from "@toli/shared";
import type { GuestProfile, JoinResult, RaceSnapshot, RoomClient, RoomEvent, RoomState } from "./types";

type Real = RoomClient;

/**
 * The network client (Colyseus and its serializer, ~60 KB gzipped) loads only
 * when you first create, join or return to a room, so the landing page and
 * game library stay light. Listeners registered before it loads are carried over.
 */
export class LazyRoomClient implements RoomClient {
  private real: Real | null = null;
  private loading: Promise<Real> | null = null;
  private subs = new Set<() => void>();
  private eventSubs = new Set<(e: RoomEvent) => void>();
  private snapSubs = new Set<(s: RaceSnapshot) => void>();
  private rumbleSubs = new Set<(s: Rumble.Snap) => void>();
  private skySubs = new Set<(s: Sky.Snap) => void>();

  private load(): Promise<Real> {
    this.loading ??= import("./ColyseusRoomClient").then(({ ColyseusRoomClient }) => {
      const real = new ColyseusRoomClient();
      real.subscribe(() => this.subs.forEach((cb) => cb()));
      real.onEvent((e) => this.eventSubs.forEach((cb) => cb(e)));
      real.onRaceSnap((s) => this.snapSubs.forEach((cb) => cb(s)));
      real.onSkySnap((s) => this.skySubs.forEach((cb) => cb(s)));
      real.onRumbleSnap((s) => this.rumbleSubs.forEach((cb) => cb(s)));
      this.real = real;
      return real;
    });
    return this.loading;
  }

  /** Start fetching the client early (e.g. when the create or join screen opens). */
  preload() {
    void this.load();
  }

  getState = (): RoomState | null => this.real?.getState() ?? null;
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

  async createRoom(opts: Parameters<RoomClient["createRoom"]>[0]) {
    return (await this.load()).createRoom(opts);
  }
  async joinRoom(code: string, me: GuestProfile, password?: string): Promise<JoinResult> {
    return (await this.load()).joinRoom(code, me, password);
  }
  async resume(code: string, me: GuestProfile | null) {
    return (await this.load()).resume(code, me);
  }
  leave() {
    this.real?.leave();
  }
  send(type: string, payload?: Record<string, unknown>) {
    this.real?.send(type, payload);
  }
  sendRaceInput(input: Parameters<RoomClient["sendRaceInput"]>[0]) {
    this.real?.sendRaceInput(input);
  }
  sendSkyInput(input: Parameters<RoomClient["sendSkyInput"]>[0]) {
    this.real?.sendSkyInput(input);
  }
  sendRumbleInput(input: Parameters<RoomClient["sendRumbleInput"]>[0]) {
    this.real?.sendRumbleInput(input);
  }
}
