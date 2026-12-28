/**
 * Decides which screen refreshes to draw on. Many phones refresh 120 times a
 * second. A game that needs 9 ms a picture then lands on every refresh, then
 * every second one, and that uneven rhythm is what looks like lag. An even 60
 * looks smoother, stays cooler and halves the work.
 */
export class Pacer {
  /** Draw on every n-th refresh. */
  every = 1;
  private gaps: number[] = [];
  private last: number | null = null;
  private n = 0;
  private extra = 1;

  /** `calm` screens above 100 Hz are drawn at half rate; others at every refresh. */
  constructor(private calm: boolean) {}

  /** The screen's own time between refreshes, ms. */
  refresh = 16.7;
  /** The time between two pictures we are aiming for, ms. */
  get target() {
    return this.refresh * this.every;
  }

  /** Call on every refresh. True when this one should be drawn. */
  tick(now: number): boolean {
    if (this.last !== null) {
      const gap = now - this.last;
      if (gap > 2 && gap < 60) {
        this.gaps.push(gap);
        if (this.gaps.length > 40) this.gaps.shift();
        if (this.gaps.length >= 12 && this.gaps.length % 8 === 0) this.measure();
      }
    }
    this.last = now;
    this.n += 1;
    if (this.n < this.every) return false;
    this.n = 0;
    return true;
  }
  private measure() {
    // A busy phone misses refreshes, so trust the short gaps.
    const s = [...this.gaps].sort((a, b) => a - b);
    this.refresh = Math.max(4, s[Math.floor(s.length * 0.25)]);
    this.every = Math.max(1, this.calm && this.refresh < 10 ? Math.round(16.7 / this.refresh) : 1) * this.extra;
  }
  /** Nothing left to simplify: a steady half rate beats an uneven full one. */
  slower(): boolean {
    if (this.target * 2 > 45) return false;
    this.extra *= 2;
    this.every *= 2;
    return true;
  }
}

/** What the last pictures felt like, for the numbers a player can switch on. */
export class FrameLog {
  private t = new Float32Array(240);
  private n = 0;
  add(ms: number) {
    this.t[this.n++ % this.t.length] = ms;
  }
  read() {
    const k = Math.min(this.n, this.t.length);
    if (!k) return null;
    const s = Array.from(this.t.subarray(0, k)).sort((a, b) => a - b), sum = s.reduce((a, b) => a + b, 0);
    return { fps: 1000 / (sum / k), median: s[k >> 1], worst: s[Math.min(k - 1, Math.floor(k * 0.99))] };
  }
}
