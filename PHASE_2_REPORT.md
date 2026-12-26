# Wildcard: Phase 2 report

This report covers the new homepage, the new design system, four new games, Game Party, and the social features.

The Phase 1 repo was upgraded in place. Working multiplayer, Ludo, Kerb Rush, Four in a Row and Quick Clash were kept unchanged. All of the old tests still pass.

## 1. Architecture (what changed)

```
packages/shared   rules shared by the server and the browser
  games/meta.ts         one table of every game: players, minutes, mood, live or not
  games/snakes.ts       board, ladders, snakes, exact-100 rule, 6 rolls again, three 6s forfeit
  games/carrom.ts       deterministic physics (120 Hz), fouls, queen and cover, win rules, computer aiming
  games/quiz.ts         72 original questions (12 in each of 6 categories), speed scoring
  games/imposter.ts     word lists, computer clues and bluffs, clue cleaning, vote tally
  party.ts              Party Points, standings and tie-breaks, awards, playlist checks, recommendations
apps/server
  games/{snakes,carrom,quiz,imposter}.ts   one controller per game, same interface as Phase 1
  PartyRoom.ts          Game Party engine, votes, stats, achievements, per-player secrets
  social.ts             session stats, achievements, daily group challenge
apps/web
  design/GameTable.tsx, TableArt.tsx   the homepage's 2.5D game table
  party/*               builder, favourites, between-games screen, finale, recap
  games/{snakes,carrom,quiz,imposter}/*  the new game screens
```

**One source of truth for game facts.** `GAME_INFO` (players, length, mood, live) is defined once in the shared package. The server uses it to check the room. The site uses it for cards, the builder and the recommendations.

**Secrets.** Each player's state message is built separately, as before. A new `secret` field carries only that player's own Imposter role. It is null for everyone else.

## 2. UI/UX changes

**Homepage**
- The jet opening scene was deleted: the component file and its 130 KB of inline pictures.
- The old WebGL Ludo/kart hero was deleted.
- The new first screen has:
  - the Wildcard brand and headline;
  - Create room, plus a Join-by-code box;
  - a large tactile violet **Game Party** card;
  - a game table.

**The game table** is a 2.5D scene built with CSS 3D. Nothing on it is a stock picture.
- Every game has its own hand-drawn object:
  - boards lying flat: Ludo, Carrom, Snakes & Ladders, the Draw & Guess sketchpad;
  - pieces standing up and facing you: Four in a Row frame, quiz card, Imposter mask, Quick Clash buzzer, kart.
- Moving the pointer tilts the table slightly.
- Hovering over or focusing a piece lifts it and shows its name and whether it's live.
- Clicking a piece opens that game.
- It needs no WebGL, so it works on any phone.
- With reduced motion or low-data mode, the tilt and floating stop.
- On phones, a scrollable row of game chips sits above the fold. The table follows below it.

**Below the first screen**
- The collection: 9 cards with category filters.
- A Game Party section: three steps and a clearly labelled example scoreboard.
- How it works.

**Game library and game details**
- Category colours.
- A "Live" or "Next planned" badge on every card.
- An "Add to a Game Party" button.

**Lobby**
- A Game Party card.
- Voting for the next game.
- The daily challenge.
- "Tonight in this room": wins, streaks and badges.
- Quiz and Imposter settings.
- Clearer seat notes. For example, "Carrom needs exactly 2 or 4".

**Toasts**
- Achievements of real people.
- Skipped party games, with the reason.

## 3. Design system

| | |
|---|---|
| Theme | **Light is the default** (ivory `#F8F7F2`, navy ink `#253449`). Dark is optional and remembered. |
| Action colour | Teal `#39B8AD` |
| Heat | Coral `#FF786E` |
| Game Party | Violet `#9A8AFB` |
| Trophies and wins | Gold `#F3C65D` |
| Categories | Board = teal, racing = coral, party = violet, quick = gold. Every card, chip and playlist row wears its colour. |
| Type | Outfit (headings), Manrope (body). Two families. |
| Buttons | Solid "lip" shadows that press down when tapped. |
| Avoided | Glass, glow and random gradients. |

The token names from Phase 1 were kept (`accent`, `coral`, `primary`, and so on), so every older screen picked up the new look.

## 4. New games (all LIVE: server rules, computer players, full browser UI)

| Game | Players | What's real |
|---|---|---|
| Snakes & Ladders | 2–6 | Full 100-square board: 8 ladders, 10 snakes. Server dice use the same provably fair seed as Ludo, with proof at the end. Counters walk square by square, then climb or slide. Exact landing on 100. A 6 rolls again; three 6s lose the turn. 20 s turn timer with auto-roll. |
| Carrom | 2 or 4 (partners opposite) | Deterministic physics shared by the server and the browser. The server runs the shot. Every phone replays the same shot from the same rounded start, then snaps to the server's result. Striker placement is checked (it can't overlap a coin). Aim by slingshot drag or sliders, with a power control. Pocketing a coin earns another shot. **Fouls:** pocketing the striker returns one of your pocketed coins and ends your turn. **Queen:** must be covered in the same shot or the next one, otherwise it goes back to the centre. First side to pocket all 9 wins. At the 90-shot cap, the side with more coins pocketed wins, or it's a draw. |
| Quiz Battle | 2–12 | Six categories: Cricket, Bollywood, General knowledge, Science, Technology, Indian culture. 72 original questions. 15 s per question. 500 points plus up to 500 for speed, timed by the server. **The right answer is never sent until the question closes** (tested). Answers lock in. Live scores; reveal shows who picked what. Equal scores share a place. |
| Imposter | 3–12; 1 or 2 imposters (2 needs 6+) | Roles and the word exist only in the server controller and in each player's own `secret`. Flow: reveal → one-word clues (cleaned on the server; civilians can't type the word) → discussion (the host can end it early) → secret votes (a tie or skips means nobody goes) → result → up to 3 rounds. Civilians win by voting out every imposter. Imposters win by surviving or matching the civilians in number. |

**Draw & Guess** stays **"Next planned"**. It is not a button anywhere and can't be added to a party.

## 5. Improved games

- Ludo, Kerb Rush, Four in a Row and Quick Clash use the new palette and type. Their rules didn't change.
- In a Game Party, a draw (Four in a Row, Carrom) now counts as a shared first place for everyone in it.

## 6. Game Party flow

1. **Build.** You can build on the home page's `/party` builder, from the lobby's Game Party card, or from a saved favourite.
   - Set the player count, time available, mood and an optional title.
   - Pick 2–6 games, add and remove them, and move them up or down.
   - The builder shows the playlist with artwork, players, length and category.
   - It shows an estimated total, labelled as an estimate.
   - The scoring rules are always one tap away.
   - Duplicates are impossible. Tapping a picked game takes it out.
   - Games that don't fit the group can't be picked, and the card says why. For example, "Carrom needs exactly 2 or 4 players".
2. **Room.** "Create the party room" makes one room with the playlist attached. The server checks it again.
   - Guests join by code and see the same playlist live, read-only.
   - The host starts when everyone is ready.
3. **Between games.**
   - The last game's places are turned into points (+10, +7, +5, +2).
   - Animated standings, with up/down movement from the second game on.
   - The leader.
   - A done / now / next strip.
   - What's next, with the host's Play, Skip next game and End party now. Guests see "Waiting for the host".
4. **Finale.**
   - A trophy and the champion, or joint champions.
   - An animated podium.
   - The final table with every player's place in every game.
   - Game by game.
   - Awards, only when the data supports them.
   - A recap to copy or send to WhatsApp.
   - "Play this party again" (same room).
   - Save as favourite.

**Favourites** are saved in this browser's localStorage only, and the screen says so. You can save, rename, edit (load), duplicate, delete and start them.

## 7. Scoring and leaderboard logic (server-side, in `party.ts`)

**Points**
- Each game's verified places become Party Points: 1st 10, 2nd 7, 3rd 5, everyone else 2.
- Raw game scores are never used.
- Tied places share points.

**Standings**
- Ordered by points, then most 1st places, then most 2nd places.
- Anyone still level shares the rank, and the title becomes "Joint champions".

**When people come and go**
- **Someone leaves mid-game:** the server plays their seat to the end. They keep their points, and the final table marks them as "left".
- **Someone joins mid-party:** they play the next games and score from then on.
- **A game no longer fits the player count:** it is skipped with the reason shown to everyone.
- **The host stops a game:** it is marked "abandoned" and nobody scores for it.
- **The host ends the party:** every remaining game is marked "skipped".

**Awards**, each given only when the data supports it:

| Award | When it's given |
|---|---|
| Best performer | 2+ wins |
| Most consistent | 3+ games, smallest spread of places |
| Biggest comeback | Climbed 2+ places after game 1, with 3+ games played |
| Best racer, Board boss, Quiz whiz, Fastest fingers, Sharpest detective | Won the matching games |

**No client can send points or a winner.** No such message exists, and the test sends a fake one and checks it is rejected.

## 8. Social features

- **Next-game voting** in the lobby: everyone can vote, everyone sees the tallies, and the host can pick the most-wanted game in one tap.
- **Achievements**, given by the server from real results: First Victory, Racing Champion, Ludo Master, Carrom King, Ladder Climber, Quiz Whiz, Master of Disguise, Detective, Hat-trick, Comeback Player, Party Champion.
- **Daily group challenge.** Every room gets the same challenge on a given day (picked from the Indian date). Progress is per room.
- **Session stats** per player: played, wins, streak.
- **Party recap** and **rematch of the same playlist**.
- **Presence:**
  - online / ready / reconnecting / left;
  - a new `playing` flag tells players from watchers;
  - a dropped player shows as "reconnecting" to everyone.

## 9. Backend changes

**Messages**
- New: `partySetup`, `startParty`, `nextParty`, `skipParty`, `endParty`, `replayParty`, `vote`, `snakes.roll`, `carrom.shot`, `quiz.answer`, `imposter.clue`, `imposter.vote`, `imposter.next`.
- Every message is checked with zod.
- The old 3–5 game `party` message was replaced; it was not duplicated.

**Server checks**
- Playlist length 2–6.
- Unique and live game IDs.
- Player-count fit.
- Host-only setup.
- Points, round progression and the final standings.

**Rooms**
- `POST /api/rooms` accepts an optional `partyDraft`, checked on the server.
- Rooms now hold up to 12 players.

**What is stored where (no databases, no accounts)**

| Kind | What |
|---|---|
| Temporary (server memory, gone when the room closes) | Rooms, matches, parties, votes, stats, achievements, challenge progress |
| This browser only (localStorage) | Guest name and face, theme, language, low-data mode, saved parties, the builder draft |
| Permanent | Nothing |

## 10. Files

**New**
- `packages/shared/src/party.ts`
- `packages/shared/src/games/{meta,snakes,carrom,quiz,quizCategories,imposter}.ts`
- `packages/shared/src/party.test.ts`
- `packages/shared/src/games/newgames.test.ts`
- `apps/server/src/games/{snakes,carrom,quiz,imposter}.ts`
- `apps/server/src/social.ts`
- `apps/server/src/phase2.test.ts`
- `apps/web/src/design/{GameTable,TableArt}.tsx`
- `apps/web/src/party/*`
- `apps/web/src/games/{common.tsx,snakes,carrom,quiz,imposter}/*`
- `tests/e2e_phase2.py`
- `docs/screenshots/phase2/*`

**Changed**
- `packages/shared/src/{protocol,index}.ts`
- `packages/shared/package.json` (`sideEffects: false`, which keeps the quiz bank out of the first download)
- `apps/server/src/{PartyRoom,messages,types,index}.ts`
- Web: `index.html`, `App.tsx`, `styles/index.css`, `lib/{router,strings}.ts`, `data/games.ts`, `design/{GameCard,GameArt,primitives}.tsx`
- Web screens: `screens/{Landing,GameLibrary,Lobby,PartyMode,Results,GameScreen,CreateRoom,layout}.tsx`
- Web room client: `room/{types,ColyseusRoomClient,LazyRoomClient}.ts`
- Colour constants in `three/*`, `games/ludo/*` and `games/race/RaceCanvas3D.tsx`
- `tests/e2e.py` (homepage checks updated)

**Removed**
- `components/ui/taxiing-jet-steps.tsx`
- `three/HeroScene.tsx`

## 11. Tests run (actual results)

| Suite | Result |
|---|---|
| Shared unit tests (`npm test -w packages/shared`) | **52 passed** (6 files) |
| Server socket tests (`npm test -w apps/server`) | **16 passed**: 7 from Phase 1 + 9 new, real WebSocket clients |
| Type checks (shared, server, web) | Clean |
| Phase 1 browser suite (`tests/e2e.py`) | **10/10 passed** |
| Phase 2 browser suite (`tests/e2e_phase2.py`) | **24/24 passed**, 0 console errors |
| Build | Main bundle 109 KB gzipped. Game screens, party screens and the 3D race load on demand. |

**Server socket tests cover:**
- a full Snakes game with the fair-dice proof replayed;
- Carrom against a Hard computer, including a refused fake shot;
- Carrom refusing 3 players;
- Quiz never leaking the answer early;
- Imposter: the word never reaches the imposter's phone before the game ends;
- playlist checks and host-only setup;
- a 3-game party with totals checked against every round, awards, replay and end;
- a player leaving mid-party: seat played out, points kept, the next incompatible game skipped with a reason;
- votes and achievements.

**Phase 2 browser suite:** every person is a separate browser context. Computer players are added through the UI and labelled CPU. They are not counted as real clients.

The 23 required checks:
1. Homepage
2. Light by default
3. Dark mode, kept after reload
4. Four entry points to Game Party
5. Playlist from the suggestion
6. Add and remove
7. Reorder
8. Duplicates impossible
9. 3 players blocks Carrom and Four in a Row, with reasons
10. Party room created from the builder
11. Join by typed code on a phone-sized context
12–14. Quick Clash → Quiz Battle → Snakes & Ladders played in one room; the host moves to the next game; totals add up
15. Ties (see limitations)
16. Disconnection
17. Final leaderboard
18. Recap copied, plus WhatsApp link
19. Favourites: save, reload, rename, duplicate, delete, load
20. Mobile at 375 px
21. Routes
22. No dead buttons
23. No console errors

Extra browser checks:
- Carrom aimed and played to the end.
- Imposter roles, clues and votes played to the end.
- Replaying a whole party.

Screenshots are in `docs/screenshots/phase2/`.

## 12. Known limitations (honest list)

**Tests**
- **Ties in the browser:** a tie can't be forced through real play, so the browser check only confirms the screen. Tie scoring, shared places and joint champions are proven by `party.test.ts` and the server tests.

**Carrom**
- Simplified house rules:
  - no "thumbing";
  - the queen may be covered after your last coin;
  - the rebound rule isn't modelled;
  - a 90-shot cap ends very long games.
- There is no spin.

**Imposter**
- Discussion happens out loud or with reactions and preset chat lines. Guests still can't type free chat, which is the Phase 1 safety choice.

**Quiz**
- 72 questions, so they repeat after a few games.
- Questions are in English only.

**Hindi**
- The new screens' headings, buttons and party text are translated.
- How-to-play steps, some messages from the server, and game content are still English.

**Player colours**
- There are 8 player colours. In 9–12 player rooms colours repeat; names and faces still tell players apart.

**Session-only data**
- Achievements, stats and the daily challenge last only as long as the room.

**Preview**
- The published preview has no game server, so rooms only work when the server is running (see README).

Phase 3 work (accounts, saved history, Draw & Guess, the proper invite-link server route) was not started.
