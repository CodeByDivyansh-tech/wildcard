/**
 * Steering by tilting the phone. The numbers here have nothing to do with the
 * race itself: they turn what the motion sensor says into a steady -1 to 1.
 */
export type Sensitivity = "low" | "medium" | "high";
/** How far to lean for full lock, degrees. */
const FULL: Record<Sensitivity, number> = { low: 36, medium: 26, high: 18 };
/** Small movements of a hand are not steering, degrees. */
export const DEAD = 2.2;
/** Holding the phone more crooked than this is not a sensible middle, degrees. */
const MAX_NEUTRAL = 30;
/** The sensor counts as gone after this long without a word, ms. */
const QUIET = 800;

const rad = Math.PI / 180;

/**
 * How far the phone leans to the player's right, in degrees. It works the same
 * held flat, held up, and turned to either side, because it asks one question:
 * how much of "down" points to the right edge of the picture?
 */
export function leanRight(beta: number, gamma: number, screenAngle: number): number {
  const b = beta * rad, g = gamma * rad, a = screenAngle * rad;
  // "Down" along the phone's own right side and its top.
  const x = Math.cos(b) * Math.sin(g), y = -Math.sin(b);
  return Math.asin(Math.max(-1, Math.min(1, x * Math.cos(a) - y * Math.sin(a)))) / rad;
}

/** Turns leaning into steering: a middle, a dead zone, a limit, and smoothing that lets quick turns through. */
export class TiltSteering {
  neutral = 0;
  private smooth: number | null = null;
  private recent: number[] = [];

  constructor(public sensitivity: Sensitivity = "medium") {}

  /** One reading, `dt` seconds after the last. Returns -1 (left) to 1 (right). */
  feed(lean: number, dt: number): number {
    if (!Number.isFinite(lean)) return this.value();
    this.recent.push(lean);
    if (this.recent.length > 20) this.recent.shift();
    if (this.smooth === null) this.smooth = lean;
    const move = lean - this.smooth;
    // Steady hands get heavy smoothing, a real turn gets almost none.
    const hz = 3.5 + Math.min(14, Math.abs(move) * 2.2);
    this.smooth += move * (1 - Math.exp(-2 * Math.PI * hz * Math.max(0, Math.min(0.1, dt))));
    return this.value();
  }
  value(): number {
    if (this.smooth === null) return 0;
    const off = this.smooth - this.neutral, size = Math.abs(off);
    if (size <= DEAD) return 0;
    const k = Math.min(1, (size - DEAD) / (FULL[this.sensitivity] - DEAD));
    return Math.sign(off) * k ** 1.2;
  }
  /** However the phone is held now is straight ahead. */
  center() {
    if (!this.recent.length) return;
    const s = [...this.recent].sort((a, b) => a - b), mid = s[s.length >> 1];
    this.neutral = Math.max(-MAX_NEUTRAL, Math.min(MAX_NEUTRAL, mid));
    this.smooth = mid;
  }
  forget() {
    this.smooth = null;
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
  /** Leaning to the right, degrees, for the way the screen is turned now. */
  lean = 0;
  private at = 0;
  private users = 0;
  private listening = false;
  private subs = new Set<() => void>();
  private readers = new Set<(lean: number, now: number) => void>();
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
  use(read?: (lean: number, now: number) => void): () => void {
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
      if (performance.now() - this.at <= QUIET || document.visibilityState !== "visible") return;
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
    for (const f of this.readers) f(this.lean, now);
  };
}
export const motion = new MotionSensor();

/** Which way the picture is turned: 0 upright, 90 with the top of the phone to the left. */
export function screenAngle(): number {
  const a = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
  return ((a % 360) + 360) % 360;
}
