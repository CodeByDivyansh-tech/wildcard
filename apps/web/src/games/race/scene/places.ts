import type { Race } from "@toli/shared";
import type { Ground, SkyLook } from "./surfaces";

/** Each circuit is a real place at its own time of day. */
export interface Place {
  /** Sun height and direction in degrees. */
  sun: [number, number];
  sunColor: string;
  sunPower: number;
  /** Light from the whole sky. */
  skyPower: number;
  fill: string;
  fillPower: number;
  exposure: number;
  haze: [string, number];
  /** Lamps on. */
  night: boolean;
  /** Rain has just stopped. */
  wet: boolean;
  sky: SkyLook;
  /** Dark, light, single grains. */
  road: [string, string, string];
  ground: Ground;
  groundTones: [string, string, string];
  /** Metres covered by one tile of ground. */
  groundTile: number;
  kerb: [string, string];
  dust: string;
  /** Colour grade: added to shadows, multiplied into bright parts, colourfulness, contrast. */
  grade: [string, string, number, number];
}

export const PLACES: Record<Race.PlaceId, Place> = {
  // Farmland on a warm late afternoon.
  meadow: {
    sun: [24, -62], sunColor: "#ffe2b4", sunPower: 3.9, skyPower: 0.5, fill: "#f3efe6", fillPower: 0.75, exposure: 0.92, haze: ["#c9d6d3", 0.0021], night: false, wet: false,
    sky: { top: "#3f78b8", middle: "#9fc4dc", low: "#e9e2cf", sun: "#fff0cc", cloud: "#fffaf0", under: "#a9b4bf", cover: 0.47, ground: "#5f6f3c" },
    road: ["#55565a", "#6a6a6c", "#a3a19c"], ground: "grass", groundTones: ["#41602a", "#6f8538", "#a3a655"], groundTile: 7, kerb: ["#b3261e", "#e9e5da"], dust: "#e6e4df",
    grade: ["#090a0a", "#fff4e2", 0.99, 1.1],
  },
  // A working dock at dusk, just after rain.
  harbour: {
    sun: [7, -118], sunColor: "#ffb27c", sunPower: 1.7, skyPower: 0.75, fill: "#c9cdd6", fillPower: 0.9, exposure: 1.32, haze: ["#59616f", 0.003], night: true, wet: true,
    sky: { top: "#1c2f4d", middle: "#55718c", low: "#d9a679", sun: "#ffc48a", cloud: "#8d8f98", under: "#3a4658", cover: 0.5, ground: "#1d2126" },
    road: ["#47484b", "#58595b", "#85847f"], ground: "concrete", groundTones: ["#6a6965", "#807d76", "#9f9b92"], groundTile: 9, kerb: ["#b3261e", "#e4dfd2"], dust: "#8a8a90",
    grade: ["#07090d", "#fff1e0", 0.94, 1.07],
  },
  // Desert with a low sun and long shadows.
  dunes: {
    sun: [17, -28], sunColor: "#ffd09a", sunPower: 4.2, skyPower: 0.45, fill: "#f3efe6", fillPower: 0.75, exposure: 0.86, haze: ["#e6c39b", 0.0028], night: false, wet: false,
    sky: { top: "#3d6fa6", middle: "#a8bcc4", low: "#f0cf9f", sun: "#ffe7bd", cloud: "#fff3e0", under: "#cbb096", cover: 0.36, ground: "#a8764a" },
    road: ["#5d5650", "#726a61", "#a89a88"], ground: "sand", groundTones: ["#b98552", "#d6a56c", "#ecc794"], groundTile: 11, kerb: ["#a5231b", "#eee3cf"], dust: "#d9b083",
    grade: ["#0d0a09", "#fff3df", 0.95, 1.08],
  },
};
