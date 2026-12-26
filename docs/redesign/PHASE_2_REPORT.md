# Phase 2 report: homepage and games

26 December 2026. No server code, game rules or shared packages were changed. Only the website needs updating.

## What was completed

| Part | Result |
| --- | --- |
| Homepage | Join, Create and a ready-made Game Party on the first screen. 2,707 px long on a phone, down from 7,244 |
| Tonight's hand | Three real games held like cards. "Play this hand" opens the party builder with them. "Deal again" deals three others that four friends can play |
| What fits tonight? | Four games each for two people, the whole gang, five minutes, or on your own |
| Games page | Asks "How many of you?" first, then one search box. Every game appears once. 3,307 px on a phone, down from 5,008 |
| Your games | Saved, favourite and recent games in one row, from this device |
| Game pages | One main button on the first phone screen, and the other ways to play in a list. Empty dashes are gone |
| Link preview | A Wildcard picture, title and text when the link is shared |
| Sleeping server | The site wakes the server as soon as someone arrives. If making or joining a room takes more than 4 seconds, the screen says why |

## Not in the original plan

- **Deal again** was added because it makes the card idea useful, not only decorative.
- **Waking the server** was added because the live site runs on free hosting, where the first room can take up to a minute.

## Removed, and why

| Removed | Why |
| --- | --- |
| "Popular games" row and play counts on cards | Counts restart whenever the server restarts, and free hosting restarts often. The real count is still on each game's own page |
| "New in the arcade" row | It was a fixed list written by hand |
| "How to play" filter (solo, online and so on) | "Just me" and "2" now split the list by how you play |
| Separate rows for quick, single-player and multiplayer games | They repeated the same games |
| The "Example" party panel | It showed invented players and scores |
| "Featured" 8 Ball Pool panel | Replaced by the hand of games |

## Changed from the plan

- "How a night goes" uses small drawings, not screenshots, because the room and party screens are redone in Phases 3 and 4.
- The picture is the same for every shared link. A picture for each room would need a different kind of link and a change on the server.

## Tests

| Suite | Result | Build |
| --- | --- | --- |
| Shared rules, server, website | 102/102, 31/31, 2/2 | Final |
| Layout | 11/11 (four new checks) | Final |
| Main end to end | 10/10 | Before two small style fixes |
| Game Party | 24/24 | Same |
| Arcade | 14/14 | Same |
| Mobile and Pool | 11/11 | Same |
| Rooms and multiplayer | 16/16 | Same |
| Phase 2 gate | 12/12 | Same |
| Earlier fixes still present | 52/52 | Final |

The two style fixes were the width of the hand of cards on tablets, and an icon that shrank inside a button.

New checks: dealing hands, the main button on the first phone screen, the sleeping server, and the link preview.

**Old tests that were changed.** They described the old pages: the featured game, the sideways rows, the mode filter and the popular row. They now check the same things in their new places. The library check is stricter: every game must appear exactly once. The checker for earlier fixes looked for a line of code that no longer exists, so it now looks for the new page.

## Status

- **Implemented:** everything in the first table.
- **Tested automatically:** all suites above.
- **Tested in real browsers:** Chrome only.
- **Reviewed by eye:** home, games and game pages on phone and desktop; home on a tablet; home, games and game pages in dark; home in Hindi.
- **Not yet verified:** the link picture inside WhatsApp, real phones, Safari and Firefox.

Pictures are in `docs/redesign/phase-2/`.
