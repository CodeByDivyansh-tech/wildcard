# Terrace Dash graphics, Kerb Rush controls, maps and cars

**No real phone was used.** Touches and the tilt sensor were pretended in Chrome, on a machine without a graphics chip. Drawing times here compare one version with another on that machine. They do not say how many pictures a second a phone will show.

## 1. Terrace Dash

The town now changes at every clock tower, every 500 m, and then starts again:

| Part of town | What you see |
| --- | --- |
| Old town | Shutters, tiled roofs, domes, trees between the houses |
| Waterside | The buildings open on one side to a river with boats and a far bank |
| New quarter | Glass blocks, rooftop pools with sunshades, a crane |
| Market | Striped cloths over fruit stalls, painted signs that light up at night |

The rules, the obstacles, the scores and the server's check of a run were not touched.

### Techniques in use

| Technique | Where |
| --- | --- |
| Procedural noise | Dirt, moss, puddles, windows, clouds, water. One small ready-made noise picture is shared by all of them |
| Erosion noise | The hills on the horizon: sharp ridges, with gullies that fade out lower down |
| Physical materials, normal maps, roughness | High only. Balanced uses simple light, because phones could not hold the full version |
| Ambient occlusion | Painted soft dark under everything that stands on a roof and along walls |
| Soft directional shadows | Balanced and High, one map that follows the runner |
| Light through leaves (a simple form of subsurface scattering) | Bushes, trees, washing, market cloths |
| Planar reflection | High: obstacles and buildings show in the puddles |
| Waves and caustics | River and pools. The net of light on the pool floor is not drawn on Performance |
| Fresnel | Water, puddles, glass, and a thin light edge on the runner |
| Haze by distance and height, tinted towards the sun | All levels |
| Clouds with a lit side and a shaded side | All levels |
| Soft glow from bright things | High |
| Motion blur | High. Only at the edges, only at speed. Off with a switch in the game menu, and off with reduced motion |
| Colour curve | AgX with a small correction, applied once |

### Left out, and why

| Technique | Reason |
| --- | --- |
| ACES tone mapping | The game already uses one filmic curve (AgX). Two would crush the colours |
| Screen-space ambient occlusion | It costs a full extra picture and the painted dark already stands things on the floor |
| Skin scattering | The runner's face is seldom seen and is about 20 dots high |
| True volumetric clouds and fog | Dozens of samples for each dot. The lit clouds and height haze give most of the look for two or three |
| Separate roughness pictures | Roughness is worked out from the same noise, so there is nothing more to download |

## 2. Kerb Rush on a phone

- **Sideways only.** Held upright, the phone shows "Rotate your phone to play" with a moving picture. No race and no clock start behind it.
- Turning it back stops a time trial. It goes on after a short count. In a room the race can't stop for one person, so only that car rolls out.
- In a room the lights wait up to ten seconds for a phone that is still upright.
- On Android the Start tap also asks the browser for full screen and sideways. iPhones do not allow that, so there you turn the phone yourself.
- **Four buttons:** Left and Right on the left, Gas and Brake on the right. Gas and Brake together drift. A thumb can roll from one button to the one beside it. A call, a hidden page or a lost touch lets every button go.
- Tilting is no longer the standard way. It is still in the menu, with sliding, for people who like it.
- Computers keep W A S D and the arrow keys and show no buttons.

## 3. Maps

Six long routes were added. The three old circuits are still there.

| Map | One lap | Climb | What makes it different | Level |
| --- | --- | --- | --- | --- |
| Lighthouse Coast | 2.3 km | 22 m | Cable bridge over the bay, lighthouse, cobbled town | Easy |
| Summit Pass | 2.3 km | 58 m | Hairpins, tunnel, open gallery, snow at the top | Hard |
| Red Canyon | 2.8 km | 14 m | Canyon walls, rock arch, dirt and loose sand, split road | Medium |
| Midnight City | 2.1 km | 7 m | Night, wet streets, underpass, square corners, split road | Hard |
| Fern Valley | 2.2 km | 13 m | Woods, plank bridge, stream, a quarter of it on dirt | Medium |
| Ironworks | 2.7 km | flat | Widest and fastest, chimneys, pipes, split road | Medium |

The old circuits are 0.7 to 0.9 km. All six can be driven both ways. Dirt, sand and wet road hold less. Obstacles always leave more than 4.5 m free, and striped boards and arrows warn before them. Where the road splits, both sides are open. They are lanes of nearly equal length, not real shortcuts.

The map screen shows a real picture from the race, the shape, length, time for a lap, and level. It is in the room and in the time trial.

## 4. Cars

Eight cars, five of them new: Pepper (street hatch), Hammer (muscle), Gravel (rally), Blade (supercar) and Boulder (off-road truck), beside Sprinter, Rocket and Buggy. All are original designs. No car pictures were found with the request, so none were used as a reference.

They no longer drive the same. The bars on the car screen come from the numbers the race uses. Over all 18 tracks every car is within 1% of the Sprinter, and on a single map within about 2%, so there is no best car, only a better one for a map. The car turns on its stand and can be dragged round. Your choice is remembered, comes with you into rooms, and can't be changed during a race.

**Because cars now differ, a saved time trial driven in the Buggy or Rocket no longer matches and starts again.** Sprinter times stay.

## 5. Drawing times, same machine

| Terrace Dash, one picture | Before | After |
| --- | --- | --- |
| Performance | 100 ms | 112 ms |
| Balanced | 282 ms | 293 ms |
| High | 529 ms | 746 ms |

High costs more because of the puddle reflections and the blur. Both are the first things the game gives up when a device can't keep up.

| Kerb Rush, Balanced, one picture | |
| --- | --- |
| Old circuits (Meadow Loop) | 434 ms |
| Red Canyon, Lighthouse Coast, Ironworks, Summit Pass | 505 to 596 ms |
| Midnight City | 715 ms |

The long maps are heavier than the old circuits. On a weak phone the game will lower its own quality sooner there, most of all in Midnight City. If one feels slow, choose Performance in the game menu.

Memory: six runs of 3 km each in one visit stayed at 14.5 MB. Nine long maps opened one after another stayed between 32 and 35 MB.

## 6. Found and fixed on the way

- **A flash of empty picture.** When a game lowered its quality to keep up, the picture was empty for one frame. It happened at 6 of 6 changes before and at 0 of 6 after, in Kerb Rush. Terrace Dash got the same fix. Phones that struggled will have seen this most.
- A car pushed against a barrier stuck to one spot. Now it slides along it, and on the long maps its nose turns along the rail.
- On a hill, a car that rolled back even a little could not be started again: gas did nothing. Now gas stops it and drives off, and a car left standing stays put.

## 7. Tests

| | Result |
| --- | --- |
| Unit tests | 246 of 246, in a clean copy of the ZIP |
| Browser suites (Chrome, several real browser windows) | 158 of 158 checks |
| Looked at by eye | All six maps on three quality levels at several places, the eight cars, the map and car screens, the four parts of town by day and by night |

In the first full run 155 of 158 passed. The three others:

- The label on the Gas button was hard to read over snow. The buttons are now darker. **This was a real fault.**
- One check read the paused clock too late on the slow test machine. It now reads it inside the page.
- One Snakes & Ladders check pressed a button just as the match ended. It passed when run again, and nothing was changed.

After the last fixes the racing, party, room and Terrace Dash suites were run again and passed.

Older tests were changed only where the game was meant to change: a race on a phone is now sideways, buttons are standard, there is no separate Drift button, and cars differ.

## 8. Not checked, and known limits

- Real phones: speed, heat, full screen, sideways lock, how the buttons feel, how it looks in sunlight. Please try Kerb Rush and Terrace Dash on yours.
- Safari and Firefox were not run.
- Sound was not listened to.
- The motion blur switch does nothing on Performance and Balanced, so it is hidden there.
- The cover picture of Kerb Rush on the home page still shows an old circuit.

## 9. Remaining work

The other twelve games in four batches, then Rust Rumble, then Sky Rush, as agreed.

## 10. Files

New: `scene/long.ts`, `TrackPicker.tsx`, `CarChooser.tsx`, `garage.ts`, `RaceButtons.tsx`, `sideways.tsx` in `apps/web/src/games/race`; `screens/lobby/RaceMap.tsx`; `packages/shared/src/games/raceRoutes.ts`; nine pictures in `apps/web/public/tracks`; three test files.

Changed most: `packages/shared/src/games/race.ts`, `apps/web/src/games/race/scene/world.ts`, `scene/cars.ts`, `RaceView.tsx`, `apps/web/src/games/arcade/runner/world.ts`, `apps/server/src/games/race.ts`.

No file was deleted or moved.
