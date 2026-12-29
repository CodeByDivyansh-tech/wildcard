# Every game in the project, looked at one by one

Taken from the source and from pictures of the running site on 28 December 2026, not from older documents. There are **14 playable games**. A fifteenth, Draw & Guess, is listed in the code as planned and cannot be opened.

"Phone" means a browser at phone sizes on the test machine. No real phone was used.

## Done in this step

| Game | Drawn with | Format |
| --- | --- | --- |
| Kerb Rush | three.js (WebGL), simple 2D view as fallback | 3D |
| Terrace Dash | three.js (WebGL), simple 2D view as fallback | 3D |

## The other 12

| Game | Drawn with | Look today | Plays | Phone | Weakest points | What it should get |
| --- | --- | --- | --- | --- | --- | --- |
| Mini Golf | **3D** (29 Dec), flat drawing as fallback | Good | Works. Solo and rooms, three courses | Medium | The windmill, trees and arcade machines are scenery: the ball meets only what the physics always had | Done in batch 1 |
| Quick Clash | Page elements | **Weak** | Works | Light | A coloured block with a word in it. No scene | A stage for each mini game, stronger wind-up, hit and result moments. Stays 2D |
| Four in a Row | Page elements over pictures | Good | Works | Light | – | Done in batch 2 (30 Dec): standing wooden frame with open holes, discs that fall and knock, lit winning line. Still 2D |
| Memory Match | Page elements | Plain | Works | Light | Loud pink backs, system emoji that differ on every phone | One drawn card back, own pictures, a proper turn-over, a match moment. Stays 2D |
| Tile Trio | Page elements | Plain | Works | Light | Same emoji problem. Lower tiles only go grey | Tiles with thickness and engraved own pictures, shadows by height, a wooden tray. Stays 2D |
| Snakes & Ladders | SVG over a picture | Good | Works | Light | – | Done in batch 2 (30 Dec): painted board, ten patterned snakes, real ladders; pawns slide down the snake and climb the rungs. Still 2D |
| Ludo | SVG over a picture, CSS 3D dice | Good | Works | Light | – | Done in batch 2 (30 Dec): wooden board, turned pawns that hop, a burst for captures and home, ivory dice. Still 2D |
| FreeCell | Page elements | Fair | Works | Light | Three rows of buttons above the table. Plain court cards | Felt table, drawn court cards, controls in one line, a proper finish. Stays 2D |
| Quiz Battle | Page elements | Fair | Works | Light | Looks like a form | A quiz stage: category colours, a lock-in moment, reveal, streaks. Stays 2D |
| Imposter | Page elements | Fair | Works | Light | Large empty area. Little tension | A dark room with a lamp, seats round a table, clue cards, a vote and reveal scene. Stays 2D |
| Carrom | Canvas, 2D | Good | Works | Light | – | Done in batch 1 (29 Dec): hardwood frame, lacquered board, netted pockets, turned coins, one lamp. Still 2D |
| 8 Ball Pool | Canvas, 2D | Good | Works | Light | – | Done in batch 1 (29 Dec): lit table picture, leather pockets, polished balls, new cue. Still 2D |

## Faults found while looking, fixed now

- **Imposter:** on a phone a long secret word ran into "Tap to hide".
- **Snakes & Ladders:** on a phone the "Your turn" text was cut off.

## Order of work

Weakest first, in batches that can each be tested and pushed alone.

1. **Batch 1: Mini Golf, 8 Ball Pool, Carrom.** Tables and courses: materials, light and shadow matter most here, and Golf needs it most. **Done, 29 December.**
2. **Batch 2: Ludo, Snakes & Ladders, Four in a Row.** Boards and pieces. **Done, 30 December.**
3. **Batch 3: Memory Match, Tile Trio, FreeCell.** Cards and tiles, with one set of own pictures in place of emoji.
4. **Batch 4: Quiz Battle, Imposter, Quick Clash.** Stages, moments and results.

Then Rust Rumble, then Sky Rush. For both, a plain version to play comes before the graphics.

Only Mini Golf should change to 3D. Its slopes, walls and moving parts are hard to read from straight above. The others are clearer in 2D.
