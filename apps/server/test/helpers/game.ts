import { REVEAL_MS, START_LEAD_MS, type Song } from '@tune/shared';
import type { Harness, TestClient } from './harness';
import { settle } from './harness';
import { testLogic } from './fakes';

/** A guess text that the logic in use rates as `want` for this song. */
export function findGuess(song: Song, want: 'close' | 'wrong'): string {
  const base = song.title;
  for (let cut = 1; cut < base.length; cut++) {
    const g = base.slice(0, base.length - cut);
    if (testLogic.checkGuess(g, song) === want) return g;
  }
  throw new Error(`no ${want} guess found`);
}

/** Points per docs/PRD.md, written out in the test so the server is checked against the document. */
export function points(timeLeftMs: number, totalMs: number, first: boolean, row: number): number {
  return Math.max(100, Math.round((500 * timeLeftMs) / totalMs)) + (first ? 50 : 0) + 25 * Math.min(4, row - 1);
}

/** Move the fake clock to `elapsedMs` after startAt (counted from round:start being received). */
export function toElapsed(h: Harness, startAt: number, elapsedMs: number): void {
  const target = startAt + elapsedMs;
  h.clock.advance(Math.max(0, target - h.clock.now()));
}

export async function say(c: TestClient, text: string) {
  return c.emitAck('chat:send', { text });
}

/** After a reveal: wait out REVEAL_MS and bring everyone through prepare to round:start. */
export async function nextRound(h: Harness, cs: TestClient[]): Promise<{ roundId: string; startAt: number; endAt: number }> {
  const marks = cs.map((c) => c.mark());
  h.clock.advance(REVEAL_MS);
  const prepares = await Promise.all(
    cs.map((c, i) => c.waitFor<{ roundId: string }>('round:prepare', () => true, marks[i])),
  );
  const roundId = prepares[0]!.roundId;
  const marks2 = cs.map((c) => c.mark());
  for (const c of cs) c.emit('clip:ready', { roundId });
  const starts = await Promise.all(
    cs.map((c, i) => c.waitFor<{ roundId: string; startAt: number; endAt: number }>('round:start', () => true, marks2[i])),
  );
  return starts[0]!;
}

export { settle, START_LEAD_MS };
