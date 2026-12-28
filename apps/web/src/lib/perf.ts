import { FrameLog } from "./pacer";

/** What a game reports about itself while "Show speed" is on. Plain numbers, read twice a second. */
export const perf = {
  log: new FrameLog(),
  /** The time between two pictures the game is aiming for, ms. */
  target: 16.7,
  /** Work done by the page for one picture, ms. */
  work: 0,
  /** Quality and sharpness being drawn. */
  look: "",
  /** What the tilt is and what it asks of the wheel. Empty when nobody steers by tilting. */
  tilt: "",
  /** From touching a control to hearing the server used it, ms. 0 when nothing is sent. */
  network: 0,
  reset() {
    this.log = new FrameLog();
    this.work = 0;
    this.network = 0;
    this.look = "";
    this.tilt = "";
  },
};
