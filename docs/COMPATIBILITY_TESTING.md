# Device and browser compatibility: what is verified and what is not

**Status: real devices and non-Chromium browsers are NOT yet verified.**

Every automated and visual check so far ran in one browser engine. This document records exactly what that covers, and lists every compatibility test still to be done on real hardware, so nothing is assumed.

## What was actually used

| Item | Value |
|---|---|
| Browser | Google Chrome for Testing 158.0.8127.107 (Chromium engine), driven by Playwright 1.63.0 |
| Phones | **Emulated**: phone-sized windows (320–457 px wide, plus 375×560 and 844×390 landscape), touch events on, mobile user agent, device pixel ratio 2 |
| Tablet and desktop | Windows of 768×1024, 1024×768, 1280×800, 1440×900 |
| Network | Local machine. Dropped connections simulated with the browser's offline switch |
| Screen refresh | 30, 60 and 120 Hz simulated (Carrom replay check F8); real high-refresh screens not used |
| Server | Node 22, the same `npm start` command used on Render |

Emulation reproduces screen size, touch input and layout in **Chromium only**. It does not reproduce Safari or Firefox rendering, iOS or Android browser chrome (address bars, safe areas, on-screen keyboards), real GPU limits, real CPU speed, battery saving, audio policies, or mobile network behaviour.

## Not yet verified

Every row below is **Not yet verified**. "Why it matters" names the part of the app that could behave differently on that platform.

### Browsers and devices

| Platform | Why it matters for this app |
|---|---|
| iPhone, Safari (iOS 17 and 18) | WebKit layout of `dvh` heights and safe areas (notch, home bar) around the pedals, Shoot bar and bottom bars; audio unlock on first tap; WebSocket reconnection after the app goes to the background; `localStorage` in Private Browsing |
| iPhone, Chrome or other iOS browsers | They use WebKit too: same risks as Safari |
| iPad, Safari (portrait and landscape, Split View) | Tablet layouts at sizes in between the tested ones; pointer and touch together |
| Android phone, Chrome (a mid-range and a low-end device) | Real CPU and GPU speed for the Pool and Carrom replays and the 3D Kerb Rush view; `navigator.vibrate`; the on-screen keyboard over the Imposter clue box and the name fields |
| Android, Samsung Internet | Its own Chromium variant with different defaults (dark mode, text scaling) |
| Desktop Firefox | Gecko rendering of Tailwind arbitrary media queries, canvas text, CSS `line-clamp`; Web Audio |
| Desktop Safari (macOS) | WebKit, as for iPhone, with mouse input |
| Desktop Edge | Chromium; expected to match Chrome, but not run |

### Features to check on each platform above

| # | Test | What to look for |
|---|---|---|
| C1 | Open the home page, arcade and a game detail page | Covers load, fonts look right, no sideways scroll |
| C2 | Create a room on one device, join from another with the code and with the invite link | Both see the same lobby; the WhatsApp share and Copy invite work |
| C3 | Lock the phone or switch apps for 10 s during a match, then return | The player reconnects to the same seat within 45 s; the others saw "reconnecting" |
| C4 | Turn Wi-Fi off for 5 s mid-match, then on | Same as C3 |
| C5 | Open the room in a second tab on the same phone | The older tab says "This room is open in another tab" |
| C6 | Rotate the phone during Pool, Carrom, Kerb Rush, Quiz Battle and Imposter | The board and controls refit; nothing is cut off |
| C7 | Kerb Rush on a real phone: hold Gas and steer with two thumbs | All four pedals on screen; multi-touch works; no page scroll or zoom while holding |
| C8 | Pool and Carrom: aim, pull to shoot, watch the replay | Smooth replay; replay speed looks the same on a 60 Hz and a 120 Hz screen |
| C9 | Sound on: first tap unlocks audio; sounds play; mute works | Especially iOS (audio unlock) |
| C10 | Imposter: type a clue with the on-screen keyboard open | The clue box and Send stay visible above the keyboard |
| C11 | Notch and home-bar phones (iPhone 12 or later, Android with gesture bar) | Bottom bars and pedals clear the home indicator; the header clears the notch |
| C12 | Private / incognito mode | Guest name and identity work for the session; a clear message if storage is blocked |
| C13 | Low-end Android with battery saver on | Pool, Carrom and Kerb Rush stay playable (frame rate, input delay) |
| C14 | 3D Kerb Rush view on a device without WebGL | Falls back to the 2D view (the code checks for WebGL) |
| C15 | Text size set to large in the system settings | Lobby names, results and buttons still fit; nothing overlaps |
| C16 | A real slow network (mobile data, 3G throttling) | Joining, moves and results arrive; reconnect notices are correct |
| C17 | Game Party across mixed devices (an iPhone, an Android phone, a laptop) | Rounds advance together; points and the finale agree on every screen |
| C18 | Pool doubles with four real phones | Turn order and the result agree on all four |

### Deployment environment (also not verified here)

| Item | Why it matters |
|---|---|
| Frontend on Vercel with `VITE_SERVER_URL` set to the Render backend | The build was checked with a stand-in URL (it is embedded correctly), but not against the live Render service |
| Backend on Render behind its proxy, with `TRUST_PROXY=1` | WebSocket upgrades through Render's proxy, and rate limits seeing real client addresses |
| Render free-tier sleep (if used) | A sleeping backend makes the first room creation slow; rooms are lost when the service restarts (rooms live in memory) |
| Cross-origin requests from the Vercel domain to the Render domain | The room check and room creation calls cross origins in production. The server sends `Access-Control-Allow-Origin: *` (unchanged by this work); not exercised against the live domains |

## How to record a result

For each platform, copy the feature table and fill in: device and OS version, browser and version, date, tester, pass or fail per test, and a screenshot or screen recording for any failure. A failure goes into `ISSUE_LEDGER.md` like every other issue: reproduce it, find the root cause, fix it, add a regression test where one is possible, and record before and after.
