/**
 * In-memory sliding-window limiter, keyed by IP. One process only: with
 * several processes this moves to Redis (see README, "Scaling").
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** Record one event for `key`; returns false if the key is over its limit. */
  hit(key: string): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 50_000) this.sweep(now);
    return list.length <= this.max;
  }

  /** Over the limit already, without recording anything. */
  blocked(key: string): boolean {
    const now = Date.now();
    return (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs).length >= this.max;
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (!v.some((t) => t > now - this.windowMs)) this.hits.delete(k);
  }
}
