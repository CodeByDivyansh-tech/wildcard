# Phase 4 report: rooms and Game Party

27 December 2026. This phase changes the website, the shared rules and the server, so both Vercel and Render must update together.

## What changed

| Part | Result |
| --- | --- |
| Lobby | Friends sit around one table with the game in the middle. Half the panels are gone |
| Start | One Start button for the host, one Ready button for everyone else |
| Settings | Laps, tokens, quiz topics, computer difficulty and voting are together in Room options |
| Votes | Shown only when the host asks for one |
| Waiting | A link to warm up in a solo game. When the host starts, you are brought to the match |
| Five friends | Games with fewer seats now work in a party: a different friend rests each time |
| Fair points | Whoever rests gets their own average, so resting never costs points |
| Last game | Counts double, so the party stays open to the end |
| Between games | The table comes first and the rows move to their new places. Next to it: what's next and who rests |
| Final screen | Podium, points for every game, everyone's best moment, and a picture to share |
| Go again | Same games again, or a new hand of three games you can see before it starts |

## The rules

| Players in the game | Points by place |
| --- | --- |
| 2 to 4 | 10, 7, 5, 2 |
| 5 | 10, 7, 5, 3, 1 |
| 6 | 10, 7, 5, 3, 2, 1 |
| 7 or more | 10, 8, 6, 5, 4, 3, 2, 1, then 1 |

- A game fits a party when at least half the group can play it. Four in a Row is refused for five people, with the reason.
- Computers rest before friends do. They score points, but can't be champion while two or more friends play.
- Someone who leaves and comes back with the same device keeps their points and colour.
- Because an average can change, points for resting can go up or down a little after your next game.

## Changed on purpose

- Guests can no longer open the playlist builder. They see the playlist in the lobby.
- Voting is off until the host turns it on.
- Today's group challenge moved into Room options.
- Choosing a single game removes the prepared playlist.

No game was removed.

## Fixed

- Quick Clash gave first and second place to two players with exactly the same result. They now share the place.
- On phones the Start button did not stay on screen while scrolling the lobby. It does now.

## Tests

| Suite | Result |
| --- | --- |
| Shared rules | 111/111 |
| Server | 33/33 |
| Website | 2/2 |
| Rooms and Game Party (new, five browsers) | 4/4 |
| Homepage | 13/13 |
| Layout | 11/11 |
| Main end to end | 10/10 |
| Game Party | 24/24 |
| Arcade | 14/14 |
| Mobile and Pool | 11/11 |
| Rooms and multiplayer | 16/16 |
| Phase 2 gate | 12/12 |
| Earlier fixes still present | 52/52 |

**The main test:** five separate browsers finished Kerb Rush, Carrom and Ludo in one party. One player lost the connection during Carrom and came back to the same seat. The final table on all five screens matched a table worked out again from the places. In the test a script pressed the keys and buttons in each browser, and the server ran with short timers.

**Old checks that were changed**, because the rules or screens are different on purpose: Carrom with three players is now allowed, the last game counts double, settings are opened through Room options, a vote must be opened first, and a new party room opens in the lobby.

## Status

- **Tested automatically and with real browser clients:** everything in the table above.
- **Looked at:** lobby, builder, between games, final screen and the shared picture, on computer, tablet and phone sizes, light and dark.
- **Not yet verified:** real people on different phones and networks, Safari, Firefox, and sharing the picture into WhatsApp from a phone.
