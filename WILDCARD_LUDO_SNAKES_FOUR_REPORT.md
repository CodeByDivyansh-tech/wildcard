# New Ludo, Snakes & Ladders and Four in a Row

**No real phone was used.** Phone sizes and touches were pretended in Chrome.

Rules, fair dice, computer players and rooms are **not changed**. All three games are still seen flat, as planned; only the boards and pieces are new. Everything is our own work.

## 1. Ludo

- A wooden board: walnut frame, maple squares, painted corners, real hollows for the pawns, stars on the safe squares, an arrow on each starting square.
- Turned wooden pawns instead of circles. They hop from square to square.
- A ring of sparks when a pawn is sent home, or gets home.
- Pawns on the same square stand next to each other instead of on top of each other.
- Ivory dice with drilled dots. They jump when rolled.

## 2. Snakes & Ladders

- A painted board with ten snakes, each with its own pattern, and ladders with real rungs.
- A bitten pawn **slides down the snake's body**. A lucky one climbs the ladder rung by rung. Before, both jumped in a straight line.
- Bigger, bolder numbers, placed where snakes and ladders cover them least. A ladder still touches 81 and 90, which are printed smaller, and the snakes touch a few others.
- The snakes and ladders are on the same squares as before.

## 3. Four in a Row

- A standing wooden frame with open holes. The discs fall **behind** it, knock twice and lie still.
- A wooden knock when a disc lands.
- When someone wins, the four light up and the other discs go dark.
- **Fixed:** a stray "0" was shown under the board in the two-players-on-one-phone game.

## 4. Size

Ludo downloads about 0.1 MB, Snakes & Ladders about 0.25 MB, Four in a Row about 0.2 MB, only when the game is opened. If the pictures can't be fetched, a plain board is drawn and the game still works.

With reduced motion or low-data mode there is no hopping, sliding or falling.

## 5. Checks

| What | Result |
| --- | --- |
| All earlier browser checks (13 sets, 158 checks) | 156 passed in the full run |
| Failed 1: Four in a Row in the main set | A real fault of the new board: its grid had no size, so it was hidden from screen readers. Fixed. The whole set was run again: 10 of 10. The other set that plays Four in a Row was run again too: 9 of 9 |
| Failed 2: Kerb Rush, two phones in a race with computers. One phone felt no bump during that race | Run again alone three times: passed 3 of 3. Kerb Rush was not changed in this version |
| New: `tests/e2e_boards.py` | 5 of 5: pawns on the right squares after sliding and climbing, the same with reduced motion, Ludo on a phone, Four in a Row with its winning line, plain boards without the pictures |
| Unit tests | All passed, 2 of them new for the snakes |
| Built the way Vercel does it (website part alone) | Passed |

**Looked at by eye:** all three on a phone screen; Ludo and Four in a Row also on a laptop screen.

**Not checked:** real phones, real players on different networks, and the live site with this version.
