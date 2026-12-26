# Phase 1 report: UI/UX overhaul + game functionality

Starting point: the Toli Phase 2 clickable prototype. It was frontend only, with simulated players, and Ludo was "preview only", which is why it never opened. This phase replaces the simulation with a real game server, rebuilds the interface, makes Ludo fully playable and adds multiplayer racing.

## 1. UI changes
- **New look across every screen:** graphite and ivory, an electric-lime action colour, coral for live moments, Sora and Inter type, larger radii, solid "pressable" controls, and dark as the default with a light theme kept.
- **Landing:** new headline and a 3D hero scene showing real game pieces. "Create room" and a "join with code" box sit side by side, with quick chips that start a room for a specific game. Below are a live-games grid, how it works, a fair-dice note and a computer-players note.
- **Game library:** a 3D banner, category filters, and cards that open a detail sheet with how-to-play and "Create a room for X". Unbuilt games say "Coming soon" and are not buttons.
- **Create room:** remembers the game you picked, has real server errors, offers 2/4/6/8 players and an optional password.
- **Join:** a password step when the room has one, clear errors (not found, full, closed, removed, too many tries, server unreachable), and all prototype "demo codes" removed.
- **Lobby:**
  - Computer players panel: add or remove, Easy/Medium/Hard.
  - Per-game settings: Ludo 2 or 4 tokens, race laps 1–3.
  - Car picker with a 3D preview: 3 models and 8 colours.
  - In-lobby how-to-play.
  - The host no longer needs to press Ready.
- **Game frame:**
  - Help button with instructions for each game and a mute button.
  - Reactions and preset quick chat in the same place in every game, and floating reactions on the Ludo and race screens.
  - A "Starting…" screen with a countdown and a rules tip.
- **Results:**
  - Winner card with a full-screen confetti burst on the winner's phone, plus win and lose sounds.
  - Rankings with a CPU label, stats, and a "Check the dice" proof for Ludo.
  - Rematch, next game, and back to the room.
- **Navigation:**
  - A refresh or a direct `/room/CODE/...` link gets you back into the room.
  - Leaving the room page with the browser Back button shows a "You're still in room X: Return / Leave" pill.
  - Closed rooms, being removed and a lost connection each have their own screen. Nothing is blank.

## 2. Design system and fonts
See `DESIGN.md`.
- Tokens: `--bg` #171A1F, `--ink` #F5F2E9, `--accent` #D5FA57, `--coral` #FF765E. Each has a light-theme counterpart, and `--accent-text` keeps lime-coloured text readable on ivory.
- **Sora Variable** for headings, buttons and numbers; **Inter Variable** for body text. Both are self-hosted (Fontsource).

## 3. 3D and animation
- **Landing hero** (React Three Fiber): a Ludo board with tokens, a hopping token, a tumbling die with real pips on all six faces, and a kart lapping a ring road.
  - Follows the pointer softly and reframes for narrow screens.
  - Stops drawing when off screen or in a background tab, and stays still for reduced motion.
  - Lazy-loaded, with a flat fallback in low-data mode or without WebGL.
- **Game library banner:** the same scene, lazy-loaded.
- **Lobby car preview:** your exact car model and colour on a turntable.
- **Kerb Rush:**
  - The circuit: a road ribbon, coral and ivory kerbs, centre line, chequered start line with gantry, five checkpoint gates (your next one lights up lime) and 140 instanced trees.
  - The cars: low-poly karts with spinning wheels and blob shadows.
  - The view: a chase camera that pulls back with speed.
  - With no WebGL or in low-data mode, a 2D top-down view drives the same race.
- **Ludo:** a CSS 3D die that tumbles to the server's number, tokens that walk square by square with step sounds, captured tokens sliding home, a pulsing ring on movable tokens, a glow on the active yard, and a tilted board on larger screens.
- **Bundle:** Three.js (~240 KB gzipped) and the network client (~72 KB) load only when needed. The first page load is about 99 KB of JavaScript (gzipped), plus CSS and fonts.

## 4. Games repaired and built
- **Ludo: built for real.** The full rules engine lives in `packages/shared/src/games/ludo.ts`:
  - Board and movement: 4 yards, 52 shared squares, 5-square home columns.
  - Leaving the yard: you need a 6.
  - Safety and captures: start and star squares are safe; landing on an unsafe square captures every opponent token there.
  - Extra rolls: you roll again after a 6, a capture, or reaching home. Three 6s in a row forfeit the turn.
  - Passing: a roll with no legal move passes automatically.
  - Winning: first to bring all tokens home wins, and the rest are ranked by distance travelled.
  - 2 or 4 tokens each, for 2–4 seats (2 players sit opposite each other).
- **Modes:**
  - Human vs Computer (Easy, Medium or Hard).
  - Two or more real players.
  - Any mix of the two.
  - Spectators: anyone joining an in-progress match watches it.
- **Kerb Rush racing:** new; see §6.
- **Four in a Row and Quick Clash:** moved from browser simulation to the server, with computer opponents.
- **Coming soon:** Snakes & Ladders, Draw & Guess, Quiz Battle and Imposter are clearly marked. Nothing fakes a result any more.

## 5. How Human vs Computer works
- The host adds computer players in the lobby. They take a seat, are always named "… (CPU)" with a CPU badge, and are always ready.
- The server plays them through the **same `applyRoll` / `applyMove` functions** as people, so they cannot break the rules.
- They "think" for 0.7–1.5 s before each roll or move. The turn banner says "Kiran (CPU) is thinking…"; in the browser test, computer turns took 1.1–5.5 s.
- **How each level chooses a move:**
  - **Easy:** random among legal moves, but grabs a capture half the time.
  - **Medium:** scores moves (capture, getting home, leaving the yard, entering the home column, safe squares, progress) with some noise.
  - **Hard:** the same scores, plus a danger penalty for squares an opponent could hit next roll.
- **Measured strength:**

  | Matchup | Win rate |
  |---|---|
  | Hard vs Easy | 89% |
  | Medium vs Easy | 80% |
  | Hard vs Medium | 67% |

  In 300 four-computer games, no computer made a single illegal move.
- **Fallbacks:**
  - Someone who doesn't act within 25 s gets one move made for them, with a toast to the room.
  - Someone who leaves mid-match has their seat played by the computer until the end.
- **Racing computers** follow the racing line, slow down for corners by difficulty, respawn if stuck, and race at 80%, 90% or 98% of top speed.

## 6. How racing works
- **Before the race:**
  - Pick a car (Sprinter, Buggy, Rocket) and one of 8 colours, with a live 3D preview. All cars drive the same.
  - Up to 8 racers, people and computers. The host sets 1–3 laps.
  - The grid order is shuffled each race.
- **The race:**
  - 3-2-1-GO countdown with beeps, timed by the server clock.
  - The car accelerates, brakes, reverses and steers, with grip that falls off at speed. Grass is slow, and a hard boundary stops corner-cutting through the infield.
  - Checkpoints must be crossed **in order**; driving backwards over the line doesn't count.
  - Cars bump into each other.
- **The screen during a race:**
  - Live position, lap and race timer, plus a minimap and a standings list.
  - "Wrong way" and "Off the road" warnings, and a Reset button (or the R key).
- **Finishing:**
  - Once the first car finishes, everyone else has 25 s to cross the line.
  - You see your finishing place and time.
  - Results show times for finishers, "DNF · lap n/N" for the rest, the winning time and the fastest lap.
- **Who decides what:**
  - The server runs physics at 30 Hz and sends snapshots 15 times a second.
  - Phones send only controls; any extra fields are ignored.
  - Your own car is predicted immediately and corrected by replaying controls the server hasn't confirmed yet. Other cars are interpolated.
- **Controls:** big touch pedals and steer buttons, each tracking its own finger. On a keyboard: arrows or WASD, with Space to brake.
- **Sound:** a Web Audio engine note follows your speed, with countdown beeps and a lap chime. One global mute covers everything.

## 7. Files
- **New:** `apps/server/**` (server, rooms, game controllers, HTTP API, rate limiting, end-to-end socket tests), `packages/shared/**` (Ludo rules and bots, race physics and bots, Four in a Row, room codes, protocol), `apps/web/src/room/{ColyseusRoomClient,LazyRoomClient}.ts`, `apps/web/src/games/ludo/*`, `apps/web/src/games/race/*`, `apps/web/src/three/*`, `apps/web/src/lib/sound.ts`, `tests/e2e.py`, `scripts/dev.mjs`, `README.md`, `DESIGN.md`.
- **Rewritten:** `styles/index.css`, `room/types.ts`, `room/RoomProvider.tsx`, `data/games.ts`, `screens/{Landing,GameLibrary,Lobby,GameScreen,RoomGate}.tsx`, `design/GameCard.tsx`.
- **Updated:** `App.tsx`, `index.html`, `lib/{router,strings}.ts`, `design/{Button,Icon,primitives,GameArt}.tsx`, `screens/{CreateRoom,JoinRoom,GuestEntry,Results,PartyMode,layout}.tsx`, `games/fourInARow/FourBoard.tsx`, `games/quickClash/ClashPad.tsx`.
- **Removed:** the in-browser simulation (`room/demo/DemoRoomClient.ts`), demo controls, the states gallery, the design-system page, Ludo/Draw/Quiz "previews", the old prototype tests and report.

## 8. Bugs fixed
- **Ludo and other preview games never opened:** they had no game logic. Ludo is now complete, and the unbuilt games are labelled "Coming soon" instead of opening a fake round.
- **Multiplayer was simulated in the browser:** it now runs on a real server, so separate browsers and phones play together.
- **Dead links and buttons:** prototype-only routes (`/states`, `/design`) and demo actions are gone, and every card either works or says "Coming soon".
- **Refresh or direct link to a room screen bounced you to the join page:** it now reconnects you to your seat.
- **Browser Back left you seated in a room with no way back:** you now get a "Return to room" pill.
- **Players were told about their own arrival:** "You joined" and "back" toasts no longer go to the person themselves.
- **Lobby layout:** the computer-player badge overflowed its card; Ludo yard name tags covered the tokens; race controls overflowed narrow phones; the hero 3D scene clipped at its edges.
- **Console errors:**
  - A join attempt for a missing room produced a console error: codes are now checked over HTTP first.
  - A password-protected room produced a console error on the first join attempt: the password is now asked for first.
- **Large first download:** three.js and the network client were in the main bundle (1.46 MB). They are now split out, and the first load is ~99 KB of gzipped JavaScript.

## 9. Testing

**Unit and server tests:** `npm test`, all passing.
- **34 automated tests:**
  - 27 rules, physics and bot tests.
  - 7 server tests that start the real server and connect separate WebSocket clients: create and check codes, password and full rooms, host-only start and host hand-over, out-of-turn rejection with server-only dice, a whole Ludo match against a Hard computer with the dice seed verified, a two-person-plus-computer race decided by the server, and reconnecting with a token after a drop.

**Browser acceptance:** `tests/e2e.py`, Chromium headless, with SwiftShader WebGL for 3D. Every player is a separate browser context on the real server. Result: **10/10 groups passed, 0 console errors.**

| # | Check | Result |
|---|---|---|
| 1 | Homepage loads | ✅ 3D hero canvas renders; both actions work |
| 2 | Every game card responds | ✅ 4 live cards open their sheet and create a room; 4 "Coming soon" cards are not buttons |
| 3 | Ludo opens without errors | ✅ |
| 4 | A full Ludo match can be completed | ✅ Person (clicking the dice and tokens) vs Hard computer to the results screen; sha256(seed) matched the commitment shown during play |
| 5 | Human vs Computer works | ✅ (same run as 4; computer "thinking" took 1.1–5.5 s per turn) |
| 6 | Computer follows Ludo rules | ✅ 300 simulated four-computer games with no illegal move; computers go through the same server validation as people |
| 7 | Racing opens without errors | ✅ |
| 8 | Several players join the same race room | ✅ 3 real players (desktop, phone portrait, phone landscape) |
| 9 | Race controls work | ✅ keyboard and touch pedal: 75 and 67 km/h; the idle player stayed at 0; three different positions |
| 10 | Race results and winner | ✅ Server ranking: winner time, DNFs for the rest |
| 11 | Rematch works | ✅ Both players moved straight into the new race |
| 12 | Back navigation works | ✅ Host "Back to room" moves everyone to the lobby; browser Back offers "Return to room" |
| 13 | Mobile layout | ✅ No horizontal overflow at 360 px on home, games, join, lobby and Ludo; the die is ≥44 px |
| 14 | No blank screens | ✅ Refresh mid-game keeps your seat; a direct /play link asks for a name and then watches; closed and unknown codes explain themselves |
| 15 | No console errors | ✅ 0 across all runs |

Also checked: Four in a Row and Quick Clash play to results against the server; light theme; the no-WebGL 2D race on a phone.

## 10. Limitations

**Multiplayer reach**
- **Same machine only:** multiplayer was tested with separate browsers against a local server. It was **not** tested over a real mobile network or on physical phones. Race prediction and correction were tested only at localhost latency. At high ping, expect small corrections, especially after collisions (bumps aren't predicted on the phone).
- **One server process:** rooms, rate limits and code reservations are in memory, so a restart ends all rooms and you can't run several instances without Redis (see README).
- **Not deployed:** nothing was deployed.

**Browsers and rendering**
- **Chromium only:** Safari and Firefox were not run.
- **3D was software-rendered:** SwiftShader was used, so real GPU frame rates on low-end phones are not measured.
- **Sound unheard:** sounds are generated live and were not listened to in headless tests.

**Game design**
- **Race fairness:** the server owns positions and laps, but it can't stop a modified client from sending perfect controls.
- **Race computers** follow a fixed racing line; they don't overtake deliberately.
- **Game modes:** Ludo has no online-only ranking or saved stats.
- **Unbuilt games:** Snakes & Ladders, Draw & Guess, Quiz Battle and Imposter are not built.

**Identity and language**
- **Guests only:** guests are per browser tab, and there are no accounts.
- **Hindi is partial:** it covers the entry path; new game screens are English.

**Code hand-off**
- **No git:** no git commit or push was made. The code is delivered as a zip to be committed by the maintainer.

Phase 1 stops here. Phase 2 will begin only on new instructions.

---

## Addendum: Wildcard name and opening screen
- **Renamed to Wildcard:** wordmark, a new card-and-star logo and favicon, page titles, and the invite text ("Join my Wildcard room").
- **New opening screen:** the taxiing-jet scroll scene, added at `apps/web/src/components/ui/taxiing-jet-steps.tsx`.
  - The copy is Wildcard's: "From room code to take-off", with the steps Create, Invite and Play.
  - Create room and Join room buttons stay on screen the whole time.
  - The header floats over the scene.
  - The 3D games hero follows below it.
- **Setup:** added the `@/` import alias and the `components/ui` folder, and installed `@fontsource/hanken-grotesk`, `@fontsource/instrument-serif` and `@fontsource/figtree`.
- **Fixes while adding it:**
  - The page wrapper used `overflow-x: hidden`, which stops a scene from staying pinned while you scroll. It now uses `overflow-x: clip`.
  - The component's own `--accent-ink` colour variable clashed with the app's, so it was renamed to `--tjs-accent-ink`.
- **Tests:** all tests still pass (34 unit/server, 10/10 browser checks, 0 console errors).
