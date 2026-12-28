import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JOIN_RATE_WINDOW_MS,
  LATE_CLIP_FAIL_MS,
  MAX_ROOMS_PER_ADDRESS,
  MAX_SOCKETS_PER_ADDRESS,
  PREPARING_MS,
  REJOIN_RATE_PER_IP,
  REVEAL_MS,
  SOCKET_MAX_BACKLOG_BYTES,
  type ChatMessage,
  type PublicState,
} from '@tune/shared';
import type { Room } from '../src/room/model';
import { clientIdOf, startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { djPick, marksOf, playerOf, rejoin, say, toElapsed, waitPhase } from './helpers/game';

let h: Harness;
afterEach(async () => {
  vi.restoreAllMocks();
  await h.stop();
});

const OK = { ok: true, data: {} };
const roomOf = (c: TestClient): Room => h.handle.env.registry.get(c.code)!;

/** Another seat in the same room. */
async function join(host: TestClient, clientId?: string): Promise<TestClient> {
  const c = await h.connect();
  const r = await c.emitAck<{ playerId: string }>('room:join', { code: host.code, name: 'Alt', avatar: 1, clientId });
  if (!r.ok) throw new Error(r.code);
  c.playerId = r.data.playerId;
  c.code = host.code;
  await c.waitFor('room:state');
  return c;
}

describe('a client that stops reading', () => {
  /** Send 20 MB to one player, a little at a time, until it is all sent or the player is cut off. */
  async function flood(c: TestClient): Promise<{ sent: number; mostWaiting: number }> {
    const player = roomOf(c).players.get(c.playerId)!;
    const conn = h.handle.io.sockets.sockets.get(player.socketId!)!.conn as unknown as { writeBuffer: { data?: string }[] };
    const text = 'x'.repeat(50_000);
    let sent = 0;
    let mostWaiting = 0;
    while (sent < 20_000_000 && player.connected) {
      h.handle.env.net.emitTo(player, 'chat:message', { id: String(sent), playerId: 'x', text, scope: 'all' });
      sent += text.length;
      mostWaiting = Math.max(mostWaiting, conn.writeBuffer.reduce((n, p) => n + (p.data?.length ?? 0), 0));
      await new Promise((r) => setImmediate(r));
    }
    return { sent, mostWaiting };
  }

  it('is cut off before its unsent data grows, and can come back', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    const transport = a.socket.io.engine.transport as unknown as { ws: { pause(): void } };
    transport.ws.pause();
    const { sent, mostWaiting } = await flood(a);
    expect(sent).toBeLessThan(20_000_000);
    expect(mostWaiting).toBeLessThan(SOCKET_MAX_BACKLOG_BYTES + 60_000); // the packet that went over the limit
    await host.waitFor('room:state', (s: PublicState) => s.players.some((p) => p.id === a.playerId && !p.connected));
    await rejoin(h, a);
  });

  it('a client that reads gets everything', async () => {
    h = await startHarness();
    const [, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    const { sent } = await flood(a);
    expect(sent).toBe(20_000_000);
    await a.waitFor<ChatMessage>('chat:message', (m) => m.id === String(sent - 50_000));
    expect(a.socket.connected).toBe(true);
  });
});

describe('fewer broadcasts', () => {
  it('sends nothing for a repeated vote or a setting that changes nothing', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, { songCount: 5 });
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    await a.emitAck('room:voteKick', { playerId: b.playerId });
    await settle();
    let m = host.mark();
    await a.emitAck('room:voteKick', { playerId: b.playerId });
    expect(await host.emitAck('room:settings', { songCount: 5, packs: [] })).toEqual(OK);
    await settle();
    expect(host.all('room:state', m)).toEqual([]);

    const { roundId } = await h.startRound(cs);
    await a.emitAck('round:voteSkip', { roundId });
    a.emit('clip:failed', { roundId });
    await settle();
    m = a.mark();
    await a.emitAck('round:voteSkip', { roundId });
    a.emit('clip:failed', { roundId });
    await settle();
    expect(a.all('room:state', m)).toEqual([]);
  });

  it('reads the catalogue once per broadcast, not once per player', async () => {
    h = await startHarness();
    const [host] = (await h.makeRoom(4)) as [TestClient];
    const packs = vi.spyOn(h.store, 'packs');
    const count = vi.spyOn(h.store, 'count');
    await host.emitAck('room:settings', { hints: false });
    await settle();
    expect(packs).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledTimes(1);
  });
});

describe('limits per address', () => {
  const from = (address: string) => h.connect({ headers: { 'x-forwarded-for': address } });
  const create = (c: TestClient) => c.emitAck<{ code: string }>('room:create', { name: 'x', avatar: 0 });

  it('coming back to a seat has its own limit', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    for (let i = 0; i < REJOIN_RATE_PER_IP; i++) (await rejoin(h, a)).close();
    await expect(rejoin(h, a)).rejects.toThrow();
    await join(host); // an ordinary join still works
    h.clock.advance(JOIN_RATE_WINDOW_MS / 2);
    h.clock.advance(1);
    await expect(rejoin(h, a)).rejects.toThrow();
  }, 20_000);

  it('open rooms, counted per IPv6 network, and free again when a room closes', async () => {
    h = await startHarness({ trustProxy: true });
    const cs: TestClient[] = [];
    for (let i = 0; i < MAX_ROOMS_PER_ADDRESS; i++) {
      const c = await from(`2001:db8:1:2::${i + 1}`);
      expect((await create(c)).ok).toBe(true);
      cs.push(c);
    }
    const next = await from('2001:db8:1:2:ffff::1');
    expect(await create(next)).toEqual({ ok: false, code: 'SERVER_FULL' });
    expect((await create(await from('2001:db8:1:3::1'))).ok).toBe(true); // another network
    cs[0]!.emit('room:leave');
    await settle();
    expect((await create(next)).ok).toBe(true);
  });

  it('open connections, released however they end', async () => {
    h = await startHarness({ trustProxy: true });
    const cs: TestClient[] = [];
    for (let i = 0; i < MAX_SOCKETS_PER_ADDRESS; i++) cs.push(await from('203.0.113.7'));
    await expect(from('203.0.113.7')).rejects.toBeTruthy();
    await from('203.0.113.8');
    cs[0]!.close();
    (cs[1]!.socket.io.engine.transport as unknown as { ws: { terminate(): void } }).ws.terminate();
    await settle();
    await from('203.0.113.7');
    await from('203.0.113.7');
    await expect(from('203.0.113.7')).rejects.toBeTruthy();
  }, 20_000);

  it('reports: leaving and joining again does not reset the limit', async () => {
    h = await startHarness();
    const [host] = (await h.makeRoom(1)) as [TestClient];
    let accepted = 0;
    for (let i = 0; i < 4; i++) {
      const c = await join(host);
      for (let k = 0; k < 3; k++) {
        const r = await c.emitAck('report:send', { kind: 'player', playerId: host.playerId, reason: 'abuse' });
        if (r.ok) accepted++;
      }
      c.emit('room:leave');
      await settle(5);
    }
    expect(accepted).toBe(5);
    expect(h.reports.added).toHaveLength(5);
  });
});

describe('streak and a clip that failed late', () => {
  it.each([
    [LATE_CLIP_FAIL_MS, 1],
    [LATE_CLIP_FAIL_MS + 1, 0],
  ])('never loaded, reported %i ms after the start: streak %i', async (elapsed, streak) => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { songCount: 5 });
    const [host, b] = cs as [TestClient, TestClient];
    const first = await h.startRound(cs);
    toElapsed(h, first.startAt, 1000);
    for (const c of cs) await say(c, h.songs[0]!.title);
    await waitPhase(host, 'reveal');
    const m = host.mark();
    h.clock.advance(REVEAL_MS);
    const { roundId } = await host.waitFor<{ roundId: string }>('round:prepare', () => true, m);
    host.emit('clip:ready', { roundId });
    await settle();
    h.clock.advance(PREPARING_MS);
    const start = await host.waitFor<{ startAt: number }>('round:start', () => true, m);
    toElapsed(h, start.startAt, elapsed);
    b.emit('clip:failed', { roundId });
    await b.waitFor('room:state', (s: PublicState) => s.you.clipFailed);
    await say(host, h.songs[1]!.title);
    await waitPhase(host, 'reveal', m);
    expect(playerOf(host, b).streak).toBe(streak);
  });
});

describe('a second seat in the same browser', () => {
  it('knows the answer when the other seat is the DJ, connected or not', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3, { mode: 'dj', turnsPerPlayer: 1 });
    const [dj] = cs as [TestClient];
    const marks = marksOf(cs);
    await dj.emitAck('game:start');
    const start = await djPick(cs, dj, 1, marks);
    const alt = await join(dj, clientIdOf(0));
    dj.close();
    await settle();
    const alt2 = await join(dj, clientIdOf(0));
    toElapsed(h, start.startAt, 1000);
    for (const c of [alt, alt2]) {
      expect(c.state().you.knowsAnswer).toBe(true);
      await say(c, h.songs[1]!.title);
    }
    await settle();
    for (const c of [alt, alt2]) expect(c.find('guess:result')).toBeUndefined();
  });

  it('knows the answer when the other seat has it, but not before that', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3);
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 1000);
    expect((await join(cs[0]!, clientIdOf(1))).state().you.knowsAnswer).toBe(false);
    await say(cs[1]!, h.songs[0]!.title);
    expect((await join(cs[0]!, clientIdOf(1))).state().you.knowsAnswer).toBe(true);
    expect((await join(cs[0]!, clientIdOf(8))).state().you.knowsAnswer).toBe(false);
  });

  it('has one vote, to remove and to skip', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(3);
    const [host, a, b] = cs as [TestClient, TestClient, TestClient];
    const same = [a, await join(host, clientIdOf(1)), await join(host, clientIdOf(1))];
    for (const c of same) expect(await c.emitAck('room:voteKick', { playerId: b.playerId })).toEqual(OK);
    await settle();
    expect(host.state()).toMatchObject({ kickVotesNeeded: 3 });
    expect(playerOf(host, b).kickVotes).toBe(1);

    const { roundId } = await h.startRound([host, ...same, b]);
    for (const c of same) expect(await c.emitAck('round:voteSkip', { roundId })).toEqual(OK);
    await settle();
    expect(host.state()).toMatchObject({ phase: 'playing', round: { roundId, skipVotes: 1 } });
  });
});

describe('unexpected errors', () => {
  const breakLogic = (name: 'checkGuess' | 'maskAt' | 'createHintPlan') => {
    h.handle.env.logic = {
      ...h.handle.env.logic,
      [name]: () => {
        throw new Error('SECRET TITLE');
      },
    };
    return vi.spyOn(console, 'error').mockImplementation(() => undefined);
  };
  const logged = (log: ReturnType<typeof breakLogic>) => log.mock.calls.flat().join(' ');

  it('in a handler: answered, logged without the message, and the server goes on', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2);
    const start = await h.startRound(cs);
    toElapsed(h, start.startAt, 1000);
    const log = breakLogic('checkGuess');
    expect(await say(cs[0]!, 'my private guess')).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    expect(logged(log)).toContain('chat:send: Error');
    expect(logged(log)).toContain('at ');
    expect(logged(log)).not.toMatch(/SECRET|private/);
    expect((await cs[0]!.emitAck('clock:ping', { sentAt: 1 })).ok).toBe(true);
  });

  it('in a room timer: that room is closed, others go on', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2);
    const other = await h.makeRoom(1);
    const start = await h.startRound(cs);
    const log = breakLogic('maskAt');
    toElapsed(h, start.startAt, 15_000); // the first hint
    for (const c of cs) await c.waitFor('room:closed');
    expect(logged(log)).toContain('a room: Error');
    expect(logged(log)).not.toContain('SECRET');
    expect(h.handle.env.registry.all().map((r) => r.code)).toEqual([other[0]!.code]);
    expect(h.clock.pending).toBe(1); // the idle timer of the other lobby
  });

  it('after a clip URL arrives: the same', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { songCount: 5 });
    vi.spyOn(h.clips, 'urlFor').mockRejectedValue(new Error('storage down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(h.store, 'pick').mockImplementationOnce(() => h.songs.slice(0, 5)).mockImplementation(() => {
      throw new Error('SECRET TITLE');
    });
    expect(await cs[0]!.emitAck('game:start')).toEqual(OK);
    for (const c of cs) await c.waitFor('room:closed');
    expect(logged(log)).toContain('a room: Error');
    expect(h.clock.pending).toBe(0);
  });
});
