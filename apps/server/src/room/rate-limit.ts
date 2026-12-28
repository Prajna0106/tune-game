/** At most `max` hits in any `windowMs`. */
export class SlidingWindow {
  private readonly max: number;
  private readonly windowMs: number;
  private hits: number[] = [];

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  allow(now: number): boolean {
    const cutoff = now - this.windowMs;
    this.hits = this.hits.filter((t) => t > cutoff);
    if (this.hits.length >= this.max) return false;
    this.hits.push(now);
    return true;
  }

  isIdle(now: number): boolean {
    return this.hits.every((t) => t <= now - this.windowMs);
  }
}

/** One window per key (player id, IP address). */
export class KeyedLimiter {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly windows = new Map<string, SlidingWindow>();

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  allow(key: string, now: number): boolean {
    let w = this.windows.get(key);
    if (!w) {
      this.prune(now);
      w = new SlidingWindow(this.max, this.windowMs);
      this.windows.set(key, w);
    }
    return w.allow(now);
  }

  delete(key: string): void {
    this.windows.delete(key);
  }

  private prune(now: number): void {
    if (this.windows.size < 1000) return;
    for (const [k, w] of this.windows) if (w.isIdle(now)) this.windows.delete(k);
  }
}
