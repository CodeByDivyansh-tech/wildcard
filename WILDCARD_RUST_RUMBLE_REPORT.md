# Rust Rumble

A new game. Six trucks in an arena. Ram the others, their scrap falls out, pick it up. Whoever holds the most scrap when the time runs out wins the round. It is not a race.

## Implemented
- **Online rooms.** 1 to 6 friends in a room; computers fill the match to four trucks (the host can turn that off). It also works in Game Party (one round) and in Quick start (against five computers).
- **Three places, a new one every round:** shipyard hall, scrapyard with mud, ship's deck that rolls in the waves. Each has 2 or 3 layouts, and each new match starts in another place.
- **Harder every round:** columns and tyre piles move, drops lie further apart, the ship rolls.
- **Power-ups from the crane, one at a time:** magnet (pulls scrap in) and shield (stops one hit).
- **Last 10 seconds:** every piece of scrap counts double.
- **Badges:** most hits, biggest steal, won a round at the last second.
- **Corner map:** you, the others, the scrap and the next drop.
- **Graphics:** Low, Medium, High and Auto. Auto lowers the quality when the device is slow.
- **Fix in Kerb Rush:** about 1 time in 25 the same place could come twice in a row. The picker in `apps/server/src/games/race.ts` is corrected.
- **Fix in the Kerb Rush time trial:** after turning the phone back, the car could drive for one picture before the count began.

No game was removed.

## Tested automatically
- Unit tests: 175 shared, 76 website, 64 server. All pass.
- 90 simulated rounds in each place: nobody left the arena, and the lead changed 8 to 17 times a round.

## Tested with real browser clients
`python3 tests/e2e_rumble.py`, 6 checks: a whole match on a phone held sideways with two thumbs, two friends in one room (and one of them reloading), six screen sizes, Game Party and rematch, library and game page, no errors on any page.

All 17 browser test sets of the website were run. Five checks failed on the first run:
- Four counted the games and now expect one more (library, search, two on the homepage). They pass.
- One found a real small fault in the Kerb Rush time trial, now fixed (see above). It passed 16 of 16 times afterwards, with the test unchanged.

One Rust Rumble check also failed on the first run, because loading ate the short test round. The check now waits for a fresh round and is stricter than before. All 6 pass.

## Visually reviewed
All three places on Medium, scrapyard and ship also on Low, the shield, the magnet, the result screens and the cover.

## Not yet verified
- **A real phone or laptop.** All of the above ran on a computer without a graphics card, so the real speed is unknown.
- Real internet with long delays. The friends' test ran on one computer.
- Six real people at once. Two were tested.

## To put it online
The server has new code, so **both Vercel and Render must update**. If only Vercel updates, the game is in the list but a room cannot start it.
