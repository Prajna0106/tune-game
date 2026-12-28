import { afterEach, describe, expect, it } from 'vitest';
import { JOIN_RATE_PER_IP, REJOIN_GRACE_MS } from '@tune/shared';
import { startHarness, settle, type Harness } from './helpers/harness';
import { rejoin, say, toElapsed } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

describe('rejoin, host and seats', () => {
  it('rejoining within 60 s keeps the seat and score; after that it does not', async () => {
    h = await startHarness();
    const [host, b, c] = await h.makeRoom(3);
    const start = await h.startRound([host!, b!, c!]);
    toElapsed(h, start.startAt, 6000);
    await say(b!, h.songs[0]!.title);
    await b!.waitFor('guess:result');
    await host!.waitFor('room:state', (st: { players: { id: string; score: number }[] }) =>
      st.players.some((p) => p.id === b!.playerId && p.score > 0),
    );
    const bScore = host!.state().players.find((p) => p.id === b!.playerId)!.score;
    expect(bScore).toBeGreaterThan(0);

    // Both b and c drop. Seat shows connected:false.
    b!.close();
    c!.close();
    await host!.waitFor('room:state', (s: { players: { id: string; connected: boolean }[] }) =>
      s.players.some((p) => p.id === b!.playerId && !p.connected),
    );

    h.clock.advance(20_000); // inside the grace period, still mid-song
    const b2 = await h.connect();
    const r = await b2.emitAck<{ playerId: string }>('room:join', { code: host!.code, name: 'x', avatar: 1, sessionToken: b!.token });
    expect(r.ok && r.data.playerId).toBe(b!.playerId);
    await b2.waitFor('room:state');
    const me = b2.state().players.find((p) => p.id === b!.playerId)!;
    expect(me.score).toBe(bScore);
    expect(me.connected).toBe(true);
    expect(b2.state().round?.startAt).toBe(start.startAt);
    expect(b2.state().round?.clipUrl).toBeTruthy();

    // c stays away for the whole grace period: the seat is gone, a rejoin is a fresh player with 0 points.
    h.clock.advance(REJOIN_GRACE_MS - 20_000 + 1000);
    await host!.waitFor('room:state', (s: { players: unknown[] }) => s.players.length === 2);
    const c2 = await h.connect();
    const r2 = await c2.emitAck<{ playerId: string }>('room:join', { code: host!.code, name: 'C', avatar: 2, sessionToken: c!.token });
    expect(r2.ok && r2.data.playerId).not.toBe(c!.playerId);
    await c2.waitFor('room:state');
    expect(c2.state().players.find((p) => p.id === (r2.ok ? r2.data.playerId : ''))?.score).toBe(0);
  });

  it('joining mid-game is allowed, with 0 points and the current clip', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const start = await h.startRound([host!, a!]);
    toElapsed(h, start.startAt, 4000);
    const late = await h.connect();
    const r = await late.emitAck('room:join', { code: host!.code, name: 'Late', avatar: 5 });
    expect(r.ok).toBe(true);
    await late.waitFor('room:state');
    const st = late.state();
    expect(st.phase).toBe('playing');
    expect(st.round?.clipUrl).toBeTruthy();
    expect(st.round?.endAt).toBe(start.endAt);
    expect(st.players.find((p) => p.name === 'Late')?.score).toBe(0);
  });

  it('host leaves: another player becomes host', async () => {
    h = await startHarness();
    const [host, a, b] = await h.makeRoom(3);
    host!.emit('room:leave');
    const s = await a!.waitFor('room:state', (x: { hostId: string }) => x.hostId !== host!.playerId);
    expect([a!.playerId, b!.playerId]).toContain((s as { hostId: string }).hostId);
    expect(a!.state().players.length).toBe(2);
  });

  it('host disconnects for good: host moves on when the seat expires', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(3);
    host!.close();
    await a!.waitFor('room:state', (s: { players: { connected: boolean }[] }) => s.players.some((p) => !p.connected));
    expect(a!.state().hostId).toBe(host!.playerId); // a refresh must not cost the host their role
    h.clock.advance(REJOIN_GRACE_MS);
    await a!.waitFor('room:state', (s: { hostId: string }) => s.hostId !== host!.playerId);
  });

  it('only one player left ends the game with results', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const start = await h.startRound([host!, a!]);
    toElapsed(h, start.startAt, 3000);
    await say(host!, h.songs[0]!.title);
    a!.emit('room:leave');
    const end = await host!.waitFor<{ ranking: { playerId: string }[] }>('game:end');
    expect(end.ranking.map((r) => r.playerId)).toEqual([host!.playerId]);
    await host!.waitFor('room:state', (s: { phase: string }) => s.phase === 'finished');
  });

  it('kick removes the player and bars the old token', async () => {
    h = await startHarness();
    const [host, a, b] = await h.makeRoom(3);
    expect((await host!.emitAck('room:kick', { playerId: a!.playerId })).ok).toBe(true);
    await a!.waitFor('room:kicked');
    await b!.waitFor('room:state', (s: { players: unknown[] }) => s.players.length === 2);
    const a2 = await h.connect();
    expect(await a2.emitAck('room:join', { code: host!.code, name: 'A', avatar: 0, sessionToken: a!.token })).toEqual({
      ok: false,
      code: 'KICKED',
    });
    expect(await host!.emitAck('room:kick', { playerId: host!.playerId })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('refuses a full room and an unknown room', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(2, { maxPlayers: 2 });
    const c = await h.connect();
    expect(await c.emitAck('room:join', { code: host!.code, name: 'C', avatar: 0 })).toEqual({ ok: false, code: 'ROOM_FULL' });
    expect(await c.emitAck('room:join', { code: 'ABCDEF', name: 'C', avatar: 0 })).toEqual({
      ok: false,
      code: 'ROOM_NOT_FOUND',
    });
  });

  it('rate limits room joins per IP', async () => {
    h = await startHarness();
    const c = await h.connect();
    for (let i = 0; i < JOIN_RATE_PER_IP; i++) {
      expect(await c.emitAck('room:join', { code: 'ABCDEF', name: 'x', avatar: 0 })).toEqual({
        ok: false,
        code: 'ROOM_NOT_FOUND',
      });
    }
    expect(await c.emitAck('room:join', { code: 'ABCDEF', name: 'x', avatar: 0 })).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
    });
    h.clock.advance(61_000);
    expect(await c.emitAck('room:join', { code: 'ABCDEF', name: 'x', avatar: 0 })).toEqual({
      ok: false,
      code: 'ROOM_NOT_FOUND',
    });
  });

  it('coming back to a seat does not count as a join, a wrong token does', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2, { maxPlayers: 2 });
    const c = await h.connect();
    const guess = (i: number) =>
      c.emitAck('room:join', { code: host!.code, name: 'x', avatar: 0, sessionToken: `a-made-up-token-${i}` });
    for (let i = 2; i < JOIN_RATE_PER_IP; i++) expect(await guess(i)).toEqual({ ok: false, code: 'ROOM_FULL' });
    expect(await guess(0)).toEqual({ ok: false, code: 'RATE_LIMITED' });
    let seat = a!;
    for (let i = 0; i < 3; i++) {
      seat.close();
      seat = await rejoin(h, seat);
    }
    expect(await guess(0)).toEqual({ ok: false, code: 'RATE_LIMITED' });
  });

  it('closing a room leaves no timers running', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await h.startRound([host!, a!]);
    expect(h.clock.pending).toBeGreaterThan(0);
    host!.emit('room:leave');
    a!.emit('room:leave');
    await settle();
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
  });

  it('a disconnected-only room is removed when the seats expire, with no timers left', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    host!.close();
    a!.close();
    await settle();
    expect(h.clock.pending).toBeGreaterThan(0);
    h.clock.advance(REJOIN_GRACE_MS);
    expect(h.handle.env.registry.size()).toBe(0);
    expect(h.clock.pending).toBe(0);
  });

  it('two sockets on one seat: the newer one wins', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const a2 = await h.connect();
    expect((await a2.emitAck('room:join', { code: host!.code, name: 'A', avatar: 1, sessionToken: a!.token })).ok).toBe(true);
    await a2.waitFor('room:state');
    await settle();
    expect(a!.socket.connected).toBe(false);
    expect(host!.state().players.find((p) => p.id === a!.playerId)?.connected).toBe(true);
  });
});
