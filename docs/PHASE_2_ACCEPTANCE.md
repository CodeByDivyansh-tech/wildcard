# Phase 2 acceptance: the existing experience

**Status: PASSED.** Final handover, 20 Dec 2026. No Critical or High issue is open. No new games were added: the 14 live games and the planned Draw & Guess are the same as at the start of Phase 1.

How each issue was reproduced on the old build, its root cause, the exact files changed and its verification level are in `ISSUE_LEDGER.md` (kept in full). Real phones and non-Chromium browsers are **not** yet verified: see `COMPATIBILITY_TESTING.md`.

## Test results (final build, 20 Dec 2026)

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

## Gate checklist

| Gate requirement | Result | Evidence |
|---|---|---|
| Every advertised LIVE game tested | ✓ | Per-game table below |
| Existing Pool physics tests pass | ✓ | 28 / 28 Pool unit tests (21 before this phase, plus 7 new) |
| Pool 1 v 1 between separate browsers | ✓ | F2: a phone and a laptop play a full match through the real controls; same result on both; rematch |
| Pool doubles with **four** separate browsers | ✓ | F1: four browser contexts, 18 shots through the real controls; all four seats shot; the turn always passed to the next seat; every screen showed "Bilal & Dev won" |
| Carrom visuals and gameplay verified | ✓ | New board and pieces (screenshots); F3: singles to the server's result in two browsers; F4: doubles in four browsers, same board everywhere; server and unit tests for the physics and rules |
| Game Party completes all supported round types | ✓ | Synchronised rounds and challenge rounds in one party (Phase 2 suite 12/13/14, Arcade A12); the early-finish fixes are covered by new server tests |
| Party Points and ties calculate correctly | ✓ | Unit tests for scoring and ties; Phase 2 suite 15 (shared ranks shown) and 17 (totals = sum of rounds) |
| Mobile layouts | ✓ | F5 (strict): every game at 320, 360, 375, 390, 414, 430, 457, 375×560 and 844×390 landscape: 187 combinations, nothing cut off or overlapping, no sideways, page or in-game scroll. F9: Quiz Battle and Imposter over several questions and phases. F11: Kerb Rush pedals while driving |
| Desktop layouts | ✓ | F5 at 768×1024 and 1440×900; screenshots |
| Visual screenshots reviewed | ✓ | `docs/screenshots/phase2-final/` and 46 before/after pairs in `docs/screenshots/fixes/` (lists below) |
| No Critical or High bugs remain | ✓ | See the audit; every Critical and High item is fixed and has a test |

## What changed in Phase 2

| # | Severity | Problem | Fix |
|---|---|---|---|
| 2.1 | High | Challenge rounds waited for the full clock when the last player still playing sent an invalid result, or when someone left the room | The round ends as soon as everyone is in; leavers are out ("Left the room"). Two new server tests |
| 2.2 | High | Challenge rounds were described as verified, but Rooftop Run, FreeCell, Tile Trio and Mini Golf send their seed to the phone, so a script could post a perfect legal result | These are labelled **casual** in the round, on the game page and in the party builder. Memory Match is labelled "cards stay on the server". No public ranking uses challenge results |
| 2.3 | High | Pool doubles was never tested with four real browsers | Test harness plays every shot through each browser's real controls (F1) |
| 2.5 | High | Carrom looked like a prototype: flat beige surface, flat discs, leftover teal | Hardwood frame with grain; lamp-lit plywood; double baselines with red circles; corner arrows; eight-point centre design; deep pockets; shaded coins with turned grooves and shadows; ivory striker with a green band (orange when blocked) |
| 2.6 | Medium | Carrom replay speed depended on the screen's refresh rate (old build, same shot: 4.15 s at 30 Hz, 2.41 s at 60 Hz, 1.32 s at 120 Hz) | Time-based replay (F8: 60.0 / 59.2 / 58.9 replay frames per second at 30 / 60 / 120 Hz); click on contact; pocket sound |
| 2.9 | Medium | No match history in a room; data sources not labelled | "Matches in this room" panel (last 10, labelled "Kept while the room is open"); the data table below |
| 2.10 | High | Layouts didn't follow a resize or rotation, and boards didn't fit short or landscape screens (on the old build: 4 combinations with controls cut off and 14 that scrolled inside the game area) | FreeCell toolbar wraps; Kerb Rush pedals fit at 320 px; Memory, Four in a Row and Tile Trio boards fit both ways; Quiz answers in one row on short landscape screens; Quick Clash pad fills the space; overlay cards fit short screens; Carrom side panel compacts |
| 2.11 | Medium | Visual review: the detail page had a category-tinted hero, desktop lobby names were cut off, Ludo pieces were flat, a doubles win read like a tie ("Joint winners") | Neutral hero; three-column player grid; shaded, pawn-like Ludo tokens; "Your team wins!" / "Asha & Chitra win!" |
| 2.11a | Low | Names were still cut at 1280 px after the 3-across change | Names wrap to a second line; full name on hover |
| 2.11b | Low | The results "Winner" card cut team names | Stat values wrap to two lines |
| 2.14 | Medium | "Kiran (CPU) joined" notices stacked over the turn banner and timer at the start of every Quick Start game | No notice for computer players (they appear in the player list as they are added); people joining still get one |
| 2.15 | High | Kerb Rush: the Gas pedal was pushed off screen while driving at 360, 420 and 430 px wide (the speed readout between the pedals grew with each digit) | Speed and Reset sit above the pedals on phones; the readout has a fixed width |
| 2.16 | Medium | Quiz Battle scrolled inside the game area on every question on short screens (needed 779–839 px in 507) | Scores as a one-line strip on phones and short screens; 2 × 2 answers on short portrait screens; tighter question card |
| 2.17 | Medium | Imposter scrolled inside the game area (needed 722–742 px in 507–515) | Two-column player list; side by side in landscape; with many players only the list scrolls, on its own |
| 2.18 | Medium | Achievement notices covered the results ("You win!" card on phones; stat cards on desktop) | Badges earned in a match are part of that match's result and shown as chips under the headline; no pop-up |
| 2.2a | Medium | (Regression from the 2.2 fix) the fairness note doubled the first 6-second preview, so the game jumped mid-run | The note opens only when the player taps for it |
| — | Low | Pool unit tests didn't pin cue power, cue direction, settling, a weak break, the 8 on the break, turn passing, or the shot limit | Seven new unit tests |

## Per-game check

✓ = verified in this phase, with the evidence named. "Room" = server-authoritative online play. Interruption is a pause in solo games; in online games it is the reconnect notice (a shared match can't be paused).

| Game | Opens / plays | Controls | Rules and scoring | Start / interruption / game over | Multiplayer and player count | Mobile | Replay | Game Party | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| 8 Ball Pool | ✓ | Aim on the table, fine nudge, pull-to-shoot bar, spin picker, ball in hand, keyboard | ✓ WPA-style (limits below) | Break prompt / reconnect notice / results | ✓ 2 (singles) or 4 (doubles), vs computer (Easy, Medium, Hard), practice | ✓ | Rematch ✓; practice "Rack them up again" | ✓ sync (2 or 4 only) | 28 unit; 2 server; F1, F2; Mobile suite M4–M9 |
| Ludo | ✓ | Dice, tap a token, keyboard | ✓ server dice, fair-dice proof | ✓ | ✓ 2–4, vs computer | ✓ | ✓ | ✓ sync | Phase 1 suite 4/5; server tests; F5 |
| Kerb Rush | ✓ | Steer, gas, brake, reset; keys | ✓ laps and positions from the server | ✓ | ✓ three real browsers | ✓ (320 fix; pedals stay on screen while driving, F11) | ✓ | ✓ sync | Phase 1 suite 7–12; F5 |
| Rooftop Run | ✓ | Four arcade keys, swipes, keys | ✓ score = distance + coins | Ready, countdown, pause, game over | Challenge (casual) | ✓ | Run again | ✓ challenge | Arcade A4, A11; Mobile M1–M3; F5 |
| Carrom | ✓ | Drag the striker, aim and power; Fine-tune sliders | ✓ queen, cover, fouls; server physics | ✓ | ✓ 2 or 4, vs computer | ✓ | ✓ | ✓ sync (2 or 4) | Server tests; F3, F4; F5 |
| FreeCell | ✓ | Tap, double-tap home, undo | ✓ | Daily / new deal; win | Challenge (casual) | ✓ (toolbar fix) | New deal | ✓ challenge | Arcade A5; F5 |
| Snakes & Ladders | ✓ | Roll | ✓ server dice, proof | ✓ | ✓ **four real browsers** | ✓ | ✓ rematch | ✓ sync | Platform R8–R10; server test |
| Mini Golf | ✓ | Drag back, or sliders | ✓ strokes, par | Hole cards; round complete | Challenge (casual) | ✓ | Play again | ✓ challenge | Arcade A6; F5 |
| Quiz Battle | ✓ | Four answers | ✓ answer withheld until the question closes | ✓ | ✓ 2–12, vs computer | ✓ (fits every size, F9) | ✓ | ✓ sync | Server test; Phase 2 suite 12; F5 |
| Tile Trio | ✓ | Tap free tiles | ✓ | Win / tray full | Challenge (casual) | ✓ (fit fix) | Play again | ✓ challenge | Arcade A6, A12; F5 |
| Imposter | ✓ | Clue box, vote | ✓ private roles | ✓ | ✓ 3–12 (with computers in tests) | ✓ (fits every size; with more than 6 players only the player list scrolls, on its own; F9) | ✓ | ✓ sync | Server test; Phase 2 suite 12c; F5 |
| Memory Match | ✓ | Tap cards | ✓ | Pairs; done | Challenge (**server-held**) | ✓ (fit fix) | Play again | ✓ challenge | Arcade A6, A12; server test; F5 |
| Four in a Row | ✓ | Tap a column | ✓ server checks turns | ✓ | ✓ 2 real browsers; same device; vs computer | ✓ (fit fix) | ✓ | ✓ sync | Platform R11; Arcade A7; F5 |
| Quick Clash | ✓ | Tap pad, Space | ✓ server timing | ✓ | ✓ vs computer and online | ✓ (pad fix) | ✓ | ✓ sync | Phase 1 suite extra; F5 |

Draw & Guess is marked planned: its page has no actions and it can't be added to a party.

## 8 Ball Pool: flagship check

**Physics verified by unit tests** (`packages/shared/src/games/pool.test.ts`):

| Behaviour | Test |
|---|---|
| Ball-to-ball impulse | Full transfer head-on at e = 1 |
| Momentum conservation | Oblique hit: momentum conserved, energy lost |
| Separation rule | No impulse for balls moving apart |
| Sliding then rolling friction | Slide time ≈ 2u/(7μg); 5/7 of the speed kept |
| Rolling stops | Lag distance |
| Cushion response | Angle in ≈ angle out |
| Side spin | Bends the rebound both ways |
| Backspin, topspin, stun | Draw, follow and stun from the same collision rule |
| Cue power | Monotonic speed and distance |
| Cue direction | Leaves along the aim |
| Pockets | Corner and side capture; no capture at a cushion |
| Settling | Every ball rests after a full break |
| Deterministic simulation | Bit-identical replay; the server test compares a client replay to the server state |

**Rules verified:** legal and weak break; the 8 on the break re-spotted; groups assigned; fouls (no hit, wrong group or the 8 first, no cushion after contact, scratch); ball in hand; the 8 early or on a foul loses; the 8 after the group wins; turn passing; the shot-limit ending; doubles seating; out-of-turn, stale, impossible and misplaced shots refused.

**Supported rule set, stated honestly:**
- WPA-style 8-ball.
- No called pockets: any pocket counts.
- An illegal break passes the turn; there is no re-rack option.
- The 8 pocketed on the break is always re-spotted.
- A 220-shot limit ends a match: fewer balls left wins.
- **Not simulated:** jump shots, massé, squirt, swerve, throw, or balls leaving the table.

**Computer players:** Easy, Medium and Hard plan with the same simulation and rules (ghost-ball pots, simulated outcomes, follow and draw, safeties on Hard). Each plays complete games to a winner in the unit tests, and Hard fouls on fewer than 25 % of shots. They never pick a winner.

**Modes:** practice, vs computer, online 1 v 1 (F2), online 2 v 2 (F1, four real browsers), Game Party (2 or 4 players).

**Presentation:** shaded spheres that roll with their numbers and stripes, wood-and-felt table, pockets set into the rails, a tapered cue, guide to the first contact only, pocket drops and contact sounds, replay from the same simulation, and results with how it ended, shots, best run, most pocketed and fouls.

## Carrom

- **Physics audit:** the existing engine was kept. It has impulse collisions (e = 0.9 between pieces, 0.72 off walls), friction plus speed-dependent drag, wall bounces, pocket capture, striker fouls, the queen with covering, singles and doubles, and a 90-shot limit. It is covered by the existing server test (person vs Hard computer, shots validated) and by F3 and F4 with real browsers.
- **New this phase:** the board and pieces, a time-based replay (F8 measures about 60 replay frames per real second at 30, 60 and 120 Hz), and sounds.
- **Not changed:** the rules and physics.

## Game Party

- **Verified:**
  - custom playlist: add, remove, reorder, duplicates blocked;
  - player-count compatibility, explained and blocked;
  - target duration;
  - room creation from the builder, with an invite;
  - shared progression (sync rounds) and individual challenge rounds in one party;
  - Party Points 10 / 7 / 5 / 2 from places; ties share a place;
  - disconnect mid-party (the seat is kept);
  - final leaderboard, game winners and overall champion;
  - recap and replay.
- **Raw scores** from different games are never added together.
- **Early finish:** fixed for invalid last results and leavers (2.1).
- **Integrity:** challenge rounds with an exposed seed are labelled casual (2.2).

## Data and history

There is **no database** in the current architecture, and no accounts were added. Every number shown on screen comes from one of these places, and the screen says which where it matters.

| Data | Where it lives | Lifetime | Shown as |
|---|---|---|---|
| Match results, standings, "Tonight in this room" stats, today's group challenge progress | Server memory, per room | Until the room closes | Results screen; lobby panels ("for this room only") |
| Room match history (new) | Server memory, per room, last 10 | Until the room closes | "Matches in this room · Kept while the room is open" |
| Game Party rounds, points, recap | Server memory, per room | Until the room closes; the recap can be copied or shared | Party standings, finale, recap |
| Play counts ("Popular") | Server memory, whole server | Since the server last started; reset on restart | "… real plays on this server since <date>" |
| Favourites, recently played, continue playing, personal bests | This browser (`wildcard.arcade.v1`) | Until site data is cleared | "Your best"; rows on the arcade |
| Saved parties and the playlist draft | This browser (`wildcard.parties.v1`, `wildcard.partyDraft.v1`) | Until site data is cleared | "Saved on this device only. Nothing is uploaded." |
| Guest name, face and identity | This browser (`toli.guest`, `toli.guestId`) | Until site data is cleared | — |
| Reconnection token | This tab (`sessionStorage`) | Until the tab closes | — |

No statistic is invented: an empty count shows "—", and Popular only appears when real plays exist. **Server-persisted data across restarts does not exist yet.** That is a future decision (a small database for match history and play counts), not something to fake.

## Screenshots (reviewed)

All in `docs/screenshots/phase2-final/`, captured from the real build at phone (390×844 or 375×667) and desktop (1440×900) sizes:

| Area | Files |
|---|---|
| Home | `home-*` |
| Arcade | `arcade-*` |
| Game detail pages | `detail-pool-*`, `detail-carrom-*`, `detail-runner-*` |
| Room lobby with match history | `lobby-*` |
| Results | `results-*`, `pool-results-*` |
| Gameplay: Ludo, Snakes & Ladders, Quiz, Imposter | `ludo-*`, `snakes-*`, `quiz-*`, `imposter-room-*` |
| Gameplay: Pool, Carrom, Kerb Rush | `pool-1v1-*`, `carrom-*`, `race-*` |
| Gameplay: Rooftop Run, Pool practice, FreeCell, Mini Golf | `runner-solo-*`, `pool-solo-*`, `freecell-solo-*`, `golf-solo-*` |
| Game Party (from the Phase 2 suite) | `party-builder*`, `party-room-*`, `party-between-*`, `party-finale-*` |

**Before/after pairs** (old build left, final build right) in `docs/screenshots/fixes/`:

| Fix | Files |
|---|---|
| 2.5 Carrom board | `carrom-board-desktop.png`, `carrom-board-phone.png` |
| 2.11 Ludo pieces | `ludo-pieces-desktop.png`, `ludo-pieces-phone.png` |
| 2.11 Detail page hero | `detail-pool-desktop.png`, `detail-pool-phone.png` |
| 2.2 Casual-challenge wording | `detail-runner-full-desktop.png`, `party-builder-runner-*.png`, `challenge-runner-phone.png` |
| 2.11 and 2.11a Lobby names | `lobby-names-desktop.png`, `lobby-names-1280.png` |
| 2.9 Room history | `room-history-desktop.png`, `room-history-phone.png` |
| 2.11 and 2.11b Doubles headline and Winner card | `doubles-results-desktop.png` |
| 2.10 Layout fixes (14 combinations) | `viewport-*.png` |
| 2.16 and 2.17 Quiz Battle and Imposter fit | `scroll-quiz-*.png`, `scroll-imposter-room-*.png` (left: the build before that fix) |
| 2.15 Kerb Rush pedals while driving | `race-pedals-430.png` |
| 2.18 Badges on the results screen | `results-badges-phone.png` (same match on both builds), `results-badges-desktop.png` (left: the earlier Carrom doubles capture where two notices covered the stats) |

**Review notes:**
- The palette and covers no longer read as a template.
- Each game has its own environment: felt and wood for Pool, a plywood board for Carrom, a classic Ludo board with shaded pawns, a dusk rooftop, a card table, a lawn course.
- Still plain, but acceptable for this phase:
  - the Game Party builder's trophy illustration;
  - the coloured confetti specks on the results banner;

## Remaining limitations (not blocking)

- **Pool rules (2.12), a decision for you:** no called pocket; the 8 sunk on the break is always re-spotted; an illegal break passes the turn. Adding a called pocket changes the controls.
- **Casual challenge rounds** can be scripted by someone who reads the seed. They are labelled, and must not feed public rankings. A fully trusted version would need live server-side play.
- **Imposter with 7–12 players:** the player list scrolls on its own on phones; the role card, timer, clue box and vote controls stay on screen.
- **No persistence across server restarts** (see Data and history). A Render restart or redeploy ends open rooms.
- **Carrom F3 ends at the shot limit.** The test's shots rarely clear the board, so the browsers exercise the limit path; normal endings are covered by the server test against the Hard computer.
- **Coach-suggested Pool shots in browser tests.** The shots are planned by the test's coach and played through the real UI. That proves the multiplayer flow and server authority, not human aiming.
- **Pool spin in the four-browser test:** spin is chosen through the picker only in unit tests, not in the four-browser match.
- **Imposter phases on the fast test server** pass quickly, so the final "game over" panel was not sampled at every size (it is replaced by the results page).

## Not yet verified

- Real iPhone, iPad and Android devices, real high-refresh screens, low-end phones; Safari, Firefox, Samsung Internet and Edge. Every check used Chromium (Chrome for Testing 158) with phone-sized windows and touch emulation.
- The deployed pair (Vercel frontend, Render backend).

`COMPATIBILITY_TESTING.md` lists every test still to run on real hardware, and what to look for.

## Stop

Phase 3 (Bowling, Darts, Archery) has **not** been started and waits for approval.
