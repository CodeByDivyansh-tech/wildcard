import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Race } from "@toli/shared";

/** The race camera sits behind the car. Press right: the car must move to the right of the picture. */
describe("steering on screen", () => {
  it.each([["right", 1], ["left", -1]] as const)("%s moves the car to the %s of the 3D picture and of the top-down picture", (_, s) => {
    for (const id of Race.TRACK_IDS) {
      const track = { ...Race.TRACKS[id], halfWidth: 9000, pads: [] };
      const car = { ...Race.gridSlot(0, track), v: 25 };
      const { x, z, h } = car;
      const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 600);
      cam.position.set(x - Math.sin(h) * 12, 5, z - Math.cos(h) * 12);
      cam.lookAt(x + Math.sin(h) * 5, 1.2, z + Math.cos(h) * 5);
      cam.updateMatrixWorld();
      for (let i = 0; i < 20; i++) Race.stepCar(car, { t: 1, b: 0, s }, Race.DT, track);
      const seen = new THREE.Vector3(car.x, 0.5, car.z).project(cam);
      expect(Math.sign(seen.x)).toBe(s);
      // Top-down view: turned by (h - 180 degrees) so the car always drives up the screen.
      const a = h - Math.PI;
      expect(Math.sign((car.x - x) * Math.cos(a) - (car.z - z) * Math.sin(a))).toBe(s);
    }
  });
});
