# Wildcard

Browser party games for friend groups. Make a room, share the 6-character code or link, and play together live: **8 Ball Pool** (real cue-ball physics, singles or doubles), **Ludo**, **Kerb Rush** (3D racing: six long routes, three short circuits, eight cars), **Rust Rumble** (ram other trucks, knock their scrap loose and hold the most when time runs out: a shipyard hall, a scrapyard and a ship's deck), **Sky Rush** (a 12 km air race down a wild river, pure speed or with guns, past waterfalls and sharks), **Wild** (Wildcard's own card game for 2 to 8, with new house rules every round), **Carrom**, **Snakes & Ladders**, **Quiz Battle**, **Imposter**, **Four in a Row** and **Quick Clash** (Draw & Guess is planned next). You can add computer players when friends are short.

**Arcade:** a game library (`#/games`) that asks how many of you there are, with search and your own saved, favourite and recent games first, a detail page for every game, **Sky Rush** alone on your device (speed race or armed race), and five games you can also play alone: **Terrace Dash**, **FreeCell** (with a daily deal), **Memory Match**, **Tile Trio** and **Mini Golf**. In a room or a Game Party they become challenge rounds: everyone plays the same seeded challenge and the server replays each result before ranking it. See `ARCADE_REPORT.md`.

**How to Play:** every game explains itself: goal, rules, how to win, the controls drawn on a small phone or as keys, special things and playing with friends. The button is on the game page, in the lobby, in the game and on the pause card. All of it is data in `apps/web/src/data/guides.ts`; a new game needs an entry there or the project does not compile.

**Every round is different, and harder:** when a room plays a game again it gets another map, board, layout or set of challenges. Tile Trio, Memory Match and FreeCell have levels when you play alone.

**Game Party:** build a playlist of 2–6 games, play them all in one room, and crown a champion. If a game has fewer seats than friends, a different friend rests each time and gets their own average points, so five friends can play Race, Carrom and Ludo together. The last game counts double. See `docs/redesign/PHASE_4_REPORT.md`.

There's no app and no sign-up. A real game server runs every match: dice, turns, race positions and results are decided on the server, never in the browser.

## What's in here

```
apps/web        React 19 + Vite + Tailwind 4 web app (three.js for the 3D race)
apps/server     Game server: Colyseus 0.18 rooms + Express HTTP API
packages/shared Game rules, physics and the client/server protocol, used by both
tests/e2e.py    Browser acceptance tests, Phase 1 (Playwright, several real players)
tests/e2e_phase2.py  Browser acceptance tests, Phase 2 (homepage, Game Party, new games)
tests/e2e_arcade.py  Browser acceptance tests, Arcade (library, detail pages, solo games, challenge rounds)
tests/e2e_mobile_pool.py  Mobile gameplay at 320–457 px, landscape, tablet, desktop; 8 Ball Pool solo, vs computer, online
tests/e2e_home.py      Homepage: 13 checks (every way to start, moving background, readable words, glow cards, fallbacks, phones, Hindi)
tests/e2e_games.py     Phase 5: Quick Clash, two-dice Snakes & Ladders, best of three, circuits, golf courses, double points, Kerb Rush buttons
tests/e2e_kerb_rush.py  Kerb Rush: bumps felt on both phones, reversed circuits, automatic gas, every long route, cars that are remembered, and time trials driven to the finish against a ghost: 10 checks (needs both servers, about 15 minutes)
tests/e2e_phone_controls.py  Kerb Rush on a phone: turning it sideways, the four buttons and every mix of them, tilt, hold to drive, drag, permission, lesson, menu (touches and sensor are simulated): 16 checks
tests/e2e_boards.py    Ludo, Snakes & Ladders and Four in a Row boards: pawns on the right squares, falling discs, plain fallback: 5 checks
tests/e2e_cards.py     Memory Match, Tile Trio and FreeCell: whole games, cards and tiles in their places, the finish, a phone held sideways, plain fallback: 7 checks
tests/e2e_levels.py    Levels in the solo games, what changes when a room plays again, all ten Quick Clash challenges, the Quiz stage and the Imposter table: 11 checks
tests/e2e_wild.py      Wild: a whole match, hidden hands, refused cards, a reload, six screen sizes, big hands, rematch, Game Party: 8 checks (needs both servers)
tests/e2e_sky.py       Sky Rush: alone (speed race, armed race), the sound of every contact, sharks, two friends in one room, a reload, six screen sizes, rematch, Game Party: 9 checks (needs both servers)
tests/e2e_howto.py     How to Play: every game's guide on a phone and a laptop, in the lobby, in the game, held sideways, and games that wait while you read: 6 checks
tests/e2e_glass.py     Glass panels: real blur, readable text on every page, none in running games: 6 checks
tests/e2e_rumble.py    Rust Rumble: against computers, two friends in a room, six screen sizes, Game Party, library and settings: 6 checks
tests/e2e_golf3d.py    Mini Golf in 3D: the three courses, dragging to putt, a whole hole, the flat fallback, ten visits: 6 checks
tests/e2e_terrace_dash.py  Terrace Dash: swipes, first-run tips, goals, today's run, 3D at four sizes, simple view: 8 checks
tests/e2e_party.py     Rooms and Game Party: five real browsers finish Kerb Rush, Carrom and Ludo in one party
tests/e2e_platform.py  Phase 1 gate: rooms, lobby, host transfer, kick, closing, reconnection, 4 real browsers
tests/e2e_phase2_final.py  Phase 2 gate: Pool 1v1 and 4-browser doubles, Carrom singles/doubles, every game at 11 viewports, Carrom replay speed, Quiz/Imposter fit, notices, Kerb Rush pedals at speed, badges on the results screen, screenshots
tests/pool_coach.ts   Test helper for the Pool browser tests (suggests a shot from the public table state)
tests/repro_phase1.py, repro_carrom_replay.py, repro_race_pedals.py, repro_results_notices.py, viewport_compare.py, before_after_visual.py
                      Reproductions that run unchanged against any build (old or new), so a bug can be shown before and after its fix
tests/compose_before_after.py  Side-by-side before/after images (docs/screenshots/fixes/)
tests/check_fixes_present.py   Checks that every fix in docs/ISSUE_LEDGER.md is in the source (52 checks)
tests/capture_posters.py  Rebuilds every game cover from real gameplay (apps/web/public/posters)
tests/capture_share_image.py  Rebuilds the link preview picture
scripts/dev.mjs Runs server and web together in development
```

## Naming

The product is **Wildcard**. Internal package names (`@toli/shared`, `@toli/web`, `@toli/server`) and browser storage keys (`toli.*`) keep their original prefix so existing sessions and imports don't break. Rename them in one pass later if you want.

## Homepage

Three screens, and each one starts a game: play with friends, play solo or a room code, with every game passing by; a few games for the situation you're in; and a Game Party ready to play.

The two moving backgrounds are small WebGL shaders (`design/shaders.ts`, drawn by `design/ShaderCanvas.tsx`) with no 3D library and no pictures. They stop off screen, lower their resolution on slow devices and then stand still. Reduced motion and low-data mode get one still frame, and without WebGL the background is plain dark. The headline (`design/HeroTitle.tsx`) uses the font's own weights, and the lit card edges are in `design/Glow.tsx`.

## Requirements

- Node.js 20 or newer (tested on Node 22)
- npm 10 or newer
- Optional, for the browser tests: Python 3.10+ with Playwright (`pip install playwright`) and Google Chrome or Chromium

## Run it locally

```bash
npm install
npm run dev
```

- Web app: http://localhost:5173
- Game server: http://localhost:2567 (the web app finds it automatically in development)

To test multiplayer on one computer, open the room link in a second browser or in a private window. Each tab is its own player. To test on phones on the same Wi-Fi, open `http://<your-computer's-IP>:5173`.

## Production build (one process serves everything)

```bash
npm install
npm run build          # builds apps/web/dist
PORT=8080 npm start    # serves the web app AND the game server on port 8080
```

Behind a reverse proxy (Nginx, Render, Railway, Fly.io), forward WebSocket upgrades as well as normal HTTP, and set `TRUST_PROXY=1` so rate limits see real client IPs. The server keeps rooms in memory, so run **one instance** (see "Scaling" below).

### Environment variables

| Variable | Where | Default | Meaning |
|---|---|---|---|
| `PORT` | server | 2567 | Port for HTTP and WebSockets |
| `TRUST_PROXY` | server | off | Set to `1` behind a proxy |
| `WEB_DIST` | server | `apps/web/dist` | Folder of the built web app to serve |
| `CREATE_LIMIT` | server | 12 | Rooms one IP may create per 10 minutes |
| `CHECK_LIMIT` | server | 60 | Code checks per IP per minute |
| `MISS_LIMIT` | server | 25 | Wrong codes per IP per 10 minutes before it's blocked |
| `PLAY_LIMIT` | server | 60 | Solo games one IP may report per 10 minutes (only a play counter) |
| `TOLI_FAST` | server | off | `1` = quick computer turns and countdowns. **For automated tests only.** |
| `VITE_SERVER_URL` | web build | same origin | Game server URL if the web app is hosted elsewhere |
| `SITE_URL` | web build | Vercel's own address | Full address of the site, used for the picture in link previews. Not needed on Vercel |

## Tests

```bash
npm test             # rules, physics, scoring, bots (102 tests) + real-server tests with socket clients (31 tests)
npm run typecheck    # all three packages
```

Browser acceptance tests start from a build and need two servers:

```bash
npm run build
PORT=2567 npm start &
PORT=3100 TOLI_FAST=1 npm start &
python3 tests/e2e.py --chrome "$(which google-chrome)"         # Phase 1: 10 checks
python3 tests/e2e_phase2.py --chrome "$(which google-chrome)"  # Phase 2: the 23 required checks + extras
python3 tests/e2e_arcade.py --chrome "$(which google-chrome)"  # Arcade: 14 checks
python3 tests/e2e_mobile_pool.py --chrome "$(which google-chrome)"  # Mobile + 8 Ball Pool: 11 checks
python3 tests/e2e_platform.py      # Phase 1 gate: 16 checks with separate real browsers
python3 tests/e2e_home.py          # Homepage: 13 checks
python3 tests/e2e_layout.py        # Layout: every element fits the screen from 320 px up, contrast, one-press party create, phone tab bar, text size, hand of games, slow server, link preview: 11 checks
python3 tests/e2e_phase2_final.py  # Phase 2 gate: 12 checks (four-browser Pool doubles, strict viewport sweep, screenshots, F8–F12)
```

For the gate suites, start the servers with a raised room-creation limit, since they create many rooms:
`CREATE_LIMIT=1000 CHECK_LIMIT=1000 MISS_LIMIT=1000 PLAY_LIMIT=1000 PORT=3100 TOLI_FAST=1 npm start` (and the same on 2567 without `TOLI_FAST`).

Development workflow, audits and acceptance gates: `docs/MASTER_DEVELOPMENT_ROADMAP.md`, `docs/PHASE_1_2_AUDIT.md`, `docs/PHASE_1_ACCEPTANCE.md`, `docs/PHASE_2_ACCEPTANCE.md`, the per-issue record `docs/ISSUE_LEDGER.md`, the device and browser test plan `docs/COMPATIBILITY_TESTING.md`, and the handover report `docs/FINAL_HANDOVER_REPORT.md`.

```
python3 tests/capture_posters.py   # optional: re-capture the game covers after a game's look changes
```

8 Ball Pool's physics, rules and computer players are in `packages/shared/src/games/pool.ts` (constants and the reasons for them are in its header comment). See `MOBILE_AND_POOL_REPORT.md`.

Screenshots go to `tests/shots/`, `tests/shots-phase2/`, `tests/shots-arcade/` and `tests/shots-mobile/`.

## How multiplayer works

- **Rooms.** `POST /api/rooms` creates a room. The server chooses the code: 6 characters from 31 unambiguous ones, drawn with `crypto.randomInt`. A closed room's code is not reused for 24 hours. `GET /api/rooms/:code` explains why a code can't be joined (`not_found`, `full`, `expired`, `bad_code`, `rate_limited`). Both endpoints are rate-limited per IP.
- **One Colyseus room per code.** Each phone gets its own copy of the room state (with "you" marked) as a `state` message and sends back only intentions such as `ludo.roll`, `ludo.move`, `race.input` and `ready`. The server validates every message with zod and checks whose turn it is.
- **Ludo.** The server rolls the dice: a secret seed is committed (SHA-256) before the first roll, and rolls come from HMAC-SHA256. The seed is revealed at the end so anyone can check every roll. A turn timer (25 s) auto-plays for someone who is away.
- **Racing.** Phones send throttle, brake and steering about 30 times a second. The server simulates every car at 30 Hz, checks that checkpoints are passed in order, counts laps, ranks positions and decides the finishing order. Clients predict their own car and replay unconfirmed inputs when the server answers. Other cars are drawn about 110 ms in the past, smoothed between snapshots.
- **Snakes & Ladders** uses the same fair dice as Ludo. **Carrom** physics is shared, deterministic code: the server runs the shot, and every phone replays the same shot to animate it. **Quiz Battle** keeps the right answer on the server until the question closes. **Imposter** roles live only on the server and in each player's own `secret` field.
- **Game Party.** The server checks the playlist (2–6 unique, live games in which at least half the group can play), runs the games in order in the same room, turns places into Party Points, and plans who rests, and computes the standings, tie-breaks and awards (`packages/shared/src/party.ts`). Clients can't send points.
- **Computer players** are run by the server through the same rule functions as people. They are always labelled "(CPU)" and pause visibly to "think".
- **Reconnects.** A dropped player's seat is held for 45 s, and a refresh reconnects with a session token. After that, the per-tab guest id finds the seat again. If someone leaves mid-match, the computer finishes their seat.

## Scaling

Rooms, rate limits and code reservations live in one process's memory. To run more than one instance, use Colyseus's Redis presence and driver, move the rate limiter and code registry to Redis, and route by room id.

## Git

This code is meant to be committed by the maintainer. Nothing here was committed or pushed automatically.

## Made by

Divyansh
