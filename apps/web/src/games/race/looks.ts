import type { Race } from "@toli/shared";

/** How each circuit looks. Only colours and scenery: the driving is the same everywhere. */
export interface Look {
  sky: string;
  ground: string;
  road: string;
  kerb: [string, string];
  light: string;
  scenery: "trees" | "containers" | "rocks";
  /** Colours the scenery is built from. */
  props: string[];
  water?: string;
}
export const LOOKS: Record<Race.TrackId, Look> = {
  meadow: { sky: "#9fc7d8", ground: "#4f7a4a", road: "#3a3f48", kerb: ["#ff786e", "#f5f3ed"], light: "#fff8e7", scenery: "trees", props: ["#2f6b45", "#6b4f36"] },
  harbour: { sky: "#f0b48a", ground: "#7d8388", road: "#33373f", kerb: ["#ffb52b", "#242824"], light: "#ffe0c2", scenery: "containers", props: ["#c0492f", "#2f6f8f", "#d9a13b", "#4c7f5a", "#8a8f98"], water: "#2f6a7d" },
  dunes: { sky: "#f3d9a8", ground: "#c9995a", road: "#4a4540", kerb: ["#c01f5d", "#f5f3ed"], light: "#fff1d0", scenery: "rocks", props: ["#a8733f", "#8f5f36", "#4f7f4a"] },
};
