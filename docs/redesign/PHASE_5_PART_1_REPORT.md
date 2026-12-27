# Phase 5 report, part 1: better games

27 December 2026. This part changes the website, the shared rules and the server, so both Vercel and Render must update together.

## What changed

| Game | Before | Now |
| --- | --- | --- |
| Kerb Rush | One circuit, steering only | Three circuits, drift and boost, boost pads, and your best lap kept on your device |
| Quiz Battle | 72 questions | 240 questions, 40 in each category. A room sees every question before one comes back. The last question counts double |
| Quick Clash | The same reaction test three times | Six mini-challenges, three picked for each match. A rematch brings the other three |
| Imposter | 30 words | 125 words, 25 in each category, without repeats in a room |
| Snakes & Ladders | Pure luck | Roll two dice and choose one. The board shows where each would take you |
| Ludo | 25 seconds a turn | 20 seconds a turn. Quick mode has two tokens, one already out, and 12-second turns |
| Four in a Row | One game | Best of three, and players take turns to start |
| Mini Golf | 6 holes | 18 holes on three courses, with a best score for each |
| Rooftop Run | | Renamed Terrace Dash, because the old name is used by another game |

No game was removed. The records people already have on their devices are kept.

## How drift works

Hold Drift through a corner. The car turns tighter and leaves smoke. When the sparks turn gold, let go for a boost. A short drift gives nothing, and weaving down a straight is slower than driving normally (this has its own test).

## Tests

| Suite | Result |
| --- | --- |
| Shared rules | 121/121 |
| Server | 37/37 |
| Website | 2/2 |
| Improved games in real browsers (new) | 8/8 |
| Rooms and Game Party, five browsers | 4/4 |
| Homepage | 13/13 |
| Layout | 11/11 |
| Main end to end | 10/10 |
| Game Party | 24/24 |
| Arcade | 14/14 |
| Mobile and Pool | 11/11 |
| Rooms and multiplayer | 16/16 |
| Phase 2 gate | 12/12 |
| Earlier fixes still present | 52/52 |

The homepage, main, arcade, mobile and rooms suites ran before the last small layout fix for Quick Clash and Mini Golf on phones held sideways. The other suites ran after it.

In the new browser tests, Quick Clash was played by reading the answers off the screen, Snakes & Ladders was played to the end by two browsers, and a race was driven to the finish on every circuit.

**Old checks that were changed**, because the rules are different on purpose: Snakes & Ladders now needs a choice after each roll, Quick Clash may not include the reaction round, and the question and word counts are larger.

**Found and fixed while testing**

- Computer golfers got stuck behind walls. They now look for the way round.
- In Count up, the dots disappeared before anyone could see them.
- On phones held sideways, part of the Quick Clash puzzles was cut off and Mini Golf had to be scrolled.
- One quiz question was too long for a small phone.

## Status

- **Tested automatically and with real browser clients:** everything in the table above.
- **Looked at:** all three circuits, all six challenges, the new dice choice and the golf courses, on computer and phone sizes.
- **Not yet verified:** how drift feels to real people on real phones, the speed of the 3D race on older phones, Safari and Firefox.

## Part 2, still to do

Pool trick shots and clearer aiming on phones, a Carrom practice board with shot puzzles, Terrace Dash missions and more obstacles, better Imposter clue and vote screens, FreeCell streaks, and Tile Trio levels.
