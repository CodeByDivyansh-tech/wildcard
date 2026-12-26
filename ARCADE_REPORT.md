# Arcade: game discovery and more ways to play

This adds an arcade-style game library to Wildcard, a detail page for every game, five new games that also work on your own, and a new kind of Game Party round where everyone plays the same challenge and the server checks every result. Everything from Phase 1 and Phase 2 still works: all three browser suites and the unit and server tests pass (numbers at the end).

## 1. What you can see now

| Where | What |
|---|---|
| `#/games` | The arcade. Search, filters (category, number of players, how to play), and rows of posters: Continue playing, Recently played, Your favourites, Popular, New in the arcade, Racing & Sports, Adventure & Arcade, Board games, Puzzle & Brain, Multiplayer party games, Single player, Quick games, Coming next. |
| `#/game/<id>` | A game's page: big poster, description, category, modes, players, time, difficulty, plays, your best, how to play, controls, and only the buttons that game really supports. |
| `#/arcade/<id>` | Solo play (`?daily=1` for FreeCell's daily deal, `?local=1` for Four in a Row on one device). |
| `#/quick/<id>?level=` | "Play vs computer": makes a private room, adds computer players at the chosen level and starts the match. |
| `#/party?add=<id>` | Opens the Game Party builder with that game already in the playlist. |
| Homepage | Table pieces and the game collection now open the game's page. The collection uses the same posters. |

Screenshots are in `docs/screenshots/arcade/`.

## 2. The games

13 games are live. Draw & Guess is still shown as planned, and nothing can be started from its page.

| Game | Category | Modes | New? |
|---|---|---|---|
| Ludo | Board | vs computer, online, party | |
| Kerb Rush | Racing | vs computer, online, party | |
| Rooftop Run | Adventure & Arcade | solo, online, party | new |
| Carrom | Board | vs computer, online, party | |
| FreeCell | Puzzle & Brain | solo, daily deal, online, party | new |
| Snakes & Ladders | Board | vs computer, online, party | |
| Mini Golf | Sports | solo, online, party | new |
| Quiz Battle | Party | vs computer, online, party | |
| Tile Trio | Puzzle & Brain | solo, online, party | new |
| Imposter | Party | online, party | |
| Memory Match | Puzzle & Brain | solo, online, party | new |
| Four in a Row | Quick | vs computer, same device (1 vs 1), online, party | |
| Quick Clash | Quick | vs computer, online, party | |

**Rooftop Run.** An endless runner on rooftops at sunset, drawn on a canvas in 2.5D. Three lanes; jump low barriers, slide under high bars, change lane for walls; it speeds up the longer you last. Keyboard, swipes or on-screen buttons. Score = metres + 10 per coin.

**FreeCell.** Standard rules with four free cells and supermoves limited by free cells and empty columns. Tap to select and tap to move, double-tap to send a card home, safe auto-home, undo, restart, new deal, and a daily deal that is the same for everyone that day. An unfinished game shows up in Continue playing.

**Memory Match.** Ten pairs. Turn two cards; a miss turns back when you turn the next card.

**Tile Trio.** Layered tiles, a tray of seven. Three of a kind clear; fill the tray and you lose. Only uncovered tiles can be picked.

**Mini Golf.** Six hand-made holes with walls, sand and bumpers. Drag back from the ball like a slingshot, or use the aim and power sliders. Eight strokes at most per hole.

**Four in a Row on one device.** Two people take turns on one screen, using the same rules code as the online game.

## 3. Modes are declared, never guessed

Each game lists its modes in `packages/shared/src/games/meta.ts` (`modes: Mode[]`, where `Mode` is `solo | daily | cpu | local | online | party`). Everything else reads that list:

- the mode chips on posters and the "How to play" filter;
- the buttons on the game's page (no mode, no button);
- the router, which refuses `#/arcade/<id>` or `#/quick/<id>` for a game without that mode and sends you to the game's page instead (an unknown game goes to the arcade);
- the server, which only counts solo plays for games that have a solo mode.

Each game also has `partyKind`: `sync` (everyone plays one shared match, like Ludo) or `challenge` (everyone plays the same challenge side by side).

## 4. Challenge rounds

The five new games become challenge rounds when you play them with friends in a room or as part of a Game Party.

1. **Same challenge for everyone.** The server picks a seed and builds one spec (`Challenge.makeSpec`): the run, the deal, the layout, the holes, plus a time limit (Rooftop Run 2 min, FreeCell 7 min, Memory 2 min, Tile Trio 3 min, Mini Golf 5 min).
2. **Everyone plays on their own screen** with the same rules code, and the room shows who is still playing and who has finished.
3. **The client sends what it did, not a score.** Rooftop Run sends its inputs with the tick they happened on; FreeCell its moves; Tile Trio its picks; Mini Golf its shots. Arrays have size limits in the zod schema.
4. **The server replays it** with the shared deterministic code (`Challenge.verify`). A move that breaks the rules, an input out of order or a shot for a hole that doesn't exist makes the result invalid: that player is marked out ("couldn't be verified") and placed last. Time is measured by the server, from the round's start to when the submission arrives.
5. **Memory Match goes further.** The card order never leaves the server: the spec is sent with seed 0, each player's board is in their private `secret`, and each flip is a `challenge.flip` message the server decides. Nothing can be precomputed.
6. **Ranking.** Each game has its own ranking key, compared left to right, and equal keys share a place:
   - Rooftop Run: score
   - FreeCell: solved, cards home, faster, fewer moves
   - Tile Trio: cleared the board, tiles cleared, faster
   - Mini Golf: fewer strokes, faster
   - Memory Match: finished, pairs found, faster, fewer flips
7. **Places become Party Points** exactly like the other games (10 / 7 / 5 / 2). Raw scores from different games are never added together.
8. **Nobody waits forever.** The round ends when everyone has finished or when time is up (plus a 2.5 s grace period). Anyone without a result is placed last as "No result"; in Memory Match the pairs found so far still count.
9. **Computer players** play the same challenge on the server with the shared bots and post their result after a believable delay.

## 5. Discovery

- **Search** matches a game's name, tagline and category.
- **Filters:** category, players (just me / 2 / 3–4 / 5+), and how to play. They can be combined, and the results grid explains when nothing matches.
- **Favourites, recently played, personal bests and Continue playing** are kept on this device (`localStorage` key `wildcard.arcade.v1`). Nothing is sent anywhere.
- **Play counts and Popular are real.** The server counts a play when a room match starts, and solo plays through `POST /api/plays` (rate-limited per IP, solo games only). `GET /api/stats` returns the counts and the time counting started. A poster shows a count only when there is one, and the Popular row only appears once the server has real plays; its subtitle says "from N real plays on this server since <date>".

## 6. Tests

| Suite | Result |
|---|---|
| Shared rules, physics, scoring and bots (`npm test -w packages/shared`) | 74 passed, including 22 new arcade tests |
| Real-server tests with socket clients (`npm test -w apps/server`) | 21 passed, including 5 new arcade tests |
| Type check (all three packages) | clean |
| `tests/e2e.py` (Phase 1) | 10/10 |
| `tests/e2e_phase2.py` (Phase 2) | 24/24 |
| `tests/e2e_arcade.py` (new) | 14/14 |

What the arcade browser suite checks:

- **A1** Every live game has a poster, and play counts appear only when the server has them.
- **A2** Search and filters.
- **A3** Every game page shows exactly the buttons its modes allow.
- **A4–A6** Solo Rooftop Run, FreeCell (move, undo, Continue playing), Tile Trio, Memory Match and Mini Golf played to the end.
- **A7** Four in a Row on one device.
- **A8** Favourites.
- **A9** Popular comes from real counts.
- **A10** Vs computer quick start.
- **A11** A Rooftop Run challenge between two browsers, with both results verified.
- **A12** A Game Party with Memory Match and Tile Trio challenge rounds, through to the finale.
- **A13** No sideways scrolling at 375 px.
- **A14** No console errors.

The Phase 1 and Phase 2 suites were updated where the behaviour deliberately changed: homepage pieces and cards now open the game's page instead of a dialog, the homepage has 14 posters instead of 9 cards, the party suggestion can now pick the new games, and a Game Party can end in joint champions.

## 7. Honest limits

- **Replays prove a result is possible, not that a person played it.** Someone who reads the seed from the network could script a perfect Rooftop Run, FreeCell, Tile Trio or Mini Golf result and it would pass. Memory Match is the exception, because its cards stay on the server. Fixing this fully would mean streaming every input live to the server, which costs latency on phones; this is fine for friends playing together.
- **Play counts live in the server's memory** and restart from zero when the server restarts. They're labelled "since <date>" for that reason. A database is needed to keep them.
- **Favourites, recents, bests and saved progress are per device and per browser.** Clearing site data removes them.
- **The main bundle grew** from about 109 KB to about 118 KB gzipped because the posters are on the homepage. The game screens themselves are lazy-loaded.
- **Not built yet:** other ideas from the brief (a 3D kart time trial, penalty shoot-out, word puzzles, sudoku, bubble shooter) are not shown as playable anywhere. Only Draw & Guess appears, under "Coming next".

## 8. Main files

```
packages/shared/src/games/
  meta.ts          modes, partyKind, difficulty for every game
  rng.ts           seeded random, shuffle, daily seed
  runner.ts freecell.ts memory.ts tiles.ts golf.ts   rules + bots
  challenge.ts     specs, time limits, submissions, verify, ranking keys
  arcade.test.ts
apps/server/src/
  games/challenge.ts   challenge round controller (memory boards kept here)
  stats.ts             play counts
  index.ts             /api/stats, /api/plays
  arcade.test.ts
apps/web/src/
  design/Posters.tsx, design/PosterCard.tsx
  screens/Arcade.tsx, GameDetailPage.tsx, ArcadePlay.tsx, QuickStart.tsx
  games/arcade/RunnerGame.tsx, FreeCellGame.tsx, MemoryGame.tsx, TilesGame.tsx, GolfGame.tsx, ChallengeView.tsx
  lib/arcadeStore.ts, lib/playStats.ts
tests/e2e_arcade.py
```
