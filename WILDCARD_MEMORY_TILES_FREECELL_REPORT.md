# New Memory Match, Tile Trio and FreeCell

**No real phone was used.** Phone sizes and touches were pretended in Chrome.

Rules, scoring, challenges and rooms are **not changed**. All three games are still seen flat, as planned; only the cards, tiles and tables are new. Everything is our own work.

## 1. Own pictures instead of emoji

Memory Match and Tile Trio used the phone's emoji, which look different on every phone. They now share 16 pictures of our own: rickshaw, diya, kite, bat and ball, mango and others. Everyone sees the same ones.

## 2. Memory Match

- One drawn card back, on a wine-red felt table with a wooden rim.
- Cards turn over properly. A pair jumps and gets a gold edge. A miss shakes, then turns back.

## 3. Tile Trio

- Thick tiles with shadows by height, in a wooden tray.
- A rack with **seven places**. The last two have a gold edge, so you can see when it is getting full.
- A tile flies from the pile to its place. Three alike stay for half a moment, then go.

## 4. FreeCell

- A green felt table, and drawn kings, queens and jacks.
- All buttons in **one line** instead of three.
- Cards glide when they move, also with Undo.
- Places where the held card may go light up.
- On an upright phone the cards lie further apart, so they are easier to tap.
- Four kings when it is solved.

## 5. Fixed on the way

- Held sideways on a phone, the FreeCell table was taller than the screen and the Tile Trio rack was cut off. Now both fit.

## 6. Size

The pictures of all three games together are about 0.35 MB, and a game only downloads the ones it uses. If they can't be fetched, plain cards with emoji are drawn and the games still work.

With reduced motion or low-data mode nothing flies or glides.

## 7. Checks

| What | Result |
| --- | --- |
| All earlier browser checks (13 sets, 158 checks) | 157 passed in the full run |
| The 1 that failed: Kerb Rush, a race on each circuit. That one time the test driver never got a drift | Run again alone three times: passed 3 of 3, and its whole set 9 of 9. Kerb Rush was not changed in this version |
| New: `tests/e2e_cards.py` | 7 of 7: a whole Memory game, trios in Tile Trio, FreeCell on three screen sizes and with reduced motion, a FreeCell deal played to the finish, plain cards without the pictures, a phone held sideways |
| Unit tests | All passed (267) |
| Built the way Vercel does it (website part alone) | Passed |

**Looked at by eye:** all three on a phone screen (upright and sideways), on a laptop screen and with the dark theme.

**Not checked:** real phones, real players on different networks, and the live site with this version.
