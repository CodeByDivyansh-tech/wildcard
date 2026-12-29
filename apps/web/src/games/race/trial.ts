import { Race, type CarModel, type RaceMatch } from "@toli/shared";

/**
 * Kerb Rush time trial: a run alone against the clock and your own best
 * run. It all happens on this device: the same car and the same steps as an
 * online race, with a referee here instead of on the server.
 */
/** Three laps of a short circuit, or one of a long route. */
export const trialLaps = (track: Race.Track) => (track.long ? 1 : 3);
export const ME = "you";
export const GHOST = "ghost";

export type Medal = "gold" | "silver" | "bronze";
/** Times to beat for the whole run, ms. Set from the computer drivers: bronze is a little slower than Easy, silver about Medium, gold just behind Hard. */
export const MEDALS: Record<Race.PlaceId, Record<Medal, number>> = {
  meadow: { gold: 86_500, silver: 97_000, bronze: 108_000 },
  harbour: { gold: 107_000, silver: 118_000, bronze: 131_000 },
  dunes: { gold: 95_500, silver: 106_000, bronze: 118_000 },
  coast: { gold: 86_000, silver: 94_500, bronze: 105_000 },
  pass: { gold: 87_000, silver: 95_500, bronze: 106_000 },
  canyon: { gold: 104_000, silver: 113_000, bronze: 125_500 },
  city: { gold: 84_000, silver: 90_500, bronze: 100_000 },
  forest: { gold: 85_500, silver: 93_500, bronze: 104_000 },
  works: { gold: 101_500, silver: 110_000, bronze: 122_000 },
};
export function medalFor(track: Race.TrackId, ms: number): Medal | null {
  const m = MEDALS[Race.placeOf(track)];
  return ms <= m.gold ? "gold" : ms <= m.silver ? "silver" : ms <= m.bronze ? "bronze" : null;
}

const STEP_MS = 1000 / Race.TICK_HZ;
const COAST: Race.CarInput = { t: 0, b: 1, s: 0, d: 0 };

/* ---------- a run, written down as the controls held at every step ---------- */

interface Control {
  input: Race.CarInput;
  reset: boolean;
}
const pack = ({ input, reset }: Control) => (Math.round(input.s * 100) + 100) * 16 + (input.t ? 1 : 0) + (input.b ? 2 : 0) + (input.d ? 4 : 0) + (reset ? 8 : 0);
const unpack = (n: number): Control => ({ input: { t: n & 1 ? 1 : 0, b: n & 2 ? 1 : 0, d: n & 4 ? 1 : 0, s: (Math.floor(n / 16) - 100) / 100 }, reset: !!(n & 8) });

/** Steps held the same way are kept as [control, how many]. */
export function squeeze(controls: number[]): number[] {
  const out: number[] = [];
  for (const c of controls) {
    if (out.length && out[out.length - 2] === c) out[out.length - 1] += 1;
    else out.push(c, 1);
  }
  return out;
}
export function spread(runs: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < runs.length; i += 2) for (let k = 0; k < runs[i + 1]; k++) out.push(runs[i]);
  return out;
}

/** One car driven step by step, keeping how far round it has come. */
class Drive {
  car: Race.Car;
  steps = 0;
  /** Track samples covered since the start, laps included. */
  covered = 0;
  laps: number[] = [];
  /** The first step at which each sample was reached. */
  reached: number[] = [0];
  readonly goal: number;
  private spec: Race.CarSpec;
  constructor(readonly track: Race.Track, model: CarModel) {
    this.car = Race.gridSlot(0, track);
    this.goal = trialLaps(track);
    this.spec = Race.SPECS[model] ?? Race.STOCK;
  }
  get done() {
    return this.laps.length >= this.goal;
  }
  get ms() {
    return Math.round((this.done ? this.laps[this.goal - 1] : this.steps) * STEP_MS);
  }
  step(c: Control) {
    const N = this.track.pts.length, before = this.car.idx;
    if (c.reset) Race.respawn(this.car, this.track);
    const lap = Race.stepCar(this.car, c.input, Race.DT, this.track, undefined, this.spec);
    if (this.done) return;
    this.steps += 1;
    const moved = (this.car.idx - before + N) % N;
    this.covered += moved > N / 2 ? moved - N : moved;
    while (this.reached.length <= this.covered) this.reached.push(this.steps);
    if (lap) this.laps.push(this.steps);
  }
}

export interface SavedRun {
  ms: number;
  lapMs: number;
  model: CarModel;
  color: number;
  /** The controls, squeezed. */
  runs: number[];
}

/** Drive a saved run again. Null if it no longer gives the time it claims: the circuit or the cars have changed since. */
export function replay(run: SavedRun, track: Race.Track): Drive | null {
  const d = new Drive(track, run.model);
  for (const c of spread(run.runs)) d.step(unpack(c));
  return d.done && d.ms === run.ms ? d : null;
}

/* ---------- saved on this device ---------- */

const KEY = "wildcard.trial.v1";
type Book = Partial<Record<Race.TrackId, SavedRun>>;
export function loadRuns(): Book {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || "{}");
    return x && typeof x === "object" ? (x as Book) : {};
  } catch {
    return {};
  }
}
/** Your best run here, if it still counts. */
export function loadRun(track: Race.TrackId): SavedRun | null {
  const run = loadRuns()[track];
  try {
    return run && replay(run, Race.TRACKS[track]) ? run : null;
  } catch {
    return null;
  }
}
export function keepRun(track: Race.TrackId, run: SavedRun) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadRuns(), [track]: run }));
  } catch {
    /* storage can be unavailable; the run still counts for now */
  }
}

/* ---------- the referee ---------- */

/** What the race screen needs from whoever runs the race: the server in a room, the referee here. */
export interface RaceLink {
  onRaceSnap(cb: (s: Race.RaceSnapshot) => void): () => void;
  send(type: string): void;
  sendRaceInput(input: Race.CarInput & { q?: number }): void;
  /** A step passed in which the player couldn't drive. */
  idle?(): void;
}

export class Referee implements RaceLink {
  readonly me: Drive;
  private ghost: Drive | null = null;
  private ghostControls: number[] = [];
  /** The saved run, driven to the end: when it reached each spot. */
  private shadow: Drive | null = null;
  private written: number[] = [];
  private reset = false;
  private q = -1;
  private n = 0;
  private tell: (s: Race.RaceSnapshot) => void = () => {};
  /** A lap was finished, or the run was. */
  onLap: () => void = () => {};

  constructor(
    readonly track: Race.Track,
    readonly rival: SavedRun | null,
    model: CarModel = "sprinter",
  ) {
    this.me = new Drive(track, model);
    if (!rival) return;
    this.shadow = replay(rival, track);
    if (!this.shadow) return;
    this.ghost = new Drive(track, rival.model);
    this.ghostControls = spread(rival.runs);
  }

  get hasGhost() {
    return !!this.ghost;
  }

  onRaceSnap(cb: (s: Race.RaceSnapshot) => void) {
    this.tell = cb;
    this.announce();
    return () => {
      this.tell = () => {};
    };
  }
  send(type: string) {
    if (type === "race.reset") this.reset = true;
  }
  sendRaceInput({ q = this.q + 1, ...input }: Race.CarInput & { q?: number }) {
    this.q = q;
    const c: Control = this.me.done ? { input: COAST, reset: false } : { input, reset: this.reset };
    this.reset = false;
    if (!this.me.done) this.written.push(pack(c));
    const laps = this.me.laps.length;
    this.move(this.me, c);
    this.after();
    if (this.me.laps.length > laps) this.onLap();
  }
  /** Before the start nothing moves; after the finish the car rolls to a stop and the ghost carries on. */
  idle() {
    if (!this.me.done) return;
    this.move(this.me, { input: COAST, reset: false });
    this.after();
  }

  private move(d: Drive, c: Control) {
    d.step(c.input === COAST && d.car.v < 0.5 ? { input: Race.NO_INPUT, reset: false } : c);
  }
  private after() {
    if (this.ghost) {
      const c = this.ghostControls[this.n];
      this.move(this.ghost, c === undefined ? { input: COAST, reset: false } : unpack(c));
    }
    this.n += 1;
    this.announce();
  }
  private announce() {
    const cars: Record<string, Race.CarSnap> = { [ME]: Race.snap(this.me.car) };
    if (this.ghost) cars[GHOST] = Race.snap(this.ghost.car);
    this.tell({ t: this.n * STEP_MS, cars, order: [ME], acks: { [ME]: this.q } });
  }

  /** Seconds behind your best run at this spot; negative is ahead. Null without a ghost. */
  gap(): number | null {
    if (!this.shadow) return null;
    if (this.me.done) return (this.me.ms - this.shadow.ms) / 1000;
    const at = Math.max(0, Math.min(this.me.covered, this.shadow.reached.length - 1));
    return (this.me.steps - this.shadow.reached[at]) * Race.DT;
  }
  lapTimes(): number[] {
    return this.me.laps.map((s, i) => Math.round((s - (this.me.laps[i - 1] ?? 0)) * STEP_MS));
  }
  saved(model: CarModel, color: number): SavedRun {
    return { ms: this.me.ms, lapMs: Math.min(...this.lapTimes()), model, color, runs: squeeze(this.written) };
  }
}

/** The match as the race screen reads it. */
export function trialMatch(track: Race.TrackId, goAt: number, ref: Referee, racing: boolean): RaceMatch {
  const laps = ref.lapTimes();
  return {
    kind: "race",
    track,
    laps: trialLaps(ref.track),
    stage: racing ? "racing" : "countdown",
    goAt,
    grid: ref.hasGhost ? [ME, GHOST] : [ME],
    finishers: ref.me.done ? [{ id: ME, ms: ref.me.ms }] : [],
    lapTimes: laps.length ? { [ME]: { last: laps[laps.length - 1], best: Math.min(...laps) } } : {},
    endsAt: null,
    startedAt: goAt,
  };
}
