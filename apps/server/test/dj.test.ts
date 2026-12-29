import { afterEach, describe, expect, it } from 'vitest';
import { PICKING_MS, PREPARING_MS, REVEAL_MS, type PublicState, type RoundEndPayload } from '@tune/shared';
import { clientIdOf, startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, marksOf, playerOf, points, readyUp, say, toElapsed, waitPhase, type Choices } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const TOTAL = 15_000;
const DJ = { mode: 'dj', turnsPerPlayer: 1, roundTimeMs: TOTAL } as const;
const title = (i: number) => h.songs[i]!.title;

/** A DJ room in the picking phase of the first song. The host is the first DJ. */
async function startPicking(players: number, settings = {}): Promise<{ cs: TestClient[]; marks: number[] }> {
  const cs = await h.makeRoom(players, { ...DJ, ...settings });
  const marks = marksOf(cs);
  expect(await cs[0]!.emitAck('game:start')).toEqual({ ok: true, data: {} });
  await Promise.all(cs.map((c, i) => waitPhase(c, 'picking', marks[i])));
  return { cs, marks };
}

const earned = (end: RoundEndPayload, c: TestClient) => end.scores.find((s) => s.playerId === c.playerId)?.points;

describe('DJ mode', () => {
  it('plays a whole game: turns, scores, streaks and results', async () => {
    h = await startHarness();
    const { cs, marks: startMarks } = await startPicking(3);
    let marks = startMarks;
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];

    // Turn 1, host is DJ and picks the second choice. a gets it, b does not.
    expect(a.state().picking).toEqual({ djId: host.playerId, endAt: h.clock.now() + PICKING_MS, index: 1, total: 3 });
    expect(a.state().round).toBeNull();
    let start = await djPick(cs, host, 1, marks);
    expect(playerOf(a, host).isDj).toBe(true);
    expect(playerOf(a, a).isDj).toBe(false);
    expect(a.state().round).toMatchObject({ djId: host.playerId, index: 1, total: 3 });
    toElapsed(h, start.startAt, 3000);
    await say(a, title(1));
    h.clock.advance(start.endAt - h.clock.now());
    let end = await b.waitFor<RoundEndPayload>('round:end', () => true, marks[2]);
    const a1 = points(TOTAL - 3000, TOTAL, true, 1);
    const host1 = Math.round((a1 + 0) / 2 / 2);
    expect(end.song.title).toBe(title(1));
    expect([host, a, b].map((c) => earned(end, c))).toEqual([host1, a1, 0]);

    // Turn 2, a is DJ. Only the picked song is used up. Both guessers get it: the song ends at once.
    marks = marksOf(cs);
    h.clock.advance(REVEAL_MS);
    const offered = await a.waitFor<Choices>('dj:choices', () => true, marks[1]);
    expect(offered.choices).toEqual([0, 2, 3].map((i) => ({ title: title(i), artist: h.songs[i]!.artists[0] })));
    start = await djPick(cs, a, 0, marks);
    toElapsed(h, start.startAt, 3000);
    await say(host, title(0));
    toElapsed(h, start.startAt, 6000);
    await say(b, title(0));
    end = await b.waitFor<RoundEndPayload>('round:end', () => true, marks[2]);
    const host2 = points(TOTAL - 3000, TOTAL, true, 1);
    const b2 = points(TOTAL - 6000, TOTAL, false, 1);
    const a2 = Math.round((host2 + b2) / 2 / 2);
    expect([host, a, b].map((c) => earned(end, c))).toEqual([host2, a2, b2]);

    // Turn 3, b is DJ. Being DJ left the streak of a unchanged, so this is two in a row.
    marks = marksOf(cs);
    h.clock.advance(REVEAL_MS);
    start = await djPick(cs, b, 2, marks);
    expect(playerOf(a, a).streak).toBe(1);
    toElapsed(h, start.startAt, 3000);
    await say(a, title(4));
    h.clock.advance(start.endAt - h.clock.now());
    end = await b.waitFor<RoundEndPayload>('round:end', () => true, marks[2]);
    const a3 = points(TOTAL - 3000, TOTAL, true, 2);
    const b3 = Math.round((a3 + 0) / 2 / 2);
    expect([host, a, b].map((c) => earned(end, c))).toEqual([0, a3, b3]);

    h.clock.advance(REVEAL_MS);
    const over = await b.waitFor<{ ranking: { playerId: string; score: number }[]; songs: { title: string }[] }>('game:end');
    const total = (c: TestClient) => over.ranking.find((r) => r.playerId === c.playerId)?.score;
    expect([host, a, b].map(total)).toEqual([host1 + host2, a1 + a2 + a3, b2 + b3]);
    expect(over.songs.map((s) => s.title)).toEqual([title(1), title(0), title(4)]);
    await waitPhase(b, 'finished');
    expect(b.state().players.some((p) => p.isDj)).toBe(false);
  });

  it('gives each player their turns in join order', async () => {
    h = await startHarness();
    const { cs, marks: startMarks } = await startPicking(2, { turnsPerPlayer: 2 });
    let marks = startMarks;
    const djs: (string | undefined)[] = [];
    for (let i = 0; i < 4; i++) {
      const state = cs[1]!.state();
      expect(state.picking).toMatchObject({ index: i + 1, total: 4 });
      djs.push(state.picking?.djId);
      const dj = cs.find((c) => c.playerId === state.picking?.djId)!;
      const start = await djPick(cs, dj, 0, marks);
      marks = marksOf(cs);
      h.clock.advance(start.endAt - h.clock.now());
      h.clock.advance(REVEAL_MS);
      await waitPhase(cs[1]!, i < 3 ? 'picking' : 'finished', marks[1]);
    }
    expect(djs).toEqual([cs[0], cs[1], cs[0], cs[1]].map((c) => c!.playerId));
  });

  it('only the DJ gets dj:choices, again on rejoin, and only the DJ can pick', async () => {
    h = await startHarness();
    const { cs } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const first = await host.waitFor<Choices>('dj:choices');
    expect(first.choices.map((c) => c.title)).toEqual([title(0), title(1), title(2)]);
    expect(await a.emitAck('dj:pick', { choice: 0 })).toEqual({ ok: false, code: 'NOT_ALLOWED' });

    host.close();
    await a.waitFor('room:state', (s: PublicState) => s.players.some((p) => !p.connected));
    h.clock.advance(PICKING_MS / 2);
    expect(a.state().phase).toBe('picking'); // a DJ who only disconnects keeps the turn

    // Another player who comes back gets no choices.
    b.close();
    const b2 = await h.connect();
    await b2.emitAck('room:join', { code: host.code, name: 'B', avatar: 0, sessionToken: b.token });
    const host2 = await h.connect();
    await host2.emitAck('room:join', { code: host.code, name: 'H', avatar: 0, sessionToken: host.token });
    expect(await host2.waitFor<Choices>('dj:choices')).toEqual(first);
    expect(host2.log.findIndex((e) => e.event === 'room:state')).toBeLessThan(
      host2.log.findIndex((e) => e.event === 'dj:choices'),
    );
    expect(await host2.emitAck('dj:pick', { choice: 2 })).toEqual({ ok: true, data: {} });
    await waitPhase(a, 'preparing');
    expect(await host2.emitAck('dj:pick', { choice: 2 })).toEqual({ ok: false, code: 'WRONG_PHASE' });
    await settle();
    for (const c of [a, b, b2]) expect(c.find('dj:choices')).toBeUndefined();
  });

  it('picks for the DJ when time runs out', async () => {
    h = await startHarness();
    const { cs } = await startPicking(2);
    h.clock.advance(PICKING_MS - 1);
    await settle();
    expect(cs[1]!.find('round:prepare')).toBeUndefined();
    h.clock.advance(1);
    await cs[1]!.waitFor('round:prepare');
    expect(h.clips.requested).toEqual([h.songs[1]!.clipKey]); // random is 0.5: the middle one
  });

  it('drops the turn when the DJ leaves while picking', async () => {
    h = await startHarness();
    const { cs } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    host.emit('room:leave');
    await a.waitFor<Choices>('dj:choices');
    expect(a.state().picking).toMatchObject({ djId: a.playerId, index: 1, total: 2 });
    expect(b.find('dj:choices')).toBeUndefined();
    expect(h.clock.pending).toBe(1); // the new pick timer only
  });

  it('drops the turn of a DJ who is disconnected when it starts', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await djPick(cs, host, 0, marks);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(b, 'reveal');
    a.close();
    await b.waitFor('room:state', (s: PublicState) => s.players.some((p) => !p.connected));
    const m = b.mark();
    h.clock.advance(REVEAL_MS);
    const state = await waitPhase(b, 'picking', m);
    expect(state.picking).toMatchObject({ djId: b.playerId, index: 2, total: 2 });
  });

  it('goes on when the DJ leaves mid-song, and the DJ earns nothing', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await djPick(cs, host, 0, marks);
    toElapsed(h, start.startAt, 3000);
    await say(a, title(0));
    host.emit('room:leave');
    await b.waitFor('room:state', (s: PublicState) => s.players.length === 2);
    expect(b.state().phase).toBe('playing');
    await say(b, title(0));
    const end = await b.waitFor<RoundEndPayload>('round:end');
    expect(end.scores.map((s) => s.playerId).sort()).toEqual([a.playerId, b.playerId].sort());
  });

  it('gives a DJ who is disconnected at the end nothing, and keeps the seat', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await djPick(cs, host, 0, marks);
    toElapsed(h, start.startAt, 3000);
    host.close();
    await b.waitFor('room:state', (s: PublicState) => s.players.some((p) => !p.connected));
    await say(a, title(0));
    await say(b, title(0));
    const end = await b.waitFor<RoundEndPayload>('round:end');
    expect(earned(end, host)).toBe(0);
    expect(earned(end, a)).toBeGreaterThan(0);
  });

  it('runs on when every guesser is disconnected', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(2);
    const [host, a] = cs as [TestClient, TestClient];
    const start = await djPick(cs, host, 0, marks);
    toElapsed(h, start.startAt, 3000);
    a.close();
    await host.waitFor('room:state', (s: PublicState) => s.players.some((p) => !p.connected));
    expect(host.state().phase).toBe('playing');
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(host, 'reveal');
  });

  it('does not start for the DJ alone: the same DJ picks again', async () => {
    h = await startHarness();
    const { cs } = await startPicking(3);
    const [host, a] = cs as [TestClient, TestClient];
    await host.emitAck('dj:pick', { choice: 0 });
    const { roundId } = await host.waitFor<{ roundId: string }>('round:prepare');
    host.emit('clip:ready', { roundId });
    await settle();
    const m = marksOf(cs);
    h.clock.advance(PREPARING_MS);
    expect((await waitPhase(a, 'picking', m[1])).picking).toMatchObject({ djId: host.playerId, index: 1, total: 3 });
    const again = await host.waitFor<Choices>('dj:choices', () => true, m[0]);
    expect(again.choices.map((c) => c.title)).toEqual([title(1), title(2), title(3)]); // the failed song is used up
  });

  it('picks again when the clip fails for every guesser mid-song', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const { roundId, startAt } = await djPick(cs, host, 0, marks);
    toElapsed(h, startAt, 1000);
    const m = marksOf(cs);
    a.emit('clip:failed', { roundId });
    await settle();
    expect(host.state().phase).toBe('playing');
    b.emit('clip:failed', { roundId });
    expect((await waitPhase(a, 'picking', m[1])).picking?.djId).toBe(host.playerId);
  });

  it('the DJ cannot chat from picking to the reveal, but reads the solved chat', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const refused = { ok: false, code: 'NOT_ALLOWED' };
    expect(await say(host, 'an easy one')).toEqual(refused);
    expect(await say(a, 'hurry up')).toEqual({ ok: true, data: {} });
    await host.emitAck('dj:pick', { choice: 0 });
    await waitPhase(host, 'preparing');
    expect(await say(host, 'an easy one')).toEqual(refused);
    const start = await readyUp(cs, marks);
    toElapsed(h, start.startAt, 3000);
    expect(await say(host, title(0))).toEqual(refused);
    expect(host.find('guess:result')).toBeUndefined();

    await say(a, title(0));
    await say(a, 'that was easy');
    await host.waitFor('chat:message', (m: { text: string; scope: string }) => m.text === 'that was easy' && m.scope === 'solved');
    await settle();
    expect(b.find('chat:message', (m: { text: string }) => m.text === 'that was easy')).toBeUndefined();
    expect(b.find('chat:message', (m: { text: string }) => m.text === 'an easy one')).toBeUndefined();

    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(host, 'reveal');
    expect(await say(host, 'told you')).toEqual({ ok: true, data: {} });
  });

  it('needs enough songs for every turn, and says so in the lobby', async () => {
    h = await startHarness(); // 10 songs
    const [host, a] = await h.makeRoom(2, { mode: 'dj', turnsPerPlayer: 5 });
    await a!.waitFor('room:state', (s: PublicState) => s.lobby?.needed === 12 && s.lobby.available === 10);
    expect(await host!.emitAck('game:start')).toEqual({ ok: false, code: 'TOO_FEW_SONGS' });
    await host!.emitAck('room:settings', { turnsPerPlayer: 4 });
    await a!.waitFor('room:state', (s: PublicState) => s.lobby?.needed === 10);
    expect(await host!.emitAck('game:start')).toEqual({ ok: true, data: {} });
  });

  it('offers new choices when the picked song was disabled, and ends when no song is left', async () => {
    h = await startHarness({ songCount: 4 });
    const { cs } = await startPicking(2);
    const [host, a] = cs as [TestClient, TestClient];
    h.store.disabled.add(h.songs[0]!.id);
    let m = marksOf(cs);
    expect((await host.emitAck('dj:pick', { choice: 0 })).ok).toBe(true);
    const again = await host.waitFor<Choices>('dj:choices', () => true, m[0]);
    expect(again.choices.map((c) => c.title)).toEqual([title(1), title(2), title(3)]);
    const start = await djPick(cs, host, 0, m);
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(a, 'reveal');
    h.store.disabled.add(h.songs[2]!.id);
    m = marksOf(cs);
    h.clock.advance(REVEAL_MS);
    expect((await a.waitFor<Choices>('dj:choices', () => true, m[1])).choices).toHaveLength(1);
    expect(await a.emitAck('dj:pick', { choice: 1 })).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    h.store.disabled.add(h.songs[3]!.id);
    await a.emitAck('dj:pick', { choice: 0 });
    const over = await a.waitFor<{ songs: { title: string }[] }>('game:end');
    expect(over.songs.map((s) => s.title)).toEqual([title(1)]);
  });

  it('a DJ who leaves mid-song and joins as a new player sits that song out', async () => {
    h = await startHarness();
    const { cs, marks } = await startPicking(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const start = await djPick(cs, host, 0, marks);
    toElapsed(h, start.startAt, 3000);
    host.emit('room:leave');
    await a.waitFor('room:state', (s: PublicState) => s.players.length === 2);
    const again = await h.connect();
    const join = { code: host.code, name: 'New', avatar: 1, clientId: clientIdOf(0) };
    expect((await again.emitAck('room:join', join)).ok).toBe(true);
    await again.waitFor('room:state', (s: PublicState) => s.you.knowsAnswer && !s.you.clipFailed);
    await say(again, title(0));
    await settle();
    expect(again.find('guess:result')).toBeUndefined();
    expect(b.find('chat:message', (m: { text: string }) => m.text === title(0))).toBeUndefined();
  });

  it('leaves no timers when everyone leaves while picking', async () => {
    h = await startHarness();
    const { cs } = await startPicking(3);
    for (const c of cs) c.emit('room:leave');
    await settle();
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
  });
});
