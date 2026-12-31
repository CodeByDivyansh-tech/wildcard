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

The suits are our own shapes. Do not swap them for the symbols of another card game. In the game Wild they are called Diamond, Petal, Wheel and Leaf, in inks that stay apart on a dark table (`games/wild/WildCardFace.tsx`), and the lamp over the table takes the colour of the suit to match.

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
| `HeroTitle`, `ShaderCanvas`, `GlowGroup` | The homepage's moving headline, moving backgrounds and lit card edges. Homepage only |
| `Hand` | Three games fanned like cards: a Game Party before it starts. Homepage |
| `SlowServerNote` | Says why, when the server takes more than 4 seconds |
| `SiteHeader` | Header, plus the tab bar on phones |

## The homepage

The homepage is dark in both themes, because its backgrounds are made of light. The rest of the site follows the chosen theme, so the theme button is on the other pages.

- The light is always the four suit colours. On a game's card it is the colour of its family.
- Words come first: the background is dimmed behind the headline. `tests/e2e_home.py` measures it (3:1 or better for the headline, 4.5:1 for small text).
- One moving background on screen at a time. Nothing else on the site glows.

## The room

- One table (`.table-felt`), dark in both themes, lit in the colour of the chosen game's family. Friends sit around it; the game, or tonight's hand of games, lies in the middle.
- One main button (`ActionBar`): Start for the host, Ready for everyone else. Under the thumb on phones, at the top of the side column on wide screens.
- Everything that can be set lives in Room options. Votes appear when the host asks for one; history appears after something has been played.
- Between games the table of points comes first: it opens in the old order, then the rows move. What's next, and who rests, sits beside it.

## Pictures

Covers are real captures of the games, made by `tests/capture_posters.py`. Run it again whenever a game's look changes, then `tests/capture_share_image.py` for the picture shown in WhatsApp. `GameArt` holds small line icons for places under 48 px, where a picture can't be read.

## Motion

Short and quiet by default. Celebration is kept for wins and champions. Reduced motion and low-data mode switch it off.

## Not finished yet

The inside of most games still uses older colours and smaller text. They are redone game by game in Phases 5 and 6.
