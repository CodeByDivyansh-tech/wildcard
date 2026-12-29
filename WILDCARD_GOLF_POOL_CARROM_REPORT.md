# Mini Golf in 3D, new 8 Ball Pool table, new Carrom board

**No real phone was used.** Phone sizes and touches were pretended in Chrome, on a machine without a graphics chip.

## 1. Mini Golf is now a 3D game

| Before | Now |
| --- | --- |
| A flat green rectangle for every course | Three places: a garden with a windmill, an arcade hall, a desert |
| Brown boxes for walls | Timber, brass-topped wood, or hewn stone, with shadows |
| Circles for bumpers | Flower pots, pinball bumpers, clay jars |
| A yellow patch for sand | A sunken bunker with a cut edge |
| A black circle for the cup | A real hole with a numbered flag that moves in the wind |
| A white dot for the ball | A golf ball that rolls, and a putter that swings |

- The rules, the 18 holes and the way the ball rolls are **not changed**. Rooms and challenges work as before.
- The windmill, trees, cactuses and arcade machines are **scenery**. The ball never touches them. There are no slopes, no water and no moving traps, because the ball's rules don't have them.
- Bunkers look deep. Sand slows the ball by the same amount as before.
- If a phone can't show 3D, if low-data mode is on, or if the files don't arrive in time, the old flat course appears and the game still works.

## 2. 8 Ball Pool (still seen from above)

- A new table: hardwood rails, cloth, cushions, leather pockets, pearl markers, lit by three lamps.
- Balls mirror the lamps and throw soft shadows away from them.
- A new cue with a joint, inlaid points and a wrapped grip.
- **Fixed:** the numbers on the balls were printed as a mirror image. They read the right way round now.
- The green 6 and 14 are darker, so they stand out from the cloth.
- Physics, rules and computer players are not changed.

## 3. Carrom (still seen from above)

- A hardwood frame, a lacquered wooden board with real grain, and nets in the pockets.
- Coins and striker with turned rings and one lamp for everything, whichever side you sit on.
- Sharper printed lines, arrows and a new centre star.
- Physics and rules are not changed.

All of this is our own work. No picture or model was taken from another game.

## 4. Size and speed

- Mini Golf downloads about 1.5 MB for the garden, 0.7 MB for the hall and 1.2 MB for the desert. This happens once, when the course is opened.
- The pool table is about 0.1 MB. The Carrom board and pieces together are about 0.1 MB.
- Time to draw one golf picture on the test machine: 80–100 ms on Performance, about 250 ms on Balanced. Terrace Dash on the same machine needs 115 ms and 302 ms. Golf also draws only when something moves.
- 8 Ball Pool, during a break, with the processor slowed four times: half the pictures came within 17 ms, 19 out of 20 within 25 ms.

## 5. Checks

| What | Result |
| --- | --- |
| All earlier browser checks (13 sets, 158 checks) | 157 passed in the full run |
| The one that failed: Kerb Rush, phone turned upright during a race. The clock on screen read 3.7 and then 3.8 | Run again alone three times: passed 3 of 3. Kerb Rush was not changed in this version |
| New: Mini Golf in 3D in real browsers (`tests/e2e_golf3d.py`) | 6 of 6: three courses, dragging to putt, a whole hole, the flat fallback twice over, ten visits in a row |
| Touch and picture agree in golf | A finger lands on exactly the spot of the course that it touches |
| Unit tests | All passed, 4 of them new for golf |
| Built the way Vercel does it (website part alone) | Passed |

**Looked at by eye:** all 18 golf holes, golf on a phone screen and a laptop screen, pool and Carrom on both.

**Not checked:** real phones, real players on different networks, and the live site with this version.
