# Mobile gameplay, new look, and 8 Ball Pool

This round covers three things:

1. The mobile gameplay fixes from the brief that came with the Rooftop Run screenshot.
2. Phase A of the platform brief: a new visual system and the discovery pages.
3. Phase B: 8 Ball Pool with real physics, playable solo, against the computer, online 1-v-1, 2-v-2 doubles and in a Game Party.

Phases C to F (Carrom upgrade, Bowling, Darts, motorcycle racing, Fruit Slice, extra racing work) are **not** done; see "Remaining work".

## 1. What was wrong with the mobile layout

From the reference screenshot and a measured audit of every game at 375 × 667 (`tests/shots-audit/before`):

- **Black side margins.** The game sat in a narrow fixed-width column with dead space on both sides.
- **Wasted height.** The challenge panel took about a fifth of the screen and wrapped onto four lines, and the score bar was a separate block. That left the canvas a fixed-feeling box of about 440 px.
- **Two timers.** "0:18" in the challenge panel and "15s" in the score bar measured different things (time left versus time run), but neither was labelled.
- **Controls looked like website buttons.** The four arrows were plain outlined buttons.
- **Reactions bar.** A permanent bar of emoji at the bottom used up space under the controls.
- **Cramped header.** On narrow phones the header pushed the match number off ("Match 1" became "Ma…").
- **Other games scrolled.** Carrom's sliders, Mini Golf's hole card, the Snakes & Ladders Roll button and the Ludo dice panel all sat below the visible screen.

## 2. Full-screen viewport handling

`design/GameShell.tsx`, `.game-frame` in `styles/index.css`:

- **The frame is exactly the visible viewport.** It uses `100dvh` (falling back to `100vh`) and `width: 100%`, not `100vw`, which would add a scrollbar's width and cause sideways scrolling. The page behind a game is locked (`overflow: hidden`) while the game is open, which also stops pull-to-refresh fighting with swipes.
- **Safe areas.** `env(safe-area-inset-top/bottom/left/right)` is applied to the header and to the bottom control bars (`.safe-top`, `.safe-bottom`).
- **The stage takes the space that's left.** Header and control bar are `shrink-0`; the game stage is `flex-1 min-h-0`. Canvases measure their box with a `ResizeObserver` and redraw at the device pixel ratio, so they follow address-bar changes and rotation.
- **Boards keep their shape.** `FitBox` sizes Ludo, Snakes & Ladders, Carrom, Four in a Row and Mini Golf as large as they fit, centred, without stretching.

## 3. Language selection

- **Removed** from every game header, the in-game settings sheet, and the room and lobby headers.
- **Kept** in the site's own settings sheet (home, arcade and game pages), so the Hindi text infrastructure still works.
- **Sound, How to play, dark theme and low-data mode** remain in the game settings. On phones narrower than 400 px, How to play moves into that sheet so the title and room code are never cut off.

## 4. Timers

- **Rooftop Run** shows one countdown: "Time left" in the challenge bar during a challenge, or "2:59 left" in the HUD when playing solo.
- **FreeCell, Tile Trio and Mini Golf** each showed their own countdown during a challenge, beside the challenge's "Time left". Their own clock is now hidden in challenges. Solo play still shows elapsed time, labelled as such.

## 5. Controls

- **Rooftop Run** has four arcade keys: Left, Right (change lane), Slide and Jump. On the tested phones they measure 57 px.
  - Each key acts once on pointer-down; holding does not repeat.
  - Keys sink when pressed, buzz briefly where the phone supports it, block the browser's touch gestures (`touch-action: none`), and suppress the long-press menu.
  - Keyboard and swipes still work.
- **Challenge info** is a one-line bar with "Done" and "Time left". It collapses six seconds after the round starts, and you can tap it to read the rules again.
- **Reactions and quick chat** moved from the bottom bar into a small panel that opens from the header. A browser test checks that it stays on screen and never covers the controls.
- **Header**:
  - Back, title, room code and match number, connection status, reactions, sound and settings.
  - How to play also appears in the header on screens 400 px and wider.
  - All targets are 44 px; the connection chip shrinks to a dot on narrow phones.

## 6. Rooftop Run graphics (`games/arcade/runnerScene.ts`)

- **Scene:** a 2.5D perspective rooftop with a parapet, lane markings and roof tiles passing underfoot. A layered skyline at sunset has lit windows.
- **Obstacles:** three readable types — a hazard barrier you jump, a bar on posts you slide under, and a brick wall you must avoid by changing lane.
- **Coins** spin and burst into particles with a "+10" pop-up.
- **Runner:**
  - a run cycle with arm and leg swing;
  - a real jump arc;
  - a slide pose;
  - eased lane changes;
  - a camera that follows the lane.
- **On a hit:** the screen shakes and flashes red.
- **Reduced motion and low-data mode** turn off shake, particles and bobbing, and lower the canvas resolution.
- **States:** loading, ready, countdown, running, paused (also when you switch apps), disconnected notice, game over with a summary card, and run again. The run never ends on a frozen canvas.

## 7. Other game screens

| Game | Change |
|---|---|
| Carrom | Phones get a slim score bar, the board as large as it fits, and one shot bar (power, Shoot, "Fine-tune" opens the sliders). Wider screens keep the side panel. Only one layout is rendered at a time. |
| Mini Golf | The course fills the space. Putt bar at the bottom (Fine-tune for sliders). Hole and finish cards appear over the course. No duplicate timer in challenges. |
| Snakes & Ladders | Player positions in a slim row, the board fills the space, and the dice, status, turn timer and Roll share one bottom bar. |
| Ludo | Board fitted to the space. |
| FreeCell, Tile Trio | Duplicate challenge timers removed. |
| Every game | New compact header. |

Kerb Rush, Quiz Battle, Imposter, Memory Match, Four in a Row and Quick Clash already fitted at 320–457 px and were left alone.

## 8. Phase A: visual system and discovery

**What was wrong.** The site used bright teal and violet, chunky 4 px button "lips", heavy black outlines on cartoon posters with comic-book titles, and a floating cartoon game table as the hero. It looked generic and toy-like.

**New palette** (tokens in `styles/index.css`; both themes):

| Role | Colour |
|---|---|
| Paper | warm off-white `#F5F3ED` |
| Ink | charcoal `#242824` |
| Action | forest green `#315C45` |
| Heat, live moments | warm orange `#E58A42` |
| Game Party | dark slate `#39434A` |
| Trophies | ochre `#C99A3B` |
| Cream | `#E8E0CE` |

- **Categories** use muted, distinct colours: forest, orange, slate, olive, slate-blue, terracotta.
- **Buttons** have a 2 px edge instead of a 4 px lip, and press with a slight scale instead of a hop.
- **Hard-coded colours.** 99 hard-coded navy overlay colours were moved to the charcoal family.

**Covers are real gameplay.** `tests/capture_posters.py` opens each game in a browser, plays into a typical moment and crops the play area to 3:4. Nothing is drawn or invented. Draw & Guess, which isn't built, keeps its plain placeholder.

**Cards.** The title, tagline, players, modes and real play count sit under the image. Badges are quiet and there are no thick outlines.

**Featured game.** The home hero and the top of the arcade show a featured game (8 Ball Pool) from a real capture of the table, linking to its page. The floating cartoon table is gone.

**Arcade rows.** Featured, Recently played, Favourites, Popular (real plays only), New, Racing & Sports, Adventure & Arcade, Board, Puzzle & Brain, Multiplayer, Single player, Quick, Coming next. Search and filters (category, players, mode) are unchanged.

## 9. Phase B: 8 Ball Pool

### Modes, all working

| Mode | Notes |
|---|---|
| Solo practice | Clear all 15 balls, the 8 last, in as few shots as you can. Scratches and early 8s cost a penalty. Personal best is kept on this device. |
| Vs computer | Easy, Medium or Hard. |
| Online 1 vs 1 | Private room with a code or invite link. |
| Online doubles (2 vs 2) | Partners alternate and share a group; computer players can fill seats. |
| Game Party | Placements become Party Points. Pool needs exactly 2 or 4 players, and the playlist builder explains why when the count is wrong. |
| Rematch, results | Through the existing room flow. |

### Physics (`packages/shared/src/games/pool.ts`)

- **Table:** a 7-ft table with a 1980 × 990 mm playing area and 57.15 mm balls.
  - Six pockets: corner mouths about 116 mm, side mouths about 128 mm.
  - Cushions are straight noses with rounded jaw points at the pockets.
- **Fixed timestep:** 1/500 s. The fastest ball (7 m/s) moves 14 mm per step, under half a radius, so balls can't pass through each other.
- **Sliding and rolling.** Each ball has a velocity v and a contact-point slip u.
  - While sliding, friction μs·g = 0.2·g acts against u. It changes v by −μs·g·û and u by −(7/2)·μs·g·û (solid sphere, I = 2/5·m·R²).
  - When u reaches 0 the ball rolls, and only rolling resistance μr·g = 0.015·g slows it. A 1.2 m/s lag shot rolls about 5 m.
  - A unit test checks the textbook result: sliding lasts 2u/(7·μs·g), and the ball keeps 5/7 of its speed.
- **Cue strike.** Hitting at height b gives u = V·(1 − 2.5·b): b = 0.4 is instant roll, centre slides, low is draw. Side offset a gives side spin.
- **Ball on ball:** impulse J = −(1 + e)·(v_rel·n) / (1/m₁ + 1/m₂) with e = 0.94, applied to both balls.
  - Spin is unchanged by the impulse, so each ball's slip changes by its Δv. Stun, follow and draw come out of this one rule, with no special cases, and are tested.
  - Momentum conservation and energy loss are tested.
- **Cushions.** The normal velocity reverses with e = 0.78. Side spin grips the rubber and bends the rebound. Side spin decays at 0.45 m/s² of surface speed, because spin friction acts through a contact patch only a few millimetres wide.
- **Pockets.** A ball that leaves the cloth through a mouth is pocketed in the nearest pocket.
- **Deterministic.** Only + − × ÷ and `Math.sqrt` (correctly rounded in IEEE 754): no trigonometry, no `Math.hypot`, a fixed iteration order, and positions rounded to 0.01 mm after each shot. A server test replays a real break from the shot the client was sent and gets exactly the server's ball positions.

### Rules (WPA 8-ball, simplified where noted)

- **The break:**
  - Break from behind the head string.
  - A legal break pockets a ball or sends four object balls to cushions; otherwise the turn passes.
  - An 8 pocketed on the break is re-spotted. The table stays open after the break.
- **Groups:** the first clean pot after the break sets solids or stripes.
- **Fouls** give the opponent ball in hand anywhere:
  - no ball hit;
  - the wrong group (or the 8) hit first;
  - no cushion after contact when nothing is pocketed;
  - cue ball pocketed.
- **Winning:** clear your group, then pocket the 8. Pocketing the 8 early, or on a foul, loses.
- **Limits:** there is a 220-shot limit, after which fewer balls left wins. Calling the pocket is not required.

### Server (`apps/server/src/games/pool.ts`)

- **Authoritative.** The client sends only a shot intention: aim, power, cue-tip offset and, with ball in hand, a cue position. These are checked twice, by a zod schema and by `cleanShot`. The server runs the simulation, applies the rules and broadcasts the new state with the shot.
- **Rejected input:** out-of-turn shots, stale turns, impossible power or spin, and illegal cue placement. There is no message that sets a ball position or a score.
- **Timing:** 45 s per shot, after which a computer shot is played for you. The next turn waits until the shot has finished animating everywhere. Computer players use the same physics and rules.
- **Results:** the winner, how it ended, shots, best run, most pocketed, fouls and match time.

### Computer players

- **How they aim:** a ghost-ball target for each legal ball and pocket. Both paths are checked for blocking balls, and the speed is estimated from cloth friction.
- **How they choose:** the best candidates are simulated with the real physics and rules, and the outcome is scored.
  - Medium and Hard also try follow and draw, and count what's left for the next shot.
  - Hard plays safeties when nothing is on, leaving the opponent the fewest pots.
- **Ball in hand:** they place the cue ball behind a straight-in pot.
- **Aim error:** Easy ±1.7°, Medium ±0.6°, Hard ±0.2°.
- **Tested:** each level plays complete games to a winner, and Hard fouls on fewer than 25% of shots.

### Screen (`games/pool/`)

- **Drawing:** the table is drawn once per size (wood, cushions, lit cloth, pockets set into the rails, diamonds). Phones in portrait get it turned 90°, so it fills the screen.
- **Balls are shaded spheres.** Each pixel of a ball's sprite is lit from its surface normal, with diffuse light and a highlight. The pattern (stripe band, number disc, cue-ball dots) turns with an orientation matrix as the ball rolls. A sprite is only redrawn while its ball moves.
- **Cue and guide:** a tapered cue pulls back with power. The guide stops at the first ball: a ghost ball plus short stubs for the object ball and the cue ball. A red ✕ marks an illegal first ball.
- **Controls:**
  - press and drag on the table to aim, with ‹ › for fine aim (hold to keep turning);
  - drag the power bar and let go to shoot;
  - a spin picker for where the tip hits;
  - drag the cue ball when you have ball in hand;
  - keyboard: ← → aim, ↑ ↓ power, Space shoots.
- **Replays.** Shots are replayed from the same deterministic simulation, with pocket drops, ball clicks and cushion and pocket sounds.

## 10. Files

**New:**
- `packages/shared/src/games/pool.ts`, `pool.test.ts`
- `apps/server/src/games/pool.ts`
- `apps/web/src/games/pool/render.ts`, `PoolTable.tsx`, `PoolView.tsx`, `PoolPractice.tsx`
- `apps/web/src/design/Featured.tsx`, `apps/web/src/lib/useMedia.ts`
- `apps/web/public/posters/*.webp` (15 covers and one featured image)
- `tests/capture_posters.py`, `tests/e2e_mobile_pool.py`, `tests/audit_mobile.py`

**Changed:**

| Area | Files |
|---|---|
| Shared | `protocol.ts`, `index.ts`, `games/meta.ts` |
| Server | `PartyRoom.ts`, `messages.ts`, `games/challenge.ts` (live provisional places), `phase2.test.ts` |
| Web design system | `styles/index.css`, `design/GameShell.tsx`, `design/Button.tsx`, `design/Icon.tsx`, `design/Posters.tsx`, `design/PosterCard.tsx`, `design/GameArt.tsx` |
| Web screens | `screens/GameScreen.tsx`, `screens/ArcadePlay.tsx`, `screens/Landing.tsx`, `screens/Arcade.tsx`, `screens/QuickStart.tsx`, `screens/layout.tsx` |
| Web games | `games/arcade/RunnerGame.tsx`, `games/arcade/runnerScene.ts`, `games/arcade/ChallengeView.tsx`, `games/arcade/GolfGame.tsx`, `games/arcade/FreeCellGame.tsx`, `games/arcade/TilesGame.tsx`, `games/carrom/CarromView.tsx`, `games/snakes/SnakesView.tsx`, `games/ludo/LudoView.tsx`, `games/ludo/LudoBoard.tsx` |
| Web libraries | `lib/sound.ts`, `lib/motion.ts`, `lib/strings.ts`, `data/games.ts`, `room/types.ts` |
| Earlier browser tests | `tests/e2e.py`, `tests/e2e_phase2.py`, `tests/e2e_arcade.py`, updated where the home page and cover counts changed |

## 11. Tests run

All of these were run on the final build, against two real servers (normal and fast), in Chrome with real mobile contexts (touch, device pixel ratio 2).

| Suite | Result |
|---|---|
| Rules, physics and bots (`npm test -w packages/shared`) | 95 / 95, 21 of them new for pool |
| Real-server tests with socket clients (`npm test -w apps/server`) | 23 / 23, including the two new pool tests below |
| Type check (all packages) | clean |
| `tests/e2e_mobile_pool.py` (new) | 11 / 11 in one clean run, details below |
| `tests/e2e.py` (Phase 1) | 10 / 10 |
| `tests/e2e_phase2.py` (Phase 2) | 24 / 24 |
| `tests/e2e_arcade.py` (Arcade) | 14 / 14 |

The two new pool server tests cover:
1. Two real clients: out-of-turn, impossible and misplaced shots are refused; a real break gives the same balls on both screens and matches a local replay; the game is played to a verified result.
2. Doubles with four seats, played to a result.

What the mobile suite checks:
- **M1** Rooftop Run at 320, 360, 375, 390, 414, 430 and 457 px, a short 375 × 560 screen, landscape 844 × 390, tablet 768 and desktop 1440:
  - no sideways scroll and no page scroll;
  - controls on screen and at least 44 px;
  - the canvas below the header and at least half the screen on phones.
- **M2** Every Rooftop Run state.
- **M3** Four keys of 57 px, with press feedback.
- **M4** Pool practice on a phone: fine aim, the spin picker, and a pull-to-shoot break.
- **M5** Pool at every size listed in M1.
- **M6** Pool against a hard computer, which answers with real shots.
- **M7** The reactions and chat panel: on screen and clear of the controls.
- **M8** Going offline and coming back.
- **M9** Pool between two real browsers.
- **M10** FreeCell, Memory Match, Tile Trio and Mini Golf at 320 px.
- **M11** No console errors.

**Earlier suites updated on purpose, not to hide failures.** Some checks in the earlier suites were changed because the behaviour they tested changed by design:
- the home page now shows a featured game instead of the table;
- the background colours are new;
- there are 15 covers, not 14;
- pool now appears under the Solo filter.

**Two first-run failures in the new mobile suite were test bugs:**
- the vs-computer check didn't allow for a break that pockets a ball, which keeps your turn;
- the reconnect check didn't allow for the full-screen reconnect notice.

**Screenshots:**
- Rooftop Run at every size: `docs/screenshots/mobile/`
- Pool: `docs/screenshots/pool/`
- Pages: `docs/screenshots/pages/`

## 12. Known limitations

- **Pool physics:** no jump or massé shots, and no squirt, swerve or throw. Cushions are straight lines with point jaws. Rolling and sliding friction are single values, not cloth-specific.
- **Pool rules:**
  - no called pockets;
  - an illegal break simply passes the turn (no re-rack option);
  - the 8 on the break is always re-spotted.
- **Pool's computer** plans straight-in and cut pots, follow and draw, and simple safeties. It does not play banks or combinations on purpose.
- **Doubles** has been tested on the server with two real clients and two computer players, not yet in four real browsers.
- **Match history** is the room's last result and the end-of-game screen. There is no stored history across sessions.
- **The animation is a replay.** The opponent's shot is replayed from the shot data after the server has decided it. There is no live streaming of the cue during aiming.
- **Covers are a snapshot.** They come from captures, so they need re-running (`tests/capture_posters.py`) when a game's look changes.
- **The Playables reference** could not be studied directly: the page loads its games with JavaScript and returns nothing useful to a fetch. It was used only as a general product reference.

## 13. Remaining work (not started this round)

- **Phase C:** Carrom already has real, server-authoritative physics (impulse collisions, friction, pockets, the queen and covering it, doubles). It got the new phone layout only. Its visual upgrade (wood grain, shaded coins, the shared ball renderer) is still to do.
- **Phase D:** Bowling and Darts.
- **Phase E:** a motorcycle racing game, more Kerb Rush work, and Fruit Slice.
- **Phase F:** new Game Party combinations of the new games, four-browser tests for doubles, and performance profiling on a real low-end phone.
