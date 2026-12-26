# Wildcard design system

Wildcard is **a deck of cards on a table**. The page is the table, the things you hold are cards, and every colour has one meaning. The values live in one place: `apps/web/src/styles/index.css`.

## Colour

| Name | Light | Meaning |
| --- | --- | --- |
| `bg`, `bg-2` | `#eef2ef`, `#e3eae6` | The table |
| `surface` | `#ffffff` | A card, or anything you hold |
| `ink`, `ink-2`, `ink-3` | `#1b1d22`, `#3e4546`, `#555d5c` | Words, from loud to quiet |
| `primary` | ink | The one main action on a screen |
| `accent` (peacock) | `#0b6b70` | Board games, and "you" or "on" |
| `rani` | `#c01f5d` | Party games and Game Party. Nothing else |
| `marigold` | `#ffb52b` | Action games, and wins |
| `leaf` | `#3c7a2e` | Puzzles |
| `night` | `#1b1d22` | The stage behind a game or a champion |

- Each colour has `-soft` (background), `-ink` (text on it), `-text` (text on pale) and `-lip` (the edge of a button).
- Marigold itself never carries words on a pale background. Use `marigold-text`.
- Player colours (`--p1` to `--p8`) and Ludo seats belong to players and never change with the theme.
- Every text pair is 4.5:1 or better in both themes.

## The four suits

`design/Suit.tsx` draws Wildcard's own suits: a diamond for board games, four seats for party games, a wheel for action games and a leaf for puzzles. All four together make the Wild card: the logo, and the champion's card at the end of a Game Party. A hand of three cards is the sign for a Game Party.

The suits are our own shapes. Do not swap them for the symbols of another card game.

## Type

One family, **Anek**, for headings, text and Hindi. Eight sizes: 13, 15, 17, 20, 24, 30, 40 and 56 px (`text-xs` to `text-4xl`). Nothing on site, room or party screens is smaller than 13 px. No spaced-out capitals.

## Shape

- Three corners: `rounded-control` (12), `rounded-card` (18), `rounded-sheet` (26). Pills and avatars are round.
- A card has a thin edge and `shadow-1`. It lifts to `shadow-2` when you point at it.
- Buttons have a 2 px lip and sink when pressed.

## Components

| Component | Use |
| --- | --- |
| `Button` | `primary` for the main action, `party` for playing together (Game Party, and Play with friends on the homepage), `outline` for the rest |
| `PosterCard` | A game in the library: suit, real picture, name, players and minutes |
| `GameCard` | Picking a game in a room or a party. Says why when it can't be picked |
| `Suit`, `WildCard`, `HandArt` | The identity pieces |
| `GameTable` | The homepage's 3D table: a picture first, 3D when the device can. Homepage only |
| `Hand` | Three games fanned like cards: a Game Party before it starts. Homepage |
| `SlowServerNote` | Says why, when the server takes more than 4 seconds |
| `SiteHeader` | Header, plus the tab bar on phones |

## The night table

The homepage's first screen and header are dark in both themes (`data-theme="dark"` on that part of the page), because the table is lit by a lamp at night. The rest of the site follows the chosen theme. Every object on the table is a real game. Do not add objects that open nothing.

Limits, checked by `tests/e2e_table.py`: picture 60 KB, 3D code 240 KB compressed, 40,000 triangles, no drawing while idle or off screen.

## Pictures

Covers are real captures of the games, made by `tests/capture_posters.py`. Run it again whenever a game's look changes, then `tests/capture_share_image.py` for the picture shown in WhatsApp. `GameArt` holds small line icons for places under 48 px, where a picture can't be read.

## Motion

Short and quiet by default. Celebration is kept for wins and champions. Reduced motion and low-data mode switch it off.

## Not finished yet

The inside of most games still uses older colours and smaller text. They are redone game by game in Phases 5 and 6.
