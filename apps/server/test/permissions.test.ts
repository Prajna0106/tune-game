import { afterEach, describe, expect, it } from 'vitest';
import { CHAT_MAX_LENGTH, PREPARING_MS } from '@tune/shared';
import { startHarness, settle, type Harness } from './helpers/harness';
import { say } from './helpers/game';

let h: Harness;
afterEach(async () => {
  await h.stop();
});

describe('permissions and validation', () => {
  it('only the host can change settings, kick and start', async () => {
    h = await startHarness();
    const [host, a, b] = await h.makeRoom(3);
    expect(await a!.emitAck('room:settings', { hints: false })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await a!.emitAck('room:kick', { playerId: b!.playerId })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await a!.emitAck('game:start')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await host!.emitAck('room:settings', { hints: false })).toMatchObject({ ok: true });
    await a!.waitFor('room:state', (s: { settings: { hints: boolean } }) => s.settings.hints === false);
  });

  it('start needs two players', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(1);
    expect(await host!.emitAck('game:start')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('rejects mode dj, unknown settings keys and bad payloads', async () => {
    h = await startHarness();
    const [host] = await h.makeRoom(2);
    expect(await host!.emitAck('room:settings', { mode: 'dj' })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await host!.emitAck('room:settings', { nope: 1 })).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    expect(await host!.emitAck('room:settings', { songCount: 7 })).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    expect(await host!.emitAck('chat:send', { text: 42 })).toEqual({ ok: false, code: 'BAD_PAYLOAD' });
    expect(await host!.emitAck('chat:send', { text: 'x'.repeat(CHAT_MAX_LENGTH + 1) })).toEqual({
      ok: false,
      code: 'BAD_PAYLOAD',
    });
    expect(await host!.emitAck('dj:pick', { choice: 1 })).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    const c = await h.connect();
    expect(await c.emitAck('room:create', { name: '   ', avatar: 0 })).toEqual({ ok: false, code: 'NAME_INVALID' });
    expect(await c.emitAck('room:create', { name: 'x'.repeat(17), avatar: 0 })).toEqual({
      ok: false,
      code: 'NAME_INVALID',
    });
  });

  it('events in the wrong phase are rejected', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    expect(await host!.emitAck('game:again')).toEqual({ ok: false, code: 'WRONG_PHASE' });
    const start = await h.startRound([host!, a!]);
    expect(start.roundId).toBeTruthy();
    // Settings are lobby only; starting again is not possible.
    expect(await host!.emitAck('room:settings', { hints: false })).toEqual({ ok: false, code: 'WRONG_PHASE' });
    expect(await host!.emitAck('game:start')).toEqual({ ok: false, code: 'WRONG_PHASE' });
    expect(await host!.emitAck('game:again')).toEqual({ ok: false, code: 'WRONG_PHASE' });
  });

  it('guesses before startAt are refused', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    await h.startRound([host!, a!]); // clock has not moved: still inside the 1500 ms lead
    expect(await say(a!, h.songs[0]!.title)).toEqual({ ok: false, code: 'WRONG_PHASE' });
    expect(a!.find('guess:result')).toBeUndefined();
  });

  it('events with a stale roundId are ignored', async () => {
    h = await startHarness();
    const [host, a] = await h.makeRoom(2);
    const m = [host!.mark(), a!.mark()];
    await host!.emitAck('game:start');
    await a!.waitFor('round:prepare', () => true, m[1]);
    host!.emit('clip:ready', { roundId: 'stale-round' });
    a!.emit('clip:ready', { roundId: 'stale-round' });
    await settle();
    expect(host!.find('round:start', () => true, m[0]!)).toBeUndefined();
    expect(host!.state().phase).toBe('preparing');
    h.clock.advance(PREPARING_MS); // nobody was ready: song replaced
    await a!.waitFor('round:prepare', (p: { roundId: string }) => p.roundId !== 'stale-round', m[1]! + 1);
  });

  it('sockets from another origin are refused', async () => {
    h = await startHarness();
    await expect(h.connect({ origin: 'http://evil.example' })).rejects.toBeTruthy();
  });

  it('clock:ping returns server time', async () => {
    h = await startHarness();
    const c = await h.connect();
    const r = await c.emitAck<{ serverTime: number }>('clock:ping', { sentAt: 1 });
    expect(r).toEqual({ ok: true, data: { serverTime: h.clock.now() } });
  });

  it('events from a socket that is not in a room do nothing', async () => {
    h = await startHarness();
    const c = await h.connect();
    expect(await c.emitAck('game:start')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await say(c, 'hi')).toEqual({ ok: false, code: 'NOT_ALLOWED' });
    expect(await c.emitAck('room:join', { code: 'ABCDEF', name: 'x', avatar: 0 })).toEqual({
      ok: false,
      code: 'ROOM_NOT_FOUND',
    });
  });
});
