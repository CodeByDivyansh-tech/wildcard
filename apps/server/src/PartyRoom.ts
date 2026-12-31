import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import {
  CAR_MODELS,
  GAME_INFO,
  awards as partyAwards,
  partyFit,
  partySeats,
  planBench,
  scoreRound,
  standings as partyStandings,
  validatePlaylist,
  type GameId,
  type MatchResult,
  type PartyDraft,
  type PartyState,
  type Player,
  type PlayerColor,
  type RoomState,
  type ServerEvent,
} from "@toli/shared";
import { releaseCode } from "./codes";
import { clientMessage, joinOptions } from "./messages";
import { CarromGame } from "./games/carrom";
import { PoolGame } from "./games/pool";
import { ClashGame } from "./games/clash";
import { FourGame } from "./games/four";
import { ImposterGame } from "./games/imposter";
import { LudoGame } from "./games/ludo";
import { QuizGame } from "./games/quiz";
import { RaceGame } from "./games/race";
import { RumbleGame } from "./games/rumble";
import { SkyGame } from "./games/sky";
import { WildGame } from "./games/wild";
import { SnakesGame } from "./games/snakes";
import { ChallengeGameController } from "./games/challenge";
import { countPlay } from "./stats";
import { SessionLog, challengeFor, today, updateStats } from "./social";
import type { GameContext, GameController, RoomData, SPlayer } from "./types";

export const FAST = process.env.TOLI_FAST === "1";
const RECONNECT_SECONDS = 45;
const BOT_NAMES = ["Kiran", "Meera", "Arjun", "Zoya", "Dev", "Isha", "Rohan", "Tara"];
const BOT_FACES = ["cool", "boss", "starry", "calm", "grin", "wink", "laugh", "smile"] as const;

export function hashPassword(pw: string, salt: string) {
  return createHash("sha256").update(`${salt}:${pw}`).digest("hex");
}

export interface CreateOptions {
  code: string;
  name: string;
  maxPlayers: number;
  password?: string;
  /** A playlist built on the home page before the room existed. Checked again when the party starts. */
  partyDraft?: PartyDraft;
}

/**
 * One room per code. Everything that matters (who is in, whose turn it is,
 * dice, race positions, results) lives here. Each phone gets its own copy of
 * the room state (with `isYou` marked) and sends only intentions back.
 */
export class PartyRoom extends Room {
  maxMessagesPerSecond = 120; // race controls arrive 30 times a second, and in a bunch after a slow moment
  data!: RoomData;
  private salt = randomBytes(8).toString("hex");
  private game: GameController | null = null;
  private matchTimers = new Set<{ clear(): void }>();
  private flushQueued = false;
  private banned = new Set<string>();
  private log = new SessionLog();
  /** Seats of friends who left, so someone who comes back tonight is still the same player: same points, same colour. */
  private former = new Map<string, { id: string; color: PlayerColor }>();

  onCreate(opts: CreateOptions) {
    this.roomId = opts.code;
    this.maxClients = opts.maxPlayers + 4; // a few extra seats so a refresh never locks someone out
    this.seatReservationTimeout = 20;
    // Stay open until the creator arrives (a failed join must not close an empty new room),
    // but not forever: an unused room closes after two minutes.
    this.autoDispose = false;
    this.clock.setTimeout(() => {
      if (!this.data.players.some((p) => !p.isBot)) this.disconnect();
    }, 120_000);
    this.data = {
      code: opts.code,
      name: opts.name,
      maxPlayers: opts.maxPlayers,
      passwordHash: opts.password ? hashPassword(opts.password, this.salt) : null,
      phase: "WAITING",
      players: [],
      selectedGame: opts.partyDraft?.queue[0] ?? "ludo",
      settings: { ludoTokens: 4, botLevel: "medium", raceLaps: 2, raceTrack: "random", quizCategories: ["cricket", "bollywood", "gk", "science", "tech", "culture"], quizRounds: 8, imposters: 1, rumbleFill: true, skyMode: "speed", skyFill: true, wildRounds: 3, wildHouse: true },
      match: null,
      matchNo: 0,
      lastResult: null,
      history: [],
      party: null,
      partyDraft: opts.partyDraft ?? null,
      seen: new Set(),
      votes: {},
      voteOpen: false,
      resting: [],
      partyWins: {},
      stats: {},
      achievements: {},
      challenge: challengeFor(today()),
      closed: null,
    };

    for (const type of ["race.input", "rumble.input", "sky.input"])
      this.onMessage(type, (client, input) => {
        const p = this.bySession(client.sessionId);
        if (p && this.data.phase === "PLAYING" && this.data.match?.kind === type.split(".")[0]) this.game?.input?.(p.id, input);
      });
    this.onMessage("*", (client, type, payload) => this.handle(client, String(type), payload));
  }

  /* ---------------------------------------------------------------- */
  /* Joining, dropping, reconnecting, leaving                         */
  /* ---------------------------------------------------------------- */

  onAuth(_client: Client, raw: unknown) {
    const parsed = joinOptions.safeParse(raw);
    if (!parsed.success) throw new Error("bad_join");
    const o = parsed.data;
    if (this.banned.has(o.guestId)) throw new Error("removed");
    const existing = this.data.players.find((p) => p.guestId === o.guestId);
    if (existing) return o; // coming back to their own seat
    if (this.data.passwordHash) {
      const given = Buffer.from(hashPassword(o.password ?? "", this.salt));
      if (!timingSafeEqual(given, Buffer.from(this.data.passwordHash))) throw new Error("wrong_password");
    }
    if (this.data.players.filter((p) => !p.left).length >= this.data.maxPlayers) throw new Error("full");
    return o;
  }

  onJoin(client: Client, raw: unknown) {
    this.autoDispose = true;
    const o = joinOptions.parse(raw);
    const existing = this.data.players.find((p) => p.guestId === o.guestId);
    if (existing) {
      const older = existing.sessionId && existing.sessionId !== client.sessionId ? this.clients.find((c) => c.sessionId === existing.sessionId) : undefined;
      if (older) {
        // One seat per person: the newest tab or device takes it, the older one is told why it stopped.
        older.send("state", { ...this.view(existing), closed: "elsewhere" });
        older.leave(4002);
      }
      existing.sessionId = client.sessionId;
      existing.connection = "online";
      existing.left = false;
      const kept = this.data.party?.people[existing.id];
      if (kept) kept.gone = false;
      this.event({ type: "back", name: existing.name }, undefined, client);
      this.game?.presence?.(existing.id);
    } else {
      const was = this.former.get(o.guestId);
      const p: SPlayer = {
        id: was?.id ?? `p_${randomBytes(5).toString("hex")}`,
        name: this.uniqueName(o.name.trim().slice(0, 16) || "Player"),
        face: o.face,
        color: was && !this.data.players.some((x) => x.color === was.color) ? was.color : this.freeColor(),
        isHost: !this.data.players.some((x) => x.isHost && !x.isBot),
        ready: false,
        connection: "online",
        isBot: false,
        car: { model: "sprinter", color: 1 },
        guestId: o.guestId,
        sessionId: client.sessionId,
        joinedAt: Date.now(),
        left: false,
      };
      p.car.color = p.color;
      this.data.players.push(p);
      const kept = this.data.party?.people[p.id];
      if (kept) Object.assign(kept, { name: p.name, face: p.face, color: p.color, gone: false });
      this.event({ type: "joined", name: p.name, face: p.face, color: p.color, bot: false }, undefined, client);
    }
    this.planRest();
    this.recomputePhase();
    this.dirty();
  }

  onDrop(client: Client) {
    // A room that is closing doesn't hold seats open: holding one on a disposing room throws.
    if (this.data.closed) return;
    const p = this.bySession(client.sessionId);
    if (!p) return;
    p.connection = "reconnecting";
    this.event({ type: "dropped", name: p.name });
    this.game?.presence?.(p.id);
    this.recomputePhase();
    this.dirty();
    try {
      // Rejects if the room starts closing while we wait; that's expected, not an error.
      Promise.resolve(this.allowReconnection(client, RECONNECT_SECONDS)).catch(() => {});
    } catch {
      /* the room is already closing */
    }
  }

  onReconnect(client: Client) {
    const p = this.bySession(client.sessionId);
    if (!p) return;
    p.connection = "online";
    this.event({ type: "back", name: p.name });
    this.game?.presence?.(p.id);
    this.recomputePhase();
    this.dirty();
  }

  onLeave(client: Client) {
    if (this.data.closed) return;
    const p = this.bySession(client.sessionId);
    if (!p) return; // an older connection of someone who already came back
    this.removePlayer(p);
  }

  onDispose() {
    this.endMatch();
    releaseCode(this.data.code);
  }

  private removePlayer(p: SPlayer) {
    if (p.guestId) this.former.set(p.guestId, { id: p.id, color: p.color });
    const inMatch = this.game && this.data.phase === "PLAYING" && this.isParticipant(p.id);
    if (inMatch) {
      // Keep the seat so the match can finish fairly: the server plays it from now on.
      p.left = true;
      p.connection = "offline";
      p.sessionId = null;
      this.game?.presence?.(p.id);
    } else this.data.players = this.data.players.filter((x) => x !== p);
    this.event({ type: "left", name: p.name });
    delete this.data.votes[p.id];
    const person = this.data.party?.people[p.id];
    if (person) person.gone = true;
    this.planRest();
    if (p.isHost) {
      p.isHost = false;
      const next = this.data.players.filter((x) => !x.isBot && !x.left).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) {
        next.isHost = true;
        this.event({ type: "host", oldName: p.name, newName: next.name });
      }
    }
    if (!this.data.players.some((x) => !x.isBot && !x.left)) {
      // Nobody left to play with: close the room.
      this.data.closed = "expired";
      this.endMatch();
      this.disconnect();
      return;
    }
    this.recomputePhase();
    this.dirty();
  }

  /* ---------------------------------------------------------------- */
  /* Messages                                                          */
  /* ---------------------------------------------------------------- */

  private handle(client: Client, type: string, payload: unknown) {
    const p = this.bySession(client.sessionId);
    if (!p) return;
    const parsed = clientMessage.safeParse({ ...(typeof payload === "object" && payload ? payload : {}), type });
    if (!parsed.success) return this.event({ type: "rejected", reason: "That action isn't allowed" }, p.id);
    const msg = parsed.data;
    const host = p.isHost;
    const lobby = this.data.phase === "WAITING" || this.data.phase === "READY";
    const deny = (reason: string) => this.event({ type: "rejected", reason }, p.id);

    switch (msg.type) {
      case "ready":
        if (!lobby) return;
        p.ready = msg.ready;
        break;
      case "select":
        if (!host) return deny("Only the host can pick the game");
        if (!lobby) return;
        if (!GAME_INFO[msg.game].live) return deny("That game is coming soon");
        // Choosing one game means tonight isn't a party (yet): the playlist goes.
        this.data.selectedGame = msg.game;
        this.data.party = null;
        this.data.partyDraft = null;
        break;
      case "settings":
        if (!host) return deny("Only the host can change settings");
        if (!lobby) return;
        Object.assign(this.data.settings, msg.settings);
        for (const b of this.data.players.filter((x) => x.isBot && msg.settings.botLevel)) b.botLevel = msg.settings.botLevel;
        break;
      case "addBot": {
        if (!host) return deny("Only the host can add computer players");
        if (!lobby) return;
        if (this.data.players.filter((x) => !x.left).length >= this.data.maxPlayers) return deny("The room is full");
        const used = new Set(this.data.players.map((x) => x.name));
        const name = BOT_NAMES.find((n) => !used.has(`${n} (CPU)`)) ?? "Bot";
        const color = this.freeColor();
        const bot: SPlayer = {
          id: `b_${randomBytes(4).toString("hex")}`,
          name: `${name} (CPU)`,
          face: BOT_FACES[this.data.players.length % BOT_FACES.length],
          color,
          isHost: false,
          ready: true,
          connection: "online",
          isBot: true,
          botLevel: this.data.settings.botLevel,
          car: { model: CAR_MODELS[(this.data.players.length * 3) % CAR_MODELS.length], color },
          guestId: null,
          sessionId: null,
          joinedAt: Date.now(),
          left: false,
        };
        this.data.players.push(bot);
        this.event({ type: "joined", name: bot.name, face: bot.face, color: bot.color, bot: true });
        break;
      }
      case "removeBot":
        if (!host || !lobby) return;
        this.data.players = this.data.players.filter((x) => !(x.isBot && x.id === msg.id));
        break;
      case "kick": {
        if (!host) return deny("Only the host can remove players");
        const target = this.data.players.find((x) => x.id === msg.id && !x.isBot && x !== p);
        if (!target) return;
        if (!lobby) return deny("You can remove people between games");
        if (target.guestId) this.banned.add(target.guestId);
        const c = this.clients.find((x) => x.sessionId === target.sessionId);
        this.data.players = this.data.players.filter((x) => x !== target);
        if (c) {
          c.send("state", { ...this.view(target), closed: "kicked" });
          c.leave(4001);
        }
        this.event({ type: "left", name: target.name });
        break;
      }
      case "transferHost": {
        if (!host) return deny("Only the host can hand over the host role");
        const target = this.data.players.find((x) => x.id === msg.id && !x.isBot && !x.left && x !== p);
        if (!target) return deny("That person isn't in the room");
        if (target.connection !== "online") return deny(`${target.name} is reconnecting; try again when they're back`);
        p.isHost = false;
        target.isHost = true;
        this.event({ type: "host", oldName: p.name, newName: target.name });
        break;
      }
      case "closeRoom": {
        if (!host) return deny("Only the host can close the room");
        this.data.closed = "closed";
        this.endMatch();
        // Tell everyone, send each phone away with the "closed" code, then dispose the room.
        for (const c of [...this.clients]) {
          const who = this.bySession(c.sessionId);
          if (who) c.send("state", { ...this.view(who), closed: "closed" });
          c.leave(4003);
        }
        this.clock.setTimeout(() => this.disconnect(4003), 50);
        return;
      }
      case "car":
        if (!lobby) return;
        p.car = { model: msg.model as Player["car"]["model"], color: msg.color as PlayerColor };
        break;
      case "start": {
        if (!host) return deny("Only the host can start");
        if (!lobby) return;
        const why = this.cannotStart();
        if (why) return deny(why);
        this.data.party = null;
        this.startMatch(this.data.selectedGame);
        return;
      }

      /* ---------------- Game Party ---------------- */
      case "partySetup": {
        if (!host) return deny("Only the host can change the playlist");
        if (!lobby) return;
        // A draft can be incomplete while the host builds it; it's fully checked at start.
        if (new Set(msg.queue).size !== msg.queue.length) return deny("Each game can only be in the playlist once");
        if (msg.queue.some((g) => !GAME_INFO[g].live)) return deny("That game is coming soon");
        this.data.partyDraft = { title: msg.title.trim().slice(0, 40), queue: msg.queue, targetMinutes: msg.targetMinutes };
        break;
      }
      case "startParty": {
        if (!host) return deny("Only the host can start the party");
        if (!lobby) return;
        const draft = this.data.partyDraft;
        if (!draft) return deny("Build a playlist first");
        const errs = validatePlaylist(draft.queue, this.activePlayers().length);
        if (errs.length) return deny(errs[0]);
        const why = this.readiness();
        if (why) return deny(why);
        this.beginParty(draft, 0);
        return;
      }
      case "nextParty": {
        const party = this.data.party;
        if (!host) return deny("Only the host can start the next game");
        if (this.data.phase !== "FINISHED" || !party || party.finished) return;
        this.advanceParty();
        return;
      }
      case "skipParty": {
        const party = this.data.party;
        if (!host) return deny("Only the host can skip a game");
        if (!party || party.finished) return;
        if (this.data.phase === "STARTED" || this.data.phase === "PLAYING") {
          // Abandon the game being played: nobody gets points for it.
          this.endMatch();
          party.rounds[party.index] = { ...party.rounds[party.index], status: "abandoned", reason: "Stopped by the host" };
          this.data.lastResult = null;
          this.data.phase = "FINISHED";
          this.data.resting = [];
          if (!this.pendingRounds()) this.finishParty();
          else this.planRest();
        } else if (this.data.phase === "FINISHED") {
          const next = party.rounds.findIndex((r, i) => i > party.index && r.status === "pending");
          if (next < 0) return;
          party.rounds[next] = { ...party.rounds[next], status: "skipped", reason: "Skipped by the host" };
          if (!this.pendingRounds()) this.finishParty();
          else this.planRest();
        }
        break;
      }
      case "endParty": {
        const party = this.data.party;
        if (!host) return deny("Only the host can end the party");
        if (!party || party.finished) return;
        if (this.data.phase === "STARTED" || this.data.phase === "PLAYING") {
          this.endMatch();
          party.rounds[party.index] = { ...party.rounds[party.index], status: "abandoned", reason: "Party ended early" };
          this.data.lastResult = null;
          this.data.phase = "FINISHED";
        }
        party.rounds = party.rounds.map((r) => (r.status === "pending" ? { ...r, status: "skipped", reason: "Party ended early" } : r));
        this.finishParty();
        break;
      }
      case "replayParty": {
        const party = this.data.party;
        if (!host) return deny("Only the host can start a rematch");
        if (this.data.phase !== "FINISHED" || !party?.finished) return;
        const queue = msg.queue ?? party.queue;
        const errs = validatePlaylist(queue, this.activePlayers().length);
        if (errs.length) return deny(errs[0]);
        const why = this.readiness(true);
        if (why) return deny(why);
        this.data.partyDraft = { title: party.title, queue, targetMinutes: party.targetMinutes };
        this.beginParty(this.data.partyDraft, party.replay + 1);
        return;
      }
      case "askVote": {
        if (!host) return deny("Only the host can ask for a vote");
        if (!lobby) return;
        this.data.voteOpen = msg.open;
        this.data.votes = {};
        break;
      }
      case "vote": {
        if (!lobby) return;
        if (!this.data.voteOpen) return deny("The host hasn't asked for a vote");
        if (msg.game === null) delete this.data.votes[p.id];
        else if (!GAME_INFO[msg.game].live) return deny("That game is coming soon");
        else this.data.votes[p.id] = msg.game;
        break;
      }
      case "rematch":
        if (!host) return deny("Only the host can start a rematch");
        if (this.data.phase !== "FINISHED") return;
        if (this.cannotStart(this.data.selectedGame, true)) return deny(this.cannotStart(this.data.selectedGame, true)!);
        this.data.party = null;
        this.startMatch(this.data.selectedGame);
        return;
      case "lobby":
        if (!host) return deny("Only the host can go back to the lobby");
        this.endMatch();
        this.data.phase = "WAITING";
        this.data.party = null;
        this.data.resting = [];
        for (const x of this.data.players) if (!x.isBot) x.ready = false;
        this.dropLeftPlayers();
        break;
      case "react":
        this.event({ type: "reaction", playerId: p.id, emoji: msg.emoji });
        return;
      case "chat":
        this.event({ type: "chat", playerId: p.id, text: msg.text });
        return;
      default:
        // Game moves: only during play, and the game checks whose turn it is.
        if (this.data.phase === "PLAYING") this.game?.action(p.id, msg as { type: string });
        return;
    }
    this.recomputePhase();
    this.dirty();
  }

  /* ---------------------------------------------------------------- */
  /* Matches                                                           */
  /* ---------------------------------------------------------------- */

  private activePlayers() {
    return this.data.players.filter((x) => !x.left);
  }

  /**
   * Can this game start with the people in the room? Single games let extra
   * people watch (e.g. a fifth person watches Ludo); in a Game Party the bench
   * decides who sits out, and it changes every game (see planBench).
   */
  private cannotStart(game = this.data.selectedGame, rematch = false): string | null {
    const n = this.activePlayers().length;
    const info = GAME_INFO[game];
    if (!info.live) return `${info.name} is coming soon`;
    if (n < info.min) return `${info.name} needs at least ${info.min} players. Invite a friend or add a computer player.`;
    if (info.exact && !info.exact.includes(Math.min(n, info.max))) return `${info.name} needs exactly ${info.exact.join(" or ")} players`;
    return this.readiness(rematch);
  }

  private readiness(rematch = false): string | null {
    const active = this.activePlayers();
    if (!rematch && active.some((x) => !x.isBot && !x.isHost && !x.ready)) return "Everyone needs to be ready";
    if (active.some((x) => !x.isBot && x.connection !== "online")) return "Wait for everyone to reconnect";
    return null;
  }

  /* ---------------- Game Party engine ---------------- */

  private beginParty(draft: PartyDraft, replay: number) {
    const people: PartyState["people"] = {};
    for (const p of this.activePlayers()) people[p.id] = { name: p.name, face: p.face, color: p.color, isBot: p.isBot, gone: false };
    const party: PartyState = {
      title: draft.title || "Game Party",
      queue: [...draft.queue],
      rounds: draft.queue.map((game) => ({ game, status: "pending" })),
      index: 0,
      standings: [],
      finished: false,
      awards: [],
      targetMinutes: draft.targetMinutes,
      startedAt: Date.now(),
      finishedAt: null,
      replay,
      people,
    };
    this.data.party = party;
    this.planRest();
    party.standings = this.table(party);
    party.rounds[0].status = "playing";
    this.startMatch(party.queue[0], party.rounds[0].resting);
  }

  /** The standings, with computers scored but not ranked while two or more friends play. */
  private table(party: PartyState) {
    const ids = Object.keys(party.people);
    return partyStandings(party.rounds, ids, ids.filter((id) => party.people[id].isBot));
  }

  /**
   * Work out who rests in the games still to come. Done again whenever a game
   * ends or someone joins or leaves, so everyone always sees the real plan.
   */
  private planRest() {
    const party = this.data.party;
    if (!party || party.finished) return;
    const here = this.activePlayers();
    const rested: Record<string, number> = {};
    for (const r of party.rounds) if (r.status === "done" || r.status === "playing") for (const id of r.resting ?? []) rested[id] = (rested[id] ?? 0) + 1;
    const todo = party.rounds.map((r, i) => i).filter((i) => party.rounds[i].status === "pending");
    // Games that don't suit the group any more will be skipped: leave them out of the plan.
    const ok = todo.filter((i) => partySeats(party.rounds[i].game, here.length));
    const bench = planBench(ok.map((i) => party.rounds[i].game), here, rested, party.replay);
    for (const i of todo) party.rounds[i] = { ...party.rounds[i], resting: [], weight: 1 };
    ok.forEach((i, k) => (party.rounds[i] = { ...party.rounds[i], resting: bench[k], weight: k === ok.length - 1 && party.rounds.length > 1 ? 2 : 1 }));
  }

  private pendingRounds() {
    return this.data.party?.rounds.some((r) => r.status === "pending") ?? false;
  }

  /** Go to the next game that can still be played with the people in the room. */
  private advanceParty() {
    const party = this.data.party!;
    this.planRest();
    const n = this.activePlayers().length;
    for (let i = party.index + 1; i < party.rounds.length; i++) {
      const r = party.rounds[i];
      if (r.status !== "pending") continue;
      const why = partyFit(r.game, n);
      if (why) {
        // Players left or joined since the playlist was made: skip it and say why.
        party.rounds[i] = { ...r, status: "skipped", reason: why };
        this.event({ type: "party.skipped", game: r.game, reason: why });
        continue;
      }
      const ready = this.readiness(true);
      if (ready) return this.event({ type: "rejected", reason: ready }, this.data.players.find((x) => x.isHost)?.id);
      party.index = i;
      party.rounds[i] = { ...r, status: "playing" };
      for (const p of this.activePlayers()) party.people[p.id] ??= { name: p.name, face: p.face, color: p.color, isBot: p.isBot, gone: false };
      this.startMatch(r.game, r.resting);
      return;
    }
    this.finishParty();
  }

  private finishParty() {
    const party = this.data.party!;
    party.finished = true;
    party.finishedAt = Date.now();
    party.standings = this.table(party);
    party.awards = partyAwards(party.rounds, party.standings);
    if (party.rounds.some((r) => r.status === "done")) {
      for (const a of party.awards) {
        if (a.id === "champion")
          for (const id of a.playerIds) {
            this.award(id, ["champion"]);
            this.data.partyWins[id] = (this.data.partyWins[id] ?? 0) + 1;
          }
        if (a.id === "comeback") for (const id of a.playerIds) this.award(id, ["comeback"]);
      }
      this.log.parties += 1;
      this.data.challenge = this.log.progress(this.data.challenge);
    }
    this.data.phase = "FINISHED";
    this.dirty();
  }

  /** Records badges a player hasn't had yet in this room; returns the new ones. */
  private award(playerId: string, ids: string[]): string[] {
    const have = (this.data.achievements[playerId] ??= []);
    const fresh: string[] = [];
    for (const id of ids)
      if (!have.includes(id)) {
        have.push(id);
        fresh.push(id);
        this.event({ type: "achievement", playerId, id });
      }
    return fresh;
  }

  private startMatch(game: GameId, resting: string[] = []) {
    this.endMatch();
    this.dropLeftPlayers();
    this.data.resting = resting.filter((id) => this.data.players.some((p) => p.id === id));
    this.data.selectedGame = game;
    this.data.phase = "STARTED";
    this.data.lastResult = null;
    this.data.votes = {};
    this.data.voteOpen = false;
    this.dirty();
    this.clock.setTimeout(() => {
      if (this.data.phase !== "STARTED") return;
      this.data.phase = "PLAYING";
      const ctx = this.context();
      const make: Record<string, () => GameController> = {
        ludo: () => new LudoGame(ctx),
        race: () => new RaceGame(ctx),
        rumble: () => new RumbleGame(ctx),
        sky: () => new SkyGame(ctx),
        wild: () => new WildGame(ctx),
        four: () => new FourGame(ctx),
        clash: () => new ClashGame(ctx),
        snakes: () => new SnakesGame(ctx),
        carrom: () => new CarromGame(ctx),
        pool: () => new PoolGame(ctx),
        quiz: () => new QuizGame(ctx),
        imposter: () => new ImposterGame(ctx),
        runner: () => new ChallengeGameController(ctx, "runner"),
        freecell: () => new ChallengeGameController(ctx, "freecell"),
        memory: () => new ChallengeGameController(ctx, "memory"),
        tiles: () => new ChallengeGameController(ctx, "tiles"),
        golf: () => new ChallengeGameController(ctx, "golf"),
      };
      countPlay(game);
      this.game = make[game]();
      this.game.start();
      this.dirty();
    }, FAST ? 300 : 2600);
  }

  private context(): GameContext {
    const track = (t: { clear(): void }) => {
      this.matchTimers.add(t);
      return () => {
        t.clear();
        this.matchTimers.delete(t);
      };
    };
    return {
      data: this.data,
      fast: FAST,
      now: () => Date.now(),
      later: (ms, fn) => {
        const t = this.clock.setTimeout(() => {
          this.matchTimers.delete(t);
          fn();
        }, ms);
        return track(t);
      },
      every: (ms, fn) => {
        // Not the room's own clock: that one only looks 20 times a second, too slow for a race.
        const t = setInterval(fn, ms);
        return track({ clear: () => clearInterval(t) });
      },
      dirty: () => this.dirty(),
      event: (e, to) => this.event(e, to),
      broadcast: (type, payload) => this.broadcast(type, payload),
      finish: (r, a) => this.finishMatch(r, a),
    };
  }

  private finishMatch(r: Omit<MatchResult, "matchNo">, extra?: Record<string, string[]>) {
    this.data.matchNo += 1;
    // A draw is a shared first place for everyone in it.
    const placings = r.draw ? r.placings.map((p) => ({ ...p, place: 1 })) : r.placings;
    const result: MatchResult = { ...r, placings, matchNo: this.data.matchNo };

    // Session stats and achievements, from the server's own result. New badges go into the result itself.
    const newBadges: Record<string, string[]> = {};
    for (const pl of placings) {
      const won = pl.place === 1 && !r.draw;
      const { stats, earned } = updateStats(this.data.stats[pl.playerId], r.game, won);
      this.data.stats[pl.playerId] = stats;
      const fresh = this.award(pl.playerId, [...earned, ...(extra?.[pl.playerId] ?? [])]);
      if (fresh.length) newBadges[pl.playerId] = fresh;
    }
    if (Object.keys(newBadges).length) result.earned = newBadges;
    this.log.record(result);
    this.data.challenge = this.log.progress(this.data.challenge);

    const party = this.data.party;
    if (party && !party.finished) {
      // Party Points come from placings, never raw game scores; tied places share points.
      const { weight = 1 } = party.rounds[party.index];
      const scored = scoreRound(placings.map((p) => ({ playerId: p.playerId, place: p.place })), weight);
      for (const pl of placings) pl.partyPoints = scored.find((x) => x.playerId === pl.playerId)!.points;
      for (const pl of placings) {
        const sp = this.data.players.find((x) => x.id === pl.playerId);
        if (sp) party.people[pl.playerId] ??= { name: sp.name, face: sp.face, color: sp.color, isBot: sp.isBot, gone: sp.left };
      }
      party.rounds[party.index] = { game: r.game, status: "done", placings: scored, durationMs: r.durationMs, resting: [...this.data.resting], weight };
      party.standings = this.table(party);
      this.planRest();
    }
    this.data.lastResult = result;
    // A short history for this room only (in memory, gone when the room closes).
    const winners = result.draw ? [] : result.placings.filter((p) => p.place === 1).map((p) => this.data.players.find((x) => x.id === p.playerId)?.name ?? "—");
    this.data.history = [{ matchNo: result.matchNo, game: result.game, at: Date.now(), winners, draw: !!result.draw }, ...this.data.history].slice(0, 10);
    this.endMatch();
    this.data.phase = "FINISHED";
    if (party && !party.finished && !this.pendingRounds()) this.finishParty();
    this.dirty();
  }

  private endMatch() {
    this.game?.dispose();
    this.game = null;
    for (const t of this.matchTimers) t.clear();
    this.matchTimers.clear();
    this.data.match = null;
  }

  private dropLeftPlayers() {
    this.data.players = this.data.players.filter((x) => !x.left);
  }

  private isParticipant(id: string) {
    const m = this.data.match;
    if (!m) return false;
    if (m.kind === "ludo") return m.seatPlayers.includes(id);
    if (m.kind === "four") return m.seats.includes(id);
    if (m.kind === "race") return m.grid.includes(id);
    if (m.kind === "rumble") return m.trucks.includes(id);
    if (m.kind === "sky") return m.planes.includes(id);
    if (m.kind === "wild") return m.players.includes(id);
    if (m.kind === "snakes" || m.kind === "carrom" || m.kind === "pool") return m.state.seats.includes(id);
    if (m.kind === "imposter") return m.players.includes(id);
    if (m.kind === "challenge") return id in m.players;
    return id in m.scores;
  }

  private recomputePhase() {
    if (this.data.phase !== "WAITING" && this.data.phase !== "READY") return;
    this.data.phase = this.cannotStart() ? "WAITING" : "READY";
  }

  /* ---------------------------------------------------------------- */
  /* Sending                                                           */
  /* ---------------------------------------------------------------- */

  /** Batch every change in this turn of the event loop into one state message per phone. */
  private dirty() {
    if (this.flushQueued) return;
    this.flushQueued = true;
    queueMicrotask(() => {
      this.flushQueued = false;
      for (const c of this.clients) {
        const p = this.bySession(c.sessionId);
        if (p) c.send("state", this.view(p));
      }
    });
  }

  view(me: SPlayer): RoomState {
    const d = this.data;
    return {
      code: d.code,
      name: d.name,
      maxPlayers: d.maxPlayers,
      hasPassword: !!d.passwordHash,
      phase: d.phase,
      players: d.players.map((p) => ({
        id: p.id,
        name: p.name,
        face: p.face,
        color: p.color,
        isHost: p.isHost,
        ready: p.ready,
        connection: p.left ? "offline" : p.connection,
        isBot: p.isBot,
        botLevel: p.botLevel,
        isYou: p === me,
        car: p.car,
        playing: (d.phase === "PLAYING" || d.phase === "STARTED") && this.isParticipant(p.id),
      })),
      selectedGame: d.selectedGame,
      settings: d.settings,
      match: d.match,
      matchNo: d.matchNo,
      lastResult: d.lastResult,
      history: d.history,
      party: d.party,
      partyDraft: d.partyDraft,
      votes: d.votes,
      voteOpen: d.voteOpen,
      resting: d.resting,
      partyWins: d.partyWins,
      stats: d.stats,
      achievements: d.achievements,
      challenge: d.challenge,
      // Only this player's own secret, if the game has one.
      secret: this.game?.secretFor?.(me.id) ?? null,
      serverNow: Date.now(),
      closed: d.closed,
    };
  }

  private event(e: ServerEvent, to?: string, except?: Client) {
    if (!to) return this.broadcast("event", e, except ? { except } : undefined);
    const p = this.data.players.find((x) => x.id === to);
    this.clients.find((c) => c.sessionId === p?.sessionId)?.send("event", e);
  }

  private bySession(sessionId: string) {
    return this.data.players.find((p) => p.sessionId === sessionId);
  }

  private freeColor(): PlayerColor {
    const used = new Set(this.data.players.map((p) => p.color));
    for (let c = 1; c <= 8; c++) if (!used.has(c as PlayerColor)) return c as PlayerColor;
    return 1;
  }

  private uniqueName(name: string) {
    const names = new Set(this.data.players.map((p) => p.name.toLowerCase()));
    if (!names.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!names.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
  }

  /** For the HTTP join check. */
  summary() {
    return {
      name: this.data.name,
      players: this.data.players.filter((p) => !p.left).length,
      maxPlayers: this.data.maxPlayers,
      hasPassword: !!this.data.passwordHash,
    };
  }
}
