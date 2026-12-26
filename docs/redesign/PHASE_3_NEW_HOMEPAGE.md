# New homepage report

27 December 2026. This replaces the 3D game table from Phase 3. No server code, game rules or shared packages were changed.

## What changed

| Part | Result |
| --- | --- |
| 3D table | Removed, with its pictures, tests and 191 KB of 3D code |
| First screen | A moving background of light rings in the four suit colours. Pressing on it sends out a new ring |
| Headline | "Game night" grows from thin to heavy letters, and thins out under the pointer. The line below keeps changing: the whole gang, your hostel floor, your cousins, the group chat |
| Buttons | Play with friends, Play solo and the room code |
| Passing games | All 14 covers move slowly along the bottom of the first screen. They stop under the pointer, a finger or the keyboard |
| What fits tonight? | Larger game cards whose edges light up near the pointer, in the colour of the game's family |
| Tonight's hand | Soft moving beams behind the three cards |
| Link preview | New picture of the new first screen |

## Where the ideas came from

| Idea given | What was built |
| --- | --- |
| Shader animation (21st.dev, by designali-in) | The same kind of effect, written new for Wildcard, because that page shows no licence. It needs no 3D library |
| Beams background (21st.dev, by kokonutd, MIT) | The same kind of effect, written new |
| Glow card code | Rewritten. The original stopped phones from scrolling when a finger started on a card, and ran one listener for every card |

## Tests

| Suite | Result | Build |
| --- | --- | --- |
| Shared rules, server, website | 102/102, 31/31, 2/2 | Final rules and server |
| Homepage (new) | 13/13 | Final |
| Layout | 11/11 | Final |
| Game Party | 24/24 | Final |
| Main end to end | 10/10 | Before a last padding fix on one button |
| Arcade | 14/14 | Same |
| Mobile and Pool | 11/11 | Same |
| Rooms and multiplayer | 16/16 | Same |
| Phase 2 gate | 12/12 | Same |
| Earlier fixes still present | 52/52 | Final |

**Old checks that were changed**, because the page is different on purpose: the theme button is tested on the Games page (the homepage is dark in both themes), and the moving row of games may be wider than the screen as long as the row itself fits. One check looked for a button inside each homepage card; now the whole card is the button.

**Found and fixed while testing**

- The coloured second line was hard to read when a bright ring passed behind it. The light is now dimmer behind the words.
- "Play with friends" was cut on 320 px phones.
- On some phone sizes Chrome drew a hard black strip at the top.

## Status

- **Tested automatically and with real browser clients:** every way to start a game, readability at 8 moments, reduced motion, low-data mode, no WebGL, a slow device, phones from 320 px, Hindi.
- **Looked at:** laptop, tablet and phone sizes.
- **Not yet verified:** smoothness on real phones, Safari, Firefox, and the new picture inside WhatsApp.
