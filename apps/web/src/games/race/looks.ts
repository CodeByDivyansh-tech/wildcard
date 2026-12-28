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
};
