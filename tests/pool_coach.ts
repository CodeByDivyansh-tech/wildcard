/**
 * Test helper: reads one 8-ball table state per line (JSON) and prints a shot
 * the shared planner would play ({dx, dy, power, cue?}). The browser test then
 * plays that shot through the real on-screen controls, so a full match between
 * real browsers finishes in reasonable time. Spin is left at centre because the
 * test doesn't drive the spin picker.
 */
import * as readline from "node:readline";
import * as Pool from "../packages/shared/src/games/pool";

const rl = readline.createInterface({ input: process.stdin });
const rand = Pool.mulberry32(7);
rl.on("line", (line) => {
  try {
    const s = JSON.parse(line) as Pool.PoolState;
    const shot = Pool.botShot(s, "hard", rand);
    process.stdout.write(JSON.stringify({ dx: shot.dx, dy: shot.dy, power: shot.power, cue: shot.cue ?? null }) + "\n");
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: String(e) }) + "\n");
  }
});
