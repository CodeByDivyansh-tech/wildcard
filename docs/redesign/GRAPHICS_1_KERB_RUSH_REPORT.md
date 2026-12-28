# Graphics step 1: Kerb Rush

Kerb Rush has a new 3D world. The rules, steering, speed, computer drivers, rooms and server are unchanged: no file in `packages/shared` or `apps/server` was touched.

## What is new

| Part | What a player sees |
| --- | --- |
| Meadow Loop | Farmland on a warm late afternoon: trees, a row of poplars, bushes, grass, hay bales, steel rail |
| Harbour Run | A dock at dusk after rain: containers, cranes, sheds with lit doors, tall lamps, the sea, wet patches on the road |
| Dune Sweep | Desert with a low sun: layered rocks, cacti, dry bushes, rippled sand |
| Road | Grain, repairs, white edge lines, a dark rubber line where cars drive, painted start grid. Kerbs only at corners |
| Cars | New Sprinter, Buggy and Rocket with glass, lamps, numbers and real wheels. The same cars turn on the stand in the lobby |
| Driving feedback | Front wheels steer, bodies lean, brake lights, smoke or dust or spray, black tyre marks from a drift |
| Start | Five red lights come on during the countdown and turn green at GO. A stand with people |
| Checkpoints | Pairs of tall flags. The pair you need next is teal |

## The six techniques

| Technique | Where | Where not, and why |
| --- | --- | --- |
| Instancing | Trees, grass, rocks, tyres, rails, boards, seats, people, containers, wheels, smoke. Grouped by area so unseen groups are skipped | Cars, which move on their own |
| Real materials (Medium, High) | Asphalt, grass, sand, concrete, paint, glass, rubber, steel, ribbed containers. All made in code | No picture files |
| Mirror reflection | The wet harbour road, High only, at under half size | Everywhere else the sky picture is enough |
| Bloom | Lamps and headlights, High only | Scores, buttons, road edges |
| Light beams | Low sun in the meadow, damp air under harbour lamps. Medium and High | The desert, where it would hide the next corner |
| Colour grade | One for each circuit, built into the tone curve, so it costs nothing extra | |

## Picture quality

Settings, and the menu during a race, have **Kerb Rush graphics: Automatic, Low, Medium, High**. Automatic is the default. It picks Low by itself on a device that draws without a graphics chip.

| | Low | Medium | High |
| --- | --- | --- | --- |
| Materials | Matt, simple reflections on the cars | Real, soft reflections | Real, plus lacquer on the paint |
| Shadows | Soft spot under each car | Real, near the car | Real, sharper and wider |
| Grass | None | Near the road | More, seen further |
| Triangles measured | 65,000 to 155,000 | 100,000 to 230,000 | 317,000 to 590,000 |

If a race drops below 46 pictures a second, it gives things up one at a time while you drive: first the mirror, then sharpness, then grass. If that is not enough, Automatic starts one level lower next time. Low-data mode and devices without 3D still get the simple top-down race, and so does a race whose 3D stops working halfway.

## Opening a race

The 3D scene is prepared piece by piece during the countdown, so the page does not stop at GO. On the test machine, which has no graphics chip, the 3D was ready 0.6 to 1.7 seconds after the race page opened, always before GO. The longest single pause was about 1 second. The old scene paused for only about a quarter of a second there, so this is still slower on such a machine.

## Size

The 3D part is 664 KB (175 KB sent, compressed). It was 919 KB. `@react-three/fiber` is no longer used and has been removed.

## Also fixed

On a phone held sideways, the list of names covered the Left button. It is hidden there now; the small map and your position stay.

## A deleted file

`apps/web/src/three/models.tsx` (the old cars and track) is not used any more. If an old copy stays in the folder after pasting, the build skips it. It can be deleted.

## Checked

| What | How | Result |
| --- | --- | --- |
| Shared rules, server, web | Automatic tests | 122, 43 and 12 passed |
| Five races in a row, quality change, 3D stopping halfway | Real browser | No memory growth; carries on in the top-down race |
| Whole site, all games | Real browser clients on phone and desktop sizes | 124 of 124 checks passed |
| Low on a machine without a graphics chip | Measured | about 55 pictures a second |
| Look of the three circuits and three cars | Looked at in screenshots of the real game | Done |

## Not verified

- Speed on real phones. The test machine has no graphics chip. The processor part is about 2.5 ms for each picture.
- Safari and Firefox.
- How readable the wet road is in bright sunlight on a phone screen.
