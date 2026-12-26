# Phase 1 acceptance: core platform

**Status: PASSED.** Final handover, 20 Dec 2026. No Critical or High issue is open.

Scope: rooms, the lobby and multiplayer reliability. Every requirement below has evidence from **separate real browser contexts** (one person each, with their own storage), backed by server tests with real network clients. Computer players were never counted as real clients.

How each issue was reproduced on the old build, its root cause, the exact files changed and its verification level are in `ISSUE_LEDGER.md` (kept in full). Real phones and non-Chromium browsers are **not** yet verified: see `COMPATIBILITY_TESTING.md`.

## Test results (final build, 20 Dec 2026)

| Suite | Result |
|---|---|
| Typecheck, all three packages | Clean |
| Every ledger fix present in the source (`tests/check_fixes_present.py`) | **52/52** (old build: 0/52) |
| Server tests with real socket clients (`apps/server`) | **31/31** |
| Unit tests (`packages/shared`) | **102/102** |
| Phase 1 gate, real browsers (`tests/e2e_platform.py`, R1–R16) | **16/16** |
| Original Phase 1 browser suite (`tests/e2e.py`) | **10/10** |
| Phase 1 reproductions (`tests/repro_phase1.py`): bug present on the old build / on the final build | **6 of 6 / 0 of 6** |

## Issues fixed

Verification levels: **I** implemented · **A** tested automatically · **B** tested with separate real browsers · **V** visually reviewed.

| # | Severity | Problem (as reproduced on the old build) | Fix | Verified |
|---|---|---|---|---|
| 1.17 | Critical | The same person opening the link in a second tab got a second seat ("Bilal" and "Bilal 2") | One identity per browser (`localStorage`); the reconnection token stays per tab | I A B V |
| 1.19 | Critical | Disposing a room with people connected threw `Error: disposing` from the drop handler. It was already in the old code during a server shutdown; closing a room made it reachable in normal play | Drops and leaves are ignored while a room closes; everyone is sent away (code 4003) before the room is disposed | I A B |
| 1.4 | High | A duplicated tab made the older tab say "Connection lost. We couldn't reconnect in time" and offer to rejoin, which would take the seat back | The older tab is told "This room is open in another tab" (code 4002) | I A B V |
| 1.5 | High | The host couldn't hand over the host role | Host-only "Make … the host", refused for anyone who is reconnecting | I A B V |
| 1.6 | High | One tap on a 27–32 px ✕ removed a player with no confirmation; a kick during a match was ignored without a word | 40 px options button, an action sheet and a confirmation step; mid-match the server answers "You can remove people between games" | I A B V |
| 1.18 | High | A guest whose connection dropped in their first 5 seconds in a room never reconnected | `minUptime = 0`, 20 retries (covers the 45 s seat window) | I B V |
| 1.7 | Medium | The host couldn't close the room for everyone | "Close room for everyone"; guests see "The host closed this room"; the code is retired | I A B V |
| 1.20 | Medium | A full 2-seat room told a newcomer "full (8 players). Ask the host to raise the limit": the count was hard-coded and no host control for a limit exists | The server sends the real seat count: "All 2 seats in room … are taken. Ask the host to free one, or start your own room." | I A B V |
| 1.3 | Medium | Overstated in the audit: the "Someone took your seat" screen reaches returning players, for whom it was accurate | Neutral wording | I B |
| 1.16 | Medium | The server test file itself hit the creation limit, which surfaced as a misleading error | The test helper fails loudly; a new test checks the limit still refuses | I A |

## Requirement evidence

| Requirement | Evidence (final run) |
|---|---|
| Create a room; codes are unique | R1: 30 rooms through the real endpoint, 30 distinct codes. Server test "creates a room with a server-made code" |
| Join by code and by invitation link | R2: typed code in one browser, `#/join/CODE` link in another (414 px phone); three people see the same lobby |
| Invalid code, unknown code, expired room, full room | R7: each gets its own message; the full-room message must read "All 2 seats" |
| Duplicate join prevention | R6: the same person in a second tab: still 2 seats, and the older tab is told. Server test "one seat per person" |
| Room closing | R13: every guest sees "The host closed this room"; the code is retired. R16: closing while a guest is offline; a new room is then created and joined on the same server, and the returning guest is told the room closed |
| Player leaving | R10: a player closes their browser mid-match; their seat is played for them; same winner on every screen |
| Host transfer | R4: Asha → Bilal → Asha; the crown and controls move each time |
| Host disconnect | R12: the crown stays during the 45 s window and passes 45 s after the host closes the tab. R15: the host drops **mid-match** and returns: identical boards, 5 more rolls, still the host |
| Room cleanup | Unused rooms close after 2 minutes; empty rooms dispose and retire the code (R7, R13) |
| Lobby: list, avatars, host marker, ready | R2, R3: same list everywhere; crown on the host; Ready and Not ready sync |
| Player limits | R7; room size chosen at creation |
| Host-only controls | R3: guests have no game picker, player menu or enabled Start; the server refuses host actions from guests (server tests) |
| Kick player | R5: with confirmation; the removed person sees why; rejoining is refused. Server: a kick during a match is refused out loud and the player keeps the seat |
| Game selection and start | R3, R8 |
| Invitations | R2: code and link; Copy invite and WhatsApp share in the lobby |
| State sync with 4 real players | R8: Snakes & Ladders with four separate browsers: every screen shows `11,15,8,6 / 0 / 9` (positions / turn / rolls) |
| Turns, validation, repeated actions | R8, R11 (a double tap drops one disc on both screens). Server tests refuse out-of-turn moves and made-up dice |
| Reconnection | R9 (guest), R12 and R15 (host); `repro_phase1` P5 (drop in the first seconds) |
| Rematch | R10 |
| No console errors | R14: 0 across every browser |
| Server authority | The server owns dice, physics, positions, turns, scores and results; phones send only intentions. No message lets a client set a score, winner, dice value, position or turn |

## Screenshots

Before/after pairs (old build left, final build right) in `docs/screenshots/fixes/`:

| Issue | File |
|---|---|
| 1.17 duplicate seat | `p1-host-lobby.png` |
| 1.4 older tab | `p2-older-tab.png` |
| 1.20 full room, by invite link and by address-bar link | `p3-full-room-invite.png`, `p3-full-room-address-bar.png` |
| 1.6 remove control, one tap | `p4-before-tap.png`, `p4-after-one-tap.png` |
| 1.5 per-player menu with host transfer | `p6-player-menu.png` |
| 1.18 drop soon after joining | `p5-after-drop.png` |
| 1.7 host's leave sheet | `p6-leave-dialog.png` |

Lobby and room screens from the final build: `docs/screenshots/phase2-final/lobby-*`.

## Remaining limitations

- **Identity is per browser, not an account.** Two people sharing one browser profile are one guest (no accounts, by design).
- **Room creation is limited per address** (12 per 10 minutes, `CREATE_LIMIT`). A large group behind one network address could reach it.
- **No database.** Rooms live in one server process's memory, so a server restart (or a Render redeploy) ends every open room.

## Not yet verified

- Real iPhone, iPad and Android devices; Safari, Firefox, Samsung Internet and Edge. Every check used Chromium (Chrome for Testing 158) with phone-sized windows and touch emulation.
- The deployed pair (Vercel frontend, Render backend, real domains, Render's proxy).

The full list of tests still to run, and what to look for, is in `COMPATIBILITY_TESTING.md`.

## How to rerun

```
cd apps/server
CREATE_LIMIT=1000 CHECK_LIMIT=1000 MISS_LIMIT=1000 PORT=2567 npm start
CREATE_LIMIT=1000 CHECK_LIMIT=1000 MISS_LIMIT=1000 PORT=3100 TOLI_FAST=1 npm start
cd ../..
npm run typecheck && npm test
python3 tests/check_fixes_present.py
python3 tests/e2e_platform.py
python3 tests/e2e.py
python3 tests/repro_phase1.py --fast http://localhost:3100/ --out /tmp/p1
```
