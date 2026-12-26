# Wildcard: master development roadmap

Goal: a platform where every game feels complete, multiplayer is reliable and Game Party gives friends a reason to keep playing. More games come only after the foundation is solid.

## How we work

1. **Audit first.** Every phase starts by checking the code and running the tests fresh. Earlier reports are not taken on trust.
2. **One phase at a time,** each behind an acceptance gate. A phase is "locked" only when:
   - its acceptance document lists every requirement with real evidence: test names, results and screenshots;
   - no Critical or High issue remains open.
3. **Stop at each gate.** The next phase starts only after approval.
4. **Real players for multiplayer evidence.** Multiplayer evidence comes from separate browser contexts, one per player. Computer players never count as real clients. Socket-level tests (real network clients without a browser) support the browser tests but don't replace them.
5. **Never fake anything.** No invented results, statistics, previews or "LIVE" badges. Limits are written down honestly.
6. **Always buildable.** Type check, unit tests, server tests and browser tests are run after every stage.

## Severity scale used in audits

| Level | Meaning |
|---|---|
| Critical | Breaks a core flow for everyone, loses data, lets a player cheat in a competitive mode, or crashes the server. |
| High | A requirement of the current phase is missing or broken, or something a player would reasonably hit fails. |
| Medium | Works, but poorly: unclear, ugly, untested, or fails in an uncommon case. |
| Low | Polish, wording, minor inconsistency. |

## Phases

| Phase | Scope | Status |
|---|---|---|
| Step 0 | Full audit; this roadmap; `PHASE_1_2_AUDIT.md` | Done in this round |
| Phase 1 | Stabilise the core platform: rooms, lobby, multiplayer reliability, platform stability. No new games. | This round; gate in `PHASE_1_ACCEPTANCE.md` |
| Phase 2 | Complete the existing experience: visuals, mobile, every existing game audited, Pool flagship check, Carrom visuals, Game Party, data and history. No new games. | This round; gate in `PHASE_2_ACCEPTANCE.md` |
| Phase 3 | Physics sports: Carrom upgrade done in Phase 2; then 3D Bowling, Darts Challenge, Archery World. | **Waiting for approval** |
| Phase 4 | Racing and vehicles: Motorcycle City Racing, Hill Climb, Kart Racing, Scooter/Obstacle. | Not started |
| Phase 5 | Action and arcade: Fruit Slice, runner upgrade, Stack Bounce, Ball Dodge, Hole Collector, Platform Jump, Obstacle Escape, Basketball, Penalty Shootout. | Not started |
| Phase 6 | Puzzle and casual with shared challenges: Block Puzzle, Water Sort, 2048, Tile Match, Word Puzzle, Sliding Puzzle, Bubble Shooter, Memory Challenge. | Not started |
| Phase 7 | Simulation and creative: Car Wash, Cooking, Car Repair, Shop, Decoration, Draw & Guess. | Not started |

## Definition of done for any new game (Phase 3 onward)

1. Its own artwork: a cover captured from the real game, not an illustration that doesn't match it.
2. A real gameplay screen with proper, game-specific controls.
3. Actual mechanics. For physics games, the physics is in shared deterministic code with unit tests for the equations.
4. Correct scoring and clearly written rules.
5. Only the modes that work are advertised: solo, computer, online and Game Party as suitable.
6. Online and computer play are server-authoritative. Challenge games use identical server-made challenges and server verification, and are labelled casual where a seed is exposed.
7. Mobile (320–457 px, short screens, landscape), tablet and desktop layouts.
8. Unit tests, server tests and browser tests with separate real clients.
9. Results and replay.
10. A performance check: no leaks, and smooth on a low-end profile.
11. Marked LIVE only when all of the above pass.

## Architecture we keep

| Part | What it is |
|---|---|
| `packages/shared` | Pure rules, physics, bots and protocol types, deterministic where results must match across screens. |
| `apps/server` | One Colyseus `PartyRoom` per room code. Each game is a `GameController`. The server owns dice, physics, positions, turns, scores and results. Phones send only intentions. |
| `apps/web` | React 19 + Vite. Each game has its own view and controls inside the shared full-viewport game frame. |

There is no database yet. Room data lives in memory and personal data in the browser. See "Data and history" in the Phase 2 acceptance document.
