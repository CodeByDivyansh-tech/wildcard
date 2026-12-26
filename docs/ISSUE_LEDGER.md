# Issue ledger: Phase 1 and Phase 2

Every issue from `PHASE_1_2_AUDIT.md`, plus the ones found while repairing them, with how it was reproduced, its root cause, the fix, the exact files changed, the regression test, and how far it has been verified.

## How the work was checked

- **The old build, side by side.** The last delivery before this work (`wildcard-pool`, 19 Dec 12:21) was unpacked next to the current code and run on its own ports (2667 and 3200). Every reproduction ran against **both** builds in the same way, so "before" means the bug as a person met it, not a reading of the code.
- **Reproductions that need no new hooks.** `tests/repro_phase1.py`, `tests/repro_carrom_replay.py`, `tests/repro_race_pedals.py`, `tests/viewport_compare.py` and `tests/before_after_visual.py` use only what both builds render (names on tiles, visible text, aria labels). A failure caused by a missing test hook was never counted as a reproduction.
- **New server tests were run against the old server code too.** Each one fails there for the bug's own reason, and passes on the current code.
- **Before/after screenshots** for every visual fix are in `docs/screenshots/fixes/` (46 side-by-side images). Most pairs are the same scenario on the old build and the final build. Exceptions, each labelled in its title: `scroll-quiz-*` and `scroll-imposter-room-*` compare with the build just before that fix, and `results-badges-desktop` uses an earlier Carrom doubles capture as its "before".

### Verification levels used below

| Mark | Meaning |
|---|---|
| **I** | Implemented |
| **A** | Tested automatically (unit or server tests with socket clients) |
| **B** | Tested with real, separate browser clients (one browser context per person) |
| **V** | Visually reviewed (before/after screenshots looked at, not just measured) |
| **N** | Not yet verified |

## Phase 1: rooms, lobby, reliability

| # | Issue | Reproduced on the old build | Root cause | Fix | Files changed | Regression test | Status |
|---|---|---|---|---|---|---|---|
| 1.17 | The same person in a second tab got a second seat | P1: the host saw **"Bilal" and "Bilal 2"** for one person | Guest id kept in `sessionStorage`, so every tab was a new identity | Guest id in `localStorage` (one per browser); reconnection token stays per tab | `apps/web/src/room/ColyseusRoomClient.ts` | Server: "one seat per person…"; browser R6; repro P1 | I A B V |
| 1.4 | The older tab of a duplicated tab was misled | P2: the older tab said **"Connection lost. We couldn't reconnect in time"** and offered "Rejoin", which would take the seat back. (The audit called it "stranded"; the real symptom is a false message) | The server dropped the older connection with no reason, so the client assumed a network failure | Server tells the older tab `closed: "elsewhere"` and closes it with code 4002; the client shows "This room is open in another tab" | `apps/server/src/PartyRoom.ts`, `packages/shared/src/protocol.ts`, `apps/web/src/room/ColyseusRoomClient.ts`, `apps/web/src/screens/RoomGate.tsx` | Server: "one seat per person…" (expects 4002); browser R6; repro P2 | I A B V |
| 1.18 | A drop soon after joining never reconnected | P5: guest offline 3 s, one second after joining: still **"Connection lost"** 40 s later | Colyseus SDK default `minUptime` 5000 ms: it does not try to reconnect a room joined less than 5 s ago | `minUptime = 0`, `maxRetries = 20` (covers the 45 s seat window) | `apps/web/src/room/ColyseusRoomClient.ts` | Browser R9, R12, R15; repro P5 | I B V |
| 1.6 | Remove a player: one tap, no confirmation, small target; silent mid-match | P4: **27–32 px** ✕; one tap removed Chitra with no confirmation. Old code: `if (!target ‖ !lobby) return;` ignored a mid-match kick without a word | ✕ called `kick` directly; the server had no refusal for the in-match case | 40 × 40 px options button; a sheet with "Remove from the room" and a confirmation; the server refuses in a match with "You can remove people between games" | `apps/web/src/screens/Lobby.tsx`, `apps/server/src/PartyRoom.ts` | Server: "a kick during a match is refused out loud…" (new; fails on the old code); browser R5; repro P4 | I A B V |
| 1.5 | The host couldn't hand over the role | P6: no "make host" anywhere | Not built | `transferHost` message (host only, to an online person), menu item "Make Chitra the host" | `apps/server/src/PartyRoom.ts`, `apps/server/src/messages.ts`, `packages/shared/src/protocol.ts`, `apps/web/src/screens/Lobby.tsx` | Server: "the host can hand over the role and close the room…"; browser R4; repro P6 | I A B V |
| 1.7 | The host couldn't close the room for everyone | P6: no such control | Not built | `closeRoom` (host only): everyone sees "The host closed this room", code retired, close code 4003 | `apps/server/src/PartyRoom.ts`, `apps/server/src/messages.ts`, `apps/server/src/types.ts`, `packages/shared/src/protocol.ts`, `apps/web/src/screens/Lobby.tsx`, `apps/web/src/screens/RoomGate.tsx`, `apps/web/src/room/ColyseusRoomClient.ts`, `apps/web/src/screens/layout.tsx` (test id on Leave) | Server test above; browser R13, R16 | I A B V |
| 1.19 | Closing a room with people connected crashed the server | Server tests on the **old** code: 12 unhandled `Error: disposing` from `onDrop` during an ordinary server shutdown. **Correction:** the audit said my close-room feature introduced this. It was already in the old code; close-room made it reachable in normal play | `onDrop` called `allowReconnection` while the room was being disposed; the rejection escaped | Drops and leaves ignored once a room is closing; each client sent away with 4003 before dispose; the hold can't throw | `apps/server/src/PartyRoom.ts` | Server: "closing a room mid-match with several people never takes the server down"; browser R16 (close while a guest is offline, then a new room is created and joined on the same server) | I A B |
| 1.3 | Full-room wording | **Not reproduced as described.** Both an invite link and an address-bar link take a newcomer to the join screen, not the "Someone took your seat" screen. That screen is reached by a returning player, for whom the old text was accurate. The audit overstated this | — | The RoomGate text was made neutral ("Every seat is taken…"), which is right for both cases | `apps/web/src/screens/RoomGate.tsx` | Browser R7 | I B |
| **1.20** (new) | The full-room message gave a wrong number and impossible advice | P3: a **2-seat** room said **"full (8 players). Ask the host to raise the limit"**, by both links. No host control exists for raising a limit | `JoinRoom.tsx` hard-coded `max: 8`; the server's "full" reply carried no seat count | The server sends `maxPlayers` with "full"; the message reads "All 2 seats in room … are taken. Ask the host to free one, or start your own room." (English and Hindi) | `packages/shared/src/protocol.ts`, `apps/server/src/index.ts`, `apps/web/src/room/types.ts`, `apps/web/src/room/ColyseusRoomClient.ts`, `apps/web/src/screens/JoinRoom.tsx`, `apps/web/src/lib/strings.ts` | Server: "enforces full rooms…" now expects `maxPlayers: 2` (fails on the old code); browser R7 now requires "All 2 seats" and rejects "raise the limit"; repro P3 | I A B V |
| 1.16 | Room-creation limit (12 per address per 10 min) | The server test file itself hit it: its 13th room came back `rate_limited`, which surfaced as the misleading "Must provide a room name" | The test helper ignored a refused creation | The helper now fails loudly with the server's reason; the test server's limit is 40, and a **new test checks the limit still refuses** past it | `apps/server/src/server.test.ts` | Server: "one address creating rooms past the limit is refused…" | I A |
| 1.8, 1.10–1.15 | Evidence gaps (host drop, lobby sync, four real players, bad input, drop and return, leaver, rematch) | No code defect | — | Real-browser checks added | — | Browser R2, R3, R8–R12, plus **R15** (host drops mid-match, returns, identical boards, 4 more rolls, still host) | B |
| 1.1, 1.2, 1.9 | Codes, joining, cleanup | No problem found | — | — | — | R1, R2, R7 | B |

## Phase 2: the existing experience

| # | Issue | Reproduced on the old build | Root cause | Fix | Files changed | Regression test | Status |
|---|---|---|---|---|---|---|---|
| 2.1 | A challenge round waited for the clock | Server tests on the old code: both **time out with the round still PLAYING** | No "everyone is in" check after an invalid result; a leaver stayed "playing" | `endIfAllIn()` after every result and on presence; leavers marked "Left the room" | `apps/server/src/games/challenge.ts` | Server: two tests in `arcade.test.ts` (fail on the old code) | I A |
| 2.2 | Challenge rounds were described as verified | Screenshots: old builder and round said only "Challenge round" | Seeded rounds can't prove a person played | Labelled **casual** in the round, the builder and the detail page; Memory labelled "cards stay on the server" | `packages/shared/src/games/challenge.ts`, `apps/web/src/games/arcade/ChallengeView.tsx`, `apps/web/src/party/PartyBuilder.tsx`, `apps/web/src/screens/GameDetailPage.tsx` | Visual pairs `party-builder-runner-*`, `detail-runner-full-desktop`, `challenge-runner-phone` | I V |
| **2.2a** (regression from my 2.2 fix) | The fairness note made the first 6-second preview twice as tall; the game area then jumped while you were already running | Seen in the visual review of `challenge-runner-phone` | The note was shown whenever the panel was open, including the automatic preview | The note appears only when the player taps to open the panel; the automatic preview is the goal alone, as before | `apps/web/src/games/arcade/ChallengeView.tsx` | Visual pair `challenge-runner-phone` | I V |
| 2.5 | Carrom looked like a prototype | Screenshots `carrom-board-*` | Flat drawing | Wood frame, plywood, markings, pockets, shaded coins | `apps/web/src/games/carrom/carromArt.ts` (new), `apps/web/src/games/carrom/CarromView.tsx` | Visual pairs; browser F3/F4 play full matches on it | I B V |
| 2.6 | Carrom replay speed depended on the screen's refresh rate | Old build, same opening shot: **4.15 s at 30 Hz, 2.41 s at 60 Hz, 1.32 s at 120 Hz** (3.1×) | One replay frame per `requestAnimationFrame` | Time-based frame index (60 frames per second of real time). The view now reports its replay progress (`data-replay="frame/total"`) for tests | `apps/web/src/games/carrom/CarromView.tsx` | **F8** measures replay frames per real second at 30, 60 and 120 Hz and requires 50–70 at every rate (a frame-counted replay would give 30, 60 and 120) | I B |
| 2.9 | No match history in a room | Screenshot `room-history-*`: no list after a match | Not built | Last 10 matches kept on the server while the room is open, shown in the lobby and labelled | `apps/server/src/PartyRoom.ts`, `apps/server/src/types.ts`, `packages/shared/src/protocol.ts`, `apps/web/src/screens/Lobby.tsx` | Visual pair; F6 screenshot | I B V |
| 2.10 | Layout at small and odd sizes | `viewport_compare.py`, old build: **4 combinations with controls cut off** (FreeCell 320×568 and 360×740, Kerb Rush 320×568, Rooftop Run 844×390) **and 14 that had to scroll inside the game area**. **Correction:** my Phase 2 report said "20 of 187 failed"; the measured number on the old build is 4 + 14 = 18 | Per game: toolbar didn't wrap; pedals too big under 360 px; boards not fitted to the space; answer grid one column in landscape; StageCard didn't shrink | FreeCell toolbar wraps; smaller pedals under 360 px; Memory, Tile Trio and Four in a Row boards inside `FitBox`; Quiz 4-column answers in short landscape; Quick Clash pad flexes; StageCard compacts | `apps/web/src/games/arcade/FreeCellGame.tsx`, `apps/web/src/games/race/RaceView.tsx`, `apps/web/src/games/arcade/MemoryGame.tsx`, `apps/web/src/games/arcade/TilesGame.tsx`, `apps/web/src/screens/GameScreen.tsx`, `apps/web/src/screens/ArcadePlay.tsx`, `apps/web/src/games/quiz/QuizView.tsx`, `apps/web/src/games/quickClash/ClashPad.tsx`, `apps/web/src/design/GameShell.tsx` | **F5**, now strict: inner scrolling also fails. Final build: 187 combinations, 0 cut off, 0 scrolling. 14 `viewport-*` pairs | I B V |
| **2.16** (open item → fixed) | Quiz Battle always scrolled inside the game area on short screens | Measured on 8 questions per size: **needed 779–839 px in 507** (375×560) and **362–410 in 333** (844×390). **Correction:** my Phase 2 report said it depended on question length; it overflowed for every question, and the sweep had only noticed when a button was pushed off | Portrait: the Scores list (245 px) sat under the answers. Landscape: the main column (category, padded question card, answers, status) was taller than the space | Below 768 px wide or 600 px tall: scores as a one-line strip at the top; 2 × 2 answers on short portrait screens; tighter question card on short screens. Side panel kept where there's room | `apps/web/src/games/quiz/QuizView.tsx` | **F9**: quiz on several questions at all 11 sizes, the game area must not scroll and no answer may leave the screen. Fixed build: needed = available (507/507, 333/333) | I B V |
| **2.17** (open item → fixed) | Imposter scrolled inside the game area | Measured: **needed 722–742 px in 507–515** (portrait) and **447–455 in 333** (landscape) | Player list (347 px for 4) stacked under everything, one column | Two-column player list; in short landscape the list sits beside the role card; result shown above the list; tighter on short screens. The list scrolls **on its own** only when there are many players (up to 12), so the role card, timer, clue box and Skip vote never leave the screen | `apps/web/src/games/imposter/ImposterView.tsx` | **F9**: Imposter with 4 players (nothing may scroll) and 12 players (only the list may), at all 11 sizes, every phase seen | I B V |
| 2.11 | Visual review | Pairs `detail-pool-*`, `ludo-pieces-*`, `lobby-names-*`, `doubles-results-desktop` | Category tint on the detail hero; flat Ludo tokens; 4-across lobby tiles cut names; doubles shown as **"Joint winners: Kiran (CPU) & Arjun (CPU)"** (seen on the old build) | Neutral hero; shaded tokens; 3-across tiles; team headline "Your team wins!" / "A & B win!" | `apps/web/src/screens/GameDetailPage.tsx`, `apps/web/src/games/ludo/LudoBoard.tsx`, `apps/web/src/screens/Lobby.tsx`, `apps/web/src/screens/Results.tsx` | F1 (four browsers see "Bilal & Dev won"); visual pairs | I B V |
| **2.11a** (incomplete fix) | Names were still cut at 1280 px ("Chitra Venk…") after the 3-across change | Visual review | One-line `truncate` in a tile with about 100 px for text | Names wrap to a second line (guest names are at most 16 characters); full name on hover; options button darker | `apps/web/src/screens/Lobby.tsx` | Visual pair `lobby-names-1280` | I V |
| **2.11b** (new) | Results "Winner" card cut team names ("White · Asha & Mee…") | Visual review | One-line `truncate` on stat values | Values wrap to two lines; full value on hover | `apps/web/src/screens/Results.tsx` | Visual pair `doubles-results-desktop` | I V |
| **2.14** (new) | "Kiran (CPU) joined" notices stacked over the turn banner and timer at the start of every Quick Start game | Both builds: `carrom-board-phone` and `ludo-pieces-phone` show three notices covering "Your turn · White" and the turn timer | Every computer player's join raised a notice, including those Quick Start adds for you | No notice for computer players (they appear in the player list as they're added); people joining still get one | `apps/web/src/App.tsx` | **F10**: no "(CPU) joined" during the first 4 s of Quick Start or after Add computer; "Isha joined" still shown | I B V |
| **2.15** (new) | Kerb Rush: the Gas pedal was pushed off screen while driving | `repro_race_pedals.py`, old build with Gas held: **off screen at 360, 420 and 430 px wide** (right edge 366.8 and 434.8) | The speed readout sat between the pedals and grew with the digits: 63 px at "9 km/h", 71 px at "10 km/h", so the row overflowed | On phones (under 640 px) speed and Reset sit above the pedals (as they already did under 360 px); the readout has a fixed width | `apps/web/src/games/race/RaceView.tsx` | **F11**: 10 phone sizes × 16 samples while accelerating; no pedal may leave the screen. Fixed build: none off screen | I B V |
| **2.18** (handover) | Achievement notices covered the results | Old build (Four in a Row, two real browsers, `tests/repro_results_notices.py`): on a phone the notice "Achievement: First Victory…" sat over the "You win!" card; on desktop, two stacked notices covered the Queen, Shots and Fouls stat cards (Carrom doubles) | Badges are only earned when a match or Game Party ends, so every badge notice appeared over a results or finale screen. Fixed overlay, 3.2 s each, up to three stacked | The server puts the badges first earned in a match into that match's result (`earned`); the results screen shows them as chips under the headline ("New badge: First Victory"); the pop-up for badges is removed (party awards were already on the finale) | `packages/shared/src/protocol.ts`, `apps/server/src/PartyRoom.ts`, `apps/web/src/screens/Results.tsx`, `apps/web/src/App.tsx` | Server: "a match result lists the badges first earned in it… and never repeats one" (fails on the old code: no `earned`); **F12**: two real browsers, desktop and phone, no notice over the results for 4 s and the badge shown; visual pairs `results-badges-phone`, `results-badges-desktop` | I A B V |
| 2.3, 2.4, 2.7 | Pool and Carrom evidence gaps | No code defect | — | Real-browser checks | `apps/web/src/games/pool/PoolTable.tsx`, `PoolView.tsx`, `apps/web/src/games/snakes/SnakesView.tsx` (read-only data attributes for tests) | F1 (Pool doubles, 4 browsers), F2, F3, F4 | B |
| 2.12 | Pool rules simplifications (no called pocket; 8 on the break always re-spotted; illegal break passes the turn) | — | Design choice, documented | **Not changed.** Adding a called pocket changes the game's controls; it needs your decision | — | Unit tests cover the rules as built | N (decision) |
| 2.13 | Language selector | No problem | — | — | — | Mobile suite | B |

## Changes to tests in this round, and why none weakens a check

| Test | Change | Why it isn't weaker |
|---|---|---|
| `pool.test.ts`: weak break | Power raised to 0.3 | At the old power the cue ball never reached the rack, so the test was really exercising "No ball hit". The assertions (no foul, "Weak break", turn passes, no ball-in-hand) are unchanged |
| `e2e_platform.py` R10 | "You win!" mapped to that phone's owner | Two phones both claiming the win would still fail |
| `e2e_platform.py` R12, R13 | Moved to fresh lobby rooms | This left the mid-match cases to socket tests only, a gap. **R15 and R16 were added** to cover them with real browsers |
| `e2e_platform.py` R7 | Now requires "All 2 seats" and rejects "raise the limit" / "took your seat" | Stricter |
| `server.test.ts`: mid-match kick (new) | First version asserted `player.left` is falsy | **That field doesn't exist on the client's player data, so the check could never fail** (caught by the type check). Replaced with: Bilal still listed and online, his screen not told "removed", phase still PLAYING |
| `server.test.ts` | Room creation limit raised to 40 for the test server | A new test checks the limit still refuses |
| `e2e_phase2_final.py` F5 | Inner scrolling now fails instead of being reported | Stricter |
| `e2e_phase2_final.py` F8 | First version timed a whole shot; in the full run it read 2.58 / 2.83 / 2.16 s | The shots weren't identical (who opens varies, and the timer could run on into the computer's replay), so the measure was wrong, not the replay. It now measures the replay's own speed in frames per real second, which is independent of the shot and stricter (50–70 required) |
| `e2e_phase2_final.py` F10 | `[role=status]` matched two elements | Reads every status region's text; same check |
| `e2e_arcade.py` A11 | Failed once: it counted an enabled button, then waited 30 s for it after the phone's run had ended | Skips a button that disabled in between (1 s limit). The suite passed 14/14 on the same build before this change; the assertion (both runs server-verified, 2 scores) is unchanged |
| `e2e_phase2_final.py` F12 (new) | First version tapped Ready a second time (the helper already does), which turned Ready off | Removed the extra tap; the check itself is unchanged |
| `e2e_phase2_final.py` | The quick-game sweep used `FAST.replace("3100", "2567")`, which pointed at the wrong server on other ports | Uses `--normal`; same checks |

## Still not verified, or deliberately not changed

- **Real devices.** Every browser check ran in Chromium with phone-sized windows and touch emulation. iPhone Safari, Android Chrome on a real phone, Firefox and desktop Safari have **not** been tested.
- **Imposter phases.** On the fast test server some phases pass too quickly to sample at every size. Phases seen: role check, clues, talk it over, vote, result. The final "over" screen is replaced by the results page in time-limited runs.
- **12-player Imposter.** By design the player list scrolls on its own at most phone sizes. The controls stay on screen.
- **Pool rules (2.12)** as above: a decision for you.
- **Match history** is lost when the room closes (no database, by design).
- **Casual challenges** can't prove a person played (by design, and labelled).

## Every fix is in the final source

`tests/check_fixes_present.py` checks, for each issue above, the lines that make up its fix (52 checks; for removed behaviour, that the old text is gone). Final source: **52/52 present**. The same script on the old build: **0/52**, which shows it tells fixed code from unfixed.

## Final regression on the final build (20 Dec 2026, handover)

Every suite was run again after the last code change, in one pass.

| Suite | What it covers | Result |
|---|---|---|
| Typecheck (`npm run typecheck`) | Shared, server and web | Clean |
| Fix presence (`tests/check_fixes_present.py`) | Every ledger fix is in the source | **52/52** (old build: 0/52) |
| Unit (`packages/shared`) | Rules, physics (28 Pool tests), scoring, bots, challenge checks | **102/102** |
| Server (`apps/server`) | Real server, socket clients: rooms, host transfer, close room, one seat per person, mid-match kick refused, full-room seat count, creation limit, challenge early finish, badges in the result | **31/31** |
| `tests/e2e_platform.py` | Phase 1 gate with separate real browsers (R1–R16) | **16/16** |
| `tests/e2e.py` | Original Phase 1 suite | **10/10** |
| `tests/e2e_phase2.py` | Earlier Phase 2 suite (home, Game Party, games) | **24/24** |
| `tests/e2e_arcade.py` | Arcade, solo games, challenge rounds | **14/14** |
| `tests/e2e_mobile_pool.py` | Mobile gameplay and Pool | **11/11** |
| `tests/e2e_phase2_final.py` | Phase 2 gate F1–F12: Pool doubles in 4 browsers (18 shots, "Bilal & Dev won" on all four), Pool 1v1 phone + laptop with rematch, Carrom singles (89 shots) and doubles (4 browsers), strict sweep (187 combinations: 0 cut off, 0 scrolling), screenshots, Carrom replay 60.0 / 59.2 / 58.9 frames/s at 30 / 60 / 120 Hz, Quiz and Imposter fit (154 measurements), no notices for computer players, Kerb Rush pedals at speed, badges on the results screen, 0 console errors | **12/12** |
| Reproductions on the final build | `repro_phase1` (6 scenarios), `repro_results_notices` (desktop, phone), `repro_race_pedals` (10 widths) | **No bug present in any** |

No test was skipped. No computer player counted as a real client in any multiplayer check.

## Rerun

```
# current build on 2567 / 3100, and optionally the old build on 2667 / 3200
python3 tests/repro_phase1.py --fast http://localhost:3100/ --out /tmp/p1
python3 tests/repro_carrom_replay.py --fast http://localhost:3100/
python3 tests/repro_race_pedals.py --normal http://localhost:2567/ --out /tmp/race
python3 tests/viewport_compare.py --normal http://localhost:2567/ --out /tmp/vp
python3 tests/before_after_visual.py --fast http://localhost:3100/ --out /tmp/vis
python3 tests/compose_before_after.py BEFORE.png AFTER.png OUT.png "Title"
```
