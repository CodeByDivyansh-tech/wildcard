/**
 * The six long routes of Kerb Rush, as drawn on a map. `race.ts` turns them
 * into roads. Each point is [x, z, height, half the road's width], in metres;
 * width carries on until it is given again. Places along the route are counted
 * in points: 4.5 is halfway between points 4 and 5.
 */
export type LongPlaceId = "coast" | "pass" | "canyon" | "city" | "forest" | "works";
/** What the road is made of. Everything but tar grips less. */
export type Surface = "tar" | "wet" | "dirt" | "sand" | "planks" | "stone";
export type HazardKind = "barrels" | "rock" | "crate" | "log" | "roadworks" | "tyres";

export interface Route {
  points: Array<[x: number, z: number, y?: number, half?: number]>;
  /** Where the start line is. */
  start: number;
  /** Ground beyond the road before the barrier, metres. */
  verge: number;
  surfaces?: Array<[from: number, to: number, what: Surface]>;
  /** Stretches with little or no room beside the road. */
  narrow?: Array<[from: number, to: number, verge: number]>;
  /** Closed in, overhead too. "gallery" is open on one side. */
  tunnels?: Array<[from: number, to: number, kind: "tunnel" | "gallery" | "arch"]>;
  bridges?: Array<[from: number, to: number]>;
  /** The road splits round a wall in the middle: [from, to, how far right of the middle, who wins what is up to the driver]. */
  islands?: Array<[from: number, to: number, side: number]>;
  /** Things standing on the road, always with a clear way past: [where, metres right of the middle, what]. */
  hazards?: Array<[at: number, side: number, what: HazardKind]>;
  /** Boost pads: [where, metres right of the middle]. */
  pads: Array<[at: number, side: number]>;
}

export const ROUTES: Record<LongPlaceId, Route> = {
  // Out along the sea, over the bay on a bridge, round the lighthouse, and home through the hills behind the town.
  coast: {
    points: [
      [-330, -176, 6, 9], [-250, -190, 6], [-160, -196, 6], [-70, -186, 7], [10, -204, 9], [80, -238, 12, 8], [170, -252, 14], [262, -246, 13], [336, -214, 11, 9],
      [380, -154, 13], [366, -84, 17], [300, -58, 20], [236, -92, 22], [170, -118, 21], [112, -84, 21], [118, -14, 24], [176, 34, 27], [182, 104, 28],
      [122, 146, 26], [44, 126, 24], [-20, 74, 22], [-92, 40, 20], [-160, 70, 18], [-214, 124, 15], [-292, 128, 12], [-350, 78, 10], [-352, 6, 9], [-392, -50, 8], [-404, -120, 6],
    ],
    start: 1.35, verge: 8,
    narrow: [[4.7, 8.1, 1.6], [16.8, 19.4, 5]],
    bridges: [[4.9, 7.9]],
    surfaces: [[17.6, 19.2, "stone"]],
    hazards: [[11.6, 5.4, "crate"], [21.4, -5.2, "barrels"], [24.7, 5.2, "roadworks"]],
    pads: [[2.6, 4], [6.5, -3.6], [13.2, 4], [20.3, -4], [25.6, 0]],
  },
  // Hairpins up one side, a tunnel through the top, and a long fast way down.
  pass: {
    points: [
      [-300, 190, 0, 8.5], [-210, 204, 0], [-120, 196, 2], [-30, 206, 6], [60, 196, 11], [142, 200, 16], [214, 178, 20], [240, 122, 24], [196, 84, 28], [120, 92, 32],
      [44, 84, 36], [-6, 46, 40], [30, 0, 44], [104, 2, 48], [184, -4, 52], [258, -34, 55], [286, -98, 57, 8], [244, -156, 58], [164, -176, 58], [80, -168, 56],
      [-4, -184, 52], [-90, -172, 46, 8.5], [-150, -118, 41], [-222, -92, 36], [-300, -112, 30], [-372, -84, 24], [-398, -18, 18], [-360, 42, 12], [-380, 112, 6], [-360, 170, 1],
    ],
    start: 1.3, verge: 6,
    narrow: [[10.2, 12.6, 4], [16.6, 19.6, 1.5], [22.2, 23.8, 1.6]],
    tunnels: [[17, 19.3, "tunnel"], [22.3, 23.7, "gallery"]],
    surfaces: [[19.6, 21.6, "wet"]],
    hazards: [[4.6, -5, "rock"], [9.5, 5, "rock"], [14.4, -4.8, "roadworks"], [25.4, 5, "rock"]],
    pads: [[2.4, 4], [5.6, -3.8], [13.6, 4], [18.2, 0], [24.4, -4], [28.1, 4]],
  },
  // Flat out over open desert, into a canyon, and a dirt track back across the river bed.
  canyon: {
    points: [
      [-390, -196, 2, 10], [-290, -214, 2], [-180, -218, 3], [-70, -210, 4], [40, -222, 5], [150, -214, 5], [250, -230, 6], [348, -206, 8], [404, -136, 10], [394, -46, 12, 9],
      [330, 8, 14], [246, 12, 14, 8], [178, -40, 12], [102, -78, 10], [24, -54, 9], [4, 18, 9], [58, 78, 9, 9], [142, 104, 8], [178, 166, 5], [128, 222, 2, 10],
      [36, 226, 0], [-56, 204, 0], [-142, 220, 1], [-222, 190, 2], [-240, 112, 4], [-196, 46, 6], [-214, -30, 6, 9], [-290, -62, 5], [-372, -34, 4], [-430, -84, 3], [-438, -154, 2],
    ],
    start: 1.4, verge: 11,
    narrow: [[10.6, 15.6, 2.6]],
    tunnels: [[26.25, 26.6, "arch"]],
    surfaces: [[18.6, 24.4, "dirt"], [28.2, 29.4, "sand"]],
    hazards: [[6.6, -6, "barrels"], [17.4, 5.4, "rock"], [21.6, -5.6, "rock"], [23.4, 5.6, "rock"], [27.5, -5.4, "roadworks"]],
    islands: [[3.4, 4.6, 0]],
    pads: [[2.5, 5], [4, -5.6], [7.6, 4], [13.4, 0], [19.6, 5], [25.5, -4]],
  },
  // The middle of a city at night: square corners, a boulevard, and an underpass.
  city: {
    points: [
      [-300, -170, 0, 10], [-210, -170, 0], [-110, -170, 0], [-10, -170, 0], [90, -170, 0], [184, -170, 0], [208, -148, 0, 9], [208, -66, 0], [232, -42, 0], [318, -42, 0],
      [342, -18, 0], [342, 80, 0], [318, 104, 0], [234, 104, 0], [150, 104, -2], [66, 104, -6, 8], [-10, 104, -6], [-84, 104, -2], [-108, 80, 0, 9], [-108, -6, 0],
      [-132, -30, 0], [-214, -30, 0], [-238, -6, 0], [-238, 80, 0], [-262, 104, 0], [-344, 104, 0], [-368, 80, 0], [-368, -10, 0], [-368, -90, 0], [-366, -146, 0], [-346, -168, 0, 10],
    ],
    start: 1.3, verge: 3,
    narrow: [[14.2, 17.4, 1.4]],
    tunnels: [[14.8, 16.9, "tunnel"]],
    surfaces: [[8.4, 12.6, "wet"], [18.8, 21.6, "stone"]],
    hazards: [[8.55, 5, "roadworks"], [13.5, -5, "crate"], [24.55, 5, "barrels"], [27.5, -5, "roadworks"]],
    islands: [[2.5, 4.1, 0]],
    pads: [[1.95, 5], [3.3, -5.6], [10.5, -4], [13.9, 4], [16, 0], [28.4, 4]],
  },
  // Through old woods: over the stream, down a dirt track and back along the lake.
  forest: {
    points: [
      [-320, -130, 4, 9], [-240, -168, 5], [-150, -180, 7], [-60, -160, 10], [20, -186, 13], [104, -204, 15], [186, -178, 14], [224, -112, 11, 8], [186, -56, 7], [200, 10, 4],
      [268, 40, 5], [330, 84, 8], [326, 156, 10], [256, 190, 9], [172, 170, 6], [120, 114, 3], [44, 96, 2], [-22, 134, 4], [-90, 180, 7, 9], [-172, 186, 9],
      [-244, 150, 9], [-262, 78, 7], [-212, 30, 6], [-216, -34, 5], [-290, -44, 4], [-362, -18, 3], [-404, -66, 3], [-384, -112, 3],
    ],
    start: 1.55, verge: 8,
    narrow: [[8.5, 9.7, 1.6], [15.3, 16.2, 2.4]],
    bridges: [[8.6, 9.6]],
    surfaces: [[8.6, 9.6, "planks"], [9.8, 16.8, "dirt"]],
    hazards: [[4.4, 5.2, "log"], [11.6, -4.8, "log"], [14.5, 4.6, "rock"], [19.5, -5.2, "log"], [24.4, 5, "barrels"]],
    pads: [[2.6, -4], [5.5, 4], [10.5, 0], [13.4, 4], [18.6, 4], [20.6, -4], [25.4, 0]],
  },
  // Wide concrete between the furnaces. The fastest place of all, if you miss what stands on it.
  works: {
    points: [
      [-360, 190, 0, 12], [-240, 196, 0], [-110, 196, 0], [20, 196, 0], [150, 196, 0], [270, 190, 0], [344, 150, 0], [360, 70, 0, 11], [322, 6, 0], [250, -10, 0],
      [196, -56, 0], [214, -122, 0], [282, -154, 0], [286, -214, 0], [220, -244, 0, 12], [100, -246, 0], [-20, -246, 0], [-130, -240, 0], [-186, -196, 0, 10], [-168, -134, 0],
      [-104, -100, 0], [-26, -96, 0], [22, -52, 0], [6, 14, 0], [-60, 40, 0], [-144, 34, 0], [-206, -10, 0], [-280, -34, 0, 11], [-352, -10, 0], [-398, 54, 0], [-410, 130, 0],
    ],
    start: 1.45, verge: 7,
    narrow: [[18.6, 21.4, 2.4]],
    surfaces: [[9.6, 11.6, "wet"], [22.6, 24.6, "stone"]],
    hazards: [[4.5, -6.6, "barrels"], [5.1, 6.4, "crate"], [12.4, 5.8, "tyres"], [16.4, -6.6, "barrels"], [16.9, 6.6, "crate"], [25.6, 5.4, "tyres"], [29.4, -5.6, "barrels"]],
    islands: [[2.3, 3.7, 0]],
    pads: [[1.95, 6], [3, -6.6], [7.6, 5], [14.8, 0], [17.4, -5], [21.6, 0], [28.4, 5]],
  },
};
