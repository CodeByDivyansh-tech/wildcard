# Phase 1 report: foundations

23 December 2026. Nothing was deployed and nothing was pushed to git. No server code, shared game rules or deployment files were changed.

## What was completed

| Part | Result |
| --- | --- |
| Colours | One table, card and ink base, plus peacock, rani, marigold and leaf. Light and dark. All text pairs in the system are 4.5:1 or better |
| Type | One family, Anek, for English and Hindi. Eight sizes. Nothing under 13 px on site, room and party screens |
| Corners | Three sizes on site, room and party screens, instead of about 20 |
| Identity | Four suits of our own, a new logo and favicon, the Wild card for the champion, and a hand of cards for Game Party |
| Game cards | A white card with the suit, a real picture, the name, players and minutes. The party and lobby pickers now show the real game too |
| Game families | Seven categories became four: board, party, action and puzzle |
| Phone navigation | A tab bar with Home, Games, Party and Join. It never shows inside a room or game |
| Buttons | Ink for the main action, rani for Game Party, outline for the rest |
| Covers | All 14 recaptured in the new look |
| Cleanup | Seven old font packages, the unused home table, the hidden game pop-up, 14 old posters and several unused helpers removed |

## Changed from the plan

- **The fourth tab is Join, not Me.** The Me page is built in Phase 6. A tab that leads nowhere would be a fake button.
- **The single game registry on the website was not done.** It fits better in Phase 5, when each game's screen is opened anyway.
- **Type sizes are 13, 15, 17, 20, 24, 30, 40 and 56 px.** Anek is drawn a little smaller than the old fonts.

## Problems found and fixed on the way

- With larger text, the "You're still in room" reminder covered the Create button on phones. It is now a strip at the top of the page. It is hidden during full-screen solo games.
- Two quiz answers briefly shared one colour. Each answer now has its own suit colour.

## Known and left for later phases

- The inside of most games still uses older colours and some small text (Phases 5 and 6).
- The arcade page, homepage length and lobby order are unchanged (Phases 2 and 3).
- In Quick Clash, when nobody taps, two players on 0 points are ranked 1st and 2nd instead of sharing a place. Check in Phase 4.

## Tests

| Suite | Result | Build |
| --- | --- | --- |
| Shared rules and server | 102/102 and 31/31 | Final |
| Layout | 7/7 (two new checks: tab bar, text size) | Final |
| Game Party | 24/24 | Final, except one cover picture |
| Main end to end | 10/10 | Before the quiz colour fix and new covers |
| Arcade | 14/14 | Same |
| Mobile and Pool | 11/11 | Same |
| Rooms and multiplayer | 16/16 | Same |
| Phase 2 gate | 12/12 | Same |

**Old tests that were changed, and why**

- Two checks compared the page background with the old colour. They now expect the new one.
- One arcade check read SOLO and VS CPU labels from the cards. Those labels moved to each game's page, so it reads them there.
- The favourites check used the heart on the card. The heart moved to the game's page, so it uses that one.

## Status

- **Implemented:** everything in the first table.
- **Tested automatically:** all suites above.
- **Tested in real browsers:** Chrome only.
- **Reviewed by eye:** home, games, game page, party builder, join, create, lobby, quiz, between games and finale, in light. Home and quiz in dark. Home in Hindi.
- **Not yet verified:** real phones, Safari, Firefox, the live site, and every other screen in dark theme.

Pictures are in `docs/redesign/phase-1/`.
