import { Race } from "@toli/shared";
import { describe, expect, it } from "vitest";
import { RaceStore } from "./raceStore";
import { GHOST, ME, MEDALS, Referee, medalFor, replay, spread, squeeze, trialLaps, trialMatch, type SavedRun } from "./trial";

const drive = (id: Race.TrackId, level: "easy" | "medium" | "hard", rival: SavedRun | null = null, wobble = 0, reset = true) => {
  const track = Race.TRACKS[id], ref = new Referee(track, rival);
  const places: Array<[number, number, number, number]> = [];
  ref.onRaceSnap((s) => {
    if (s.cars[GHOST]) places.push([s.cars[GHOST][0], s.cars[GHOST][1], s.cars[ME][0], s.cars[ME][1]]);
  });
  for (let q = 0; !ref.me.done && q < 9000; q++) {
    const i = Race.botInput(ref.me.car, level, track, Math.sin(q / 50) * wobble);
    // A phone sends the wheel in hundredths, and people sometimes use Reset.
    if (reset && q === 700) ref.send("race.reset");
    ref.sendRaceInput({ ...i, s: Math.round(i.s * 100) / 100, q });
  }
  return { ref, places };
};

describe("Kerb Rush time trial", () => {
  it("a saved run drives again to exactly the same place at every step, and the same time", () => {
    for (const id of ["meadow", "dunes-r"] as const) {
      const first = drive(id, "medium", null, 0.2);
      const saved = first.ref.saved("sprinter", 1);
      const kept = JSON.parse(JSON.stringify(saved)) as SavedRun;
      expect(replay(kept, Race.TRACKS[id])!.ms).toBe(first.ref.me.ms);
      // The ghost, seen while driving the very same run, is always exactly where you are.
      const second = drive(id, "medium", kept, 0.2);
      expect(second.places.length).toBeGreaterThan(2500);
      for (const [gx, gz, x, z] of second.places) expect([gx, gz]).toEqual([x, z]);
      expect(second.ref.gap()).toBe(0);
      expect(JSON.stringify(kept).length).toBeLessThan(60_000);
    }
  });

  it("throws away a saved run that no longer gives its time", () => {
    const saved = drive("meadow", "medium").ref.saved("sprinter", 1);
    expect(replay({ ...saved, ms: saved.ms - 1000 }, Race.TRACKS.meadow)).toBeNull();
    expect(replay(saved, Race.TRACKS.harbour)).toBeNull();
  });

  it("knows how far ahead or behind your best run you are", () => {
    const best = drive("harbour", "medium").ref.saved("sprinter", 1);
    const slower = drive("harbour", "easy", best).ref, quicker = drive("harbour", "hard", best).ref;
    expect(slower.gap()!).toBeCloseTo((slower.me.ms - best.ms) / 1000, 5);
    expect(slower.gap()!).toBeGreaterThan(3);
    expect(quicker.gap()!).toBeLessThan(-3);
  });

  it("three laps, counted by steps: laps add up to the run", () => {
    const { ref } = drive("dunes", "medium");
    const laps = ref.lapTimes(), m = trialMatch("dunes", 0, ref, true);
    expect(laps).toHaveLength(3);
    expect(Math.abs(laps.reduce((a, b) => a + b, 0) - ref.me.ms)).toBeLessThanOrEqual(2);
    expect(m.finishers).toEqual([{ id: ME, ms: ref.me.ms }]);
    expect(m.lapTimes[ME].best).toBe(Math.min(...laps));
  });

  it("medals sit where the computers drive: Easy earns bronze, Medium silver, Hard gold on every circuit", () => {
    const run = (id: Race.TrackId, level: "easy" | "medium" | "hard") => {
      const track = Race.TRACKS[id], c = Race.gridSlot(0, track);
      let n = 0;
      for (; c.lap < trialLaps(track); n++) Race.stepCar(c, Race.botInput(c, level, track), Race.DT, track, Race.PHYS.maxSpeed * Race.BOT_PACE[level]);
      return n * Race.DT * 1000;
    };
    for (const id of Race.TRACK_IDS) {
      expect([medalFor(id, run(id, "easy")), medalFor(id, run(id, "medium")), medalFor(id, run(id, "hard"))], id).toEqual(["bronze", "silver", "gold"]);
      expect(medalFor(id, MEDALS[Race.placeOf(id)].bronze + 1)).toBeNull();
    }
  });

  it("the ghost is the car that set the time: the same controls in another car are another run", () => {
    const saved = drive("meadow", "medium").ref.saved("sprinter", 1);
    expect(replay(saved, Race.TRACKS.meadow)).not.toBeNull();
    expect(replay({ ...saved, model: "hammer" }, Race.TRACKS.meadow)).toBeNull();
  });

  it("squeezes and spreads controls without loss", () => {
    const c = [5, 5, 5, 7, 5, 5, 1601, 1601];
    expect(spread(squeeze(c))).toEqual(c);
    expect(squeeze(c)).toEqual([5, 3, 7, 1, 5, 2, 1601, 2]);
  });

  it("on screen, your car and the ghost glide with no jumps, and bumps are passed on once", () => {
    const track = Race.TRACKS.meadow, best = drive("meadow", "medium", null, 0, false).ref.saved("sprinter", 1);
    const ref = new Referee(track, best), store = new RaceStore(ME, track);
    store.local = true;
    store.onIdle = () => ref.idle();
    store.controls = () => (ref.me.done ? null : Race.botInput(store.pred!, "hard", track));
    store.onStep = (input, q) => ref.sendRaceInput({ ...input, q });
    ref.onRaceSnap((s) => store.onSnapshot(s, 0));
    let now = 0, was: Record<string, [number, number]> = {};
    for (let f = 0; f < 60 * 100; f++) {
      now += 12 + (f % 3) * 4.7; // an uneven screen
      store.frame(now);
      for (const id of [ME, GHOST]) {
        const p = store.pose(id)!, w = was[id];
        if (w) expect(Math.hypot(p.x - w[0], p.z - w[1]), `${id} ${f}`).toBeLessThan(1.5);
        was[id] = [p.x, p.z];
      }
    }
    expect(ref.me.done).toBe(true);
    expect(Math.abs(ref.me.car.v)).toBeLessThan(0.6); // rolled to a stop
    const online = new RaceStore("a", track), car = Race.snap(Race.gridSlot(0, track));
    online.onSnapshot({ t: 10, cars: { a: car, b: car }, order: ["a", "b"], acks: {}, bumps: [["a", "b", 6.5]] }, 0);
    online.onSnapshot({ t: 10, cars: { a: car, b: car }, order: ["a", "b"], acks: {}, bumps: [["a", "b", 6.5]] }, 5);
    expect(online.hits).toEqual([{ no: 1, a: "a", b: "b", v: 6.5 }]);
  });
});
