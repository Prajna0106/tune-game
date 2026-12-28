import { afterEach, describe, expect, it } from 'vitest';
import {
  DISCONNECT_HOLD_MS,
  PICKING_MS,
  PREPARING_MS,
  REJOIN_GRACE_MS,
  REVEAL_MS,
  type PublicState,
  type RoundEndPayload,
} from '@tune/shared';
import type { Room } from '../src/room/model';
import { clientIdOf, startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, marksOf, readyUp, rejoin, say, toElapsed, waitPhase, type Choices } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const TOTAL = 30_000;
const AUTO = { songCount: 5, roundTimeMs: TOTAL } as const;
const DJ = { mode: 'dj', turnsPerPlayer: 1, roundTimeMs: TOTAL } as const;
const title = (i: number) => h.songs[i]!.title;
const roomOf = (c: TestClient): Room => h.handle.env.registry.get(c.code)!;
const songNumbers = (ids: Iterable<string>) => [...ids].map((id) => h.songs.findIndex((s) => s.id === id));

async function allOffline(cs: TestClient[]): Promise<void> {
  for (const c of cs) c.close();
  await settle();
  expect(cs[0] && [...roomOf(cs[0]).players.values()].some((p) => p.connected)).toBe(false);
}

const seesSomeoneGone = (c: TestClient) =>
  c.waitFor<PublicState>('room:state', (s) => s.players.some((p) => !p.connected));

describe('everyone offline', () => {
  it('Auto, while preparing: the song waits and the first one back gets the full time to load', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, AUTO);
    await cs[0]!.emitAck('game:start');
    const { roundId } = await cs[1]!.waitFor<{ roundId: string }>('round:prepare');
    h.clock.advance(PREPARING_MS - 1);
    await allOffline(cs);
    expect(h.clock.pending).toBe(2); // only the two seats
    h.clock.advance(REJOIN_GRACE_MS / 2);
    const a = await rejoin(h, cs[1]!);
    await settle();
    h.clock.advance(PREPARING_MS - 1);
    await settle();
    expect(a.state()).toMatchObject({ phase: 'preparing', round: { roundId, index: 1, total: 5 } });
    expect(a.state().round?.clipUrl).toBeTruthy();
    a.emit('clip:ready', { roundId });
    await a.waitFor('round:start', (p: { roundId: string }) => p.roundId === roundId);
    expect(roomOf(a).prepareFailures).toBe(0);
    expect(h.clips.requested.every((key) => key === h.songs[0]!.clipKey)).toBe(true);
  });

  it('Auto, between songs: the next song starts once someone is back', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, AUTO);
    const start = await h.startRound(cs);
    await allOffline(cs);
    h.clock.advance(start.endAt - h.clock.now()); // the song runs on
    expect(roomOf(cs[0]!).phase).toBe('reveal');
    h.clock.advance(REVEAL_MS + 1000);
    expect(roomOf(cs[0]!)).toMatchObject({ phase: 'reveal', paused: true });
    expect(h.clock.pending).toBe(3); // only the three seats
    const a = await rejoin(h, cs[1]!);
    const back = h.clock.now();
    await a.waitFor('room:state', (s: PublicState) => s.reveal?.nextAt === back + DISCONNECT_HOLD_MS);
    h.clock.advance(DISCONNECT_HOLD_MS);
    const state = await waitPhase(a, 'preparing');
    expect(state.round).toMatchObject({ index: 2, total: 5 });
  });

  it('DJ mode, between songs: no turn is lost by those who come back in time', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, DJ);
    await cs[0]!.emitAck('game:start');
    const start = await djPick(cs, cs[0]!, 0, [0, 0, 0]);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(cs[0]!, 'reveal');
    await allOffline(cs);
    h.clock.advance(REVEAL_MS * 2);
    expect(roomOf(cs[0]!).turns).toHaveLength(3);
    const host = await rejoin(h, cs[0]!);
    h.clock.advance(DISCONNECT_HOLD_MS - 1);
    const a = await rejoin(h, cs[1]!); // the next DJ, a little later
    await settle();
    h.clock.advance(1);
    await a.waitFor<Choices>('dj:choices');
    expect((await waitPhase(host, 'picking')).picking).toMatchObject({ djId: a.playerId, index: 2, total: 3 });
  });

  it('DJ mode, when the DJ leaves and nobody else is connected: the other turns stay', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, DJ);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    await host.emitAck('game:start');
    await waitPhase(host, 'picking');
    a.close();
    b.close();
    await settle();
    host.emit('room:leave');
    await settle();
    h.clock.advance(PICKING_MS);
    expect(roomOf(a).turns).toHaveLength(3);
    const b2 = await rejoin(h, b);
    const a2 = await rejoin(h, a);
    await settle();
    h.clock.advance(DISCONNECT_HOLD_MS);
    await a2.waitFor<Choices>('dj:choices');
    const state = await b2.waitFor<PublicState>('room:state', (s) => s.picking?.djId === a.playerId);
    expect(state.picking).toMatchObject({ index: 1, total: 2 });
  });

  it.each([AUTO, DJ])('closes the room without leftover timers when nobody comes back (%o)', async (settings) => {
    h = await startHarness();
    const cs = await h.makeRoom(3, settings);
    await cs[0]!.emitAck('game:start');
    await settle();
    await allOffline(cs);
    h.clock.advance(REJOIN_GRACE_MS);
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
  });
});

describe('the only guesser refreshes while the DJ song is preparing', () => {
  it('keeps the song, however often the time runs out', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, DJ);
    const [host, a] = cs as [TestClient, TestClient];
    await host.emitAck('game:start');
    await host.waitFor('dj:choices');
    await host.emitAck('dj:pick', { choice: 0 });
    const { roundId } = await host.waitFor<{ roundId: string }>('round:prepare');
    host.emit('clip:ready', { roundId });
    a.close();
    await seesSomeoneGone(host);
    h.clock.advance(PREPARING_MS * 4);
    await settle();
    expect(host.state()).toMatchObject({ phase: 'preparing', round: { roundId } });
    const a2 = await rejoin(h, a);
    a2.emit('clip:ready', { roundId });
    await host.waitFor('round:start', (p: { roundId: string }) => p.roundId === roundId);
  });

  it('a storage error while no guesser is here is not a failed song', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, DJ);
    const [host, a] = cs as [TestClient, TestClient];
    await host.emitAck('game:start');
    await host.waitFor('dj:choices');
    a.close();
    await seesSomeoneGone(host);
    h.clips.failUrls = true;
    await host.emitAck('dj:pick', { choice: 0 });
    await settle();
    expect(roomOf(host)).toMatchObject({ phase: 'preparing', prepareFailures: 0 });
    h.clips.failUrls = false;
    const a2 = await rejoin(h, a);
    expect(a2.state().round?.clipUrl).toBeTruthy();
  });
});

describe('a player disconnects while the others have the answer', () => {
  async function twoSolvedOneGone() {
    h = await startHarness();
    const cs = await h.makeRoom(3, AUTO);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(host, title(0));
    b.close();
    await seesSomeoneGone(host);
    h.clock.advance(DISCONNECT_HOLD_MS - 1000);
    await say(a, title(0)); // the last connected player solves it during the hold
    await settle();
    expect(host.state().phase).toBe('playing');
    return { host, a, b };
  }

  it('waits for them, and they carry on when they come back', async () => {
    const { host, b } = await twoSolvedOneGone();
    const b2 = await rejoin(h, b);
    h.clock.advance(DISCONNECT_HOLD_MS * 2);
    await settle();
    expect(host.state().phase).toBe('playing');
    await say(b2, title(0));
    const end = await host.waitFor<RoundEndPayload>('round:end');
    expect(end.scores.every((s) => s.points > 0)).toBe(true);
  });

  it('ends the song 5 seconds after they left', async () => {
    const { host } = await twoSolvedOneGone();
    h.clock.advance(999);
    await settle();
    expect(host.state().phase).toBe('playing');
    h.clock.advance(1);
    await waitPhase(host, 'reveal');
  });

  it('does not wait for someone who leaves on purpose, or who has the answer', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(4, AUTO);
    const [host, a, b, c] = cs as [TestClient, TestClient, TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(host, title(0));
    await say(a, title(0));
    a.close();
    await seesSomeoneGone(host);
    await say(b, title(0));
    c.emit('room:leave');
    await waitPhase(host, 'reveal');
  });

  it('also holds when the clip failed for everyone who is still here', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, AUTO);
    const [host, a] = cs as [TestClient, TestClient];
    const { roundId } = await h.startRound(cs);
    a.close();
    await seesSomeoneGone(host);
    host.emit('clip:failed', { roundId });
    await settle();
    expect(host.state().round?.roundId).toBe(roundId);
    h.clock.advance(DISCONNECT_HOLD_MS);
    await host.waitFor('round:prepare', (p: { roundId: string }) => p.roundId !== roundId);
  });
});

describe('leaving with the answer and joining again', () => {
  it('a solver sits the song out but hears it, and nobody waits for them', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, AUTO);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    await say(a, title(0));
    a.emit('room:leave');
    await b.waitFor('room:state', (s: PublicState) => s.players.length === 2);
    const again = await h.connect();
    await again.emitAck('room:join', { code: host.code, name: 'New', avatar: 1, clientId: clientIdOf(1) });
    const state = await again.waitFor<PublicState>('room:state');
    expect(state.you).toMatchObject({ knowsAnswer: true, clipFailed: false, correct: null });
    expect(state.round?.clipUrl).toBeTruthy();
    expect(b.state().you.knowsAnswer).toBe(false);

    await say(again, title(0));
    await settle();
    expect(again.find('guess:result')).toBeUndefined();
    for (const c of [host, b]) expect(c.all('chat:message')).toEqual([]);

    await say(host, title(0));
    await say(b, title(0));
    await waitPhase(again, 'reveal');
    const marks = [host, again, b].map((c) => c.mark());
    h.clock.advance(REVEAL_MS);
    await readyUp([host, again, b], marks);
    expect(again.state().you.knowsAnswer).toBe(false); // the next song is open to them
  });

  it('a DJ who comes back while the song is preparing cannot tell anyone', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, DJ);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    await host.emitAck('game:start');
    await host.waitFor('dj:choices');
    await host.emitAck('dj:pick', { choice: 0 });
    host.emit('room:leave');
    await b.waitFor('room:state', (s: PublicState) => s.players.length === 2);
    const again = await h.connect();
    await again.emitAck('room:join', { code: a.code, name: 'New', avatar: 1, clientId: clientIdOf(0) });
    await again.waitFor('room:state');
    expect(await say(again, title(0))).toEqual({ ok: true, data: {} });
    await settle();
    for (const c of [a, b]) expect(c.all('chat:message')).toEqual([]);
    // They alone being ready does not start the song.
    const { roundId } = await b.waitFor<{ roundId: string }>('round:prepare');
    again.emit('clip:ready', { roundId });
    await settle();
    const m = b.mark();
    h.clock.advance(PREPARING_MS);
    await waitPhase(b, 'picking', m);
    expect(b.find('round:start')).toBeUndefined();
  });
});

describe('a game that ends in the middle of a song', () => {
  it.each([true, false])('lists that song only if someone scored on it (%s)', async (scored) => {
    h = await startHarness();
    const cs = await h.makeRoom(2, AUTO);
    const [host, a] = cs as [TestClient, TestClient];
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 3000);
    if (scored) await say(host, title(0));
    a.emit('room:leave');
    const over = await host.waitFor<{ songs: { title: string }[] }>('game:end');
    expect(over.songs.map((s) => s.title)).toEqual(scored ? [title(0)] : []);
    const state = await waitPhase(host, 'finished');
    expect(state.results?.songs).toHaveLength(scored ? 1 : 0);
    if (!scored) expect(JSON.stringify(host.log)).not.toContain(title(0));
  });
});

describe('repeats', () => {
  const use = (c: TestClient, numbers: number[]) => numbers.forEach((i) => roomOf(c).usedSongIds.add(h.songs[i]!.id));

  it('Auto: unheard songs first, then heard ones from the chosen packs; other packs keep their history', async () => {
    h = await startHarness(); // pack "even" is 0, 2, 4, 6, 8
    const [host] = (await h.makeRoom(2, { ...AUTO, packs: ['even'] })) as [TestClient];
    use(host, [0, 1, 2]);
    await host.emitAck('game:start');
    expect(songNumbers(roomOf(host).queue.map((s) => s.id))).toEqual([4, 6, 8, 0, 2]);
    expect(songNumbers(roomOf(host).usedSongIds)).toContain(1);
  });

  it('starts the chosen packs over when none of their songs is unheard', async () => {
    h = await startHarness();
    const [host] = (await h.makeRoom(2, { ...AUTO, packs: ['even'] })) as [TestClient];
    use(host, [0, 1, 2, 3, 4, 6, 8]);
    await host.emitAck('game:start');
    expect(songNumbers(roomOf(host).queue.map((s) => s.id))).toEqual([0, 2, 4, 6, 8]);
    expect(songNumbers(roomOf(host).usedSongIds).sort()).toEqual([0, 1, 2, 3, 4, 6, 8]);
  });

  it('DJ: the choices are filled up the same way, never with a song of this game', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { ...DJ, packs: ['even'] });
    const [host, a] = cs as [TestClient, TestClient];
    use(host, [0, 1, 2, 4]);
    await host.emitAck('game:start');
    const first = await host.waitFor<Choices>('dj:choices');
    expect(first.choices.map((c) => c.title)).toEqual([6, 8, 0].map(title));
    const start = await djPick(cs, host, 0, [0, 0]);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(a, 'reveal');
    const marks = marksOf(cs);
    h.clock.advance(REVEAL_MS);
    const second = await a.waitFor<Choices>('dj:choices', () => true, marks[1]);
    expect(second.choices.map((c) => c.title)).toEqual([8, 0, 2].map(title));
  });
});

describe('DJ turns of players who are reconnecting', () => {
  it('get a turn if they are back in time; a missing DJ loses only that one turn', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, { ...DJ, turnsPerPlayer: 2 });
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    a.close();
    await seesSomeoneGone(host);
    expect(await host.emitAck('game:start')).toEqual({ ok: true, data: {} });
    expect((await waitPhase(b, 'picking')).picking?.total).toBe(6);
    const now = [host, b];
    const start = await djPick(now, host, 0, [0, 0]);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(b, 'reveal');
    const m = b.mark();
    h.clock.advance(REVEAL_MS);
    expect((await waitPhase(b, 'picking', m)).picking).toMatchObject({ djId: b.playerId, index: 2, total: 5 });
    expect(roomOf(host).turns?.filter((id) => id === a.playerId)).toHaveLength(1);
  });

  it('still needs two connected players to start', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2, DJ)) as [TestClient, TestClient];
    a.close();
    await seesSomeoneGone(host);
    expect(await host.emitAck('game:start')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
  });
});
