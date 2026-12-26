# Phase 0 report: urgent repairs

23 December 2026. Nothing was deployed and nothing was pushed to git. No game rules, server code or deployment files were changed.

## What was repaired

| Problem | Cause | Fix |
| --- | --- | --- |
| Homepage broken below 768 px: headline cut, Create label and Join off-screen | The first section had no phone column rule, so the row of game chips set the width (1,738 px) | The phone column is limited to the screen width |
| Creating a party as a new visitor needed two presses | The name step came back to the builder and forgot what was pressed | The room now opens by itself after the name step. Back and reload do not make a second room |
| Final party table cut off on phones | The table had a fixed minimum width | On phones, the place in each game sits under the player's name |
| Quiz letters A and C were unreadable (2.0:1 and 1.5:1) | One dark letter colour on every tile | Each tile has its own readable letter colour (6.6:1 or better in light, 5.4:1 or better in dark) |
| GAS label and small card text too faint | Dark text on dark green; grey too light | GAS 7.6:1 light and 5.4:1 dark. Small text 5.1:1 or better |
| Carrom and Ludo covers showed old boards | Covers were not recaptured after the new boards | Recaptured from the real games. Quiz, Kerb Rush, Four in a Row and Imposter were recaptured too |

The Ludo cover was not in the plan. It was found while recapturing Carrom.

## Files changed

- `apps/web/src/screens/Landing.tsx`
- `apps/web/src/party/PartyBuilderPage.tsx`, `apps/web/src/party/PartyFinale.tsx`
- `apps/web/src/games/quiz/QuizView.tsx`, `apps/web/src/games/race/RaceView.tsx`
- `apps/web/src/lib/router.ts`, `apps/web/src/App.tsx`, `apps/web/src/styles/index.css`
- `apps/web/public/posters/` (six covers)
- `tests/e2e_layout.py` (new), `tests/e2e_phase2.py` (one step), `README.md`

## Tests

The new layout test was run on the old build first. Checks L1 to L4 failed there for the faults above. Check L5 also stopped on the old build, but because of a mistake in the test itself, which was corrected; the quiz and pedal contrast faults had been measured separately during the review.

| Suite | Result |
| --- | --- |
| Shared rules (unit) | 102/102 |
| Server | 31/31 |
| Layout (new) | 5/5 |
| Main end to end | 10/10 |
| Rooms and multiplayer | 16/16 |
| Game Party | 24/24 |
| Arcade | 14/14 |
| Mobile and Pool | 11/11 |
| Phase 2 gate | 12/12 |

**One old test was changed.** The Game Party suite pressed Create twice, because the app used to need it. It failed once the fault was fixed. It now requires the room to open after one press, which is stricter.

## Status

- **Implemented:** all six repairs.
- **Tested automatically:** all suites above, on the final build.
- **Tested in real browsers:** Chrome only, with separate browser sessions for the multiplayer checks.
- **Reviewed by eye:** homepage at 320, 390 and 1440 px, finale on a phone, and the six covers.
- **Not yet verified:** real iPhones and Android phones, Safari, Firefox, and the live site.

Before and after pictures are in `docs/redesign/phase-0/`.
