# Phase 1 & 2 audit (Step 0)

Date: 19 Dec 2026. Method: the code was read, and every test suite was run fresh on the unchanged code before anything was modified. Earlier reports were not taken on trust.

> **Follow-up, same day:** every issue below was then reproduced on the old build before being counted as fixed. That changed some descriptions here (1.3, 1.4, 1.19, the 2.10 count) and found new issues (1.20, 2.14–2.17). `ISSUE_LEDGER.md` has the reproduction, root cause, files and verification level for each.

## Baseline, before any change

| Suite | Result |
|---|---|
| Type check (shared, server, web) | clean |
| Unit tests: rules, physics, bots (`packages/shared`) | 95 / 95 |
| Server tests with real socket clients (`apps/server`) | 23 / 23 |
| Browser suite, Phase 1 (`tests/e2e.py`) | 10 / 10 |
| Browser suite, Phase 2 (`tests/e2e_phase2.py`) | 24 / 24 |
| Browser suite, Arcade (`tests/e2e_arcade.py`) | 14 / 14 |
| Browser suite, Mobile + Pool (`tests/e2e_mobile_pool.py`) | 11 / 11 |

A green baseline doesn't mean nothing is missing. The audit below lists what the code does not do, or what was never proven with real separate browsers.

## Repository map

| Area | Where | Notes |
|---|---|---|
| Shared rules and physics | `packages/shared/src/games/*.ts` | Ludo, race, carrom, pool, snakes, quiz, imposter, four, clash, runner, freecell, memory, tiles, golf; challenge verification; deterministic RNG |
| Protocol | `packages/shared/src/protocol.ts` | Room state, matches, client messages |
| Server | `apps/server/src` | Express + Colyseus. One `PartyRoom` per code. Every game is a `GameController`; challenge rounds use `games/challenge.ts` |
| Web | `apps/web/src` | React 19 + Vite + Tailwind 4. Arcade, detail pages, lobby, Game Party builder, game views, results |
| Tests | `tests/*.py` (browser), `*.test.ts` (unit and server) | |
| Persistence | none (no database) | Rooms, results and play counts live in server memory. Favourites, bests, recents and saved parties are kept in `localStorage` |

## Games found in the repository

14 live games, plus Draw & Guess, which is marked planned and has nothing to start:

8 Ball Pool, Ludo, Kerb Rush, Rooftop Run, Carrom, FreeCell, Snakes & Ladders, Mini Golf, Quiz Battle, Tile Trio, Imposter, Memory Match, Four in a Row, Quick Clash.

## Phase 1: core platform

| # | Feature | Current implementation | Problem | Required change | Test | Severity |
|---|---|---|---|---|---|---|
| 1.1 | Room codes | `codes.ts`: 6 symbols from a 31-letter alphabet, `crypto.randomInt`, reserved before the room exists, retired for 24 h after closing | None found | None | R1 (30 rooms through the real endpoint, all unique) | — |
| 1.2 | Join by code or invite link | `JoinRoom`, `RoomGate`, `GET /api/rooms/:code` reasons | Tested at socket level and in 2-browser flows | None | R2 (typed code and link, three separate browsers) | — |
| 1.3 | Invalid / expired / full | Code check gives `bad_code`, `not_found`, `expired` (retired) or `full` | The full-room message told a new person "Someone took your seat while you were away", which is wrong for a first join | Correct wording | R7 | Medium |
| 1.4 | Duplicate join (same person, second tab or device) | The seat is matched by guest id; the newer connection takes it | The older tab got no further state and its actions were silently ignored: a stranded screen | The server tells the older tab "open in another tab" and closes it (code 4002); there is one seat per person | R6 | **High** |
| 1.5 | Host transfer | Only automatic, when the host leaves for good | The host can't hand over the role (a brief requirement) | `transferHost` message, host only, to an online person; lobby action sheet | R4 | **High** |
| 1.6 | Kick | `kick` message, host only, banned guest id | No confirmation, a 32 px ✕ next to the name, so easy to tap by mistake; mid-match attempts failed silently | Action sheet with confirmation; 40 px target; explicit "between games" refusal | R5 | **High** |
| 1.7 | Room closing | The room closes only when the last person leaves | The host can't close the room for everyone | `closeRoom` (host only): everyone sees "The host closed this room", the code is retired (code 4003) | R13 | Medium |
| 1.8 | Host disconnect | The crown is kept during the 45 s reconnection window, then passed to the earliest joiner | Proven only with socket clients | — | R12 (separate browsers) | Medium (evidence) |
| 1.9 | Room cleanup | Unused rooms close after 2 min; empty rooms dispose; codes are released and retired | None found | — | R1, R7 (expired) | — |
| 1.10 | Lobby: players, avatars, host, ready, limits, selection, start, invitations | Present | No browser test drives ready/not-ready, host-only controls and selection sync together across separate people | — | R2, R3 | Medium (evidence) |
| 1.11 | Four real players in one match | Socket tests and bot-filled browser tests only | Never proven with four separate browsers | — | R8 (Snakes & Ladders, four browsers, identical boards) | **High** (evidence) |
| 1.12 | Move validation and repeated actions | Turn tokens (`turnNo`) for Ludo, Snakes, Carrom and Pool; Four in a Row checks the turn; 45 messages/s cap | Not exercised from a browser (double tap, out of turn) | — | R11 | Medium (evidence) |
| 1.13 | Network drop and return mid-match | Reconnection token, 45 s window, presence hooks | Socket-level and party-level evidence only | — | R9 | Medium (evidence) |
| 1.14 | Player leaves mid-match | Seat kept and played out by the server | — | — | R10 (then rematch) | — |
| 1.15 | Rematch | `rematch` (host) | Covered for race and party; not for 3+ real players | — | R10 | Low |
| 1.16 | Room-creation limit | 12 rooms per IP per 10 min (env `CREATE_LIMIT`) | A whole college network behind one IP could hit it | Documented; configurable | — | Low |

### Found while fixing Phase 1

These were not visible on a first reading of the code. They turned up when the new real-browser tests were run.

| # | Feature | Current implementation | Problem | Required change | Test | Severity |
|---|---|---|---|---|---|---|
| 1.17 | Player identity | Guest id kept in `sessionStorage`, so it's per tab | The same person in two tabs became **two players with two seats**. Closing the tab and coming back gave a new identity, so the old seat lingered for 45 s and the person got a second one | Identity in `localStorage` (one per browser); reconnection tokens stay per tab | R6 (and the server test "one seat per person") | **Critical** |
| 1.18 | Automatic reconnection | Colyseus SDK defaults | The SDK refuses to reconnect a room joined less than 5 s ago (`minUptime`), so a drop just after joining or starting a match showed "We couldn't reconnect in time" | `minUptime = 0`, 20 retries to cover the 45 s seat window | R9, R12 | **High** |
| 1.19 | Close room (new in this phase) | First version called `disconnect()` directly | Closing a room with players connected made the drop handler hold seats on a disposing room. The error escaped and **shut the whole server down** (every room lost). Caught by R13 before delivery | Ignore drops and leaves once a room is closing; send each phone away with code 4003, then dispose; a reconnection hold can't throw out of the handler | R13; server test "closing a room mid-match with several people never takes the server down" | **Critical** (introduced and fixed in this round) |

## Phase 2: experience

| # | Feature | Current implementation | Problem | Required change | Test | Severity |
|---|---|---|---|---|---|---|
| 2.1 | Challenge round finishes early | Ends when every result is in | (a) If the last player still playing sends an invalid result, they're marked out but the round still waits for the full time limit. (b) Someone who leaves the room stays "playing" until time runs out | Check for "all in" after an invalid result; mark leavers out ("Left the room") | New server tests | **High** |
| 2.2 | Challenge integrity | Runner, FreeCell, Tile Trio and Golf send their seed to the phone; the server replays the moves. Memory keeps the cards on the server | A script that reads the seed can produce a perfect legal result. This was described as "verified", which overstates it | Label these rounds **casual** in the game, the party builder and the docs. Memory is labelled "cards stay on the server". No public rankings use them | F-checks | **High** (honesty) |
| 2.3 | Pool doubles | Four seats, partners alternate | Tested with two sockets and two computer players only. The brief requires four real browsers | Test harness to drive the real controls in four browsers | F1 | **High** (evidence) |
| 2.4 | Pool 1 v 1 to completion in browsers | First shots tested in two browsers; full games only at socket level | Not proven end to end in browsers, nor rematch | — | F2 | Medium |
| 2.5 | Carrom visuals | Flat beige surface, single lines, flat discs, leftover teal from the old palette | Looks like a prototype | Natural wood frame and plywood, proper markings (double baselines, red circles, arrows, centre design), deep pockets, shaded coins with grooves and shadows | Screenshots | **High** |
| 2.6 | Carrom replay | One frame per screen refresh | Plays 2× fast on 120 Hz phones and slow on busy ones | Time-based replay; collision clicks and pocket sounds | Visual | Medium |
| 2.7 | Carrom multiplayer evidence | Socket test vs a computer; one browser shot | Singles and doubles not proven with real browsers | — | F3, F4 | Medium |
| 2.8 | Game Party | Builder, compatibility, sync and challenge rounds, points, ties, finale, recap, replay | Early-finish bug 2.1; challenge labels 2.2 | Fixes above | Existing 24 checks plus new server tests | High (via 2.1) |
| 2.9 | Data and history | Play counts in server memory since start; results only for the room's last match; local favourites, bests, recents, saved parties | No match history for a room; the source of each number wasn't always labelled | Room match history (temporary, last 10) shown in the lobby and labelled; a data table in the acceptance doc | F-check | Medium |
| 2.10 | Responsive coverage | Runner and Pool swept at 11 sizes; others at 375 and 320 only | Room games were never swept at every size | Sweep every game at 11 viewports | F5 | Medium |
| 2.11 | Visual consistency | New palette and real covers | Lobby, party builder and results not reviewed since the redesign | Review screenshots; fix anything that still looks like a prototype | Screenshots | Medium |
| 2.12 | Pool rules accuracy | WPA-style 8-ball | No called pocket; illegal break passes the turn; 8 on the break is always re-spotted; no jump or massé shots | Documented as such (not faked) | Unit tests | Low |
| 2.13 | Language selector | Removed from game screens, kept in site settings | None | — | Mobile suite | — |

## Per-game snapshot (before Phase 2 work)

| Game | Opens | Plays | Modes advertised | Evidence before this round | Gaps found |
|---|---|---|---|---|---|
| 8 Ball Pool | ✓ | ✓ | solo, cpu, online (2/4), party | Unit physics/rules; socket 1v1 to end; doubles with bots; browser practice, vs computer, 1v1 first shot | 2.3, 2.4 |
| Ludo | ✓ | ✓ | cpu, online, party | Browser full match vs Hard; socket tests | — |
| Kerb Rush | ✓ | ✓ | cpu, online, party | Three real browsers race to a result | — |
| Rooftop Run | ✓ | ✓ | solo, online (challenge), party | Browser solo states; two-browser challenge | 2.2 |
| Carrom | ✓ | ✓ | cpu, online (2/4), party | Socket vs computer; one browser shot | 2.5–2.7 |
| FreeCell | ✓ | ✓ | solo, daily, online (challenge), party | Browser move/undo/continue | 2.2 |
| Snakes & Ladders | ✓ | ✓ | cpu, online, party | Socket full game, fair-dice proof | 1.11 |
| Mini Golf | ✓ | ✓ | solo, online (challenge), party | Browser round to the end | 2.2 |
| Quiz Battle | ✓ | ✓ | cpu, online, party | Socket three people; party in browsers | — |
| Tile Trio | ✓ | ✓ | solo, online (challenge), party | Browser to the end; party challenge | 2.2 |
| Imposter | ✓ | ✓ | online, party (3+) | Browser private roles, clues, votes | — |
| Memory Match | ✓ | ✓ | solo, online (challenge, server-held cards), party | Browser party challenge | — |
| Four in a Row | ✓ | ✓ | cpu, local, online, party | Browser vs server; local two-player | 1.12 |
| Quick Clash | ✓ | ✓ | cpu, online, party | Browser vs server | — |

No game is marked LIVE with only a poster. Draw & Guess is marked planned and offers no actions.

## Order of work

1. **Phase 1:** fixes 1.3–1.7, then the new real-browser suite `tests/e2e_platform.py` (R1–R14), then `PHASE_1_ACCEPTANCE.md`.
2. **Phase 2:** fixes 2.1, 2.2, 2.5, 2.6 and 2.9, the visual review, then `tests/e2e_phase2_final.py` (four-browser Pool doubles, Pool 1v1 to the end, Carrom singles and doubles in browsers, the viewport sweep, screenshots), then `PHASE_2_ACCEPTANCE.md`.
