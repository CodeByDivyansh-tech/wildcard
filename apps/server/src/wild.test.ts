/** Wild on a real server, with a real network client for every person. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { Wild, type RoomState, type ServerEvent, type WildMatch } from "@toli/shared";

process.env.TOLI_FAST = "1";
process.env.CREATE_LIMIT = "60";
const PORT = 3994;
let server: { gracefullyShutdown(exit?: boolean): Promise<void> };
beforeAll(async () => { const { startServer } = await import("./index"); server = (await startServer(PORT)) as never; });
afterAll(async () => { await server.gracefullyShutdown(false); });

type Secret = Extract<RoomState["secret"], { game: "wild" }>;
interface Seat { room: Room; name: string; state: RoomState | null; seen: RoomState[]; events: ServerEvent[]; play: boolean }
let n = 0;
async function join(code: string, name: string): Promise<Seat> {
  const room = await new Client(`ws://127.0.0.1:${PORT}`).joinById(code, { name, face: "smile", guestId: `wild_guest_${name}_${++n}_xxxxxxxx` });
  const seat: Seat = { room, name, state: null, seen: [], events: [], play: false };
  room.onMessage("event", (e: ServerEvent) => seat.events.push(e));
  room.onMessage("state", (s: RoomState) => { seat.state = s; seat.seen.push(s); if (seat.play) act(seat); });
  return seat;
}
const mine = (s: Seat) => ({ m: s.state!.match as WildMatch, sec: s.state!.secret as Secret, at: (s.state!.match as WildMatch).players.indexOf(s.state!.players.find((p) => p.isYou)!.id) });
/** Plays like a person: from what this phone was sent, and nothing else. */
function act(s: Seat) {
  if (s.state?.match?.kind !== "wild" || !s.state.secret) return;
  const { m, sec, at } = mine(s);
  if (m.phase !== "play") return;
  if (m.risk === at) return void s.room.send("wild.say", {});
  if (m.turn !== at) return;
  const turnNo = m.turnNo;
  if (!sec.can.length) return void s.room.send(sec.drawn !== null ? "wild.keep" : "wild.draw", { turnNo });
  const card = sec.can[0], ask = Wild.asks(m, card, sec.hand.length), to = (at + 1) % m.players.length;
  s.room.send("wild.play", { card, turnNo, ...(ask === "suit" ? { suit: 1 } : {}), ...(ask === "gift" || ask === "swap" ? { to } : {}), ...(ask === "gift" ? { give: sec.hand.find((x) => x !== card) } : {}) });
}
const until = async (s: Seat, ok: (x: RoomState) => boolean, ms = 60000) => { const end = Date.now() + ms; while (!(s.state && ok(s.state))) { if (Date.now() > end) throw new Error(`timed out: ${s.state?.phase} ${JSON.stringify(s.state?.match).slice(0, 300)}`); await new Promise((r) => setTimeout(r, 5)); } return s.state!; };
async function table(people: number, bots: number, settings = {}) {
  const res = await fetch(`http://127.0.0.1:${PORT}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Wild", maxPlayers: 8, visibility: "private" }) });
  const { code } = (await res.json()) as { code: string };
  const seats: Seat[] = [];
  for (let i = 0; i < people; i++) seats.push(await join(code, `P${i}`));
  const host = seats[0];
  for (let i = 0; i < bots; i++) host.room.send("addBot", {});
  await until(host, (s) => s.players.length === people + bots);
  host.room.send("select", { game: "wild" });
  host.room.send("settings", { settings });
  for (const s of seats.slice(1)) s.room.send("ready", { ready: true });
  await until(host, (s) => s.selectedGame === "wild" && s.phase === "READY");
  host.room.send("start", {});
  await Promise.all(seats.map((s) => until(s, (x) => x.match?.kind === "wild" && !!x.secret)));
  return { seats, host };
}

describe("Wild on the server", () => {
  it("three rounds with three people and a computer: every phone sees only its own cards, and the fewest points win", async () => {
    const { seats, host } = await table(3, 1);
    for (const s of seats) { s.play = true; act(s); }
    const end = await until(host, (s) => s.phase === "FINISHED");
    for (const s of seats) {
      const played = s.seen.filter((x) => x.match?.kind === "wild");
      const phases = new Set(played.map((x) => (x.match as WildMatch).phase));
      expect([...phases].sort()).toEqual(["house", "over", "play", "round"]);
      for (const x of played) {
        const m = x.match as WildMatch, sec = x.secret as Secret, at = m.players.indexOf(x.players.find((p) => p.isYou)!.id);
        // Hands are open only when the round is over.
        if (m.phase === "house" || m.phase === "play") { expect(m.shown).toBeNull(); expect(JSON.stringify(m)).not.toMatch(/"hands?"/); }
        if (m.phase === "play" && m.counts[at] !== null) expect(sec.hand).toHaveLength(m.counts[at]!);
      }
    }
    // No card is in two hands at the same moment.
    const last = host.seen.map((x) => x.match).filter((m): m is WildMatch => m?.kind === "wild" && m.phase === "over").at(-1)!;
    const open = last.shown!.flat();
    expect(new Set(open).size).toBe(open.length);
    expect(last.round).toBe(3);
    expect(last.house.length).toBe(2);
    const placed = end.lastResult!.placings;
    expect(placed).toHaveLength(4);
    expect(last.totals[last.players.indexOf(placed[0].playerId)]).toBe(Math.min(...last.totals));
    for (const s of seats) await s.room.leave();
  }, 90000);

  it("refuses cheating: cards you don't hold, somebody else's turn, old messages and nonsense", async () => {
    const { seats, host } = await table(2, 0, { wildRounds: 1, wildHouse: false });
    await until(host, (s) => (s.match as WildMatch).phase === "play");
    await until(seats[1], (s) => (s.match as WildMatch).phase === "play");
    const on = seats.find((s) => mine(s).m.turn === mine(s).at)!, off = seats.find((s) => s !== on)!;
    const before = JSON.stringify([mine(on).sec.hand, mine(off).sec.hand]), turnNo = mine(on).m.turnNo;
    const theirs = mine(off).sec.hand[0];
    on.room.send("wild.play", { card: theirs, suit: 0, turnNo });
    on.room.send("wild.play", { card: 500, turnNo });
    on.room.send("wild.play", { card: mine(on).sec.hand[0], turnNo: turnNo + 5 });
    on.room.send("wild.keep", { turnNo });
    off.room.send("wild.play", { card: theirs, suit: 0, turnNo });
    off.room.send("wild.draw", { turnNo });
    off.room.send("wild.say", {});
    off.room.send("wild.catch", {});
    await new Promise((r) => setTimeout(r, 250));
    expect(JSON.stringify([mine(on).sec.hand, mine(off).sec.hand])).toBe(before);
    expect(mine(on).m.turnNo).toBe(turnNo);
    expect(off.events.some((e) => e.type === "rejected" && e.reason === "Wait for your turn")).toBe(true);
    for (const s of seats) await s.room.leave();
  }, 60000);

  it("somebody who does nothing doesn't stop the table, and a rematch has one more house rule", async () => {
    const { seats, host } = await table(2, 2, { wildRounds: 1 });
    expect((host.state!.match as WildMatch).house).toHaveLength(0);
    host.play = true;
    act(host);
    // The other phone never answers: the server takes a card for it when the time is up.
    await until(host, () => host.events.some((e) => e.type === "wild.auto"), 40000);
    seats[1].play = true;
    act(seats[1]);
    await until(host, (s) => s.phase === "FINISHED");
    host.room.send("rematch", {});
    await until(host, (s) => s.match?.kind === "wild" && s.phase !== "FINISHED" && (s.match as WildMatch).house.length === 1);
    // Somebody leaves in the middle: a computer finishes their hand.
    await seats[1].room.leave();
    const end = await until(host, (s) => s.phase === "FINISHED");
    expect(end.lastResult!.placings.length).toBeGreaterThanOrEqual(3);
    await host.room.leave();
  }, 90000);
});
