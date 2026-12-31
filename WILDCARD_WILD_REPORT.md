# Wild

A new game, number 17: Wildcard's own card game for 2 to 8 people.

## Implemented
- **Its own deck:** 110 cards in Wildcard's four suits, drawn for this game. No card design, name or picture of another card game is used. Matching a suit or a number is an old, free idea.
- **How to win:** first with no cards wins the round. Cards left in a hand are points. After three rounds the fewest points wins. One round is also possible.
- **Special cards:** Stop, Turn, Take 2, Take 3, Gift (give a card to anyone), Swirl (every hand moves on) and Wild.
- **"Last card!"** Forget to press it, and a friend can catch you: two more cards.
- **House rules, more every round.** Round 1 is plain, round 2 has one, round 3 has two. A rematch starts with one more, up to three. There are seven: Jump in, Lucky sevens, Storm, Fog, Heavy cards, Flood, Quick hands. The host can turn them off.
- **Friends, computers or both**, against the computer alone, and as a round in a Game Party.
- **Secret hands.** The server sends each phone only its own cards.
- Somebody away or gone does not stop the table: the server plays on for them.
- The table shows whose turn it is, the direction, what to match, what you must take, and in words what just happened.

No game was removed. No other game's rules were changed.

## Tested automatically
- 10 tests for the rules: every special card, every catch, five house rules in detail, and 600 whole rounds by computers. No card was ever lost or doubled.
- 3 tests with a real server and network players: a whole match, refused cheating (cards you don't hold, somebody else's turn, old messages), and a player who does nothing or leaves.
- 1 test for the hand: 1 to 24 cards always fit five sizes, each with a strip of at least 34 pixels to tap.
- 8,000 practice rounds by computers, 2 to 8 players: all finished, usually after 27 to 71 turns.

## Tested with real browser clients
`python3 tests/e2e_wild.py`, 8 checks: a whole match on two screens with a computer, the messages searched for the other player's hand (never there), refused cards, a reload, six screen sizes with 2 to 8 players, 18 cards on a small phone, rematch, Game Party, no errors.

Ten more browser test sets were run again with Wild in the website: library, homepage, glass panels, layout, Game Party, rooms, arcade platform and all board, party and puzzle games. All pass. The number of games in three of them was raised by one.

The 3D games (Kerb Rush, Terrace Dash, Rust Rumble, Sky Rush, Mini Golf, pool on phones) were not run again: none of their files changed since their last full run, which passed.

One homepage check compares two pictures of a page at rest. It failed once in an earlier run and passed in the last one. The cause was found: two or three pixels at the edge of a button differ by one shade in about 1 of 12 tries on the test computer. Nothing moves, and the check was not changed.

## Visually reviewed
The cards, the table, choosing a suit, a card and a person, house rules, counting, on phone (upright and sideways), tablet and laptop.

## Not yet verified
- A real phone, real friends and the real internet.
- Whether the house rules are fun and fair with people. Computers can't tell.
- Safari and Firefox.

## To put it online
Copy everything inside `arena` over the project folder, commit and push. Nothing has to be deleted.
