import { CAR_MODELS, Race, type CarModel } from "@toli/shared";
import { PLAYER_COLORS, type PlayerColor } from "../../design/Avatar";
import { MEDALS } from "./trial";

/** What the menus say about each place and each car. Everything measurable is worked out from the race itself. */

export type Difficulty = "Easy" | "Medium" | "Hard";
export const PLACE_INFO: Record<Race.PlaceId, { about: string; level: Difficulty; look: string }> = {
  coast: { about: "Wide bends above the sea, a long bridge over the bay and a cobbled run through town.", level: "Easy", look: "Coastal highway" },
  pass: { about: "Hairpins up to the snow, a tunnel through the rock and a fast, narrow way down.", level: "Hard", look: "Mountain road" },
  canyon: { about: "Flat out across the desert, then between canyon walls and over loose sand.", level: "Medium", look: "Desert run" },
  city: { about: "Square corners between towers after the rain, with an underpass and roadworks.", level: "Hard", look: "Night circuit" },
  forest: { about: "Rising and falling through the woods, over a plank bridge and a muddy stretch.", level: "Medium", look: "Forest rally" },
  works: { about: "Long straights past chimneys and pipes. Pick your side where the road splits.", level: "Medium", look: "Industrial speedway" },
  meadow: { about: "Rolling green bends. The one to learn on.", level: "Easy", look: "Short circuit" },
  harbour: { about: "Tight turns between containers, at night.", level: "Medium", look: "Short circuit" },
  dunes: { about: "Fast sweepers under a low sun.", level: "Medium", look: "Short circuit" },
};
/** Kilometres in one lap. */
export const kilometres = (id: Race.TrackId) => Race.TRACKS[id].length / 1000;
/** About how long a lap takes a middling driver, seconds. */
export const lapSeconds = (p: Race.PlaceId) => MEDALS[p].silver / 1000 / (Race.isLong(p) ? 1 : 3);
/** "1:35", to the nearest five seconds. */
export const roughly = (s: number) => {
  const r = Math.round(s / 5) * 5;
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
};

export const CAR_INFO: Record<CarModel, { name: string; kind: string; about: string }> = {
  sprinter: { name: "Sprinter", kind: "Sports car", about: "Good at everything. A safe first choice." },
  pepper: { name: "Pepper", kind: "Street hatch", about: "Small and eager. Turns in quickly, runs out of speed on long straights." },
  hammer: { name: "Hammer", kind: "Muscle car", about: "Leaps off the line and out of slow corners. Brake early." },
  gravel: { name: "Gravel", kind: "Rally car", about: "Hardly notices dirt, sand and rain." },
  blade: { name: "Blade", kind: "Supercar", about: "The highest top speed. Slow to wind up, and light in a bump." },
  rocket: { name: "Rocket", kind: "Open-wheel racer", about: "Sharpest brakes and quick steering. Easily pushed around." },
  buggy: { name: "Buggy", kind: "Dune buggy", about: "Jumps forward and holds on loose ground." },
  boulder: { name: "Boulder", kind: "Off-road truck", about: "Heavy. Shrugs off bumps and rough ground, wide in tight turns." },
};
const TRAITS = [["accel", "Acceleration"], ["top", "Top speed"], ["turn", "Handling"], ["brake", "Braking"], ["hold", "Stability"]] as const;
/** A car's five traits, 0 to 1, from the numbers the race itself uses: the weakest car in a trait is a quarter full, the strongest completely. */
export function traits(model: CarModel): Array<{ name: string; value: number }> {
  return TRAITS.map(([key, name]) => {
    const all = CAR_MODELS.map((m) => Race.SPECS[m][key]), lo = Math.min(...all), hi = Math.max(...all);
    return { name, value: 0.25 + (0.75 * (Race.SPECS[model][key] - lo)) / (hi - lo) };
  });
}

/** The car chosen last, on this phone, for the next room and the next time trial. */
const KEY = "wildcard.race.car";
export function lastCar(): CarModel | null {
  try {
    const m = localStorage.getItem(KEY) as CarModel;
    return CAR_MODELS.includes(m) ? m : null;
  } catch {
    return null;
  }
}
export function keepCar(m: CarModel) {
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* not remembered, that's all */
  }
}

/** And its colour, 1 to 8. In a room you start in your own player colour, so nobody is mixed up. */
const COLOUR = "wildcard.race.colour";
export function lastColour(): PlayerColor {
  try {
    const c = Number(localStorage.getItem(COLOUR));
    return PLAYER_COLORS.includes(c as PlayerColor) ? (c as PlayerColor) : 1;
  } catch {
    return 1;
  }
}
export function keepColour(c: PlayerColor) {
  try {
    localStorage.setItem(COLOUR, String(c));
  } catch {
    /* not remembered, that's all */
  }
}
