# Tilt steering that follows your hand, and a new look for Terrace Dash

Phases 1 and 2 of the quality upgrade, and the inventory for phase 3 (`GAME_INVENTORY.md`).

**No real phone was used.** The test machine has no tilt sensor, graphics chip or speaker. The steering was checked with a simulated sensor that behaves the way Chrome's does. Your phone is the last check.

## Phase 1: Kerb Rush steering

### Why it felt wrong

| Cause | What it did |
| --- | --- |
| Chrome sends no tilt reading while a phone moves less than about 0.1 degree. The game took 0.8 seconds of silence as "sensor lost" | Hold a turn with a steady hand, and the car straightened by itself |
| The smoothing moved only when a reading came | Bring the phone back and stop, and the car could keep a little steering |
| It measured how far the phone's edge drops, not how far you turn it. Leaning back, the edge drops much less | A 10 degree turn gave 8% steering at a normal playing angle, so you had to turn the phone hard |
| The curve gave very little at small tilts | Small tilts seemed dead |

The earlier browser test hid the first cause: its pretend sensor never fell silent. That test was wrong and is rewritten.

### What it does now

| Phone turned by | Old, upright | Old, leaning back 60° | New, either way |
| --- | --- | --- | --- |
| 5° | 8% | 1% | about 14% |
| 10° | 27% | 8% | about 34% |
| 15° | 48% | 17% | about 62% |
| 20° | 71% | 26% | 100% |

- **Dead zone:** 0.9 degrees, and the steering starts from nothing at its edge.
- **Smoothing:** the wheel behaves like a damped spring, moved with every picture. It has no jumps and does not swing past the middle. The delay is about 0.04 seconds, the same as before.
- **Setting:** "Tilt for a full turn", from 12 to 36 degrees, in the game menu, with a live needle and a Center button.
- **Before the race:** "Hold it comfortably. This is straight ahead."
- **During the race:** a thin line shows the steering. Tap it to make the way you hold the phone the new middle.
- **Speed numbers** now also show the tilt, the steering it gives, and readings per second.

Gas on the right side, brake on the left, both to drift, sliding as fallback, buttons and laptop keys are as they were.

### The same pretend driver, old and new

It sees the road, reacts 0.15 seconds late and has a slightly shaky hand. One lap, phone leaning back:

| | Old, 45° | New, 45° | Old, 65° | New, 65° |
| --- | --- | --- | --- | --- |
| Meadow Loop: hands turned, average | 22° | 12° | 22° | 11° |
| Harbour Run | 15° | 9° | 22° | 12° |
| Dune Sweep | 17° | 8° | 20° | 10° |
| Seconds off the road, all three | 0 | 0 | 19 | 0 |

## Phase 2: Terrace Dash

The rules, speeds, jumps, collisions and scores are not touched: no file of the rules changed.

| Part | What changed |
| --- | --- |
| Buildings | Three kinds: old ones with shutters, blocks with balconies, newer ones with long windows. Curtains, sills, rain streaks, pipes, a ledge at the top with its shadow. Far windows melt together instead of flickering |
| Skyline | Tiled roofs, domes, towers that step in, masts, rooms and gardens on the neighbours' roofs, solar panels, washing, two rows of hills |
| Clock tower | One at every 500 m. Its hands show the time of day in the run. It lights up at night |
| Bunting | Hangs across the way just before a street, so you know a jump is coming |
| Chalk pattern | On the roof where that jump lands |
| Roofs | Separate tiles with grout, rust on tin sheets, cracks, moss along the walls, puddles that hold the sky |
| Obstacles | Worn paint, dirt at the foot, washing that moves in the wind. Same colours and same shapes: yellow jump, purple slide, red go round |
| Air | Haze that thickens down in the streets and warms towards the sun |
| Runner | A scarf that streams with speed, light along the edges, a better slide |
| Camera | Steps to the side before and after a run, so you see the runner and the town |
| Start, pause, result | Words over the living city instead of a card that hides it. The result shows how far the next clock tower is |

### Cost of one picture, same machine

| Quality | Before | After | Kerb Rush, for scale |
| --- | --- | --- | --- |
| Performance | 88 ms | 101 ms | |
| Balanced | 222 ms | 258 ms | 453 to 632 ms |
| High | 455 ms | 506 ms | |

A processor is doing a graphics chip's job here, so only the comparison matters. Balanced costs 16% more than before and is still about half of Kerb Rush. The first version of the new look cost 55% more; sharing noise pictures and skipping work nobody can see brought it down. The game still measures the phone before the first run and lowers the sharpness if needed.

### Techniques

Used: noise for wear and colour, bump pictures on the roofs, contact shading, soft sun shadows, haze by distance and height, sky colours by the hour, edge light on the runner and obstacles, a colour curve for each hour, glow on lamps.

Left out: volumetric clouds and fog (too slow on phones; the haze does the job), motion blur (hurdles must stay sharp), full physical materials on Performance and Balanced (High has them), and a separate glow pass, because the lamps already have their own glow.

## Tests

| What | How | Result |
| --- | --- | --- |
| Rules, both sides | Unit tests | 137 shared, 45 server, 38 web, all pass |
| Tilt | Unit tests with a sensor that stays silent like Chrome's, and a lap of all six circuits at three phone angles | Part of the 38 |
| Kerb Rush phone controls | Browser, simulated fingers and tilt | 11 of 11 |
| Terrace Dash | Browser, four screen sizes | 8 of 8 |
| Kerb Rush races and time trials | Browser | 7 of 7 |
| Everything else, rooms and parties included | The ten older browser test files | 124 of 124 |
| Look | Pictures by day, evening and night, upright and sideways, and every new screen at four sizes | Looked at one by one |

The two layout fixes in Imposter and Snakes & Ladders came last. The three test files that cover those games were run again after them. The others had run just before.

## Not checked

- Real phones and their sensors, iPhone, Safari and Firefox, and sound.

## Known limits

- With the phone almost flat, turning it like a wheel barely changes what the sensor feels. Leaning it to a side works there. Holding it up a little is best.
- Holding a phone completely still for 4 seconds, for example on a table, switches to sliding. It switches back when the phone moves.

## Left to do

1. Your check on a real phone.
2. Phase 3, batch 1: Mini Golf, 8 Ball Pool and Carrom. Order and reasons are in `GAME_INVENTORY.md`.
3. Rust Rumble, then Sky Rush: a plain version to play first, then the graphics.
4. Phase 6, full check of the whole site on real phones.
