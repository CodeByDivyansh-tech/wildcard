# Kerb Rush and Terrace Dash: phone speed, controls and graphics

This step does phases 1, 2 and most of 4 of the plan: phone speed and controls for Kerb Rush, a new Terrace Dash, and its new look. Phase 3, more graphics for Kerb Rush, is not in this step.

**No real phone was used.** The test machine has no graphics chip, no tilt sensor and no speaker. The drawing times below compare the old version with the new one on that machine. They are not what a phone will show.

## Why Kerb Rush lagged on phones

| Cause found | What was done |
| --- | --- |
| Every picture asked too much of the graphics chip: six noise patterns worked out per dot, full shiny materials on grass, sand and leaves | One small ready-made noise picture instead of six patterns. Plain light on things that are not shiny. The car, water and wet road keep the better materials |
| 120 Hz phones tried to draw 120 pictures a second, could not, and stuttered | Those phones now draw an even 60. If 60 can't be held, a steady 30 |
| The game looked for a good quality only after the race had begun, so the first seconds were the worst | It measures during the countdown and chooses before GO |
| The numbers and the small map were redrawn with every picture | Numbers 10 times a second, map 16 times a second |
| Far trees were as detailed as near ones | Far trees are simpler |

The network was not the cause of uneven pictures. Your own car is moved on the phone at once and corrected later, as before.

### Before and after, same machine

| Kerb Rush, Balanced | Before | After | Change |
| --- | --- | --- | --- |
| Meadow Loop, one picture | 699 ms | 486 ms | −30% |
| Harbour Run | 818 ms | 632 ms | −23% |
| Dune Sweep | 661 ms | 453 ms | −31% |
| Page work per picture (layout and paint) | about 1.1 ms | about 0.6 ms | about half |

These times are long because a processor is doing a graphics chip's job. Only the change matters.

### Picture quality

**Automatic**, **Performance**, **Balanced** and **High** are in the game menu. Automatic measures the device and is the default. A phone is not put on the lowest level just because it is a phone. "Show speed numbers" in the same menu shows pictures per second, the slowest picture, page time and network time.

## Kerb Rush controls on a phone

- **Tilt to steer.** The way you hold the phone at the start is straight ahead. The Reset button also sets straight ahead again. Works upright and sideways, with a small dead zone, smoothing and three levels of sensitivity.
- **Hold the right side** for gas. **Hold the left side** to brake. Both together drift.
- **No tilt sensor, or permission refused:** slide the thumb that holds the gas. The game changes to this by itself.
- iPhones ask for permission only after a tap. A "no" is remembered for the visit.
- A short lesson shows the first time. The old buttons can be turned on in the menu.
- The laptop keys are the same.

## Terrace Dash

### How it plays now

| Part | What a player notices |
| --- | --- |
| Moves | A jump has a real rise and fall. Swipe down in the air to land fast. A swipe made slightly early is remembered. One swipe is one move however long it is, and up-then-left works without lifting |
| Level | Gaps between buildings, ramps to a raised path, full rows that must be jumped or slid under, and four kinds of roof |
| Pick-ups | Kite (fly for a while), magnet, umbrella (saves you once), double points |
| Score | Clean moves and close calls raise a multiplier up to ×5. A clipped edge costs the multiplier, not the run |
| Goals | Three small goals at a time, kept on the device |
| Today's run | The same rooftops for everyone that day |
| First run | Each swipe is shown when it is first needed, with time a little slower. Once only |
| Controls | Swipes, or arrow keys and WASD. Buttons are off by default and can be turned on in the menu |

Changing lanes alone no longer wins: it never got past 400 m in 1,000 tries.

**Old bests:** the scoring is new, so old and new scores can't be compared. The old best is kept on the device and no longer competes with the new one.

### How it looks

Real 3D rooftops with day passing into night: tiled, tin, garden and workshop roofs, water tanks, plants, dishes, streets below and a hazy city behind. The runner has joints and changes pose for running, jumping, sliding, flying and falling. Hurdles are still yellow, bars purple and walls red.

One picture takes about half the time of a Kerb Rush picture on the same machine (218 ms against 432 ms, Balanced). It uses 35 to 67 draw calls and 37,000 to 95,000 triangles. Five long runs one after the other held memory steady at 14 MB.

Without 3D, or with low data mode on, the older simple view is used with the same rules.

## Graphics techniques

| Used | Where |
| --- | --- |
| Colour, roughness and bump pictures made in code | Roofs, road, walls |
| Soft shadows | Both games |
| Haze with distance | Both games |
| Moving clouds painted on the sky | Both games |
| Water waves with an edge shine | Harbour Run |
| Film-like colour curve (AgX) | Both games. ACES turns bright reds and yellows harsh, and those colours mark the hurdles |
| Soft glow on lamps only | Kerb Rush, on High only |
| Light from windows at night | Terrace Dash |
| Drawing many copies in one go | Trees, tanks, windows, coins |

| Left out | Why |
| --- | --- |
| Volumetric clouds and fog | Many steps per dot. Too slow for a phone, and haze gives most of the depth |
| Mirror reflections | Draws the whole scene twice |
| Underwater light patterns, light through skin | Nothing in these two games would show them |
| Strong glow | It hides obstacles and gives the neon look the brief asks to avoid |
| Motion blur | Costs an extra pass and blurs hurdles at the moment they must be read. A light version for Kerb Rush on High belongs to phase 3 |

## Tests

| What | How | Result |
| --- | --- | --- |
| Rules, both sides | Unit tests | 137 shared, 45 server, 32 web, all pass |
| Kerb Rush phone controls | Browser with simulated fingers and tilt, `tests/e2e_phone_controls.py` | 10 of 10 |
| Terrace Dash | Browser with simulated fingers at four screen sizes, `tests/e2e_terrace_dash.py` | 8 of 8 |
| Kerb Rush races and time trials | Browser, `tests/e2e_kerb_rush.py` | 7 of 7 |
| Everything else, laptop and phone sizes | The ten older browser test files | 124 of 124 |
| Terrace Dash fairness | The server replays each run | Same score in 300 of 300 |
| Terrace Dash can always be survived | A careful computer player on 1,000 different rooftops | 1,000 of 1,000 full runs |
| Look | Pictures of both games, day and night, upright and sideways | Looked at one by one |

In the first full round two checks failed and were put right: a longer description pushed a button under the tab bar on one phone size, and one new test depended on luck. A third, on the homepage, failed once while the machine was busy with other work and passed both times after that. After the last fixes, the five test files they touch were run again. The other eight were run just before those fixes.

Tests that changed because the game did, not to make them pass:

- Older Kerb Rush tests press the old buttons, so they turn "buttons" on first. Tilt and hold have their own ten tests.
- Two older Terrace Dash checks press its buttons, so they turn them on first. Swipes have their own tests.
- One check said Terrace Dash has no daily run. It has one now.

Faults the new tests found, now fixed: one long swipe counted as two moves, a tip could stay on the screen after a crash, and on short phones "Run again" was below the edge.

## Not checked

- Speed on any real phone, and real tilt sensors. A browser pretending to be a phone does not prove either.
- iPhone, Safari and Firefox.
- How the sounds come across.

## Known limits

- Full screen and locking to sideways are not offered by iPhone browsers. Steering works without them.
- Push the site and the server together. A room that plays Terrace Dash while only one is updated is told to refresh.
- In very tall windows the sky takes a large part of the picture.

## Left to do

1. Your check on a real phone, with speed numbers on.
2. Phase 3: more for Kerb Rush's surroundings, with light motion blur on High only.
3. Then the Rust Rumble prototype.
