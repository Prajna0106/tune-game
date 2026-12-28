import { afterEach, describe, expect, it } from 'vitest';
import { REVEAL_MS, SCORE_ARTIST_BONUS, type PublicState } from '@tune/shared';
import { clientIdOf, startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, marksOf, nextRound, playerOf, points, readyUp, say, toElapsed, waitPhase } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const TOTAL = 15_000;
const AUTO = { songCount: 5, roundTimeMs: TOTAL } as const;
const OK = { ok: true, data: {} };
const title = (i: number) => h.songs[i]!.title;
const skip = (c: TestClient, roundId: string) => c.emitAck('round:voteSkip', { roundId });
const vote = (c: TestClient, target: TestClient) => c.emitAck('room:voteKick', { playerId: target.playerId });
const gone = (viewer: TestClient, left: number) =>
  viewer.waitFor<PublicState>('room:state', (s) => s.players.filter((p) => p.connected).length === left);

describe('vote to skip', () => {
  it('takes back points, streaks and artist bonus, and plays another song in its place', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, { ...AUTO, guessMode: 'titleArtist' });
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    // Song 1: a gets the title, so a has a streak and points that must stay.
    let start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(a, title(0));
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(host, 'reveal');
    const kept = points(TOTAL - 3000, TOTAL, true, 1);

    start = await nextRound(h, cs);
    toElapsed(h, start.startAt, 3000);
    await say(a, title(1));
    await say(a, h.songs[1]!.artists[0]!);
    await say(b, h.songs[1]!.artists[0]!);
    const before = kept + points(TOTAL - 3000, TOTAL, true, 2) + SCORE_ARTIST_BONUS;
    await host.waitFor('room:state', () => playerOf(host, a).score === before && playerOf(host, b).score === SCORE_ARTIST_BONUS);
    expect(playerOf(host, a).streak).toBe(2);

    expect(await skip(host, 'an-old-round')).toEqual({ ok: false, code: 'WRONG_PHASE' });
    expect(await skip(host, start.roundId)).toEqual(OK);
    expect(await skip(host, start.roundId)).toEqual(OK); // the same vote again counts once
    await settle();
    expect(b.state()).toMatchObject({ phase: 'playing', votesNeeded: 2, round: { skipVotes: 1 }, you: { votedSkip: false } });
    expect(host.state().you.votedSkip).toBe(true);

    const marks = marksOf(cs);
    expect(await skip(b, start.roundId)).toEqual(OK);
    const next = await waitPhase(host, 'preparing', marks[0]);
    expect(next.round).toMatchObject({ index: 2, total: 5, skipVotes: 0 });
    expect(playerOf(host, a)).toMatchObject({ score: kept, streak: 1 });
    expect(playerOf(host, b)).toMatchObject({ score: 0, streak: 0 });
    start = await readyUp(cs, marks);
    expect(h.clips.requested.at(-1)).toBe(h.songs[5]!.clipKey); // the first song that was not in the game
    expect(host.find('round:end', () => true, marks[0])).toBeUndefined();
    expect(await skip(host, start.roundId)).toEqual(OK);
  });

  it('is only possible while playing', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(2);
    expect(await skip(host!, 'x')).toEqual({ ok: false, code: 'WRONG_PHASE' });
    const c = await h.connect();
    expect(await skip(c, 'x')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('passes when someone who did not vote disconnects', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4, AUTO);
    const { roundId } = await h.startRound(cs);
    await skip(cs[0]!, roundId);
    await skip(cs[1]!, roundId);
    await settle();
    expect(cs[0]!.state()).toMatchObject({ phase: 'playing', votesNeeded: 3 });
    cs[3]!.close();
    await waitPhase(cs[0]!, 'preparing', cs[0]!.mark());
  });

  it('does not count the vote of someone who is gone', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4, AUTO);
    const [host, a, b, c] = cs as [TestClient, TestClient, TestClient, TestClient];
    const { roundId } = await h.startRound(cs);
    await skip(a, roundId);
    await skip(b, roundId);
    a.emit('room:leave');
    await gone(host, 3);
    await settle();
    expect(host.state()).toMatchObject({ phase: 'playing', votesNeeded: 2, round: { skipVotes: 1 } });
    const m = c.mark();
    await skip(host, roundId);
    await waitPhase(c, 'preparing', m);
  });

  it('in DJ mode the same DJ picks again', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { mode: 'dj', turnsPerPlayer: 1 });
    const [host, a] = cs as [TestClient, TestClient];
    await host.emitAck('game:start');
    const { roundId, startAt } = await djPick(cs, host, 0, [0, 0]);
    toElapsed(h, startAt, 1000);
    const marks = marksOf(cs);
    await skip(host, roundId);
    await skip(a, roundId);
    expect((await waitPhase(a, 'picking', marks[1])).picking).toMatchObject({ djId: host.playerId, index: 1, total: 2 });
    await djPick(cs, host, 0, marks);
    expect(h.clips.requested).toEqual([h.songs[0]!.clipKey, h.songs[1]!.clipKey]);
  });

  it('makes the game shorter when no other song is left', async () => {
    h = await startHarness({ songCount: 5 });
    const cs = await h.makeRoom(2, AUTO);
    const [host, a] = cs as [TestClient, TestClient];
    let start = await h.startRound(cs);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(host, 'reveal');
    start = await nextRound(h, cs);
    // More skips in a row than MAX_PREPARE_FAILURES: they are not failed loads.
    for (let left = 4; left > 1; left--) {
      const marks = marksOf(cs);
      await skip(host, start.roundId);
      await skip(a, start.roundId);
      expect((await waitPhase(a, 'preparing', marks[1])).round).toMatchObject({ index: 2, total: left });
      start = await readyUp(cs, marks);
    }
    await skip(host, start.roundId);
    await skip(a, start.roundId);
    const over = await a.waitFor<{ songs: { title: string }[] }>('game:end');
    expect(over.songs.map((s) => s.title)).toEqual([title(0)]);
  });

  it('returns to the lobby when every song was skipped and none was completed', async () => {
    h = await startHarness({ songCount: 5 });
    const cs = await h.makeRoom(2, AUTO);
    let start = await h.startRound(cs);
    for (let left = 5; left > 0; left--) {
      const marks = marksOf(cs);
      for (const c of cs) await skip(c, start.roundId);
      if (left > 1) start = await readyUp(cs, marks);
    }
    expect((await waitPhase(cs[1]!, 'lobby', cs[1]!.log.findIndex((e) => e.event === 'round:start'))).notice).toBe('CLIPS_FAILED');
    expect(h.clock.pending).toBe(1); // the idle timer
  });
});

describe('songs that fail or are disabled', () => {
  it('a clip that fails for everyone mid-song takes the artist bonus back and shortens the game', async () => {
    h = await startHarness({ songCount: 5 });
    const cs = await h.makeRoom(2, { ...AUTO, guessMode: 'titleArtist' });
    const [host, a] = cs as [TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 2000);
    await say(a, h.songs[0]!.artists[0]!);
    await a.waitFor('guess:result');
    const m = host.mark();
    for (const c of cs) c.emit('clip:failed', { roundId: start.roundId });
    const state = await waitPhase(host, 'preparing', m);
    expect(state.round).toMatchObject({ index: 1, total: 4 });
    expect(state.players.map((p) => p.score)).toEqual([0, 0]);
  });

  it('replaces a queued song that was disabled during the game, without counting a failure', async () => {
    h = await startHarness({ songCount: 6 });
    const cs = await h.makeRoom(2, AUTO);
    let start = await h.startRound(cs);
    for (const i of [1, 2]) h.store.disabled.add(h.songs[i]!.id);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(cs[0]!, 'reveal');
    start = await nextRound(h, cs);
    // Song 2 of the queue became the only spare one. Song 3 has no replacement when its time comes.
    expect(h.clips.requested.at(-1)).toBe(h.songs[5]!.clipKey);
    expect(cs[0]!.state().round).toMatchObject({ index: 2, total: 5 });
    h.clock.advance(start.endAt - h.clock.now());
    await settle();
    await nextRound(h, cs);
    expect(h.clips.requested.at(-1)).toBe(h.songs[3]!.clipKey);
    expect(cs[0]!.state().round).toMatchObject({ index: 3, total: 4 });
  });
});

describe('vote to kick', () => {
  it('removes a player with more than half of the votes and keeps token and browser out', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4);
    const [host, a, b, c] = cs as [TestClient, TestClient, TestClient, TestClient];
    expect(await vote(a, a)).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await a.emitAck('room:voteKick', { playerId: 'nobody' })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await vote(a, c)).toEqual(OK);
    expect(await vote(a, c)).toEqual(OK);
    expect(await vote(b, c)).toEqual(OK);
    await settle();
    expect(playerOf(host, c).kickVotes).toBe(2);
    expect(a.state().you.votedKick).toEqual([c.playerId]);
    expect(host.state()).toMatchObject({ votesNeeded: 3, kickVotesNeeded: 3, you: { votedKick: [] } });
    expect(await vote(host, c)).toEqual(OK);
    await c.waitFor('room:kicked');
    await gone(host, 3);

    const kicked = { ok: false, code: 'KICKED' };
    const again = await h.connect();
    const join = { code: host.code, name: 'New name', avatar: 0 };
    expect(await again.emitAck('room:join', { ...join, sessionToken: c.token })).toEqual(kicked);
    expect(await again.emitAck('room:join', { ...join, clientId: clientIdOf(3) })).toEqual(kicked);
    expect((await again.emitAck('room:join', { ...join, clientId: clientIdOf(9) })).ok).toBe(true);
    // The browser id of a player is never sent to anyone.
    for (const x of [...cs, again]) expect(JSON.stringify(x.log)).not.toContain(clientIdOf(0));
  });

  it('a kick by the host bans the browser too', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(3);
    await host!.emitAck('room:kick', { playerId: a!.playerId });
    const again = await h.connect();
    expect(await again.emitAck('room:join', { code: host!.code, name: 'A', avatar: 0, clientId: clientIdOf(1) })).toEqual({
      ok: false,
      code: 'KICKED',
    });
  });

  it('can remove the host, and another player takes over', async () => {
    h = await startHarness();
    const [host, a, b] = (await h.makeRoom(3)) as [TestClient, TestClient, TestClient];
    await vote(a, host);
    await vote(b, host);
    await host.waitFor('room:kicked');
    expect((await gone(b, 2)).hostId).toBe(a.playerId);
  });

  it('in a room of two nobody can remove the other, not even while they are disconnected', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    expect(await vote(a, host)).toEqual(OK);
    await settle();
    expect(host.find('room:kicked')).toBeUndefined();
    host.close();
    await gone(a, 1);
    await settle();
    expect(a.state().players).toHaveLength(2);
    expect(a.state()).toMatchObject({ votesNeeded: 1, kickVotesNeeded: 2 }); // the player is told the same
    const back = await h.connect();
    expect((await back.emitAck('room:join', { code: a.code, name: 'H', avatar: 0, sessionToken: host.token })).ok).toBe(true);
  });

  it('ignores votes of players who left, and passes when fewer votes are needed', async () => {
    h = await startHarness();
    const [host, a, b, c, d] = (await h.makeRoom(5)) as [TestClient, TestClient, TestClient, TestClient, TestClient];
    await vote(host, d);
    await vote(a, d);
    a.emit('room:leave'); // 4 connected: 3 votes needed, 1 counts
    await gone(host, 4);
    await vote(b, d); // 2 of 3
    await settle();
    expect(playerOf(host, d).kickVotes).toBe(2);
    c.close(); // 3 connected: 2 votes are enough
    await d.waitFor('room:kicked');
    await gone(host, 2);
  });

  it('works during a song, and a removed player no longer holds up the end', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, AUTO);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 1000);
    await say(host, title(0));
    await say(a, title(0));
    await vote(host, b);
    await vote(a, b);
    await waitPhase(host, 'reveal');
    h.clock.advance(REVEAL_MS);
    await waitPhase(host, 'preparing', host.log.findIndex((e) => e.event === 'round:end'));
  });
});
