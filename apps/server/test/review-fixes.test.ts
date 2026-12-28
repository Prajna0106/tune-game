import { afterEach, describe, expect, it } from 'vitest';
import { REVEAL_MS } from '@tune/shared';
import { sanitizeText } from '../src/room/text';
import { startHarness, type Harness } from './helpers/harness';
import { say, toElapsed } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

describe('fixes from the review', () => {
  it('a clip:failed sent after the song started does not protect the streak', async () => {
    h = await startHarness();
    const [host, b] = await h.makeRoom(2, { songCount: 5, roundTimeMs: 15_000 });
    const cs = [host!, b!];
    let start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(b!, h.songs[0]!.title);
    await say(host!, h.songs[0]!.title);
    await b!.waitFor('round:end');
    const marks = cs.map((c) => c.mark());
    h.clock.advance(REVEAL_MS);
    const prep = await b!.waitFor<{ roundId: string }>('round:prepare', () => true, marks[1]);
    cs.forEach((c) => c.emit('clip:ready', { roundId: prep.roundId }));
    start = await host!.waitFor('round:start', () => true, marks[0]);
    const m = b!.mark();
    b!.emit('clip:failed', { roundId: prep.roundId }); // sent mid-song, to dodge a miss
    toElapsed(h, start.startAt, 4000);
    await say(host!, h.songs[1]!.title);
    await b!.waitFor('round:end', () => true, m);
    expect(b!.state().players.find((p) => p.id === b!.playerId)!.streak).toBe(0);
  });

  it('artist guessing is not available yet', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(1);
    expect(await host!.emitAck('room:settings', { guessMode: 'titleArtist' })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('a name made only of invisible characters is refused', async () => {
    h = await startHarness();
    const c = await h.connect();
    expect(await c.emitAck('room:create', { name: '\u200B\u202E', avatar: 0 })).toEqual({ ok: false, code: 'NAME_INVALID' });
  });

  it('sanitizeText strips zero-width and bidi characters but keeps Devanagari', () => {
    expect(sanitizeText('a\u200Bb\u202Ec')).toBe('abc');
    expect(sanitizeText('तुम ही हो')).toBe('तुम ही हो');
  });
});
