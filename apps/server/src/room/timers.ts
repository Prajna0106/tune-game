import type { Clock, TimerHandle } from './clock';

/** Every timer of a room lives here, so closing the room clears all of them. */
export class RoomTimers {
  private readonly clock: Clock;
  private readonly onError: (err: unknown) => void;
  private readonly phase = new Map<string, TimerHandle>();
  private readonly grace = new Map<string, TimerHandle>();

  /** `onError` gets whatever a timer callback throws, so one broken room cannot stop the process. */
  constructor(clock: Clock, onError: (err: unknown) => void) {
    this.clock = clock;
    this.onError = onError;
  }

  private run(fn: () => void): void {
    try {
      fn();
    } catch (err) {
      this.onError(err);
    }
  }

  /** A timer that belongs to the current phase. Cleared by clearPhase(). */
  setPhase(key: string, ms: number, fn: () => void): void {
    this.phase.get(key)?.cancel();
    const handle = this.clock.setTimeout(() => {
      this.phase.delete(key);
      this.run(fn);
    }, Math.max(0, ms));
    this.phase.set(key, handle);
  }

  hasPhase(key: string): boolean {
    return this.phase.has(key);
  }

  cancelPhase(key: string): void {
    this.phase.get(key)?.cancel();
    this.phase.delete(key);
  }

  clearPhase(): void {
    for (const h of this.phase.values()) h.cancel();
    this.phase.clear();
  }

  /** Seat grace timer for a disconnected player. Survives phase changes. */
  setGrace(playerId: string, ms: number, fn: () => void): void {
    this.grace.get(playerId)?.cancel();
    const handle = this.clock.setTimeout(() => {
      this.grace.delete(playerId);
      this.run(fn);
    }, ms);
    this.grace.set(playerId, handle);
  }

  clearGrace(playerId: string): void {
    this.grace.get(playerId)?.cancel();
    this.grace.delete(playerId);
  }

  clearAll(): void {
    this.clearPhase();
    for (const h of this.grace.values()) h.cancel();
    this.grace.clear();
  }

  get size(): number {
    return this.phase.size + this.grace.size;
  }
}
