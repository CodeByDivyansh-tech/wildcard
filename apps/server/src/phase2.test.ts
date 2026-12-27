/**
 * Phase 2 end-to-end tests: a real server on a real port, and separate
 * WebSocket clients, each its own player. Computer players are labelled as
 * such; everything else is a real network client.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { createHash } from "node:crypto";
import { Carrom, Ludo, Pool, Race, Snakes, type PoolMatch, type RaceMatch, type FourMatch, type CarromMatch, type ImposterMatch, type QuizMatch, type RoomState, type ServerEvent, type SnakesMatch, type ClashMatch } from "@toli/shared";
import { rollFromSeed } from "./games/ludo";

process.env.TOLI_FAST = "1";
process.env.CREATE_LIMIT = "60"; // this file opens many rooms from one address; the limit itself is tested in server.test.ts
const PORT = 3998;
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
  guestId: string;
  me(): RoomState["players"][number];
  until(pred: (s: RoomState) => boolean, ms?: number): Promise<RoomState>;
}

let guest = 0;
async function join(code: string, name: string, as?: string): Promise<Seat> {
  const client = new Client(`ws://127.0.0.1:${PORT}`);
  const guestId = as ?? `p2_guest_${name}_${++guest}_xxxxxxxx`;
  const room = await client.joinById(code, { name, face: "smile", guestId });
  const seat: Seat = {
    room,
    state: null,
    events: [],
    raw: [],
    guestId,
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
  // In a race, each person steers from the last picture the server sent them.
  room.onMessage("race.snap", (snap: Race.RaceSnapshot) => {
    const car = seat.state?.match?.kind === "race" && snap.cars[seat.me().id];
    if (car && auto.has(seat)) room.send("race.input", Race.botInput(Race.unsnap(car), "hard", Race.TRACKS[(seat.state!.match as RaceMatch).track], 0));
  });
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

/** Each person plays their own turns in whatever game is on, until the match ends. */
const auto = new Set<Seat>();
function autoplay(seats: Seat[]) {
  seats.forEach((s) => auto.add(s));
  let stop = false;
  const sent = new Map<Seat, number>();
  const tick = async () => {
    while (!stop) {
      for (const s of seats) {
        const st = s.state;
        if (!st || st.phase !== "PLAYING" || !st.match) continue;
        const me = s.me().id;
        const m = st.match;
        if (m.kind === "snakes" && m.state.seats[m.state.turn] === me && m.state.winner === null)
          s.room.send(m.state.options ? "snakes.choose" : "snakes.roll", { turnNo: m.state.turnNo, ...(m.state.options ? { which: Snakes.botChoice(m.state, "hard") } : {}) });
        if (m.kind === "carrom" && m.state.seats[m.state.turn] === me && m.state.winner === null)
          s.room.send("carrom.shot", { shot: Carrom.botShot(m.state, "hard"), turnNo: m.state.turnNo });
        if (m.kind === "pool" && m.state.seats[m.state.turn] === me && m.state.winner === null && sent.get(s) !== m.state.turnNo) {
          sent.set(s, m.state.turnNo);
          s.room.send("pool.shot", { shot: Pool.botShot(m.state, "medium"), turnNo: m.state.turnNo });
        }
        if (m.kind === "quiz" && m.stage === "ask" && !m.answered.includes(me)) s.room.send("quiz.answer", { index: m.index, choice: Math.floor(Math.random() * 4) });
        if (m.kind === "ludo" && m.seatPlayers[m.state.turn] === me && m.state.winner === null) {
          if (m.state.awaitingMove) s.room.send("ludo.move", { token: Ludo.botChoose(m.state, "medium"), turnNo: m.state.turnNo });
          else s.room.send("ludo.roll", { turnNo: m.state.turnNo });
        }
        if (m.kind === "clash" && m.stage === "go" && m.times[me] === null) {
          if (m.puzzle?.options || m.puzzle?.cells) s.room.send("clash.pick", { round: m.round, choice: Math.floor(Math.random() * 4) });
          else s.room.send("clash.tap", { round: m.round });
        }
        if (m.kind === "imposter") {
          if (m.phase === "clues" && m.alive.includes(me) && !m.done.includes(me)) s.room.send("imposter.clue", { text: "Something" });
          if (m.phase === "vote" && m.alive.includes(me) && !m.done.includes(me)) s.room.send("imposter.vote", { target: "skip" });
        }
      }
      await wait(60);
    }
  };
  void tick();
  return () => {
    stop = true;
    auto.clear();
  };
}

describe("new games over the network", () => {
  it("Snakes & Ladders: two people, server dice, fair-dice proof, full game to a result", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "snakes" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.phase === "PLAYING" && s.match?.kind === "snakes");
    const m0 = s0.match as SnakesMatch;
    // Out of turn is refused.
    const off = seats.find((x) => x.me().id !== m0.state.seats[m0.state.turn])!;
    off.room.send("snakes.roll", { turnNo: m0.state.turnNo });
    await wait(150);
    expect(rejected(off, /turn/)).toBe(true);
    const stop = autoplay(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 60000);
    stop();
    expect(end.lastResult?.game).toBe("snakes");
    expect(end.lastResult!.placings).toHaveLength(2);
    expect(end.lastResult!.placings[0].place).toBe(1);
    // The revealed seed matches the commitment and replays every roll to the same board.
    const f = end.lastResult!.fairness!;
    expect(createHash("sha256").update(f.seed).digest("hex")).toBe(f.commit);
    // Every pair anyone was shown is the pair the seed makes for that roll.
    const shown = host.raw.map((x) => JSON.parse(x) as RoomState).flatMap((x) => (x.match?.kind === "snakes" && x.match.state.options ? [x.match.state] : []));
    expect(shown.length).toBeGreaterThan(5);
    for (const st of shown) expect(st.options).toEqual([rollFromSeed(f.seed, (st.rollNo - 1) * 2), rollFromSeed(f.seed, (st.rollNo - 1) * 2 + 1)]);
    const final = host.raw.map((x) => JSON.parse(x) as RoomState).flatMap((x) => (x.match?.kind === "snakes" ? [x.match.state] : [])).at(-1)!;
    expect(f.rolls).toBe(final.rollNo * 2);
    expect(end.lastResult!.placings[0].playerId).toBe(final.seats[final.winner!]);
    for (const s of seats) await s.room.leave();
  }, 90000);

  it("8 Ball Pool: two real players; the server owns the balls, refuses bad or out-of-turn shots, both screens agree", async () => {
    const { seats, host } = await room(2, 0);
    const [a, b] = seats;
    host.room.send("select", { game: "pool" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.phase === "PLAYING" && s.match?.kind === "pool");
    const m0 = (s0.match as PoolMatch).state;
    expect(m0.seats).toHaveLength(2);
    expect(m0.ballInHand && m0.breakShot).toBe(true);
    const shooter = m0.seats[m0.turn] === a.me().id ? a : b;
    const other = shooter === a ? b : a;
    // Out of turn, impossible power, and a cue ball placed past the head string on the break: all refused.
    other.room.send("pool.shot", { shot: { dx: 1, dy: 0, power: 1, a: 0, b: 0 }, turnNo: 0 });
    shooter.room.send("pool.shot", { shot: { dx: 1, dy: 0, power: 5, a: 0, b: 0 }, turnNo: 0 });
    shooter.room.send("pool.shot", { shot: { dx: 1, dy: 0, power: 1, a: 0, b: 0, cue: { x: 1500, y: 400 } }, turnNo: 0 });
    await wait(200);
    expect(rejected(other, /Wait for your turn/)).toBe(true);
    expect(rejected(shooter, /isn't allowed/)).toBe(true);
    expect(rejected(shooter, /can't go there/)).toBe(true);
    expect(((await host.until((s) => s.match?.kind === "pool")).match as PoolMatch).state.shotNo).toBe(0);
    // A real break from the client: the server simulates it and both screens get the same balls.
    const apex = m0.balls.find((x) => x.id === 1)!;
    const cue = { x: Pool.HEAD_X - 80, y: Pool.W / 2 };
    shooter.room.send("pool.shot", { shot: { dx: apex.x - cue.x, dy: apex.y - cue.y, power: 1, a: 0, b: 0, cue }, turnNo: 0 });
    const after = await shooter.until((s) => s.match?.kind === "pool" && (s.match as PoolMatch).state.shotNo === 1);
    const seen = await other.until((s) => s.match?.kind === "pool" && (s.match as PoolMatch).state.shotNo === 1);
    const mA = (after.match as PoolMatch).state, mB = (seen.match as PoolMatch).state;
    expect(mA.balls).toEqual(mB.balls);
    // The client can recompute exactly what the server decided, from the shot it was sent.
    const replay = Pool.simulate(mA.last!.start, mA.last!.shot);
    expect(replay.pocketed.map((x) => x.id).sort()).toEqual([...mA.last!.pocketed].sort());
    for (const ball of replay.balls) {
      const sv = mA.balls.find((x) => x.id === ball.id)!;
      if (ball.id !== 8 && ball.id !== 0) expect([sv.x, sv.y, sv.on]).toEqual([ball.x, ball.y, ball.on]);
    }
    expect(mA.balls.filter((x) => x.on).length).toBeGreaterThan(0);
    const stop = autoplay(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 240000);
    stop();
    expect(end.lastResult?.game).toBe("pool");
    expect(end.lastResult!.placings.map((p) => p.place).sort()).toEqual([1, 2]);
    expect(end.lastResult!.stats.find((x) => x.label === "How")!.value).toBeTruthy();
    for (const s of seats) await s.room.leave();
  }, 280000);

  it("8 Ball Pool doubles: four seats, partners alternate and share a group", async () => {
    const { seats, host } = await room(2, 2);
    host.room.send("select", { game: "pool" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.phase === "PLAYING" && s.match?.kind === "pool");
    const st = (s0.match as PoolMatch).state;
    expect(st.seats).toHaveLength(4);
    expect(st.teams).toEqual([0, 1, 0, 1]);
    const stop = autoplay(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 240000);
    stop();
    const winners = end.lastResult!.placings.filter((p) => p.place === 1).length;
    expect(end.lastResult!.draw ? 4 : winners).toBe(end.lastResult!.draw ? 4 : 2);
    for (const s of seats) await s.room.leave();
  }, 280000);

  it("Carrom: a person against a hard computer; shots validated, physics and result from the server", async () => {
    const { seats, host } = await room(1, 1);
    host.room.send("select", { game: "carrom" });
    host.room.send("start", {});
    const s0 = await host.until((s) => s.phase === "PLAYING" && s.match?.kind === "carrom");
    expect(s0.players.find((p) => p.isBot)).toBeTruthy();
    // A made-up shot is refused before it reaches the game.
    host.room.send("carrom.shot", { shot: { pos: 5, angle: 0, power: 2 }, turnNo: 0 });
    await wait(150);
    expect(rejected(host, /isn't allowed/)).toBe(true);
    const stop = autoplay(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 120000);
    stop();
    expect(end.lastResult?.game).toBe("carrom");
    const m = (s0.match as CarromMatch).state;
    expect(m.seats).toHaveLength(2);
    expect(end.lastResult!.stats.find((x) => x.label === "Shots")).toBeTruthy();
    await host.room.leave();
  }, 150000);

  it("Carrom refuses 3 players with a clear reason", async () => {
    const { host, seats } = await room(1, 2);
    host.room.send("select", { game: "carrom" });
    host.room.send("start", {});
    await wait(200);
    expect(rejected(host, /exactly 2 or 4/)).toBe(true);
    for (const s of seats) await s.room.leave();
  });

  it("Quiz Battle: three people; the right answer is never sent before the question closes", async () => {
    const { seats, host } = await room(3);
    host.room.send("settings", { settings: { quizRounds: 5, quizCategories: ["cricket", "science"] } });
    host.room.send("select", { game: "quiz" });
    host.room.send("start", {});
    const s = await host.until((s) => s.match?.kind === "quiz" && (s.match as QuizMatch).stage === "ask");
    const q = s.match as QuizMatch;
    expect(q.correct).toBeNull();
    expect(q.picks).toBeNull();
    expect(["cricket", "science"]).toContain(q.question.cat);
    seats[1].room.send("quiz.answer", { index: q.index, choice: 0 });
    const s2 = await host.until((x) => (x.match as QuizMatch).answered.length >= 1);
    expect((s2.match as QuizMatch).correct).toBeNull(); // others see that Bilal answered, not what
    const stop = autoplay(seats);
    const end = await host.until((x) => x.phase === "FINISHED", 60000);
    stop();
    const places = end.lastResult!.placings;
    expect(places).toHaveLength(3);
    expect(end.lastResult!.game).toBe("quiz");
    for (const x of seats) await x.room.leave();
  }, 90000);

  it("Imposter: each phone sees only its own role; the word never reaches the imposter", async () => {
    const { seats, host } = await room(4);
    host.room.send("select", { game: "imposter" });
    host.room.send("start", {});
    await Promise.all(seats.map((s) => s.until((x) => x.match?.kind === "imposter" && !!x.secret)));
    const roles = seats.map((s) => s.state!.secret as Extract<RoomState["secret"], { game: "imposter" }>);
    expect(roles.filter((r) => r.role === "imposter")).toHaveLength(1);
    const word = roles.find((r) => r.role === "civilian")!.word!;
    const impSeat = seats[roles.findIndex((r) => r.role === "imposter")];
    // The public match holds no roles and no word while the game runs.
    const pub = JSON.stringify(host.state!.match);
    expect(pub).not.toContain(word);
    expect(pub).not.toMatch(/"role"/);
    const stop = autoplay(seats);
    const end = await host.until((x) => x.phase === "FINISHED", 60000);
    stop();
    // Until the game was over, nothing the imposter's phone received contained the word.
    const overAt = impSeat.raw.findIndex((r) => r.includes('"phase":"over"'));
    const before = impSeat.raw.slice(0, overAt < 0 ? undefined : overAt).join("\n");
    expect(before).not.toContain(`"${word}"`);
    expect(end.lastResult!.stats.find((x) => x.label === "Secret word")?.value).toContain(word);
    expect(end.secret).toBeNull();
    for (const s of seats) await s.room.leave();
  }, 90000);
});

describe("Phase 5: a reason to play again", () => {
  it("Quick Clash: three different challenges, the other three in the rematch, and no answer in the messages before a round ends", async () => {
    const { seats, host } = await room(2, 1);
    host.room.send("select", { game: "clash" });
    host.room.send("start", {});
    const first = (await host.until((s) => s.match?.kind === "clash")).match as ClashMatch;
    const stop = autoplay(seats);
    const end = await host.until((s) => s.phase === "FINISHED", 30000);
    host.room.send("rematch", {});
    const second = (await host.until((s) => s.match?.kind === "clash" && s.phase !== "FINISHED", 10000)).match as ClashMatch;
    expect(new Set([...first.modes, ...second.modes]).size).toBe(6);
    await host.until((s) => s.phase === "FINISHED" && s.lastResult!.matchNo > end.lastResult!.matchNo, 30000);
    stop();
    const states = seats.flatMap((x) => x.raw.map((r) => JSON.parse(r) as RoomState)).flatMap((s) => (s.match?.kind === "clash" ? [s.match] : []));
    for (const m of states) {
      if (m.stage !== "reveal") expect(m.answer).toBeNull();
      if (m.stage === "armed") expect(m.puzzle).toBeNull(); // nobody can read ahead
    }
    expect(states.some((m) => m.stage === "reveal" && m.answer !== null)).toBe(true);
    for (const s of seats) await s.room.leave();
  }, 90000);

  it("Four in a Row is the best of three: two wins end it, and the players take turns to start", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "four" });
    host.room.send("start", {});
    const m0 = (await host.until((s) => s.match?.kind === "four" && s.phase === "PLAYING")).match as FourMatch;
    const [a, b] = m0.seats.map((id) => seats.find((x) => x.me().id === id)!);
    const starts: number[] = [];
    // Seat 1 always stacks column 0; seat 2 wastes moves on column 6 then 5. Seat 1 wins twice.
    for (let g = 1; g <= 2; g++) {
      const s = (await host.until((x) => x.match?.kind === "four" && x.match.game === g && !x.match.state.winner)).match as FourMatch;
      starts.push(s.state.turn);
      let aMoves = 0, bMoves = 0;
      while (aMoves < 4) {
        const m = host.state!.match as FourMatch;
        if (m.game !== g || m.state.winner) break;
        const turnNo = m.state.turnNo;
        if (m.state.turn === 1) (a.room.send("four.drop", { col: 0, turnNo }), aMoves++);
        else b.room.send("four.drop", { col: bMoves++ < 3 ? 6 : 5, turnNo });
        await host.until((x) => x.match?.kind !== "four" || x.match.state.turnNo !== turnNo);
      }
    }
    const end = await host.until((s) => s.phase === "FINISHED", 10000);
    expect(starts).toEqual([1, 2]);
    expect(end.lastResult!.placings[0]).toMatchObject({ playerId: a.me().id, place: 1, detail: "2 of 2 games" });
    expect(end.lastResult!.placings[1]).toMatchObject({ playerId: b.me().id, place: 2 });
    for (const s of seats) await s.room.leave();
  }, 30000);

  it("Quiz: the last question is worth double, and a second quiz asks different questions", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "quiz" });
    host.room.send("settings", { settings: { quizRounds: 5 } });
    const asked: string[] = [];
    let top = 0, topDouble = 0;
    const off = host.room.onMessage("state", (s: RoomState) => {
      const m = s.match;
      if (m?.kind !== "quiz") return;
      if (m.stage === "ask" && !asked.includes(m.question.id)) asked.push(m.question.id);
      for (const x of Object.values(m.picks ?? {})) m.double ? (topDouble = Math.max(topDouble, x.points)) : (top = Math.max(top, x.points));
      expect(m.double).toBe(m.index === m.total - 1 && m.index > 0);
      if (m.stage === "ask") expect(m.correct).toBeNull();
    });
    const stop = autoplay(seats);
    host.room.send("start", {});
    for (let g = 0; g < 4; g++) {
      const n = (await host.until((s) => s.phase === "FINISHED" && s.lastResult!.matchNo > g, 30000)).lastResult!.matchNo;
      expect(n).toBe(g + 1);
      if (g < 3) host.room.send("rematch", {});
      if (g < 3) await host.until((s) => s.phase !== "FINISHED");
    }
    stop();
    off();
    expect(new Set(asked).size).toBe(20);
    expect(top).toBeLessThanOrEqual(1000);
    if (topDouble) expect(topDouble).toBeGreaterThan(1000);
    for (const s of seats) await s.room.leave();
  }, 120000);

  it("Kerb Rush: 'surprise us' goes round all three circuits; the host can pick one", async () => {
    const { seats, host } = await room(2);
    host.room.send("select", { game: "race" });
    const tracks: string[] = [];
    for (let i = 0; i < 4; i++) {
      if (i === 3) host.room.send("settings", { settings: { raceTrack: "harbour" } });
      seats[1].room.send("ready", { ready: true });
      await host.until((s) => s.phase === "READY");
      host.room.send("start", {});
      const m = (await host.until((s) => s.match?.kind === "race")).match as RaceMatch;
      tracks.push(m.track);
      host.room.send("lobby", {});
      await host.until((s) => !s.match);
    }
    expect(new Set(tracks.slice(0, 3)).size).toBe(3);
    expect(tracks[3]).toBe("harbour");
    for (const s of seats) await s.room.leave();
  }, 60000);
});

describe("Game Party over the network", () => {
  it("validates the playlist on the server and only lets the host configure it", async () => {
    const { seats, host } = await room(2, 1); // 3 players
    seats[1].room.send("partySetup", { title: "Not mine", queue: ["clash", "quiz"], targetMinutes: 20 });
    await wait(150);
    expect(rejected(seats[1], /host/)).toBe(true);
    host.room.send("partySetup", { title: "Dupes", queue: ["clash", "clash"], targetMinutes: 20 });
    await wait(150);
    expect(rejected(host, /once/)).toBe(true);
    host.room.send("partySetup", { title: "Soon", queue: ["clash", "draw"], targetMinutes: 20 });
    await wait(150);
    expect(rejected(host, /coming soon/)).toBe(true);
    host.room.send("partySetup", { title: "Too many", queue: ["clash", "quiz", "snakes", "race", "ludo", "imposter", "carrom"], targetMinutes: 20 });
    await wait(150);
    expect(rejected(host, /isn't allowed/)).toBe(true); // more than 6 never passes the schema
    // A party for five can't include a game for two: less than half would play.
    host.room.send("addBot", {});
    host.room.send("addBot", {});
    await host.until((s) => s.players.length === 5);
    host.room.send("partySetup", { title: "Night", queue: ["clash", "four"], targetMinutes: 20 });
    await host.until((s) => s.partyDraft?.title === "Night");
    host.room.send("startParty", {});
    await wait(150);
    expect(rejected(host, /Four in a Row seats only 2/)).toBe(true);
    host.room.send("partySetup", { title: "Night", queue: ["clash"], targetMinutes: 20 });
    await wait(100);
    host.room.send("startParty", {});
    await wait(150);
    expect(rejected(host, /at least 2 games/)).toBe(true);
    // A client cannot send points or a winner: there is no such message.
    host.room.send("partyPoints" as never, { playerId: host.me().id, points: 999 } as never);
    await wait(150);
    expect(rejected(host, /isn't allowed/)).toBe(true);
    for (const s of seats) await s.room.leave();
  });

  it("runs a 3-game party in one room: cumulative Party Points, standings, finale, recap data, replay", async () => {
    const { seats, host, code } = await room(2, 1);
    host.room.send("partySetup", { title: "Friday night", queue: ["clash", "quiz", "snakes"], targetMinutes: 15 });
    host.room.send("settings", { settings: { quizRounds: 5 } });
    host.room.send("startParty", {});
    const stop = autoplay(seats);
    const games: string[] = [];
    for (let i = 0; i < 3; i++) {
      const s = await host.until((x) => x.phase === "FINISHED" && x.party!.rounds[i].status === "done", 60000);
      games.push(s.lastResult!.game);
      expect(s.code).toBe(code); // same room, same code throughout
      // Party Points come from places: 10 / 7 / 5, and the last game counts double.
      for (const pl of s.lastResult!.placings) expect(pl.partyPoints).toBe([10, 7, 5, 2][pl.place - 1] * (i === 2 ? 2 : 1));
      expect(s.party!.rounds[i].weight).toBe(i === 2 ? 2 : 1);
      if (i < 2) {
        seats[1].room.send("nextParty", {});
        await wait(100);
        expect(rejected(seats[1], /host/)).toBe(true);
        host.room.send("nextParty", {});
      }
    }
    stop();
    expect(games).toEqual(["clash", "quiz", "snakes"]);
    const fin = await host.until((x) => !!x.party?.finished);
    const p = fin.party!;
    // Totals are the sum of each round's points, computed by the server.
    for (const st of p.standings) {
      const sum = p.rounds.flatMap((r) => r.placings ?? []).filter((x) => x.playerId === st.playerId).reduce((a, b) => a + b.points, 0);
      expect(st.points).toBe(sum);
    }
    expect(p.standings.filter((x) => x.rank > 0)[0].rank).toBe(1);
    const champ = p.awards.find((a) => a.id === "champion")!;
    // Two friends and a computer: the computer scores, but only a friend can win.
    expect(p.standings.find((x) => p.people[x.playerId].isBot)!.rank).toBe(0);
    expect(champ.playerIds.every((id) => !p.people[id].isBot)).toBe(true);
    expect(fin.partyWins).toEqual(Object.fromEntries(champ.playerIds.map((id) => [id, 1])));
    expect(Object.keys(p.people)).toHaveLength(3);
    expect(fin.challenge.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(Object.values(fin.achievements).flat()).toContain("champion");
    // Rematch the same playlist.
    host.room.send("replayParty", {});
    const again = await host.until((x) => x.party?.replay === 1 && x.party.index === 0 && !x.party.finished);
    expect(again.party!.queue).toEqual(["clash", "quiz", "snakes"]);
    host.room.send("endParty", {});
    const ended = await host.until((x) => !!x.party?.finished && x.party.replay === 1);
    expect(ended.party!.rounds.every((r) => r.status !== "pending")).toBe(true);
    // Same friends, a new hand of games. A bad hand is refused.
    host.room.send("replayParty", { queue: ["clash", "clash"] });
    await wait(150);
    expect(rejected(host, /once/)).toBe(true);
    host.room.send("replayParty", { queue: ["quiz", "clash"] });
    const fresh = await host.until((x) => x.party?.replay === 2 && !x.party.finished);
    expect(fresh.party!.queue).toEqual(["quiz", "clash"]);
    expect(fresh.partyWins).toEqual(fin.partyWins); // wins last the whole night
    for (const s of seats) await s.room.leave();
  }, 180000);

  it("handles someone leaving mid-party: their seat is played out, points kept, an incompatible game is skipped with a reason", async () => {
    const { code } = await createRoom({ partyDraft: { title: "Three of us", queue: ["clash", "imposter", "quiz"], targetMinutes: 20 } });
    const a = await join(code, "Asha");
    const b = await join(code, "Bilal");
    b.room.send("ready", { ready: true });
    a.room.send("addBot", {});
    await a.until((s) => s.players.length === 3 && s.phase === "READY");
    expect(a.state!.partyDraft?.queue).toEqual(["clash", "imposter", "quiz"]); // the home-page playlist arrived with the room
    a.room.send("startParty", {});
    await a.until((s) => s.match?.kind === "clash");
    const bilalId = b.me().id;
    await b.room.leave(); // leaves for good during game 1
    const stop = autoplay([a]);
    const s1 = await a.until((s) => s.phase === "FINISHED" && s.party!.rounds[0].status === "done", 60000);
    expect(s1.lastResult!.placings.some((x) => x.playerId === bilalId)).toBe(true); // the server finished their seat
    expect(s1.party!.people[bilalId].gone).toBe(true);
    a.room.send("nextParty", {});
    // Now 2 players: Imposter can't run, so it is skipped with a reason and the quiz starts.
    const s2 = await a.until((s) => s.match?.kind === "quiz");
    expect(s2.party!.rounds[1]).toMatchObject({ status: "skipped", reason: expect.stringMatching(/at least 3 players/) });
    expect(a.events.some((e) => e.type === "party.skipped")).toBe(true);
    const fin = await a.until((s) => !!s.party?.finished, 60000);
    stop();
    const bilal = fin.party!.standings.find((x) => x.playerId === bilalId)!;
    expect(bilal.points).toBeGreaterThan(0); // kept what they earned
    expect(bilal.played).toBe(1);
    await a.room.leave();
  }, 150000);

  it("five friends play Race, Carrom and Ludo in one party: everyone races, one rests each time, nobody loses by resting", async () => {
    const { seats, host } = await room(5);
    host.room.send("settings", { settings: { raceLaps: 1, ludoTokens: 2 } });
    host.room.send("partySetup", { title: "Five of us", queue: ["race", "carrom", "ludo"], targetMinutes: 30 });
    host.room.send("startParty", {});
    const first = await host.until((s) => s.match?.kind === "race");
    expect((first.match as { grid: string[] }).grid).toHaveLength(5);
    // The plan for the whole party is visible from the start.
    const plan = first.party!.rounds.map((x) => x.resting!);
    expect(plan.map((x) => x.length)).toEqual([0, 1, 1]);
    expect(plan[1][0]).not.toBe(plan[2][0]);
    const stop = autoplay(seats);
    const dropped = seats[1];
    for (let i = 0; i < 3; i++) {
      const s = await host.until((x) => x.phase === "PLAYING" && x.party!.index === i && !!x.match, 60000);
      const out = s.party!.rounds[i].resting!;
      expect(s.resting).toEqual(out);
      expect(s.players.filter((x) => !x.playing).map((x) => x.id)).toEqual(out);
      // In the second game somebody's phone loses the connection and comes back to the same seat.
      if (i === 1) {
        const id = dropped.me().id;
        dropped.room.connection.close();
        await host.until((x) => x.players.find((q) => q.id === id)!.connection !== "online");
        await host.until((x) => x.players.find((q) => q.id === id)!.connection === "online", 20000);
      }
      const done = await host.until((x) => x.party!.rounds[i].status === "done", 240000);
      const round = done.party!.rounds[i];
      const table = i === 0 ? [10, 7, 5, 3, 1] : [10, 7, 5, 2];
      for (const pl of round.placings!) expect(pl.points).toBe(table[pl.place - 1] * (i === 2 ? 2 : 1));
      expect(round.placings!.map((x) => x.playerId).sort()).toEqual(s.players.filter((x) => !out.includes(x.id)).map((x) => x.id).sort());
      if (i < 2) host.room.send("nextParty", {});
    }
    stop();
    const p = (await host.until((x) => !!x.party?.finished)).party!;
    expect(p.standings).toHaveLength(5);
    for (const st of p.standings) {
      // Check the table by hand: what they scored, plus their own average for each rest.
      const mine = p.rounds.map((x) => ({ w: x.weight ?? 1, rest: x.resting!.includes(st.playerId), pts: x.placings!.find((q) => q.playerId === st.playerId)?.points ?? 0 }));
      const played = mine.filter((x) => !x.rest);
      const avg = played.reduce((t, x) => t + x.pts / x.w, 0) / played.length;
      const rest = mine.filter((x) => x.rest).reduce((t, x) => t + Math.round(avg * x.w), 0);
      expect(st.points, JSON.stringify(mine)).toBe(played.reduce((t, x) => t + x.pts, 0) + rest);
      expect(st.played + st.rested).toBe(3);
    }
    for (const s of seats) await s.room.leave();
  }, 600000);

  it("someone who leaves for good and comes back is still the same player, with the same points", async () => {
    const { code, seats, host } = await room(3);
    host.room.send("partySetup", { title: "Come back", queue: ["clash", "quiz"], targetMinutes: 15 });
    host.room.send("startParty", {});
    const stop = autoplay(seats);
    await host.until((s) => s.phase === "FINISHED" && s.party!.rounds[0].status === "done", 60000);
    const c = seats[2], id = c.me().id, had = c.state!.party!.standings.find((x) => x.playerId === id)!.points;
    await c.room.leave();
    await host.until((s) => s.players.length === 2 && s.party!.people[id].gone);
    const again = await join(code, "Chitra", c.guestId);
    expect(again.me().id).toBe(id);
    const s = await host.until((x) => !x.party!.people[id].gone);
    expect(s.party!.standings.find((x) => x.playerId === id)!.points).toBe(had);
    expect(Object.keys(s.party!.people)).toHaveLength(3);
    stop();
    for (const x of [host, seats[1], again]) await x.room.leave();
  }, 90000);

  it("lobby votes for the next game are shared and cleared when a match starts", async () => {
    const { seats, host } = await room(2);
    // No vote until the host asks for one, and only the host can ask.
    seats[1].room.send("vote", { game: "quiz" });
    seats[1].room.send("askVote", { open: true });
    await wait(150);
    expect(rejected(seats[1], /hasn't asked/) && rejected(seats[1], /Only the host/)).toBe(true);
    host.room.send("askVote", { open: true });
    await seats[1].until((x) => x.voteOpen);
    seats[1].room.send("vote", { game: "quiz" });
    host.room.send("vote", { game: "quiz" });
    const s = await host.until((x) => Object.keys(x.votes).length === 2);
    expect(Object.values(s.votes)).toEqual(["quiz", "quiz"]);
    host.room.send("select", { game: "clash" });
    host.room.send("start", {});
    await host.until((x) => x.phase === "STARTED" && Object.keys(x.votes).length === 0 && !x.voteOpen);
    const stop = autoplay(seats);
    const end = await host.until((x) => x.phase === "FINISHED", 30000);
    stop();
    expect((end.match as ClashMatch | null)).toBeNull();
    const winner = end.lastResult!.placings[0].playerId;
    expect(end.achievements[winner]).toContain("first_win");
    expect(end.stats[winner].wins).toBe(1);
    for (const x of seats) await x.room.leave();
  }, 60000);
});

// keep the type import used
export type _M = ImposterMatch;
