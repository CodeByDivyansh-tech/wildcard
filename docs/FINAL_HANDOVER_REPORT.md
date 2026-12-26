# Final handover report: Phase 1 and Phase 2

20 Dec 2026. Final verification and handover before any new game development. **No new games were added and nothing was deployed.**

## Handover checklist

| # | Requested | Done | Where |
|---|---|---|---|
| 1 | Phase 1 acceptance document | Yes | `docs/PHASE_1_ACCEPTANCE.md` |
| 2 | Phase 2 acceptance document | Yes | `docs/PHASE_2_ACCEPTANCE.md` |
| 3 | Actual test results, screenshots and remaining limitations | Yes | In both acceptance documents; screenshots in `docs/screenshots/phase2-final/` and `docs/screenshots/fixes/` |
| 4 | Issue ledger preserved | Yes | `docs/ISSUE_LEDGER.md`: every earlier entry kept; 2.18 and the presence check added |
| 5 | Every implemented fix present in the final source | Yes | `tests/check_fixes_present.py`: **52/52** on the final source (0/52 on the old build, so the check discriminates) |
| 6 | Final production build | Yes | See "Production build" below |
| 7 | No previous working game or feature broken | Yes, within what is testable here | Every earlier suite rerun on the final build; all pass (table below) |
| 8 | Achievement notice over the results statistics | Fixed (2.18) | Reproduced, root cause found, fixed, server test and browser check F12, before/after screenshots |
| 9 | Unverified physical-device and browser tests documented | Yes | `docs/COMPATIBILITY_TESTING.md` |
| 10 | Clean final project ZIP | Yes | `wildcard-final-handover.zip` |
| 11 | No `node_modules`, build output or temporary files; all source, configuration and documentation included | Yes | See "ZIP contents" below |
| 12 | No new games | Confirmed | 14 live games and the planned Draw & Guess, as at the start of Phase 1 |
| 13 | No deployment | Confirmed | Nothing was deployed or pushed. The preview page was **not** updated this time either |

## The achievement-notice fix (2.18)

- **Reproduced** with two real browsers on the build before the fix (`tests/repro_results_notices.py`). The host wins Four in a Row; on a phone the notice "Achievement: First Victory…" sat over the "You win!" card. In an earlier Carrom doubles capture on desktop, two stacked notices covered the Queen, Shots and Fouls cards.
- **Root cause:** badges are only earned when a match or a Game Party ends, so every badge notice appeared over a results or finale screen. Notices are a fixed overlay, each shown for 3.2 s and stacked up to three.
- **Fix:** the server puts the badges first earned in a match into that match's result (`MatchResult.earned`). The results screen shows them as chips under the headline ("New badge: First Victory"), and the badge pop-up is removed. Game Party awards were already shown on the finale. A first version added a separate "New badges" section, but visual review showed it pushed Rematch below the fold on a phone, so the chips went into the winner card instead.
- **Regression tests:**
  - Server test "a match result lists the badges first earned in it… and never repeats one": fails on the old code (no `earned`) and passes now.
  - Browser check F12: two real browsers, on desktop and on a phone; no notice over the results for 4 s, and the badge is shown.
- **Before/after:** `docs/screenshots/fixes/results-badges-phone.png` (the same match on both builds) and `results-badges-desktop.png`.

## Files changed in this handover

| File | Change |
|---|---|
| `packages/shared/src/protocol.ts` | `MatchResult.earned` (badges first earned in the match) |
| `apps/server/src/PartyRoom.ts` | `award()` returns the new badges; `finishMatch()` records them in the result |
| `apps/server/src/server.test.ts` | New test for badges in the result |
| `apps/web/src/screens/Results.tsx` | Badge chips under the headline |
| `apps/web/src/App.tsx` | Badge pop-up removed (and the room reference only it used) |
| `tests/e2e_phase2_final.py` | New check F12 |
| `tests/repro_results_notices.py` | New reproduction (works on any build) |
| `tests/check_fixes_present.py` | New: checks every ledger fix is in the source |
| `README.md` | New scripts, test counts, document list |
| `docs/PHASE_1_ACCEPTANCE.md`, `docs/PHASE_2_ACCEPTANCE.md` | Final versions |
| `docs/ISSUE_LEDGER.md` | 2.18, the F12 test note, the presence check, final results |
| `docs/COMPATIBILITY_TESTING.md`, `docs/FINAL_HANDOVER_REPORT.md` | New |
| `docs/screenshots/fixes/results-badges-*.png` | New before/after pairs |
| `docs/screenshots/phase2-final/*` | Recaptured from the final build by F6 |

## Production build

| Step | Result |
|---|---|
| `npm run typecheck` (shared, server, web) | Clean |
| `npm run build` (root: `tsc -b && vite build` in `apps/web`) | Built. The only warning is the existing large-chunk notice for the 3D models bundle, also present in the old build |
| `VITE_SERVER_URL=<backend URL> npm run build`, the way Vercel builds it | Built; the backend URL is embedded in the room client and the app bundle. A plain build contains no such URL |
| `NODE_ENV=production PORT=4100 TRUST_PROXY=1 npm start`, the way Render starts it | Server up; `/api/health` answers; a room was created through `/api/rooms`; then stopped |

## Your deployment workflow is unchanged

The repository has no `vercel.json` or `render.yaml`; your settings live in the Vercel and Render dashboards. Everything those settings rely on is **byte-for-byte the same as before this work**, compared against the previous delivery:

- `package.json` (root), `apps/web/package.json`, `apps/server/package.json`, `packages/shared/package.json`: same build and start scripts and dependencies.
- `apps/web/vite.config.ts`, `apps/web/index.html`, both `tsconfig.json` files, `.npmrc`, `.gitignore`, `package-lock.json`: unchanged.
- Environment variables read: `VITE_SERVER_URL` (web); `PORT`, `TRUST_PROXY`, `WEB_DIST`, `CREATE_LIMIT`, `CHECK_LIMIT`, `MISS_LIMIT`, `PLAY_LIMIT` (server). No new variable is required.
- Server CORS header (`Access-Control-Allow-Origin: *`): unchanged.
- The one change in the server entry file (`apps/server/src/index.ts`) adds the room's seat count to the "room full" reply. It is additive and needs no configuration.

The deployed pair has **not** been tested from here: see `docs/COMPATIBILITY_TESTING.md`, "Deployment environment".

## Final regression (final build)

| Suite | What it covers | Result |
|---|---|---|
| Typecheck (`npm run typecheck`) | Shared, server and web | Clean |
| Fix presence (`tests/check_fixes_present.py`) | Every ledger fix is in the source | **52/52** (old build: 0/52) |
| Unit (`packages/shared`) | Rules, physics (28 Pool tests), scoring, bots, challenge checks | **102/102** |
| Server (`apps/server`) | Real server, socket clients: rooms, host transfer, close room, one seat per person, mid-match kick refused, full-room seat count, creation limit, challenge early finish, badges in the result | **31/31** |
| `tests/e2e_platform.py` | Phase 1 gate with separate real browsers (R1–R16) | **16/16** |
| `tests/e2e.py` | Original Phase 1 suite | **10/10** |
| `tests/e2e_phase2.py` | Earlier Phase 2 suite (home, Game Party, games) | **24/24** |
| `tests/e2e_arcade.py` | Arcade, solo games, challenge rounds | **14/14** |
| `tests/e2e_mobile_pool.py` | Mobile gameplay and Pool | **11/11** |
| `tests/e2e_phase2_final.py` | Phase 2 gate F1–F12: Pool doubles in 4 browsers (18 shots, "Bilal & Dev won" on all four), Pool 1v1 phone + laptop with rematch, Carrom singles (89 shots) and doubles (4 browsers), strict sweep (187 combinations: 0 cut off, 0 scrolling), screenshots, Carrom replay 60.0 / 59.2 / 58.9 frames/s at 30 / 60 / 120 Hz, Quiz and Imposter fit (154 measurements), no notices for computer players, Kerb Rush pedals at speed, badges on the results screen, 0 console errors | **12/12** |
| Reproductions on the final build | `repro_phase1` (6 scenarios), `repro_results_notices` (desktop, phone), `repro_race_pedals` (10 widths) | **No bug present in any** |

## ZIP contents

`wildcard-final-handover.zip` contains the complete source:
- `apps/web`, `apps/server`, `packages/shared`, `scripts`;
- every configuration file: `package.json` files, `package-lock.json`, `tsconfig` files, `vite.config.ts`, `.npmrc`, `.gitignore`;
- all tests and test helpers;
- the README, design notes, earlier reports, the `docs/` folder and its screenshots.

**Excluded:**
- `node_modules` (reinstall with `npm install`);
- `apps/web/dist` (rebuilt by `npm run build`);
- test output folders (`tests/shots*`) and Python caches;
- `*.tsbuildinfo`;
- any `.env` file (there is none in the project).

All work is attributed only to the project team.

## Remaining limitations

- **Real devices and other browsers are not verified.** Everything ran in Chromium with phone-sized windows and touch emulation (`COMPATIBILITY_TESTING.md` has the full test list).
- **No persistence across server restarts.** A Render restart or redeploy ends open rooms.
- **Pool rules (2.12)** are simplified: no called pocket; the 8 on the break is re-spotted. This needs your decision.
- **Casual challenge rounds** can be scripted (labelled as such).
- **Room creation is limited** per address (12 per 10 minutes, configurable).

## Recommended next step

Run the real-device checklist in `COMPATIBILITY_TESTING.md`, at least on one iPhone with Safari and one mid-range Android phone with Chrome, against your Vercel and Render deployment. Any failure goes into the ledger the same way. Then decide on the Pool rules question, and approve Phase 3 when ready.
