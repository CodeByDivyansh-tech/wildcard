import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import express from "express";
import { z } from "zod";
import { GAME_INFO, LIVE_GAME_IDS, checkCode, hasMode, type GameId, type JoinCheck } from "@toli/shared";
import { countPlay, snapshot } from "./stats";
import { partyDraft } from "./messages";
import { codeState, releaseCode, reserveCode } from "./codes";
import { FAST, PartyRoom } from "./PartyRoom";
import { RateLimiter } from "./rateLimit";

const PORT = Number(process.env.PORT ?? 2567);
const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = process.env.WEB_DIST ?? join(here, "../../web/dist");

const createLimit = new RateLimiter(Number(process.env.CREATE_LIMIT ?? 12), 10 * 60_000); // rooms per IP per 10 min
const checkLimit = new RateLimiter(Number(process.env.CHECK_LIMIT ?? 60), 60_000); // code checks per IP per minute
const missLimit = new RateLimiter(Number(process.env.MISS_LIMIT ?? 25), 10 * 60_000); // wrong codes per IP per 10 min
const playLimit = new RateLimiter(Number(process.env.PLAY_LIMIT ?? 60), 10 * 60_000); // solo plays reported per IP per 10 min

const createBody = z.object({
  name: z.string().trim().min(1).max(32),
  maxPlayers: z.number().int().min(2).max(12),
  password: z.string().min(4).max(40).optional(),
  partyDraft: partyDraft
    .refine((d) => new Set(d.queue).size === d.queue.length && d.queue.every((g) => GAME_INFO[g].live), "bad playlist")
    .optional(),
});

const ip = (req: express.Request) => req.ip ?? req.socket.remoteAddress ?? "?";

export async function startServer(port = PORT) {
  const server = new Server({
    transport: new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3 }),
    express: (app) => {
      app.set("trust proxy", process.env.TRUST_PROXY === "1");
      app.use(express.json({ limit: "4kb" }));
      app.use("/api", (req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        // The web app may be served from another origin in development (Vite on :5173). No cookies are used.
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "content-type");
        if (req.method === "OPTIONS") return void res.sendStatus(204);
        next();
      });

      /** Real play counts since this server started (see stats.ts). */
      app.get("/api/stats", (_req, res) => {
        res.json(snapshot());
      });

      /** A device started a solo game. Rate-limited; only live solo games count. */
      app.post("/api/plays", (req, res) => {
        if (!playLimit.hit(ip(req))) return res.status(429).json({ ok: false });
        const g = String(req.body?.game ?? "") as GameId;
        if (!LIVE_GAME_IDS.includes(g) || !(hasMode(g, "solo") || hasMode(g, "trial"))) return res.status(400).json({ ok: false });
        countPlay(g);
        res.json({ ok: true });
      });

      app.get("/api/health", (_req, res) => {
        res.json({ ok: true, fast: FAST });
      });

      /** Create a room: the server picks the code. */
      app.post("/api/rooms", async (req, res) => {
        if (!createLimit.hit(ip(req))) return res.status(429).json({ ok: false, reason: "rate_limited" });
        const body = createBody.safeParse(req.body);
        if (!body.success) return res.status(400).json({ ok: false, reason: "bad_request" });
        const code = reserveCode();
        try {
          await matchMaker.createRoom("party", { code, ...body.data });
          res.json({ ok: true, code });
        } catch (e) {
          releaseCode(code);
          console.error("create room failed", e);
          res.status(500).json({ ok: false, reason: "server_error" });
        }
      });

      /** Check a code before joining, with a clear reason when it can't be joined. */
      app.get("/api/rooms/:code", (req, res) => {
        const send = (body: JoinCheck, status = 200) => res.status(status).json(body);
        const who = ip(req);
        if (!checkLimit.hit(who) || missLimit.blocked(who)) return send({ ok: false, reason: "rate_limited" }, 429);
        const checked = checkCode(String(req.params.code));
        if (!checked.ok) return send({ ok: false, reason: "bad_code" });
        const room = matchMaker.getLocalRoomById(checked.code) as PartyRoom | undefined;
        if (!room) {
          missLimit.hit(who);
          return send({ ok: false, reason: codeState(checked.code) === "retired" ? "expired" : "not_found" });
        }
        const s = room.summary();
        if (s.players >= s.maxPlayers) return send({ ok: false, reason: "full", maxPlayers: s.maxPlayers });
        send({ ok: true, ...s });
      });

      // In production the same process serves the built web app.
      if (existsSync(WEB_DIST)) {
        app.use(express.static(WEB_DIST, { maxAge: "1h", index: false }));
        app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(WEB_DIST, "index.html")));
      }
    },
  });
  server.define("party", PartyRoom);
  await server.listen(port);
  console.log(`Wildcard game server on :${port}${FAST ? " (fast test mode)" : ""}`);
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startServer().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
