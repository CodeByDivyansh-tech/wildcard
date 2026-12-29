# A real man in Terrace Dash, real cars in Kerb Rush

**No real phone was used.** Phone sizes and touches were pretended in Chrome, on a machine without a graphics chip. Drawing times here compare the old version with the new one on that machine only.

## 1. The man in Terrace Dash

| Before | Now |
| --- | --- |
| A figure made of balls and rounded sticks | A man with normal human proportions, 1.77 m in his boots |
| One plain colour for each part | Skin with pores, uneven tone and fine lines, stubble, eyebrows, a moustache and chin beard, brown eyes |
| A ball for hair | Swept-back hair made of separate locks |
| No fingers | Two hands with five fingers each |
| Flat clothes | An open blue shirt-jacket with rolled sleeves, seams, pockets and buttons, a cream V-neck, a belt, olive trousers, laced brown boots, a watch. The folds come from a small cloth simulation |
| Legs swinging like a pendulum | A real running stride: heel, mid-step, toes, high knee, with arms and shoulders turning against the legs |

On the start screen he now stands and faces you. When you start, he turns round and runs.

He is our own design. He is not the man from the picture you sent, because that picture belongs to someone else.

## 2. The cars in Kerb Rush

All eight cars were made again as our own designs, with no brand and no badge. Speeds, handling, bumps and all race rules are unchanged.

| Car | What it is now |
| --- | --- |
| Blade | A hypercar: one seat in the middle, side intakes, a light bar and a big carbon rear wing |
| Sprinter | A long-bonnet sports coupe |
| Pepper | A small hot hatch with round lamps |
| Hammer | A wide muscle car with four round lamps |
| Gravel | A rally car with a lamp pod, mud flaps and a double wing |
| Boulder | A lifted pickup with a cage and a lamp bar |
| Rocket | A formula car with a head hoop and a driver |
| Buggy | A tube-frame buggy with springs you can see |

Each has real wheel arches, a hollow cabin with seats, a driver in a helmet, see-through glass, lamps with depth, grilles, panel gaps, mirrors, number plates, exhausts, tyres with tread, rims and brake discs.

The camera sits a little closer behind your car.

**Colour:** alone, the car used to be always red. Now you choose one of eight colours under the car names, alone as well as in a room, and it is remembered.

## 3. How they reach the player

- The man and the cars are small files in `apps/web/public/runner` and `apps/web/public/cars`. They load only when that game is opened.
- A phone downloads about 0.7 MB for the man, 0.4 MB for your own car and 0.2 MB for each other car.
- If a file can't be fetched, the old plain man or car stands in, so the game always works.

## 4. Cost

Time to draw one picture on the test machine:

| | Before | Now |
| --- | --- | --- |
| Terrace Dash, Performance | 112 ms | 115 ms |
| Terrace Dash, Balanced (phones) | 293 ms | 302 ms |
| Terrace Dash, High | 746 ms | 799 ms |
| Kerb Rush, Balanced, Meadow Loop | 434 ms | 447 ms |
| Kerb Rush, Balanced, Midnight City | 715 ms | 726 ms |

Memory during long play: Terrace Dash stays at 15 MB over four runs of 3 km. Kerb Rush settles at 54 MB after opening nine maps one after another and stops growing there. It was about 35 MB before.

## 5. What was checked

| | |
| --- | --- |
| **Implemented** | The new man and his movement, eight new cars, wheels, driver, start-screen pose, stand-ins if a file is missing, new covers and map pictures |
| **Tested automatically** | All unit tests pass, with new ones for the shape, size and weight of every new file |
| **Tested with real browser clients** | 158 checks in 13 sets, in Chrome. 157 passed in the full run. One Carrom check failed there: on the busy test machine one player missed a turn. Run alone it passed three times out of three. Carrom, the server and the shared rules were not changed. After the colour buttons were added, the Kerb Rush, layout, room and game sets were run again: 34 of 34 passed |
| **Visually reviewed** | The man standing, running, jumping, sliding, flying and falling. All eight cars from the front, side and back, and on the nine maps |
| **Not yet verified** | Any real phone: smoothness, heat, battery, and how the new look feels in the hand |

## 6. Honest limits

- This is a good real-time game look, not a photograph. A browser game on a phone can't show every skin pore or a perfect mirror in the paint.
- On Performance quality there are no fine folds and the reflections are simpler.
- Other racers' cars are drawn with fewer edges on phones. Only your own car has every detail.
- The people and buildings around the games are still in the simpler style.
- How smooth it feels on a real phone is **not yet verified**.

## 7. Where the shapes come from

The bare human body underneath the clothes started from the MakeHuman base body, which is released under CC0: free for any use, no credit needed. The face, skin, hair, clothes and movement were made for this project. The cars were made completely for this project.
