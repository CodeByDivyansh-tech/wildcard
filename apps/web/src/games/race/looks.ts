import type { Race } from "@toli/shared";

/** Each circuit's colours for the simple top-down race and while the 3D one loads. The 3D world has its own in scene/places.ts. */
export interface Look {
  sky: string;
  ground: string;
  road: string;
  kerb: [string, string];
}
export const LOOKS: Record<Race.PlaceId, Look> = {
  meadow: { sky: "#a9c8d8", ground: "#5f7d38", road: "#4b4d52", kerb: ["#b3261e", "#f1ede2"] },
  harbour: { sky: "#6f7f92", ground: "#6d6e6e", road: "#3b3e44", kerb: ["#b3261e", "#f1ede2"] },
  dunes: { sky: "#d9c3a0", ground: "#c4935c", road: "#544d47", kerb: ["#a5231b", "#f1ede2"] },
  coast: { sky: "#9cc8dc", ground: "#8a9a52", road: "#4f5154", kerb: ["#1f6f9a", "#f1ede2"] },
  pass: { sky: "#a3c0d6", ground: "#5f7440", road: "#4b4d52", kerb: ["#b3261e", "#f1ede2"] },
  canyon: { sky: "#dcb891", ground: "#b8754a", road: "#554a43", kerb: ["#a5231b", "#f1ede2"] },
  city: { sky: "#1c2537", ground: "#2c2f34", road: "#4a4c50", kerb: ["#c9a227", "#23262a"] },
  forest: { sky: "#b3c6bd", ground: "#4d6a30", road: "#4b4d4e", kerb: ["#b3261e", "#f1ede2"] },
  works: { sky: "#c0bfae", ground: "#7c776c", road: "#55534f", kerb: ["#c9a227", "#26292c"] },
};
