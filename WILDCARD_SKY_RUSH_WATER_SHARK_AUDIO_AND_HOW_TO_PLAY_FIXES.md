# Wildcard: Sky Rush water, sharks, sound and How to Play

31 December 2026

## 1. In short

| | Before | Now |
|---|---|---|
| Sharks | Seen only near the sea, with a red marker, a name card and a mode where you played the shark | 16 to 21 sharks swim in the river itself. No marker, card, window or shark mode |
| Water | One wave picture moving over a flat colour | Layered waves carried by the current, shallow and deep colour, river bed, cliffs mirrored in it, real wake and foam |
| Touching water | An engine rattle, a ringing knock and a bell tone together: sounded like metal | One splash or skim. Metal is heard only for metal |
| How to Play | A text list, missing on small phones | One guide for all 17 games, with drawn controls, in five places |

## 2. Sharks

**Cause.** The body under water was only drawn by the sea's own shader. In the river there was nothing to see until a shark jumped.

- The shark is drawn twice: solid above the surface, and dimmed and coloured by the water below it.
- Each has its own winding path along the bends, with its own depth, speed and rests. Every path was checked against rocks, bridge piers and gate floats.
- A charge follows one smooth curve from where the shark is. Nothing jumps from place to place any more.
- The fin breaks the surface at least 2.5 seconds before a jump. That is the warning.
- The water answers: ripples behind the fin, a bow wave in a charge, a boil at the take-off, a splash when it falls back.

**Removed, and why:** the mode **Be the Shark**. This brief says that the shark must not be a character or a screen of its own, and the mode was exactly that. Speed race and armed race are unchanged.

## 3. Water

- Waves of different size and direction, from a calculated wave spectrum, carried by the current.
- Depth decides the colour: clear over the shallows with the bed and light patterns showing, dark green in the middle.
- Cliffs and sky are mirrored softly, more at a low angle. The sun gives small broken glints, not one white patch.
- Foam at the banks, and white water where the river parts around rocks and gate floats.
- The wake and spray come from the plane's real position and speed. They fade when it leaves the water.

## 4. The metallic sound

**Cause, measured.** Three sounds started on one hard touch of the water:

1. The rules mark the engine as "coughing" after hard water. The same mark played the stutter of a *damaged* engine, a rough saw-like tone.
2. The knock of a floating log rang like a pipe (87 % of it was one clear tone).
3. A bell tone for "Close!" could ring at the same moment.

**Fix.** The causes were separated, not turned down.

- Water makes the engine duller and lower. The stutter is only for damage.
- Every contact goes through one place that picks the sound by material. Water has no way to any sound but water.
- One contact makes one sound. Splashes come in four sizes with three takes each, never at quite the same speed.
- Skimming is a soft loop of fine spray that fades when the plane leaves the water.
- A log is a dull thud and a small splash. A near miss is moving air.

**Heard in a real browser, by touching each thing on purpose:**

| Touched | Sound that played |
|---|---|
| Water, soft | water |
| Water, hard | water |
| Water, with the dive key held down | water |
| Rock | rock |
| Metal pier | metal |
| Metal bridge | metal |
| Floating log | wood, water |
| Banks | grass, rock |

## 5. How to Play

Each guide has the goal, the rules, how to win, the controls for phone and computer, special things, and playing with friends.

- **Controls are drawn:** a small phone with numbered places to touch, and keys as keycaps. The device you hold is shown first.
- **Kerb Rush** has a picture for each way to steer (buttons, tilt, slide) and starts with the one you have chosen.
- **Where:** the first screen of every game page, the lobby, the top bar in a match, the pause card of Terrace Dash and Sky Rush, and a "?" when a phone is held sideways and the top bar is hidden.
- **Playing alone, the game waits while you read.** With friends it cannot wait, so the race goes on.
- **For new games:** the text is data in `apps/web/src/data/guides.ts`. A game without a guide does not compile.

**Games updated:** Sky Rush, Kerb Rush, Terrace Dash, Rust Rumble, Wild, 8 Ball Pool, Carrom, Ludo, Snakes & Ladders, Four in a Row, Quiz Battle, Imposter, Quick Clash, Mini Golf, Tile Trio, Memory Match, FreeCell.

**Also fixed on the way:**

- In a live match an open dialog could lose its focus and scroll back to the top each time the page was drawn again.
- On phones narrower than 400 px the "?" was hidden. Now the sound button gives way there; sound is still in the settings.

## 6. Files

- **Rules:** `packages/shared/src/games/sky.ts`, `sky.test.ts`
- **Sky Rush:** `apps/web/src/games/sky/` `glsl.ts`, `stage.ts`, `sound.ts`, `play.ts`, `sky.css`, `SkySolo.tsx`, `SkyView.tsx`
- **Pictures:** `apps/web/public/sky/waves.jpg`, `foam.jpg` (both calculated by a script, not taken from anywhere)
- **How to Play, new:** `apps/web/src/data/guides.ts`, `guides.test.ts`, `apps/web/src/design/HowTo.tsx`
- **How to Play, connected in:** `data/games.ts`, `design/GameShell.tsx`, `design/primitives.tsx`, `screens/GameDetailPage.tsx`, `GameLibrary.tsx`, `GameScreen.tsx`, `ArcadePlay.tsx`, `lobby/Plan.tsx`, `games/arcade/RunnerGame.tsx`, `games/race/RaceView.tsx`, `games/rumble/RumbleView.tsx`
- **Tests:** `tests/e2e_howto.py` (new), `tests/e2e_sky.py`
- **Texts:** `README.md`, `SKY_RUSH_DEEP_RESEARCH_AND_GAME_DESIGN.md`, `WILDCARD_SKY_RUSH_REPORT.md`

## 7. What was checked

**Automatic:** type check, and 355 unit tests (76 for the server, 194 for the rules, 85 for the website). All pass.

**In real browsers** (Chrome, several players at once, phone and laptop sizes):

| Set | Passed |
|---|---|
| How to Play (new) | 6 of 6 |
| Sky Rush | 9 of 9 |
| Kerb Rush | 10 of 10 |
| Kerb Rush on a phone | 16 of 16 |
| Terrace Dash | 8 of 8 |
| Rust Rumble | 6 of 6 * |
| Wild | 8 of 8 |
| 8 Ball Pool | 11 of 11 |
| Mini Golf | 7 of 7 |
| Ludo, Snakes, Four in a Row | 6 of 6 |
| Memory, Tile Trio, FreeCell | 8 of 8 |
| Levels, Quiz, Imposter, Quick Clash | 12 of 12 |
| Library and solo games | 14 of 14 |
| Homepage | 13 of 13 |
| Screen sizes | 11 of 11 |
| Glass panels | 6 of 6 |
| Rooms and lobby | 16 of 16 |
| Game Party | 4 of 4 |
| First games together | 10 of 10 |
| Phase 2 games | 24 of 24 |
| Phase 5 games | 9 of 9 |
| All games, 11 sizes | 12 of 12 |

\* In the full run Rust Rumble had 4 of 6. One check looked for a sentence that the new guide had lost; the sentence is back. The other counts loose scrap in two browsers at nearly the same moment and was off by 9 once. It then passed three times in a row. Nothing in Rust Rumble's rules or network code was changed, but this check is not fully steady.

**Looked at by eye:** sharks swimming, charging and jumping; the plane skimming; gorge, jungle and sea at three quality levels, on a laptop and on a phone held sideways; the guide of all 17 games.

**One test was changed on purpose.** The check for Be the Shark was replaced, because the mode is gone. New checks look for sharks in the river, no shark screen, and the right sound for each material.

**Races are as before.** In simulated races every plane finished and the times stayed the same (about 200 seconds on easy, 150 on hard).

## 8. Not verified, and limits

- **No real phone was used.** Phones were simulated in Chrome: size, touch and sideways.
- **Speed on a real graphics chip is unknown.** Here everything is drawn by the processor. Compared that way, the new water costs about the same as the old.
- **Nobody listened with ears.** The sounds were recorded and measured, and the names of the sounds that played were checked.
- Safari and Firefox, and friends on the real internet, were not tried.
- On the Performance setting the water has simpler reflections.
- The guide is in English only, also when the homepage is set to Hindi.
