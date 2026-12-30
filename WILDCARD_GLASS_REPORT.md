# Glass panels

## Implemented
- **Glass where something lies behind it:** the top bar, the floating bar on phones, every pop-up sheet, the panel on the homepage, and the pages of a game, a room and the results.
- **Each game's own picture** lies softly out of focus behind its page, so every page has its own colours.
- **No glass inside a running game.** Blurring a moving 3D picture makes phones stutter.
- **Solid panels** in low-data mode, with "reduce transparency" switched on, and in old browsers.
- **Fixed on the way:**
  - Quick Clash, "Odd one out": with the phone held sideways, large boards were cut off at the top and bottom.

## Tested automatically
- Unit tests, type check and build.

## Tested with real browser clients
- New: `python3 tests/e2e_glass.py`, 6 checks. It measures the contrast of about 3,400 pieces of text on the real pixels: 15 game pages and 5 rooms, light and dark. The lowest is 5.0 to 1; the standard asks for 4.5.
- 12 browser test sets were run with the glass. They found the main button hidden or cut on very small phones (320 and 360 pixels wide). That is fixed.
- Two Quick Clash checks looked at the screen too early or too late. They now watch the whole time; what they ask for is the same.

## Visually reviewed
Homepage, library, game page, room and options, on phone and laptop size, light and dark.

## Not yet verified
- Speed of the blur on a real phone. If a phone feels slow, low-data mode in Settings switches it off.
- Safari on a real iPhone.
