import { afterEach, describe, expect, it } from 'vitest';
import {
  EVENT_RATE_COUNT,
  EVENT_RATE_WINDOW_MS,
  FINISHED_ROOM_TTL_MS,
  JOIN_RATE_PER_IP,
  LOBBY_IDLE_MS,
  MAX_ROOMS,
  REACTION_EMOJIS,
  REACTION_RATE_COUNT,
  REACTION_RATE_WINDOW_MS,
  REJOIN_GRACE_MS,
  REPORT_RATE_COUNT,
  REPORT_RATE_WINDOW_MS,
  type PublicState,
} from '@tune/shared';
import { createRoom } from '../src/room/room';
import { ORIGIN, startHarness, settle, type Harness, type TestClient } from './helpers/harness';
import { say, toElapsed, waitPhase } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

const OK = { ok: true, data: {} };
const LIMITED = { ok: false, code: 'RATE_LIMITED' };
const NOT_ALLOWED = { ok: false, code: 'NOT_ALLOWED' };

describe('reactions', () => {
  it('reach everyone, at most 5 in 3 seconds', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    const emoji = REACTION_EMOJIS[0];
    a.emit('reaction:send', { emoji: '<b>' }); // not on the list
    for (let i = 0; i < REACTION_RATE_COUNT + 2; i++) a.emit('reaction:send', { emoji });
    await settle();
    for (const c of [host, a]) {
      const shown = c.all('reaction:show');
      expect(shown).toHaveLength(REACTION_RATE_COUNT);
      expect(shown[0]).toEqual({ playerId: a.playerId, emoji });
    }
    host.emit('reaction:send', { emoji }); // the limit is per player
    h.clock.advance(REACTION_RATE_WINDOW_MS + 1);
    a.emit('reaction:send', { emoji });
    await settle();
    expect(host.all('reaction:show')).toHaveLength(REACTION_RATE_COUNT + 2);
  });
});

describe('reports', () => {
  it('stores the name of a player, looked up on the server', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    const report = { kind: 'player', playerId: a.playerId, reason: 'abuse' };
    expect(await host.emitAck('report:send', report)).toEqual(OK);
    expect(h.reports.added).toEqual([
      { report: { kind: 'player', reason: 'abuse', roomCode: host.code, subject: 'P1', songId: null }, at: h.clock.now() },
    ]);
    expect(await host.emitAck('report:send', { ...report, playerId: 'nobody' })).toEqual(NOT_ALLOWED);
    expect(await a.emitAck('report:send', report)).toEqual(NOT_ALLOWED); // about yourself
    expect(await host.emitAck('report:send', { ...report, reason: 'because' })).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    const outside = await h.connect();
    expect(await outside.emitAck('report:send', report)).toEqual(NOT_ALLOWED);

    for (let i = 1; i < REPORT_RATE_COUNT; i++) expect(await host.emitAck('report:send', report)).toEqual(OK);
    expect(await host.emitAck('report:send', report)).toEqual(LIMITED);
    expect(h.reports.added).toHaveLength(REPORT_RATE_COUNT);
    // The limit is per address: another seat on this network, or a new one, does not reset it.
    expect(await a.emitAck('report:send', { ...report, playerId: host.playerId })).toEqual(LIMITED);
    h.clock.advance(REPORT_RATE_WINDOW_MS + 1);
    expect(await host.emitAck('report:send', report)).toEqual(OK);
  });

  it('accepts a song only after it was revealed in this room', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { songCount: 5 });
    const host = cs[0]!;
    const send = (i: number) => host.emitAck('report:send', { kind: 'song', songId: h.songs[i]!.id, reason: 'clip' });
    const start = await h.startRound(cs);
    expect(await send(0)).toEqual(NOT_ALLOWED); // this would confirm which song is playing
    h.clock.advance(start.endAt - h.clock.now());
    await waitPhase(host, 'reveal');
    expect(await send(0)).toEqual(OK);
    expect(await send(1)).toEqual(NOT_ALLOWED);
    cs[1]!.emit('room:leave');
    await waitPhase(host, 'finished');
    expect(await send(0)).toEqual(OK);
    expect(h.reports.added[0]!.report).toEqual({
      kind: 'song',
      reason: 'clip',
      roomCode: host.code,
      subject: h.songs[0]!.title,
      songId: h.songs[0]!.id,
    });
  });
});

describe('profanity', () => {
  it('is masked in names and chat, after the guess was checked', async () => {
    h = await startHarness();
    h.songs[0]!.title = 'Shit Happens Anthem';
    const host = await h.connect();
    const made = await host.emitAck<{ code: string }>('room:create', { name: 'Shit Head', avatar: 0 });
    const a = await h.connect();
    await a.emitAck('room:join', { code: made.ok ? made.data.code : '', name: 'B1tch', avatar: 0 });
    await a.waitFor('room:state', (s: PublicState) => s.players.length === 2);
    expect(a.state().players.map((p) => p.name)).toEqual(['**** Head', '*****']);

    const start = await h.startRound([host, a]);
    toElapsed(h, start.startAt, 1000);
    await say(a, 'what the fuck');
    expect(await host.waitFor('chat:message')).toMatchObject({ text: 'what the ****', scope: 'all' });
    await say(a, 'shit happens anthem');
    expect(await a.waitFor('guess:result')).toMatchObject({ result: 'correct' });
  });
});

describe('packs in the lobby', () => {
  it('shows packs and counts, and the same rule decides the start', async () => {
    h = await startHarness(); // 10 songs, 5 per pack
    const [host, a] = (await h.makeRoom(2, { songCount: 10, packs: ['even'] })) as [TestClient, TestClient];
    await a.waitFor('room:state', (s: PublicState) => s.lobby?.available === 5);
    expect(a.state().lobby).toEqual({
      packs: [
        { id: 'even', count: 5 },
        { id: 'odd', count: 5 },
      ],
      available: 5,
      needed: 10,
    });
    expect(await host.emitAck('game:start')).toEqual({ ok: false, code: 'TOO_FEW_SONGS' });
    expect(await host.emitAck('room:settings', { packs: ['even', 'odd', 'no-such-pack'] })).toEqual(OK);
    await a.waitFor('room:state', (s: PublicState) => s.lobby?.available === 10);
    expect(await host.emitAck('game:start')).toEqual(OK);
    expect((await waitPhase(a, 'preparing')).lobby).toBeNull();
  });

  it('needed counts every seat in DJ mode, also of a player who is reconnecting', async () => {
    h = await startHarness();
    const [host, , c] = (await h.makeRoom(3, { mode: 'dj', turnsPerPlayer: 2 })) as [TestClient, TestClient, TestClient];
    await host.waitFor('room:state', (s: PublicState) => s.lobby?.needed === 8);
    c.close();
    await host.waitFor('room:state', (s: PublicState) => s.players.some((p) => !p.connected));
    expect(host.state().lobby?.needed).toBe(8);
    h.clock.advance(REJOIN_GRACE_MS);
    await host.waitFor('room:state', (s: PublicState) => s.lobby?.needed === 6);
  });
});

describe('limits', () => {
  it('limits every event per socket', async () => {
    h = await startHarness();
    const [host, a] = (await h.makeRoom(2)) as [TestClient, TestClient];
    h.clock.advance(EVENT_RATE_WINDOW_MS + 1); // creating the room and changing settings counted too
    for (let i = 0; i < EVENT_RATE_COUNT; i++) {
      expect((await host.emitAck('clock:ping', { sentAt: i })).ok).toBe(true);
    }
    expect(await host.emitAck('clock:ping', { sentAt: 0 })).toEqual(LIMITED);
    expect(await host.emitAck('room:settings', { hints: false })).toEqual(LIMITED);
    host.emit('reaction:send', { emoji: REACTION_EMOJIS[0] });
    await settle();
    expect(a.find('reaction:show')).toBeUndefined();
    expect((await a.emitAck('clock:ping', { sentAt: 0 })).ok).toBe(true); // another socket is not affected
    h.clock.advance(EVENT_RATE_WINDOW_MS + 1);
    expect(await host.emitAck('room:settings', { hints: false })).toEqual(OK);
  });

  it('refuses a new room when the server is full', async () => {
    h = await startHarness();
    const { env } = h.handle;
    const fill = (i: number) => createRoom(env, { name: 'x', avatar: 0, socketId: 'none', address: `address-${i}` });
    for (let i = 0; i < MAX_ROOMS; i++) expect(fill(i).ok).toBe(true);
    const c = await h.connect();
    expect(await c.emitAck('room:create', { name: 'x', avatar: 0 })).toEqual({ ok: false, code: 'SERVER_FULL' });
    expect(env.registry.size()).toBe(MAX_ROOMS);
  });

  it('closes a lobby after 30 minutes without activity, and tells everyone', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2);
    const [host, a] = cs as [TestClient, TestClient];
    expect(h.clock.pending).toBe(1);
    const nearly = LOBBY_IDLE_MS - 1;
    h.clock.advance(nearly);
    await say(a, 'still here');
    h.clock.advance(nearly);
    await host.emitAck('room:settings', { hints: false });
    h.clock.advance(nearly);
    const late = await h.connect();
    await late.emitAck('room:join', { code: host.code, name: 'Late', avatar: 0 });
    h.clock.advance(nearly);
    expect(h.handle.env.registry.size()).toBe(1);
    expect(h.clock.pending).toBe(1);
    h.clock.advance(1);
    await Promise.all([host, a, late].map((c) => c.waitFor('room:closed')));
    for (const c of [host, a, late]) expect(c.log.at(-1)?.event).toBe('room:closed');
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
    // The socket is free again.
    expect((await host.emitAck('room:create', { name: 'Again', avatar: 0 })).ok).toBe(true);
  });

  it('a game does not run into the idle limit; a finished room says so when it closes', async () => {
    h = await startHarness();
    const cs = await h.makeRoom(2, { songCount: 5 });
    h.clock.advance(LOBBY_IDLE_MS - 1);
    await h.startRound(cs);
    h.clock.advance(1);
    expect(h.handle.env.registry.size()).toBe(1);
    cs[1]!.emit('room:leave');
    await waitPhase(cs[0]!, 'finished');
    h.clock.advance(FINISHED_ROOM_TTL_MS);
    await settle();
    expect(cs[0]!.log.at(-1)?.event).toBe('room:closed');
    expect(cs[1]!.log.some((e) => e.event === 'room:closed')).toBe(false);
    expect(h.clock.pending).toBe(0);
  });
});

describe('proxy and CORS', () => {
  const tryJoin = async (forwarded: string) => {
    const c = await h.connect({ headers: { 'x-forwarded-for': forwarded } });
    return c.emitAck('room:join', { code: 'ABCDEF', name: 'x', avatar: 0 });
  };

  it('with trustProxy the join limit uses the last address in x-forwarded-for', async () => {
    h = await startHarness({
      trustProxy: true,
      registerRoutes: (app) => {
        app.get('/ip', async (req) => ({ ip: req.ip }));
      },
    });
    for (let i = 0; i < JOIN_RATE_PER_IP; i++) {
      expect(await tryJoin(`10.0.0.${i}, 203.0.113.7`)).toEqual({ ok: false, code: 'ROOM_NOT_FOUND' });
    }
    expect(await tryJoin('10.9.9.9, 203.0.113.7')).toEqual(LIMITED); // a made-up first address does not help
    expect(await tryJoin('203.0.113.8')).toEqual({ ok: false, code: 'ROOM_NOT_FOUND' });
    const res = await fetch(`${h.url}/ip`, { headers: { 'x-forwarded-for': '10.9.9.9, 203.0.113.7' } });
    expect(await res.json()).toEqual({ ip: '203.0.113.7' }); // HTTP routes see the same address
  });

  it('without trustProxy the header is ignored', async () => {
    h = await startHarness({
      registerRoutes: (app) => {
        app.get('/ip', async (req) => ({ ip: req.ip }));
      },
    });
    for (let i = 0; i < JOIN_RATE_PER_IP; i++) await tryJoin(`203.0.113.${i}`);
    expect(await tryJoin('203.0.113.99')).toEqual(LIMITED);
    const res = await fetch(`${h.url}/ip`, { headers: { 'x-forwarded-for': '203.0.113.7' } });
    expect(await res.json()).toEqual({ ip: '127.0.0.1' });
  });

  it('allows PUT with an Authorization header from the web origin only', async () => {
    h = await startHarness();
    const preflight = (origin: string) =>
      h.handle.app.inject({
        method: 'OPTIONS',
        url: '/admin/songs/1',
        headers: { origin, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization' },
      });
    const ok = await preflight(ORIGIN);
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-methods']).toBe('GET, HEAD, POST, PUT, OPTIONS');
    expect(ok.headers['access-control-allow-headers']).toBe('authorization');
    expect((await preflight('http://evil.example')).headers['access-control-allow-origin']).not.toBe('http://evil.example');
  });
});
