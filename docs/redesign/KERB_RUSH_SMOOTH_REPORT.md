# Kerb Rush: steering and smoothness

Reported after Phase 5 part 1 went live: Left turned the car right and Right turned it left, the car never reached its speed, and the race kept lagging. All three were real.

## What was wrong

| What a player noticed | Cause |
| --- | --- |
| Left and right swapped | The physics turned the wrong way for "right". The test driver used the same rule, so every test agreed with the mistake. |
| The car never got up to speed | The race was written for 30 steps a second, but the room's clock only looks 20 times a second. On the server the whole race ran at two thirds of its speed. |
| The car was pulled back all the time | The phone drove at full speed, the slower server disagreed about ten times a second. It also didn't use each control exactly once. |
| Shaking even without a correction | Your car moved 30 times a second on a 60 Hz screen. |
| Heavy on phones | The whole 3D scene was rebuilt up to 30 times a second to change the speed number. |
| Bumps with nobody there | Other cars were drawn about a fifth of a second in the past. |

## What changed

- Right is right and Left is left, in the 3D view and the top-down view.
- The server runs the race by real time. If it is late it catches up instead of slowing the race.
- Every control is numbered and moves the car exactly once, on the phone and on the server, so they agree. Nobody can go faster by sending more controls.
- Cars are drawn between steps, timed by the screen. Other cars are drawn where they are now.
- The speed and the drift bar no longer redraw the screen. Materials are lighter. On a phone that can't keep up, the picture gets a little softer instead of stuttering.
- A slow moment on the connection no longer moves countdowns, and no longer risks a disconnect during a race.
- Mini Golf: the ball rolls at the same speed on every screen (it was twice as fast at 120 Hz).
- 8 Ball Pool, Carrom, Terrace Dash: drawn between steps, so they glide on every screen.

The race is about 50% faster than before, because it now runs at the speed it was designed for. Best laps saved on a device before this were set in the slow race.

## Measured, before and after

Same drive, pretend mobile connection (60 to 100 ms each way, uneven):

| | Before | After |
| --- | --- | --- |
| Distance in 20 s | 243 m | 364 m |
| Biggest jump of your car in one picture (normal movement is about 0.43 m) | 0.77 m | 0.015 m |
| Uneven movement of other cars (95th percentile) | 0.87 m | 0.03 m |
| Real browser, slow connection: pictures where your car stood still | 43% | 0 to 1% |

## Tests added

- `packages/shared`: right is the driver's right at every heading, with and without drift.
- `apps/web`: the car moves to the right of the picture through the real camera, on all three circuits.
- `apps/server/src/raceSmooth.test.ts`: the real server and the real phone code over a late, uneven, stuck connection; a server that pauses; a phone at 20 pictures a second; a cheater sending too many controls.
- `tests/e2e_games.py` G8: real Left and Right buttons in a real browser.

One old test read the sign of the drift charge; it now reads its size, because the sign follows the steering direction.

## Not verified

Real phones, real mobile data, Safari and Firefox.
