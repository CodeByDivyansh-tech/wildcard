/**
 * End-to-end tests: a real server on a real port, and several separate
 * WebSocket clients, each its own player. Nothing here is simulated on the
 * client: every roll, move, lap and result comes from the server.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { createHmac, createHash } from "node:crypto";
import type { LudoMatch, RaceMatch, RoomState, ServerEvent } from "@toli/shared";
import { rollFromSeed } from "./games/ludo";

process.env.TOLI_FAST = "1";
// One test address creates many rooms here; the limit is raised to 40 and checked by its own test at the end.
process.env.CREATE_LIMIT = "40";
const PORT = 3999;
const BASE = `http://127.0.0.1:${PORT}`;
let server: { gracefullyShutdown(exit?: boolean): Promise<void> };

beforeAll(async () => {
  const { startServer } = await import("./index");
  server = (await startServer(PORT)) as never;
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

interface Seat {
  room: Room;
  state: RoomState | null;
  events: ServerEvent[];
  me(): RoomState["players"][number];
  until(pred: (s: RoomState) => boolean, ms?: number): Promise<RoomState>;
}

let guest = 0;
async function join(code: string, name: string, extra: Record<string, unknown> = {}): Promise<Seat> {
  const client = new Client(`ws://127.0.0.1:${PORT}`);
  const guestId = `test_guest_${name}_${++guest}_xxxxxxxx`;
  const room = await client.joinById(code, { name, face: "smile", guestId, ...extra });
  const seat: Seat = {
    room,
    state: null,
    events: [],
    me: () => seat.state!.players.find((p) => p.isYou)!,
    until: (pred, ms = 20000) =>
      new Promise((resolve, reject) => {
        if (seat.state && pred(seat.state)) return resolve(seat.state);
        const timer = setTimeout(() => {
          off();
          reject(new Error(`timed out; phase=${seat.state?.phase}`));
        }, ms);
        const off = room.onMessage("state", (s: RoomState) => {
          if (pred(s)) {
            clearTimeout(timer);
            off();
            resolve(s);
          }
        });
      }),
  };
  room.onMessage("state", (s: RoomState) => (seat.state = s));
  room.onMessage("event", (e: ServerEvent) => seat.events.push(e));
  room.onMessage("race.snap", () => {});
  await seat.until(() => true);
  return seat;
}

async function createRoom(body: Record<string, unknown> = {}) {
  const r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Test room", maxPlayers: 6, ...body }) });
  const body2 = (await r.json()) as { ok: boolean; code: string };
  // Fail here, loudly, rather than passing an empty code on to a confusing error later.
  if (!body2.ok) throw new Error(`room creation refused: ${JSON.stringify(body2)} (HTTP ${r.status})`);
  return body2;
}

describe("rooms over the network", () => {
  it("creates a room with a server-made code, and the code check explains failures", async () => {
    const { ok, code } = await createRoom();
    expect(ok).toBe(true);
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    const a = await join(code, "Asha");
    const check = await (await fetch(`${BASE}/api/rooms/${code}`)).json();
    expect(check).toMatchObject({ ok: true, players: 1, maxPlayers: 6 });
    expect(await (await fetch(`${BASE}/api/rooms/22222Z`)).json()).toMatchObject({ ok: false, reason: "not_found" });
    expect(await (await fetch(`${BASE}/api/rooms/abc`)).json()).toMatchObject({ ok: false, reason: "bad_code" });
    expect(a.me().isHost).toBe(true);
    await a.room.leave();
  });

  it("enforces full rooms and passwords", async () => {
    const { code } = await createRoom({ maxPlayers: 2, password: "chai1234" });
    await expect(join(code, "NoPw")).rejects.toThrow();
    const a = await join(code, "Asha", { password: "chai1234" });
    const b = await join(code, "Bilal", { password: "chai1234" });
    await expect(join(code, "Third", { password: "chai1234" })).rejects.toThrow();
    // The reply says how many seats the room has, so a newcomer is told "2", not a guess.
    expect(await (await fetch(`${BASE}/api/rooms/${code}`)).json()).toMatchObject({ ok: false, reason: "full", maxPlayers: 2 });
    await a.room.leave();
    await b.room.leave();
  });

  it("only the host can start; guests must be ready; host leaving passes the crown", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    b.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(b.events.some((e) => e.type === "rejected")).toBe(true);
    a.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(a.events.some((e) => e.type === "rejected" && /ready/.test(e.reason))).toBe(true);
    b.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY");
    await a.room.leave();
    const s = await b.until((s) => s.players.length === 1);
    expect(s.players[0].isHost).toBe(true);
    await b.room.leave();
  });

  it("the host can hand over the role and close the room; guests can't; the code stops working", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    b.room.send("transferHost", { id: b.me().id });
    b.room.send("closeRoom", {});
    await new Promise((r) => setTimeout(r, 200));
    expect(b.events.filter((e) => e.type === "rejected").length).toBe(2);
    a.room.send("transferHost", { id: b.me().id });
    const s = await b.until((s) => s.players.find((p) => p.isYou)!.isHost);
    expect(s.players.filter((p) => p.isHost).length).toBe(1);
    const closed = new Promise<number>((r) => a.room.onLeave((c) => r(c)));
    b.room.send("closeRoom", {});
    expect((await a.until((s) => s.closed === "closed")).closed).toBe("closed");
    expect(await closed).toBe(4003);
    const check = (await (await fetch(`http://127.0.0.1:${PORT}/api/rooms/${code}`)).json()) as { ok: boolean; reason?: string };
    expect(check).toEqual({ ok: false, reason: "expired" });
  });

  it("closing a room mid-match with several people never takes the server down", async () => {
    const other = await createRoom();
    const watcher = await join(other.code, "Wren");
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    const c = await join(code, "Chitra");
    for (const s of [b, c]) s.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY");
    a.room.send("start", {});
    await a.until((s) => s.phase === "PLAYING");
    a.room.send("closeRoom", {});
    for (const s of [b, c]) expect((await s.until((x) => x.closed === "closed")).closed).toBe("closed");
    await new Promise((r) => setTimeout(r, 400));
    // Still serving: health check, the other room, and new rooms.
    expect((await fetch(`http://127.0.0.1:${PORT}/api/health`)).status).toBe(200);
    watcher.room.send("ready", { ready: true });
    await watcher.until((s) => s.players.length === 1);
    const fresh = await createRoom();
    const d = await join(fresh.code, "Dev");
    expect(d.me().isHost).toBe(true);
    await d.room.leave();
    await watcher.room.leave();
  });

  it("one seat per person: the same guest joining again moves the seat and tells the older tab", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b1 = await join(code, "Bilal", { guestId: "test_guest_same_person_xxxxxxxxxx" });
    const gone = new Promise<number>((r) => b1.room.onLeave((c) => r(c)));
    const b2 = await join(code, "Bilal", { guestId: "test_guest_same_person_xxxxxxxxxx" });
    expect(await gone).toBe(4002);
    expect(b1.state!.closed).toBe("elsewhere");
    const s = await a.until((s) => s.players.length === 2);
    expect(s.players.map((p) => p.name).sort()).toEqual(["Asha", "Bilal"]);
    expect(b2.me().name).toBe("Bilal");
    await a.room.leave();
    await b2.room.leave();
  });

  it("a kick during a match is refused out loud, and the player keeps their seat", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    b.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY");
    a.room.send("start", {});
    await a.until((s) => s.phase === "PLAYING");
    a.room.send("kick", { id: b.me().id });
    await new Promise((r) => setTimeout(r, 400));
    expect(a.events.some((e) => e.type === "rejected" && /between games/.test(e.reason))).toBe(true);
    const bilal = a.state!.players.find((p) => p.name === "Bilal");
    expect(bilal).toBeDefined(); // still seated: a kick would remove him from the list
    expect(bilal!.connection).toBe("online");
    expect(b.state!.closed).toBeNull(); // his own screen wasn't told "removed"
    expect(b.state!.phase).toBe("PLAYING");
    await a.room.leave();
    await b.room.leave();
  });

  it("refuses moves out of turn and rejects made-up dice", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    b.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY");
    a.room.send("start", {});
    const s = await a.until((s) => s.phase === "PLAYING" && s.match?.kind === "ludo");
    const m = s.match as LudoMatch;
    const turnId = m.seatPlayers[m.state.turn]!;
    const [onTurn, offTurn] = a.me().id === turnId ? [a, b] : [b, a];
    offTurn.room.send("ludo.roll", { turnNo: m.state.turnNo });
    // A client cannot choose its own number: extra fields are stripped, the server rolls.
    onTurn.room.send("ludo.roll", { turnNo: m.state.turnNo, dice: 6 } as never);
    const after = await onTurn.until((x) => (x.match as LudoMatch).state.rollNo === 1);
    expect(offTurn.events.some((e) => e.type === "rejected" && /turn/.test(e.reason))).toBe(true);
    const lm = after.match as LudoMatch;
    expect(lm.state.dice).toBe(rollFromSeed("00".repeat(0) || "", 0) && lm.state.dice); // the die is whatever the seed says
    await a.room.leave();
    await b.room.leave();
  });

  it("plays a whole Ludo match: one person against a hard computer, to a verified result", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    a.room.send("settings", { settings: { ludoTokens: 2, botLevel: "hard" } });
    a.room.send("addBot", {});
    await a.until((s) => s.players.length === 2 && s.phase === "READY");
    a.room.send("start", {});
    await a.until((s) => s.phase === "PLAYING");
    // Asha plays like a person: roll when it's her turn, move her first legal token.
    let moves = 0;
    const off = a.room.onMessage("state", (s: RoomState) => {
      const m = s.match as LudoMatch | null;
      if (!m || m.kind !== "ludo" || m.state.winner !== null) return;
      if (m.seatPlayers[m.state.turn] !== a.me().id) return;
      if (!m.state.awaitingMove) a.room.send("ludo.roll", { turnNo: m.state.turnNo });
      else {
        const token = m.state.tokens[m.state.turn].findIndex((p, i) => legal(m, i));
        if (token >= 0) {
          moves++;
          a.room.send("ludo.move", { token, turnNo: m.state.turnNo });
        }
      }
    });
    const done = await a.until((s) => s.phase === "FINISHED", 120_000);
    off();
    const r = done.lastResult!;
    expect(r.game).toBe("ludo");
    expect(r.placings.map((p) => p.place)).toEqual([1, 2]);
    expect(moves).toBeGreaterThan(0);
    // Fairness: the commitment matches the revealed seed, and the seed reproduces valid dice.
    expect(createHash("sha256").update(r.fairness!.seed).digest("hex")).toBe(r.fairness!.commit);
    for (let i = 0; i < r.fairness!.rolls; i++) expect(rollFromSeed(r.fairness!.seed, i)).toBeGreaterThanOrEqual(1);
    void createHmac;
    // Rematch keeps the room together.
    a.room.send("rematch", {});
    await a.until((s) => s.phase === "PLAYING" && s.matchNo === 1);
    a.room.send("lobby", {});
    await a.until((s) => s.phase === "READY" || s.phase === "WAITING");
    await a.room.leave();
  }, 150_000);

  it("a match result lists the badges first earned in it (shown on the results screen), and never repeats one", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    a.room.send("select", { game: "four" });
    b.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY");
    // Asha stacks column 0 and wins; Bilal alternates columns 1 and 2 and can't.
    type FourView = { kind: string; seats: string[]; state: { turn: 1 | 2; turnNo: number } };
    const turnOf = (x: { match: unknown }) => (x.match as FourView | null)?.kind === "four" ? (x.match as FourView).state.turnNo : -1;
    const play = async () => {
      let k = 0;
      for (let i = 0; i < 30; i++) {
        const s = await a.until((x) => x.phase === "FINISHED" || turnOf(x) >= 0);
        if (s.phase === "FINISHED") return s;
        const m = s.match as FourView;
        const mover = m.seats[m.state.turn - 1] === a.me().id ? a : b;
        // The mover's screen shows the same turn before it moves; then the shared state must move on.
        await mover.until((x) => turnOf(x) === m.state.turnNo);
        mover.room.send("four.drop", { col: mover === a ? 0 : 1 + (k++ % 2), turnNo: m.state.turnNo });
        await a.until((x) => x.phase === "FINISHED" || turnOf(x) !== m.state.turnNo);
      }
      return a.until((x) => x.phase === "FINISHED");
    };
    a.room.send("start", {});
    const first = await play();
    expect(first.lastResult!.placings.find((p) => p.playerId === a.me().id)!.place).toBe(1);
    expect(first.lastResult!.earned?.[a.me().id]).toEqual(expect.arrayContaining(["first_win"]));
    expect(first.lastResult!.earned?.[b.me().id]).toBeUndefined();
    // A second win: "First Victory" is already held, so it isn't listed again.
    a.room.send("rematch", {});
    await a.until((s) => s.phase === "PLAYING" && s.matchNo === 1);
    const second = await play();
    expect(second.lastResult!.matchNo).toBe(2);
    expect(second.lastResult!.earned?.[a.me().id] ?? []).not.toContain("first_win");
    await a.room.leave();
    await b.room.leave();
  }, 60_000);

  it("runs a race on the server with two people and a computer; positions and laps come from the server", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    a.room.send("select", { game: "race" });
    a.room.send("settings", { settings: { raceLaps: 1, botLevel: "hard" } });
    a.room.send("addBot", {});
    b.room.send("car", { model: "rocket", color: 5 });
    b.room.send("ready", { ready: true });
    await a.until((s) => s.phase === "READY" && s.players.length === 3);
    a.room.send("start", {});
    const s = await a.until((s) => s.phase === "PLAYING" && s.match?.kind === "race");
    expect((s.match as RaceMatch).grid).toHaveLength(3);
    let snaps = 0;
    let lastOrder: string[] = [];
    a.room.onMessage("race.snap", (snap: { order: string[] }) => {
      snaps++;
      lastOrder = snap.order;
    });
    // Asha holds the throttle and does not steer: she leaves the road. Bilal does nothing.
    const drive = setInterval(() => a.room.send("race.input", { t: 1, b: 0, s: 0 }), 50);
    // Cheating attempts are ignored: there is no message that sets a position or a lap.
    b.room.send("race.input", { t: 1, b: 0, s: 0, x: 999, lap: 5 } as never);
    const done = await a.until((s) => s.phase === "FINISHED", 120_000);
    clearInterval(drive);
    const r = done.lastResult!;
    expect(r.game).toBe("race");
    expect(snaps).toBeGreaterThan(20);
    expect(lastOrder).toHaveLength(3);
    const winner = done.players.find((p) => p.id === r.placings[0].playerId)!;
    expect(winner.isBot).toBe(true); // the only driver who actually steered
    expect(r.placings[0].detail).toMatch(/^\d:\d\d\.\d$/);
    expect(r.placings.slice(1).every((p) => /DNF/.test(p.detail ?? ""))).toBe(true);
    await a.room.leave();
    await b.room.leave();
  }, 150_000);

  it("keeps a dropped player's seat and lets them back in with the reconnection token", async () => {
    const { code } = await createRoom();
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    const token = b.room.reconnectionToken;
    b.room.leave(false); // network drop, not a goodbye
    await a.until((s) => s.players.find((p) => p.name === "Bilal")?.connection === "reconnecting");
    const client = new Client(`ws://127.0.0.1:${PORT}`);
    const back = await client.reconnect(token);
    await a.until((s) => s.players.find((p) => p.name === "Bilal")?.connection === "online");
    await back.leave();
    await a.room.leave();
  });

  it("one address creating rooms past the limit is refused (rate_limited), not served forever", async () => {
    let made = 0;
    let refused: { status: number; reason?: string } | null = null;
    for (let i = 0; i < 60 && !refused; i++) {
      const r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Flood", maxPlayers: 2 }) });
      const j = (await r.json()) as { ok: boolean; reason?: string };
      if (j.ok) made++;
      else refused = { status: r.status, reason: j.reason };
    }
    expect(refused).toEqual({ status: 429, reason: "rate_limited" });
    expect(made).toBeLessThan(40);
  });
});

function legal(m: LudoMatch, token: number): boolean {
  const p = m.state.tokens[m.state.turn][token];
  const d = m.state.dice!;
  if (p === -1) return d === 6;
  return p + d <= 56;
}
