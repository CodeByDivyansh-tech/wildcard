# Sky Rush

A new game, number 16. Small planes race 12 km down one river, from a mountain lake to the sea. Research and design: `SKY_RUSH_DEEP_RESEARCH_AND_GAME_DESIGN.md`.

## Implemented
- **Online rooms**, 2 to 8 friends. Computers fill a small group up to four planes; the host can turn that off. Also one round in a Game Party.
- **The host chooses:** pure speed, or armed.
- **Alone, on the device:** speed race, armed race and **Be the Shark**. No server is needed for these.
- **The river:** gorge, arch, two waterfalls, bridge, jungle, estuary and a narrow shortcut. Gates, rings, rocks, logs and sharks move every race. A rematch is harder, up to level 3.
- **Guns with a clear sight.** A circle shows exactly where the rounds go. It finds the height by itself, so you only aim left and right. It turns red when a plane is inside. Name, distance and strength of the plane stand above it. About a second of good aim downs a plane: it loses speed, it is never destroyed. Guns get hot.
- **Rockets and shield** on one button. A rocket needs about two seconds, with a warning.
- **Barrels** throw up a wall of water. **Balloons** give a rocket.
- **Sharks react.** They listen for low planes and jump where you will be. A shark that bites holds on until you steer hard left and right. In an armed race you can shoot it away.
- **Be the Shark.** Six planes race over you. A ring closes on the next plane; jump when it is green.
- **Hands off:** the plane follows the river gently by itself, until you steer.
- **Water sounds like water.** Metal is only heard at the steel bridge.
- Low, Medium, High and Auto graphics, thumb stick or tilt, short lessons on the first flight.

No game was removed. No existing game's rules were changed.

## Tested automatically
- New tests: 9 for the rules, 9 for the server, 4 for the phone side. All pass.
- 108 computer planes in each mode, speed and armed: all finished.
- Hands off for one minute: no crash in 24 of 24 races. Before the helper, the plane crashed after about 4 seconds.
- Shots: doing nothing is hit 10 of 10 times, a shield blocks 10 of 10, a hard turn dodges 8 of 10.
- Be the Shark: a jump on green bites about 9 times in 10.
- With 150 ms of delay the player's own plane shows no jumps.
- 8 armed planes: 17 KB a second for each phone, and under 1 % of one processor on the test computer.

## Tested with real browser clients
`python3 tests/e2e_sky.py`, 7 checks: a whole race alone with two thumbs, armed race and shark with keys, two friends in one room (one of them reloading), six screen sizes, results and a harder rematch, Game Party, library and game page, no errors on any page. All pass.

All 19 other browser test sets of the website were run again after Sky Rush was added. Three of them count or list the games: they failed at first because there is one game more. The number and the list were corrected, and all three pass now.

## Visually reviewed
Every part of the river, the sights, the shark, the phone buttons on six sizes, the result screens and the cover.

## Not yet verified
- **A real phone or laptop.** Everything ran on a computer without a graphics chip, so the real speed is unknown.
- **The real Render server.** The free plan is much slower than the test computer.
- Tilt was tested with pretend readings only.
- More than two real people at once.
- Safari and Firefox.

## The name
Other games already use "Sky Rush". The name is not changed. It should be decided before the game is promoted.

## To put it online
Copy everything inside `arena` over the project folder, commit and push. Nothing has to be deleted. Vercel and Render update by themselves. Push when nobody is playing.
