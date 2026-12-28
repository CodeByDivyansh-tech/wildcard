# Kerb Rush, step 2: feel and replay

This step adds things to do and things to feel. The rooms, the lobby, the other games and the way phones and server talk to each other are as they were.

## What is new

| Part | What a player notices |
| --- | --- |
| Bumps | Cars that hit make a thud, throw sparks, rock, and shake the view for a moment. A phone buzzes. Harder hits do more. The server decides what was a bump and how hard, so both players get the same one |
| Road sounds | The engine changes gear. Kerbs rattle, grass rumbles, the barrier scrapes, and wind builds near top speed |
| Slipstream | Stay close behind a car for one second and its air pulls you 8% faster, with thin lines streaming past. The pull lasts 0.7 seconds after you steer out. Computers use it to pass too |
| Six circuits | Meadow Loop, Harbour Run and Dune Sweep, each also reversed. The host picks the direction in Room options |
| Meadow Loop | A tight S-bend on the far side, so the brake is needed there |
| Time trial | Three laps alone. Your best run comes back as a pale ghost, with a live gap, medals and one tap to race again |
| Camera | Looks into the next bend, dips under braking, leans in a drift, and circles your car at the finish |
| Automatic gas | A switch in the game menu and site settings. The GAS button goes; you steer, drift and brake. Off unless you turn it on |

"Surprise us" now goes through all six, and avoids the same place twice running.

## Good to know

- **Old Meadow Loop best laps are cleared once.** The circuit has a new shape, so they can't be compared. The race says so at the start. Bests on the other two circuits stay.
- **The time trial does not use the server.** It keeps your best run on that device only. A saved run is the list of controls you held, and it is driven again before each trial. If a later version changes the cars or the circuit, the old run no longer gives its time and is dropped.
- With reduced motion set on the phone, the shake, lean, wind lines and finish circle are off, and the phone does not buzz.
- **Push the site and the server together.** Race pictures carry one more number, and the server knows the reversed circuits. For the minutes when only one has been updated, races can look jumpy on Meadow Loop.

## Not done

Dirt building up on the cars was marked "only if easy" in the plan. It needs a new layer in every car's paint, so it is left for the graphics work.

## Slipstream, measured

Six equal computers, two laps, 120 races of each kind over all six circuits:

| | Without | With |
| --- | --- | --- |
| Changes of place in a race (middle value) | 0 | 11 |
| The leader after 25 seconds goes on to win | 100% | 82% |

With mixed computers, a Hard one still won every race.

## Checked

| What | How | Result |
| --- | --- | --- |
| Rules, both sides | Unit tests | 126 shared, 45 server, 19 web, all pass |
| Bump news on a slow mobile connection (60 to 100 ms each way) | Real server code and real phone code on a pretend network | Always under 0.2 seconds |
| Ghost | A saved run driven again and compared at every step | Exactly the same place every time |
| Kerb Rush in real browsers | `tests/e2e_kerb_rush.py` | 7 of 7 |
| Everything else in real browsers | The ten existing test files | 124 of 124 |
| Look | Pictures of the new bend, reversed circuits, bump, slipstream, ghost and finish | Looked at one by one |

One existing test changed because the game did: it said there are three circuits, and now checks for six in three places.

## Not checked

- Speed and feel on a real phone, and how the sounds and buzz come across. The test machine has no graphics chip and no speaker.
- iPhones: their browser does not let a website buzz, so bumps there are sound and picture only.
- Safari and Firefox.
