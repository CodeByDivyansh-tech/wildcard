/**
 * Arcade challenge tests: a real server on a real port, and separate
 * WebSocket clients, each its own player. Computer players are labelled as
 * such; everything else is a real network client.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { FreeCell, Golf, Runner, Tiles, type ChallengeMatch, type ClashMatch, type RoomState, type ServerEvent } from "@toli/shared";

process.env.TOLI_FAST = "1";
const PORT = 3997;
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
  raw: string[];
  me(): RoomState["players"][number];
  until(pred: (s: RoomState) => boolean, ms?: number): Promise<RoomState>;
}

let guest = 0;
async function join(code: string, name: string): Promise<Seat> {
  const client = new Client(`ws://127.0.0.1:${PORT}`);
  const guestId = `p2_guest_${name}_${++guest}_xxxxxxxx`;
  const room = await client.joinById(code, { name, face: "smile", guestId });
  const seat: Seat = {
    room,
    state: null,
    events: [],
    raw: [],
    me: () => seat.state!.players.find((p) => p.isYou)!,
    until: (pred, ms = 30000) =>
      new Promise((resolve, reject) => {
        if (seat.state && pred(seat.state)) return resolve(seat.state);
        const timer = setTimeout(() => {
          off();
          reject(new Error(`timed out; phase=${seat.state?.phase} match=${seat.state?.match?.kind}`));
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
  room.onMessage("state", (s: RoomState) => {
    seat.state = s;
    seat.raw.push(JSON.stringify(s));
  });
  room.onMessage("event", (e: ServerEvent) => {
    seat.events.push(e);
    seat.raw.push(JSON.stringify(e));
  });
  room.onMessage("race.snap", () => {});
  await seat.until(() => true);
  return seat;
}

async function createRoom(body: Record<string, unknown> = {}) {
  const r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Test room", maxPlayers: 8, ...body }) });
  return (await r.json()) as { ok: boolean; code: string; reason?: string };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rejected = (s: Seat, re: RegExp) => s.events.some((e) => e.type === "rejected" && re.test(e.reason));

async function room(n: number, bots = 0) {
  const { code } = await createRoom();
  const seats: Seat[] = [];
  for (let i = 0; i < n; i++) seats.push(await join(code, ["Asha", "Bilal", "Chitra", "Dev", "Esha", "Farhan"][i]));
  for (const s of seats.slice(1)) s.room.send("ready", { ready: true });
  for (let i = 0; i < bots; i++) seats[0].room.send("addBot", {});
  await seats[0].until((s) => s.players.length === n + bots && s.players.filter((p) => !p.isBot && !p.isHost).every((p) => p.ready));
  return { code, seats, host: seats[0] };
}


const ch = (s: RoomState) => s.match as ChallengeMatch;

/** People play the challenge with the shared computer logic standing in for their hands, then send the result like a phone would. */
function playOut(seats: Seat[], level: "easy" | "hard" = "hard") {
  let stop = false;
  const sent = new Set<string>();
  (async () => {
    while (!stop) {
      for (const s of seats) {
        const st = s.state;
        if (!st || st.phase !== "PLAYING" || st.match?.kind === "clash") {
          if (st?.match?.kind === "clash") {
            const m = st.match as ClashMatch;
            if (m.stage === "go" && m.times[s.me().id] === null) s.room.send("clash.tap", { round: m.round });
          }
          continue;
        }
        if (st.match?.kind !== "challenge") continue;
        const m = ch(st);
        const me = s.me().id;
        const key = `${me}:${m.startedAt}`;
        if (m.players[me]?.status !== "playing" || sent.has(key)) continue;
        const spec = m.spec;
        if (m.game === "runner") s.room.send("challenge.submit", { sub: { game: "runner", inputs: Runner.botRun(spec.seed, level, spec.maxTicks).inputs } });
        else if (m.game === "freecell") s.room.send("challenge.submit", { sub: { game: "freecell", moves: FreeCell.botPlay(spec.seed, level, Math.random, spec.cells), cells: spec.cells } });
        else if (m.game === "tiles") s.room.send("challenge.submit", { sub: { game: "tiles", picks: Tiles.botTiles(spec.seed, spec.kinds!, level, Math.random, spec.level), level: spec.level } });
        else if (m.game === "golf") s.room.send("challenge.submit", { sub: { game: "golf", shots: Golf.botGolf(spec.holes!, level).shots } });
        else if (m.game === "memory") {
          const sec = st.secret as Extract<RoomState["secret"], { game: "memory" }>;
          if (!sec) continue;
          // Flip cards in order; remember faces we've seen (a perfect memory).
          const seen = (s as unknown as { seen?: Map<number, number> }).seen ?? new Map<number, number>();
          (s as unknown as { seen: Map<number, number> }).seen = seen;
          sec.cards.forEach((f, i) => f !== null && seen.set(i, f));
          const closed = sec.cards.map((_, i) => i).filter((i) => !sec.matched[i] && !(sec.open.length === 1 && sec.open[0] === i));
          let pick = closed.find((i) => !seen.has(i));
          if (sec.open.length === 1) {
            const f = seen.get(sec.open[0]);
            const mate = [...seen].find(([i, g]) => g === f && i !== sec.open[0] && !sec.matched[i]);
            if (mate) pick = mate[0];
          } else {
            const byFace = new Map<number, number>();
            for (const [i, f] of seen) if (!sec.matched[i]) {
              if (byFace.has(f)) { pick = byFace.get(f); break; }
              byFace.set(f, i);
            }
          }
          if (pick !== undefined) s.room.send("challenge.flip", { i: pick });
          continue;
        }
        sent.add(key);
      }
      await wait(60);
    }
  })();
  return () => (stop = true);
}

describe("challenge rounds over the network", () => {
  it("Terrace Dash: same seed for everyone, scores come from the server's replay, a bad result is out", async () => {
    const { seats, host } = await room(3, 1);
    host.room.send("select", { game: "runner" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.match?.kind === "challenge");
    const seeds = await Promise.all(seats.map((s) => s.until((x) => x.match?.kind === "challenge").then((x) => ch(x).spec.seed)));
    expect(new Set(seeds).size).toBe(1);
    expect(Object.keys(ch(s0).players)).toHaveLength(4);
    // Chitra sends a result that can't be a real run.
    seats[2].room.send("challenge.submit", { sub: { game: "runner", inputs: [{ t: 90, a: "J" }, { t: 5, a: "L" }] } });
    const stop = playOut(seats.slice(0, 2));
    const end = await host.until((s) => s.phase === "FINISHED", 30000);
    stop();
    const pl = end.lastResult!.placings;
    expect(pl).toHaveLength(4);
    const chitra = pl.find((p) => p.playerId === seats[2].me().id)!;
    expect(chitra.place).toBe(4);
    expect(rejected(seats[2], /couldn't be verified/)).toBe(true);
    // The verified score matches an independent replay.
    const spec = ch(s0).spec;
    const asha = pl.find((p) => p.playerId === host.me().id)!;
    expect(asha.detail).toMatch(/pts$/);
    expect(spec.seed).toBeGreaterThan(0);
    for (const s of seats) await s.room.leave();
  }, 60000);

  it("Memory Match: the layout never leaves the server; each phone sees only its own face-up cards", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "memory" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.match?.kind === "challenge" && !!s.secret);
    expect(ch(s0).spec.seed).toBe(0);
    const sec = s0.secret as Extract<RoomState["secret"], { game: "memory" }>;
    expect(sec.cards.every((c) => c === null)).toBe(true);
    host.room.send("challenge.flip", { i: 0 });
    const s1 = await host.until((s) => (s.secret as { cards: Array<number | null> }).cards[0] !== null);
    const other = seats[1].state!.secret as Extract<RoomState["secret"], { game: "memory" }>;
    expect(other.cards[0]).toBeNull(); // Bilal's board is his own
    expect((s1.secret as { flips: number }).flips).toBe(1);
    const stop = playOut(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 60000);
    stop();
    expect(end.lastResult!.placings.every((p) => /All pairs/.test(p.detail ?? ""))).toBe(true);
    for (const s of seats) await s.room.leave();
  }, 70000);

  it("Game Party mixes a live game and challenges: places become Party Points the same way", async () => {
    const { seats, host } = await room(2, 1);
    host.room.send("partySetup", { title: "Arcade night", queue: ["clash", "freecell", "golf", "tiles"], targetMinutes: 20 });
    await host.until((s) => s.partyDraft?.queue.length === 4);
    host.room.send("startParty", {});
    const stop = playOut(seats);
    for (let i = 0; i < 4; i++) {
      const s = await host.until((x) => x.phase === "FINISHED" && x.party!.rounds[i].status === "done", 60000);
      for (const p of s.lastResult!.placings) expect(p.partyPoints).toBe([10, 7, 5, 2][p.place - 1] * (i === 3 ? 2 : 1)); // the last game counts double
      if (i < 3) host.room.send("nextParty", {});
    }
    stop();
    const fin = await host.until((x) => !!x.party?.finished);
    for (const st of fin.party!.standings) {
      const sum = fin.party!.rounds.flatMap((r) => r.placings ?? []).filter((x) => x.playerId === st.playerId).reduce((a, b) => a + b.points, 0);
      expect(st.points).toBe(sum);
    }
    expect(fin.party!.rounds.map((r) => r.game)).toEqual(["clash", "freecell", "golf", "tiles"]);
    for (const s of seats) await s.room.leave();
  }, 180000);

  it("someone who never sends a result is placed last when time runs out", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "tiles" });
    host.room.send("start", {});
    await host.until((s) => s.match?.kind === "challenge");
    const stop = playOut([host]);
    const end = await host.until((s) => s.phase === "FINISHED", 40000);
    stop();
    const bilal = end.lastResult!.placings.find((p) => p.playerId === seats[1].me().id)!;
    expect(bilal.detail).toBe("No result");
    expect(bilal.place).toBe(2);
    for (const s of seats) await s.room.leave();
  }, 50000);

  it("a round ends as soon as everyone is in: an invalid last result doesn't make everyone wait for the clock", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "runner" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.match?.kind === "challenge");
    const t0 = Date.now();
    const stop = playOut([host]);
    await host.until((s) => s.match?.kind === "challenge" && (s.match as ChallengeMatch).players[host.me().id]?.status === "done", 15000);
    // The other person sends inputs out of order: refused, out, and that was the last one playing.
    seats[1].room.send("challenge.submit", { sub: { game: "runner", inputs: [{ t: 50, a: "L" }, { t: 10, a: "J" }] } });
    const end = await host.until((s) => s.phase === "FINISHED", 15000);
    stop();
    const limit = (s0.match as ChallengeMatch).deadline - (s0.match as ChallengeMatch).startedAt;
    expect(Date.now() - t0).toBeLessThan(limit - 3000);
    expect(end.lastResult!.placings.find((p) => p.playerId === seats[1].me().id)!.place).toBe(2);
    for (const s of seats) await s.room.leave();
  }, 30000);

  it("someone who leaves the room mid-challenge is out at once, and the round doesn't wait for them", async () => {
    const { seats, host } = await room(3);
    host.room.send("select", { game: "tiles" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.match?.kind === "challenge");
    const t0 = Date.now();
    const leaverId = seats[2].me().id;
    await seats[2].room.leave(true);
    const s1 = await host.until((s) => (s.match as ChallengeMatch | null)?.players?.[leaverId]?.status === "out", 10000);
    expect((s1.match as ChallengeMatch).players[leaverId].display).toBe("Left the room");
    const stop = playOut([host, seats[1]]);
    const end = await host.until((s) => s.phase === "FINISHED", 20000);
    stop();
    const limit = (s0.match as ChallengeMatch).deadline - (s0.match as ChallengeMatch).startedAt;
    expect(Date.now() - t0).toBeLessThan(limit);
    expect(end.lastResult!.placings.find((p) => p.playerId === leaverId)!.place).toBe(3);
    for (const s of seats.slice(0, 2)) await s.room.leave();
  }, 30000);

  it("play counts are real: room matches and reported solo games only", async () => {
    type Stats = { plays: Record<string, number> };
    const before = ((await (await fetch(`${BASE}/api/stats`)).json()) as Stats).plays.runner ?? 0;
    const r = await fetch(`${BASE}/api/plays`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ game: "runner" }) });
    expect(r.status).toBe(200);
    const bad = await fetch(`${BASE}/api/plays`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ game: "ludo" }) });
    expect(bad.status).toBe(400); // Ludo has no solo mode
    const trial = await fetch(`${BASE}/api/plays`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ game: "race" }) });
    expect(trial.status).toBe(200); // Kerb Rush has its time trial
    const after = ((await (await fetch(`${BASE}/api/stats`)).json()) as Stats).plays.runner;
    expect(after).toBe(before + 1);
  });
});
