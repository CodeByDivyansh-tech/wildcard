# Sky Rush: deep research and game design

Wildcard, 31 December 2026. This replaces the island design of 28 December.
Each feature is marked **Essential**, **Optional** or **Not recommended**, and **Built**, **Later** or **No**.

## 1. Final concept

**A 12 km air race down one long river, from a mountain lake to the sea.** Six small propeller planes start together. You fly between pylons, low over the water, through a gorge, under an arch, down two waterfalls, past a bridge, through a jungle, and across an estuary where sharks jump. The first plane at the sea wins.

It is a one-way race. No laps, so no part of the river is seen twice.

### What was wrong with the first version

| Problem | Cause | Answer |
| --- | --- | --- |
| It felt like flying round islands | Short circular courses over open sea | One long river with eight named parts |
| Touching water sounded like metal | See section 6 | Water has its own sound; nothing is shared |
| Few reasons to take risks | Only low flying was rewarded | Rings, close passes, a shortcut, sharks |

The old island courses are set aside, not deleted. They can become a coast map later. They do not fit a river game.

## 2. What the research says

| Source | What it shows | What we take | What we leave |
| --- | --- | --- | --- |
| SkyDrift Infinity | Three modes: with weapons, speed only with rings, survivor. Boost comes from close and low flying | Separate modes. Risk fills the boost | Its maps, planes, weapons and look |
| Reviews of SkyDrift | The speed mode gave the most excitement; with weapons the fastest pilot may lose; strong light hid obstacles | Pure speed first. Calm colours, readable obstacles | Heavy bloom |
| The Falconeer | A large ocean world gives a strong mood | One world with one clear mood | Open-world missions |
| Riptide GP Renegade | Changing water, falls, shortcuts. Critics: few maps for many events; tilt felt awkward | Set pieces on the water. Tilt only as a choice | Tilt as the main control |
| Bull sharks (Wikipedia, New South Wales fisheries) | They live in rivers and estuaries, and have been recorded thousands of km up the Amazon | Sharks at a river mouth are believable | Sharks in the mountain lake |
| Water sound research (Cornell, North Carolina) | Water sounds come mostly from small bubbles that ring for a few thousandths of a second, with rising pitch | Our splash is made this way | Recorded sounds |
| three.js documentation | Its newer water needs the WebGPU renderer. Wildcard uses WebGL | Our own water shader | A second full picture for mirrors |
| MDN, sound in browsers | Sound must start from a tap. It can be placed left, right, near and far | Sound starts with the Fly button | |

These are ideas and lessons only. No code, model, map, picture or sound was copied.

### The name

Several games already use "Sky Rush": an Android app by Techrz and a browser game by MariCo Games (August 2026). A public game with the same name is hard to find, and could cause a complaint. This is not legal advice. **The name has not been changed.** Ideas: Wave Skimmers, Cliff Flyers, Low Flyers. These have not been searched yet.

## 3. The core loop

1. Fly low: the boost fills.
2. Low is where the rocks, logs, water and sharks are.
3. Use the boost on a straight part, or take a ring in a hard place.
4. Stay safe, or take the narrow shortcut.

| Feature | Rating | State |
| --- | --- | --- |
| 24 gates with sound, light and a counter | Essential | Built |
| Boost filled by low flying | Essential | Built |
| Boost rings in harder places | Essential | Built |
| Close-pass reward (rock, wall, shark) | Essential | Built |
| A shortcut with a real trade-off | Essential | Built: "The Crack", shorter, dark, narrow, no low water rest |
| Pull behind another plane | Optional | Built |
| Harder river after a good race (3 levels) | Essential | Built: narrower gates, more rocks, bolder sharks |
| Gates, rings, rocks, logs and sharks move each race | Essential | Built |
| Falling rocks, storm, flood wave | Optional | Later. One big event a race, never all at once |

## 4. The large map and how it stays fast

One world of 6.1 × 6.1 km. The river is a line with a width, a water level and banks. The land is carved around that same line, worn down by simulated rain, and lit once. So the picture, the rules and the computer pilots always agree on where the water is.

| Part | What happens there |
| --- | --- |
| The Lake | Wide start. Learn to steer |
| Tall Gorge | High walls, fast water, a natural arch |
| First Falls | 34 m drop. Dive for speed |
| Horseshoe Bend | Tight turn. The shortcut opens on the left |
| The Old Bridge | Fly between the steel legs, or outside for a ring |
| Great Falls | 76 m drop, the big moment of the race |
| Jungle Reach | Slow brown water, huts, drifting logs |
| Shark Estuary | Wide water, islands, sharks, finish |

### More rivers

| Map | What makes it play differently | Rating |
| --- | --- | --- |
| Emerald River | A bit of everything | Essential, built |
| Jungle River Delta | Many arms: you choose the way at each fork | Essential, next |
| Flooded Industrial City | Straight canals, right-angle turns, pipes and cranes | Optional, after that |
| Stormwater Estuary | Wind pushes the plane, waves rise and fall | Optional, last. Most work |

## 5. Sharks

| Behaviour | Rating | State |
| --- | --- | --- |
| Patrol: dark shape under the water, sometimes a fin | Essential | Built |
| Warning: 1.9 s of boiling foam, a marker and a low sound | Essential | Built |
| Leap across your lane, 12.5 m high, with splashes | Essential | Built |
| It listens for low planes and jumps where you will be | Essential | Built |
| A bite holds on; steer hard left and right to shake it off | Essential | Built |
| In an armed race it can be shot away | Optional | Built |
| Different places and sides each race | Essential | Built |
| Chase: one shark follows the leader for a few seconds | Optional | Later |
| A shark that ends the race | Not recommended | No |

**Fair rules:** a shark never leaps without the warning. A bite costs speed and boost until you shake it off, 2.8 s at most. It never destroys the plane. In simulated races a plane met 0.8 warnings, and was hit less than once in ten races.

## 6. Water contact

### Why it sounded like metal

One sound was used for water, rock and grass alike. It reached full loudness in 5.6 thousandths of a second, as when something hard is struck, and started again every 0.35 s while the plane touched the sea.

### The fix

The rules now say **what** was touched. Water sends its own event, once for each contact.

| Sound | Time to full loudness | Ringing tones |
| --- | --- | --- |
| Light touch | 27 ms | 0 % |
| Hard hit | 38 ms | 0 % |
| Skimming (one steady sound) | fades in | 0 % |
| Rock | 2 ms | 0 % |
| Wood | 3 ms | 21 % |
| Metal, only for the bridge | 4 ms | 100 % |

### The rules

| Contact | When | What happens |
| --- | --- | --- |
| Skim | Sinking slower than 8 m/s, wings nearly level, up to 1.3 s | Small loss of speed. The boost fills |
| Too long | More than 1.3 s | A splash throws you up. 26 % speed lost |
| Hard hit | Sinking 8 to 20 m/s | 18 to 35 % speed lost, the engine coughs |
| Crash | Sinking faster than 20 m/s | Back in the air after 1.5 s |

It is a plane, not a boat. The game teaches this with a "Pull up!" sign and a short lesson the first time it happens. A seaplane with longer skims is a good later aircraft.

## 7. Guns: two separate modes

- **Pure Speed Race (Essential, built).** No weapons. The best pilot wins.
- **Armed River Rush (Optional, built as a first version).** Its own choice in the menu. The speed race did not change: the same race gives exactly the same result as before.
- **Guns in every race: not recommended.** You already watch gates, rocks, water and sharks on a small screen, and luck would decide more races.

### How the armed race works

| Rule | Value |
| --- | --- |
| Guns | Hold FIRE. A circle shows exactly what is hit. It finds the height by itself, so aiming is only left and right |
| To down a plane | About 10 hits, one second of good aim. It loses 26 % of its speed and coughs. It never crashes |
| Heat | About 1.6 s of fire, then the guns must cool |
| Rockets | Start with 1. Rings and balloons give more, 3 at most. About 2 seconds on the way, with a warning |
| Shield | The rocket button, when you are shot at |
| Barrels | Shoot one and a wall of water slows everyone near it |
| Protection | Nobody can aim at you for 6 s after you were downed |

| Rockets, tested 10 times | Result |
| --- | --- |
| Do nothing | Hit 10 times |
| Raise the shield | Blocked 10 times |
| Turn hard in time | Dodged 8 times |

### Be the Shark (taken out again)

*(Removed on 31 December 2026: sharks are part of the river, not a character to play. See `WILDCARD_SKY_RUSH_WATER_SHARK_AUDIO_AND_HOW_TO_PLAY_FIXES.md`.)*

You wait in the river. Six planes race over you. Swim left and right, and jump when the ring around the next plane turns green. 5, 10 and 15 bites give one, two and three stars. None of the games studied in section 2 has it.

## 8. Length and modes

| Race | Length | Rating |
| --- | --- | --- |
| Quick Sprint | 2.5 to 3.5 minutes (measured) | Essential, built |
| Standard, a longer second river | 4 to 5 minutes | Optional, later |
| Grand Prix, three rivers with points | about 12 minutes | Optional, when three rivers exist |
| Time trial against your own ghost | 3 minutes | Optional, later |

| Computers | Finish time, middle | Simulated beginner comes |
| --- | --- | --- |
| Easy | 3:28 | about 3rd of 6 |
| Medium | 2:58 | 6th of 6 |
| Hard | 2:31 | not simulated |

## 9. Aircraft

**Racer** is built. Later, and equal in total strength: **Scout** (turns quicker, lower top speed), **Heavy** (faster, turns wider, loses less from a hit), **Seaplane** (longer skims, slower). No aircraft may be bought.

## 10. Controls

| | Keyboard | Phone |
| --- | --- | --- |
| Steer, climb, dive | Arrows or W A S D | Left thumb stick, anywhere on the left |
| Boost | Space | Right thumb button |
| Pause | P | Button |

Also built: up or down reversed, three strengths, optional tilt, both thumbs at once, lessons on the first flight. FIRE (F) and ROCKET or SHIELD (R) appear only in the armed race.

## 11. Graphics

| Feature | Rating | State |
| --- | --- | --- |
| Worn cliffs with real rock, grass and shadow | Essential | Built |
| River that flows its own way, foam in fast water, clear at the shore | Essential | Built |
| Cliffs mirrored in the water, found in the height map | Essential | Built, Medium and High |
| Haze with distance, layered clouds | Essential | Built, clouds painted once |
| Leafy trees and palms near you, simple ones far away | Essential | Built |
| Colour identity: emerald, then brown, then blue-green | Essential | Built |
| Light patterns on the river bed | Optional | Later, High only |
| Moving volumetric clouds, motion blur | Not recommended | Costly on phones, and blur hides rocks |
| A full mirror picture of the whole river | Not recommended | Draws the world twice |

## 12. Performance

Measured along the whole river, 20 places for each level:

| Level | Draw calls, middle / most | Triangles, middle / most |
| --- | --- | --- |
| Low | 134 / 221 | 104,000 / 141,000 |
| Medium | 152 / 242 | 195,000 / 338,000 |
| High | 184 / 306 | 303,000 / 729,000 |

Download: about 5.4 MB of game files, plus the 3D engine. Auto lowers sharpness first, then the level, when a device falls under 46 pictures a second. **The real speed on a phone is not known yet.** The test machine has no graphics chip.

## 13. Multiplayer

The rules contain no drawing and run at a fixed 60 steps a second, so the same file can run on the Wildcard server. Phones would send only steering, climb and boost. The seed of a race gives everyone the same gates, rocks and sharks. This is now built: 2 to 8 friends in a room, and computers fill a small group up to four planes. No existing game's server code was changed.

## 14. Testing required

| Check | State |
| --- | --- |
| Computer races on three levels, all planes finish | Done: 72 of 72 |
| Simulated beginners | Done |
| Water and hit sounds measured | Done |
| Right sound for each water contact, one per contact | Done in a real browser |
| Keys, two thumbs together, whole race, next level | Done in a real browser |
| Armed race: fire, hit, shield, three fingers at once | Done in a real browser |
| Tilt | Done with pretend readings only |
| Pictures on Low, Medium, High, laptop and phone sizes | Done |
| Real phone: speed, heat, thumbs, tilt | **Not done** |
| Real people: is it fun? | **Not done** |
| Two players in one room, in real browsers on one computer | Done |
| Friends on real phones and the real internet | **Not done** |

## 15. Order of work

1. **Now:** play it on a real phone and tell what feels wrong.
2. Tune flying, guns, sharks and speed.
3. Second river: Jungle River Delta.
4. More aircraft.
