# Phase 3 report: The Table

27 December 2026. No server code, game rules or shared packages were changed. Only the website needs updating.

## What was completed

| Part | Result |
| --- | --- |
| 3D table | A night table with Kerb Rush, Carrom, 8 Ball Pool, Ludo and the Wild card. Each one moves when tapped, then shows its players, minutes and buttons to play |
| First screen | Play with friends, Play solo, All games and the code field. All four are above the tab bar, even on a 320 px phone |
| Play solo | Opens the games one person can play. From the table it starts a match against the computer at once |
| Game Party | Its own band on the homepage. The hand there and the cards on the table are always the same three games |
| Words | The homepage has 104 words. "How a night goes" and the three facts under it are gone |
| Look | The first screen is dark in both themes. The rest follows the chosen theme |
| Sound | Engine, strike, balls, dice and cards, only after a tap, with a sound button on the table |
| Link preview | New picture showing the table |

## How it stays light

| Limit | Allowed | Measured |
| --- | --- | --- |
| Still picture | 60 KB | 37 KB on phones, 58 KB on laptops |
| Extra 3D code, compressed | 240 KB | 191 KB |
| Triangles in the scene | 40,000 | 26,542 |
| Frames drawn while nothing moves | 0 | 0 |
| Loading screens | None | None |

The picture shows first and the page is complete with it. The 3D view then takes its place. If a device is slow, the table drops its shadows, then goes back to the picture for that visit. Reduced motion, low-data mode, data saver, very low memory and browsers without WebGL get the picture and never download the 3D code.

## Changed from the plan

- **Objects do not drop onto the table at the start.** The picture already shows them in place, so dropping them again would look like a fault. The lamp comes on instead, and the kart drives one quiet lap.
- **The table card has Play with friends and Play solo**, not one Play button. It saves a step.

## Tests

| Suite | Result | Build |
| --- | --- | --- |
| Shared rules, server, website | 102/102, 31/31, 6/6 (four new) | Final rules and server; website final |
| Homepage and table (new) | 13/13 | Final |
| Layout | 11/11 | Final |
| Main end to end | 10/10 | Before one small layout fix and the new link picture |
| Game Party | 24/24 | Same |
| Arcade | 14/14 | Same |
| Mobile and Pool | 11/11 | Same |
| Rooms and multiplayer | 16/16 | Same |
| Phase 2 gate | 12/12 | Same |
| Earlier fixes still present | 52/52 | Final |

The layout fix: at 1024 px wide, the hand of cards stuck out of the page by a few pixels. The layout check found it.

**One old check was changed.** It said the homepage must have no 3D canvas, because an earlier 3D opening was removed. This phase adds a 3D table on purpose, so the check now makes sure that the picture loads first and that five games are on the table.

## Status

- **Implemented:** everything in the first table.
- **Tested automatically and with real browser clients:** every object opens the right game and room, solo starts a real match, all fallbacks, keyboard use, phones from 320 px.
- **Looked at:** laptop, tablet and four phone sizes, English and Hindi, full and light 3D.
- **Not yet verified:** frame rate on real phones (the test machine has no graphics chip, so it can't measure this), how the sounds feel, Safari, Firefox, and the new picture inside WhatsApp.

## Next

Phase 4: rooms and Game Party.
