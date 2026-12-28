import { afterEach, describe, expect, it } from 'vitest';
import { PREPARING_MS, REVEAL_MS, type PublicState } from '@tune/shared';
import { sanitizeText } from '../src/room/text';
import { settle, startHarness, type Harness, type TestClient } from './helpers/harness';
import { playerOf, say, toElapsed, waitPhase } from './helpers/game';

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

  it('a clip that never loaded keeps the streak, even when that is reported after the start', async () => {
    h = await startHarness();
    const [host, b] = (await h.makeRoom(2, { songCount: 5, roundTimeMs: 15_000 })) as [TestClient, TestClient];
    let start = await h.startRound([host, b]);
    toElapsed(h, start.startAt, 3000);
    await say(b, h.songs[0]!.title);
    await say(host, h.songs[0]!.title);
    await waitPhase(host, 'reveal');
    const m = host.mark();
    h.clock.advance(REVEAL_MS);
    const { roundId } = await host.waitFor<{ roundId: string }>('round:prepare', () => true, m);
    host.emit('clip:ready', { roundId });
    await settle();
    h.clock.advance(PREPARING_MS); // b is still loading
    start = await host.waitFor('round:start', () => true, m);
    b.emit('clip:failed', { roundId });
    await b.waitFor('room:state', (s: PublicState) => s.you.clipFailed);
    toElapsed(h, start.startAt, 1000);
    await say(host, h.songs[1]!.title);
    await waitPhase(host, 'reveal', m);
    expect(playerOf(host, b).streak).toBe(1);
  });

  it('the version 1 settings are accepted', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(1, { guessMode: 'titleArtist', mode: 'dj', turnsPerPlayer: 1 });
    await host!.waitFor('room:state', (s: PublicState) => s.settings.guessMode === 'titleArtist' && s.settings.mode === 'dj');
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
