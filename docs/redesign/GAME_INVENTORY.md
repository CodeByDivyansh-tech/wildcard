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
| Mini Golf | Canvas, 2D | **Weak** | Works. Solo and rooms, three courses | Light | A flat green rectangle. No ground, no borders, no height. Courses look alike | Real 3D greens: turf, wooden borders, bricks, sand, water, a windmill. The three courses as three places. The ball physics stays |
| Quick Clash | Page elements | **Weak** | Works | Light | A coloured block with a word in it. No scene | A stage for each mini game, stronger wind-up, hit and result moments. Stays 2D |
| Four in a Row | Page elements | Plain | Works | Light | A dark box with flat dots | A real standing frame with depth, discs with a rim, a drop with weight and sound, a winning line that lights up. Stays 2D |
| Memory Match | Page elements | Plain | Works | Light | Loud pink backs, system emoji that differ on every phone | One drawn card back, own pictures, a proper turn-over, a match moment. Stays 2D |
| Tile Trio | Page elements | Plain | Works | Light | Same emoji problem. Lower tiles only go grey | Tiles with thickness and engraved own pictures, shadows by height, a wooden tray. Stays 2D |
| Snakes & Ladders | SVG, 2D | Fair | Works | Light | Board feels like a diagram. All snakes alike | A painted board, snakes with pattern and bite, ladders with real rungs, a pawn that hops. Stays 2D |
| Ludo | SVG and CSS 3D dice | Fair | Works | Light | Plain white squares, little depth in the board | A printed wooden board, better tokens, capture and home moments. Stays 2D |
| FreeCell | Page elements | Fair | Works | Light | Three rows of buttons above the table. Plain court cards | Felt table, drawn court cards, controls in one line, a proper finish. Stays 2D |
| Quiz Battle | Page elements | Fair | Works | Light | Looks like a form | A quiz stage: category colours, a lock-in moment, reveal, streaks. Stays 2D |
| Imposter | Page elements | Fair | Works | Light | Large empty area. Little tension | A dark room with a lamp, seats round a table, clue cards, a vote and reveal scene. Stays 2D |
| Carrom | Canvas, 2D | Good | Works | Light | Lines a little thin, frame plain, light from nowhere | Deeper wood and frame, powder, coins with lathe rings, one light direction, pocket nets. Stays 2D |
| 8 Ball Pool | Canvas, 2D | Good | Works | Light | Cloth is even, pockets are flat black | Lamp light on the cloth, leather pockets, better ball shine, cue detail. Stays 2D |

## Faults found while looking, fixed now

- **Imposter:** on a phone a long secret word ran into "Tap to hide".
- **Snakes & Ladders:** on a phone the "Your turn" text was cut off.

## Order of work

Weakest first, in batches that can each be tested and pushed alone.

1. **Batch 1: Mini Golf, 8 Ball Pool, Carrom.** Tables and courses: materials, light and shadow matter most here, and Golf needs it most.
2. **Batch 2: Ludo, Snakes & Ladders, Four in a Row.** Boards and pieces.
3. **Batch 3: Memory Match, Tile Trio, FreeCell.** Cards and tiles, with one set of own pictures in place of emoji.
4. **Batch 4: Quiz Battle, Imposter, Quick Clash.** Stages, moments and results.

Then Rust Rumble, then Sky Rush. For both, a plain version to play comes before the graphics.

Only Mini Golf should change to 3D. Its slopes, walls and moving parts are hard to read from straight above. The others are clearer in 2D.
