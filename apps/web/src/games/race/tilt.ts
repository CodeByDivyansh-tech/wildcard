/**
 * Steering by tilting the phone. The numbers here have nothing to do with the
 * race itself: they turn what the motion sensor says into a steady -1 to 1.
 *
 * Two facts about real phones shape all of it:
 * - Chrome sends a reading only when the phone has moved by about a tenth of a
 *   degree. Silence means "held still", not "gone", so a turn has to be kept
 *   through it, and the smoothing has to run by the clock, not by readings.
 * - Most people hold a phone leaning back. Turned like a wheel in that pose,
 *   its edge drops far less than it turned, so the drop alone feels dead.
 */

/** How far to tilt for full steering, degrees: the choices, and where everyone starts. */
export const TILT = { min: 12, max: 36, step: 2, start: 20 };
/** Smaller movements of a hand are not steering, degrees. The steering starts from nothing at its edge. */
export const DEAD = 0.9;
/** Holding the phone more crooked than this is not a sensible middle, degrees. */
const MAX_NEUTRAL = 40;
/** The sensor counts as gone after this long without a word: at first, and once it has spoken, ms. */
const QUIET = 800, LOST = 4000;
/** The middle is worked out from this much of the past, seconds. */
const REST = 0.6;

const rad = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * How far the phone is turned to the player's right, in degrees, the way a
 * wheel turns. "Down" is split into how much of it points to the right of the
 * picture and how much to its bottom, and the angle between them is the turn.
 * That gives the same answer held up or leaning back. Near flat almost nothing
 * points to the bottom, so that part never counts as less than FLAT.
 */
const FLAT = 0.5;
export function leanRight(beta: number, gamma: number, screenAngle: number): number {
  const b = beta * rad, g = gamma * rad, a = screenAngle * rad;
  // "Down" along the phone's own right side and its top.
  const x = Math.cos(b) * Math.sin(g), y = -Math.sin(b);
  const right = x * Math.cos(a) - y * Math.sin(a), bottom = -(x * Math.sin(a) + y * Math.cos(a));
  return Math.atan2(right, Math.max(FLAT, bottom)) / rad;
}

/** From how much of the full tilt is used (0 to 1) to how much of the wheel: calm near the middle, full only at the end. */
export const curve = (k: number) => 0.62 * k + 0.38 * k * k * k;

/**
 * Turns tilting into steering. `hear` takes readings whenever they come;
 * `step` moves the wheel towards the last one, every picture, like a wheel on
 * a damped spring: it has no jumps, never swings past, and hurries when the
 * phone is far ahead of it.
 */
export class TiltSteering {
  neutral = 0;
  private aim: number | null = null;
  private at = 0;
  private speed = 0;
  private clock = 0;
  private recent: { t: number; lean: number }[] = [];

  constructor(public full: number = TILT.start) {}

  hear(lean: number) {
    if (!Number.isFinite(lean)) return;
    if (this.aim === null) this.at = lean;
    this.aim = lean;
    this.recent.push({ t: this.clock, lean });
    if (this.recent.length > 90) this.recent.shift();
  }
  /** `dt` seconds have passed. Returns -1 (left) to 1 (right). */
  step(dt: number): number {
    if (this.aim === null) return 0;
    dt = clamp(dt, 0, 0.1);
    this.clock += dt;
    const off = this.at - this.aim, w = 30 + Math.min(40, Math.abs(off) * 8);
    // The exact answer for a critically damped spring, so a slow phone gets the same wheel.
    const k = (this.speed + w * off) * dt, e = Math.exp(-w * dt);
    this.speed = (this.speed - w * k) * e;
    this.at = this.aim + (off + k) * e;
    return this.value();
  }
  /** Degrees from the middle. */
  get tilt(): number {
    return this.aim === null ? 0 : this.at - this.neutral;
  }
  value(): number {
    const size = Math.abs(this.tilt);
    return size <= DEAD ? 0 : Math.sign(this.tilt) * curve(Math.min(1, (size - DEAD) / (this.full - DEAD)));
  }
  /** However the phone is held now is straight ahead. */
  center() {
    if (this.aim === null) return;
    const now = this.recent.filter((r) => this.clock - r.t <= REST).map((r) => r.lean);
    now.push(this.aim); // no readings lately: held still, at the last one
    now.sort((a, b) => a - b);
    this.neutral = clamp(now[now.length >> 1], -MAX_NEUTRAL, MAX_NEUTRAL);
  }
  forget() {
    this.aim = null;
    this.speed = 0;
    this.recent = [];
  }
}

/** asking: the phone wants a tap first (iPhones). off: refused, or there is no sensor. */
export type MotionState = "waiting" | "asking" | "on" | "off";
type Ask = { requestPermission?: () => Promise<"granted" | "denied"> };

const REFUSED = "toli.tiltRefused";
const refused = () => {
  try {
    return sessionStorage.getItem(REFUSED) === "1";
  } catch {
    return false;
  }
};

/** The phone's motion sensor, shared by everything on the page that steers. */
class MotionSensor {
  state: MotionState = "waiting";
  /** Turned to the right, degrees, for the way the screen is turned now. */
  lean = 0;
  private at = 0;
  private users = 0;
  private listening = false;
  private subs = new Set<() => void>();
  private readers = new Set<(lean: number) => void>();
  /** Readings so far, for the speed numbers. */
  heard = 0;
  private timer = 0;
  /** Has this page already asked? */
  private answered = false;

  private set(s: MotionState) {
    if (s === this.state) return;
    this.state = s;
    for (const f of this.subs) f();
  }
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  get = () => this.state;

  private ask(): Ask["requestPermission"] | undefined {
    return typeof DeviceOrientationEvent === "undefined" ? undefined : (DeviceOrientationEvent as unknown as Ask).requestPermission?.bind(DeviceOrientationEvent);
  }

  /** Use the sensor until the returned function is called. Never asks for anything by itself. */
  use(read?: (lean: number) => void): () => void {
    this.users += 1;
    if (read) this.readers.add(read);
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined" || !window.isSecureContext) this.set("off");
    else this.listen();
    return () => {
      this.users -= 1;
      if (read) this.readers.delete(read);
      if (!this.users) this.rest();
    };
  }

  /** Ask an iPhone for its sensor. Must be called from a tap. Asked once; a refusal is remembered for this visit. */
  async allow(): Promise<boolean> {
    const ask = this.ask();
    if (!ask) return this.state === "on";
    this.answered = true;
    try {
      if ((await ask()) === "granted") {
        this.at = performance.now();
        this.set("waiting");
        this.listen();
        return true;
      }
    } catch {
      /* the browser said no */
    }
    try {
      sessionStorage.setItem(REFUSED, "1");
    } catch {
      /* it may be asked again next time */
    }
    this.set("off");
    return false;
  }

  private listen() {
    if (this.listening) return;
    this.listening = true;
    this.at = performance.now();
    if (this.state !== "on") this.set("waiting");
    window.addEventListener("deviceorientation", this.hear);
    this.timer = window.setInterval(() => {
      if (performance.now() - this.at <= (this.state === "on" ? LOST : QUIET) || document.visibilityState !== "visible") return;
      // Silence. An iPhone says nothing until it has been asked from a tap; a laptop has no sensor; a phone can lose it.
      this.set(this.state !== "on" && !this.answered && this.ask() && !refused() ? "asking" : "off");
    }, 300);
  }
  private rest() {
    if (!this.listening) return;
    this.listening = false;
    window.clearInterval(this.timer);
    window.removeEventListener("deviceorientation", this.hear);
  }
  private hear = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const now = performance.now();
    this.at = now;
    this.lean = leanRight(e.beta, e.gamma, screenAngle());
    this.set("on");
    this.heard += 1;
    for (const f of this.readers) f(this.lean);
  };
}
export const motion = new MotionSensor();

/** Which way the picture is turned: 0 upright, 90 with the top of the phone to the left. */
export function screenAngle(): number {
  const a = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  return ((a % 360) + 360) % 360;
}
