import type { Clock, TimerHandle } from './clock';

/** Every timer of a room lives here, so closing the room clears all of them. */
export class RoomTimers {
  private readonly clock: Clock;
  private readonly phase = new Map<string, TimerHandle>();
  private readonly grace = new Map<string, TimerHandle>();

  constructor(clock: Clock) {
    this.clock = clock;
  }

  /** A timer that belongs to the current phase. Cleared by clearPhase(). */
  setPhase(key: string, ms: number, fn: () => void): void {
    this.phase.get(key)?.cancel();
    const handle = this.clock.setTimeout(() => {
      this.phase.delete(key);
      fn();
    }, Math.max(0, ms));
    this.phase.set(key, handle);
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
      fn();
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
