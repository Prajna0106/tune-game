import { REVEAL_MS, START_LEAD_MS, checkGuess, type Song } from '@tune/shared';
import type { DjChoice, PublicPlayer, PublicState } from '@tune/shared';
import type { Harness, TestClient } from './harness';
import { settle } from './harness';

/** A guess text that the logic in use rates as `want` for this song. */
export function findGuess(song: Song, want: 'close' | 'wrong'): string {
  const base = song.title;
  for (let cut = 1; cut < base.length; cut++) {
    const g = base.slice(0, base.length - cut);
    if (checkGuess(g, song) === want) return g;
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
export async function nextRound(h: Harness, cs: TestClient[]): Promise<Start> {
  const marks = cs.map((c) => c.mark());
  h.clock.advance(REVEAL_MS);
  return readyUp(cs, marks);
}

export type Start = { roundId: string; startAt: number; endAt: number };

/** Everyone answers the first round:prepare after their mark with clip:ready. Resolves at round:start. */
export async function readyUp(cs: TestClient[], marks: number[]): Promise<Start> {
  const prepares = await Promise.all(
    cs.map((c, i) => c.waitFor<{ roundId: string }>('round:prepare', () => true, marks[i])),
  );
  const roundId = prepares[0]!.roundId;
  const marks2 = cs.map((c) => c.mark());
  for (const c of cs) c.emit('clip:ready', { roundId });
  const starts = await Promise.all(cs.map((c, i) => c.waitFor<Start>('round:start', () => true, marks2[i])));
  return starts[0]!;
}

export type Choices = { choices: DjChoice[]; endAt: number };

/** DJ mode: wait for the choices of this DJ, pick one and bring everyone to round:start. */
export async function djPick(cs: TestClient[], dj: TestClient, choice: number, marks: number[]): Promise<Start> {
  await dj.waitFor<Choices>('dj:choices', () => true, marks[cs.indexOf(dj)]);
  const r = await dj.emitAck('dj:pick', { choice });
  if (!r.ok) throw new Error(`pick failed ${r.code}`);
  return readyUp(cs, marks);
}

/** Come back to the same seat on a new connection, as after a refresh. */
export async function rejoin(h: Harness, old: TestClient): Promise<TestClient> {
  const c = await h.connect();
  const r = await c.emitAck<{ playerId: string }>('room:join', {
    code: old.code,
    name: 'ignored',
    avatar: 0,
    sessionToken: old.token,
  });
  if (!r.ok || r.data.playerId !== old.playerId) throw new Error('the seat was not restored');
  c.code = old.code;
  c.playerId = old.playerId;
  c.token = old.token;
  await c.waitFor('room:state');
  return c;
}

export const marksOf = (cs: TestClient[]): number[] => cs.map((c) => c.mark());

export const waitPhase = (c: TestClient, phase: PublicState['phase'], since = 0): Promise<PublicState> =>
  c.waitFor<PublicState>('room:state', (s) => s.phase === phase, since);

/** How `viewer` sees player `who` in the last room:state. */
export function playerOf(viewer: TestClient, who: TestClient): PublicPlayer {
  const p = viewer.state().players.find((x) => x.id === who.playerId);
  if (!p) throw new Error('player is not in the room');
  return p;
}

export { settle, START_LEAD_MS };
