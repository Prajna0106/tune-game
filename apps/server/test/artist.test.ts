import { afterEach, describe, expect, it } from 'vitest';
import { SCORE_ARTIST_BONUS, type PublicState, type RoundEndPayload } from '@tune/shared';
import { startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, playerOf, points, say, toElapsed, waitPhase } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const TOTAL = 15_000;
const OK = { ok: true, data: {} };

async function begin(players: number, guessMode: 'title' | 'titleArtist' = 'titleArtist') {
  h = await startHarness();
  const cs = await h.makeRoom(players, { guessMode, songCount: 5, roundTimeMs: TOTAL });
  const start = await h.startRound(cs);
  toElapsed(h, start.startAt, 3000);
  return { cs, start, title: h.songs[0]!.title, artist: h.songs[0]!.artists[0]! };
}

describe('artist bonus', () => {
  it('artist first, then title: both count, and only that player learns the name', async () => {
    const { cs, title, artist } = await begin(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    expect(await say(a, artist.toLowerCase())).toEqual(OK);
    expect(await a.waitFor('guess:result')).toEqual({ result: 'artist', points: SCORE_ARTIST_BONUS, name: artist });
    await host.waitFor('room:state', (s: PublicState) => s.players.some((p) => p.score === SCORE_ARTIST_BONUS));
    // No "got it" mark and no streak for the artist alone.
    expect(playerOf(host, a)).toMatchObject({ score: SCORE_ARTIST_BONUS, streak: 0, correct: false });
    expect(host.find('round:playerCorrect')).toBeUndefined();
    expect(host.state().you.artist).toBeNull();
    expect(a.state().you.artist).toEqual({ points: SCORE_ARTIST_BONUS, name: artist });

    // The host has the title first: naming the artist did not use up the "first" bonus.
    await say(host, title);
    expect(await host.waitFor('guess:result')).toMatchObject({ points: points(TOTAL - 3000, TOTAL, true, 1) });
    await say(a, title);
    const own = points(TOTAL - 3000, TOTAL, false, 1);
    expect(await a.waitFor('guess:result', (r: { result: string }) => r.result === 'correct')).toEqual({
      result: 'correct',
      points: own,
      title,
    });
    await b.waitFor('room:state', (s: PublicState) => s.players.some((p) => p.score === own + SCORE_ARTIST_BONUS));
    await settle();
    for (const c of [host, a, b]) expect(c.all('chat:message')).toEqual([]);
  });

  it('title first, then artist; naming the artist twice gives nothing more', async () => {
    const { cs, start, title, artist } = await begin(2);
    const [host, a] = cs as [TestClient, TestClient];
    await say(a, title);
    await say(a, artist);
    await say(a, artist);
    await settle();
    expect(a.all('guess:result')).toHaveLength(2);
    const own = points(TOTAL - 3000, TOTAL, true, 1);
    expect(playerOf(a, a)).toMatchObject({ score: own + SCORE_ARTIST_BONUS, streak: 1 });
    h.clock.advance(start.endAt - h.clock.now());
    const end = await host.waitFor<RoundEndPayload>('round:end');
    expect(end.scores.find((s) => s.playerId === a.playerId)).toEqual({
      playerId: a.playerId,
      points: own + SCORE_ARTIST_BONUS,
      total: own + SCORE_ARTIST_BONUS,
    });
  });

  it('ends early only when everyone has both', async () => {
    const { cs, title, artist } = await begin(2);
    const [host, a] = cs as [TestClient, TestClient];
    await say(host, title);
    await say(a, title);
    await say(host, artist);
    await settle();
    expect(host.state().phase).toBe('playing');
    await say(a, artist);
    await waitPhase(host, 'reveal');
  });

  it('the artist alone does not save the streak', async () => {
    const { cs, start, artist } = await begin(2);
    const [host, a] = cs as [TestClient, TestClient];
    await say(a, artist);
    h.clock.advance(start.endAt - h.clock.now());
    const end = await host.waitFor<RoundEndPayload>('round:end');
    expect(end.scores.find((s) => s.playerId === a.playerId)?.points).toBe(SCORE_ARTIST_BONUS);
    await waitPhase(host, 'reveal');
    expect(playerOf(host, a).streak).toBe(0);
  });

  it('a player with only the title chats with the others who have it', async () => {
    const { cs, title } = await begin(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    await say(host, title);
    await say(a, title);
    await say(host, 'who sings this?');
    await a.waitFor('chat:message', (m: { text: string; scope: string }) => m.scope === 'solved');
    await settle();
    expect(b.all('chat:message')).toEqual([]);
  });

  it('is off in title mode: the artist is an ordinary wrong guess', async () => {
    const { cs, artist } = await begin(2, 'title');
    const [host, a] = cs as [TestClient, TestClient];
    await say(a, artist);
    await host.waitFor('chat:message', (m: { text: string }) => m.text === artist);
    expect(a.find('guess:result')).toBeUndefined();
  });

  it('counts for the DJ', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { mode: 'dj', turnsPerPlayer: 1, guessMode: 'titleArtist', roundTimeMs: TOTAL });
    const [dj, a] = cs as [TestClient, TestClient];
    await dj.emitAck('game:start');
    const start = await djPick(cs, dj, 0, [0, 0]);
    toElapsed(h, start.startAt, 3000);
    await say(a, h.songs[0]!.artists[0]!);
    await say(a, h.songs[0]!.title);
    const end = await dj.waitFor<RoundEndPayload>('round:end');
    const got = points(TOTAL - 3000, TOTAL, true, 1) + SCORE_ARTIST_BONUS;
    expect(end.scores.map((s) => s.points)).toEqual([Math.round(got / 2), got]);
  });
});
