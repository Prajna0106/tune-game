import type { Clock, TimerHandle } from '../../src/room/clock';

type Entry = { at: number; seq: number; fn: () => void };

/** Time that only moves when a test says so. Timers run in order of their due time. */
export class FakeClock implements Clock {
  private time: number;
  private seq = 0;
  private readonly entries = new Set<Entry>();

  constructor(start = 1_700_000_000_000) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  setTimeout(fn: () => void, ms: number): TimerHandle {
    const entry: Entry = { at: this.time + Math.max(0, ms), seq: this.seq++, fn };
    this.entries.add(entry);
    return { cancel: () => this.entries.delete(entry) };
  }

  /** Number of timers still waiting. */
  get pending(): number {
    return this.entries.size;
  }

  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      let next: Entry | undefined;
      for (const e of this.entries) {
        if (e.at <= target && (!next || e.at < next.at || (e.at === next.at && e.seq < next.seq))) next = e;
      }
      if (!next) break;
      this.entries.delete(next);
      this.time = Math.max(this.time, next.at);
      next.fn();
    }
    this.time = target;
  }
}
