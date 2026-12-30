# Rounds that change and get harder, and new Quiz Battle, Imposter and Quick Clash

**No real phone was used.** Phone sizes and touches were pretended in Chrome.

## 1. Every round is different, and harder

When a room plays the same game again:

| Game | 1st time | 2nd time | 3rd time and later |
| --- | --- | --- | --- |
| Kerb Rush | The map the host picks, or a surprise | Always another place | All 18 routes come before one comes back |
| Tile Trio | Two Towers, 48 tiles | Butterfly, 48 tiles, some faces hidden | Stairs, Cross, Pyramid, Fortress: up to 63 tiles |
| Memory Match | 10 pairs | 12 pairs, and closed cards change places | 15 pairs, then 15 with moving cards |
| FreeCell | 4 free cells | 3 free cells | 2 free cells |
| Mini Golf | 3 holes | 3 other holes | All 18 holes come before one comes back |
| Snakes & Ladders | Garden board | Snow Peak board | Desert board, then Garden again |
| Quiz Battle | 3 hard questions of 8 | 4 of 8 | 5 of 8 |
| Imposter | One of 7 categories | Another category | All 8 categories come before one comes back |
| Quick Clash | Level 1 | Level 2 | Level 3 |

Playing alone:

- **Tile Trio** has ten boards. Clear one to open the next.
- **Memory Match** has eight levels. From level 2 you have only so many flips. From level 4 two closed cards change places after a few misses.
- **FreeCell** has Classic, Hard and Expert (4, 3 and 2 free cells).
- **Kerb Rush time trial** has a "Next map" button.

**Not changed, on purpose:** Ludo, Carrom, 8 Ball Pool and Four in a Row. The board is the game there. For a harder game, set the computers to Hard. Terrace Dash is a new route every run already, and gets faster by itself.

## 2. New things to play

- **120 hard quiz questions**, 20 in each category. There are 360 now. No question comes twice in a room until all of its kind have been used.
- **75 new Imposter words** in three new categories: Jobs, Special days and Hard ones. There are 200 now.
- **4 new Quick Clash challenges**: What's next, Who left, Flip it and Word jumble. There are 10 now.
- **2 new Snakes & Ladders boards.** A careful player needs about 13 turns on Garden, 15 on Snow Peak and 16 on Desert (worked out by a simulation).

## 3. New look (batch 4)

- **Quiz Battle:** a stage with a curtain in the colour of the category and a picture for it. Your answer locks in, then the points and "3 in a row" show on the stage.
- **Imposter:** a dark room with one lamp. Everyone sits round a table, with their clue in front of them. Votes and the result show at the table. On a very small phone with many players there is no room for the table, so it is two rows of cards.
- **Quick Clash:** each challenge has its own stage: a big buzzer, a stopwatch, a chalkboard, letter tiles. Three lamps come on before the start, and the result shows who is ahead.

All pictures are our own. Together the new ones are about 0.8 MB, and a game only downloads the ones it uses. If they can't be fetched, plain colours are drawn and the games still work. With reduced motion or low-data mode the movement is left out.

## 4. Faults found and fixed

- **Tile Trio:** the old boards in rooms were pure luck: the computer cleared none of 150, even on Hard. Every new board is made so that it can be cleared.
- **Snakes & Ladders:** climbing a ladder could sometimes stop with an error.

## 5. Checks

| What | Result |
| --- | --- |
| All earlier browser checks (13 sets, 158 checks) | 156 passed in the full run |
| Failed 1: Imposter on some screen sizes | A real fault of the new table: a seat could stick out for a moment. Fixed. Then that check passed 3 of 3, and its whole set 12 of 12 |
| Failed 2: Kerb Rush, the clock after turning the phone upright, 0.1 s off | Run again alone three times: passed 3 of 3. The race itself was not changed in this version |
| Batch 2 and 3 checks (boards, cards) | All 12 passed |
| New: `tests/e2e_levels.py` | 11 of 11: levels, rounds in a room, moving cards, fewer cells, three boards, the Imposter table, the quiz stage at six sizes, all ten Quick Clash challenges upright and sideways |
| Unit tests | All 292 passed. New ones check that every Tile Trio board can be cleared, that every puzzle has exactly one right answer, and that rooms never repeat too early |
| Built the way Vercel does it (website part alone) | Passed |

Two older checks were **extended**, not made easier. The Quick Clash one (G1) reads the answer off the screen, so it had to learn the four new challenges and the harder sums. The pretend players in the server's arcade tests now play the board they were given and say which one it was, as the site does; without that the server refuses their result, which is right.

**Looked at by eye:** all three new screens on a phone, a small phone, a laptop and with the dark theme; Quick Clash also sideways; all ten Tile Trio boards; both new Snakes boards.

**Not checked:** real phones, real players on different networks, and the live site with this version.

## 6. While it is being updated

The website (Vercel) and the server (Render) update a few minutes apart. In those minutes rooms still play the old rounds, and a page that was opened before the update may ask to be refreshed after a Tile Trio or FreeCell round.
