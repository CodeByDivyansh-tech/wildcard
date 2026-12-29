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
  // Clear noon light over a turquoise sea.
  coast: {
    sun: [46, 148], sunColor: "#fff1d6", sunPower: 4.2, skyPower: 0.55, fill: "#eef3f2", fillPower: 0.8, exposure: 0.84, haze: ["#c4dbe2", 0.0019], night: false, wet: false,
    sky: { top: "#2c72bd", middle: "#86bfe0", low: "#e4eee8", sun: "#fff8e6", cloud: "#ffffff", under: "#b9cad4", cover: 0.4, ground: "#3a7a88" },
    road: ["#5b5b5c", "#727170", "#aeaba3"], ground: "grass", groundTones: ["#5a7535", "#87984a", "#b9b56c"], groundTile: 8, kerb: ["#1f6f9a", "#f1ede2"], dust: "#e6e0d0",
    grade: ["#06090b", "#fff8ec", 1.02, 1.06],
  },
  // A cold bright morning high up.
  pass: {
    sun: [33, 62], sunColor: "#ffefd8", sunPower: 4.0, skyPower: 0.5, fill: "#f2ece4", fillPower: 0.75, exposure: 0.86, haze: ["#b9cad8", 0.0016], night: false, wet: false,
    sky: { top: "#2a5fa6", middle: "#8fb8da", low: "#dfe8ec", sun: "#fffaf0", cloud: "#ffffff", under: "#a9bac8", cover: 0.5, ground: "#6f7f78" },
    road: ["#55565a", "#6b6c6e", "#a4a4a2"], ground: "grass", groundTones: ["#3f5a2c", "#67803f", "#93a05c"], groundTile: 8, kerb: ["#b3261e", "#eef0ee"], dust: "#dfe3e6",
    grade: ["#070a0f", "#fffaf2", 0.96, 1.1],
  },
  // Late sun on red stone.
  canyon: {
    sun: [21, 128], sunColor: "#ffcf96", sunPower: 4.5, skyPower: 0.45, fill: "#f2e6d8", fillPower: 0.7, exposure: 0.84, haze: ["#e0b48e", 0.0019], night: false, wet: false,
    sky: { top: "#3f6ea2", middle: "#a9bcc0", low: "#f1c897", sun: "#ffe6ba", cloud: "#fff0da", under: "#c9a58c", cover: 0.38, ground: "#a0613c" },
    road: ["#5e534d", "#75695f", "#ab9a88"], ground: "grass", groundTones: ["#94634a", "#b5835f", "#d3ab86"], groundTile: 12, kerb: ["#a5231b", "#eee3cf"], dust: "#d3a077",
    grade: ["#0d0908", "#fff2dc", 0.88, 1.08],
  },
  // After midnight, after rain.
  city: {
    sun: [58, 40], sunColor: "#b9c3d8", sunPower: 0.5, skyPower: 0.9, fill: "#a29c96", fillPower: 1.15, exposure: 1.5, haze: ["#2f2c2e", 0.0034], night: true, wet: true,
    sky: { top: "#0a0d14", middle: "#1d222c", low: "#5c4b41", sun: "#c9d6f2", cloud: "#38363a", under: "#252429", cover: 0.52, ground: "#101318" },
    road: ["#3f4043", "#505154", "#7b7a77"], ground: "concrete", groundTones: ["#3a3b3d", "#4c4d4e", "#66645f"], groundTile: 9, kerb: ["#c9a227", "#23262a"], dust: "#7d8290",
    grade: ["#0b0b0d", "#fff4e6", 0.86, 1.0],
  },
  // Sun through morning mist.
  forest: {
    sun: [27, -140], sunColor: "#ffeac0", sunPower: 3.8, skyPower: 0.5, fill: "#dfe8dc", fillPower: 0.75, exposure: 0.95, haze: ["#b9c8b8", 0.0033], night: false, wet: false,
    sky: { top: "#5487ae", middle: "#a9c6cf", low: "#e3e6cf", sun: "#fff2cf", cloud: "#fbfaf0", under: "#aab9b4", cover: 0.52, ground: "#47603a" },
    road: ["#515254", "#666766", "#9c9b94"], ground: "grass", groundTones: ["#33501f", "#52702c", "#7b8c45"], groundTile: 7, kerb: ["#b3261e", "#e9e5da"], dust: "#a89272",
    grade: ["#080b08", "#fff6e0", 0.99, 1.09],
  },
  // A dull afternoon with a yellow sky.
  works: {
    sun: [29, -96], sunColor: "#ffe0b0", sunPower: 3.0, skyPower: 0.7, fill: "#e2e0d6", fillPower: 0.85, exposure: 0.95, haze: ["#bdb9a6", 0.0029], night: false, wet: false,
    sky: { top: "#7f95a4", middle: "#b8bfb8", low: "#e6d8b0", sun: "#fff0c8", cloud: "#e9e6da", under: "#9aa09c", cover: 0.6, ground: "#5f5c50" },
    road: ["#6a6865", "#7f7c77", "#aeaaa1"], ground: "concrete", groundTones: ["#66625a", "#7d786d", "#9b9587"], groundTile: 10, kerb: ["#c9a227", "#26292c"], dust: "#a8a296",
    grade: ["#0a0a08", "#fff4dc", 0.92, 1.1],
  },
};
