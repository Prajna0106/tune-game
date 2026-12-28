import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../fake/fake-env';
import { FakeAudio } from '../fake/fake-audio';
import { createStubSocket, makeRoom } from '../test-utils';
import { createGameClient } from './game-client';
import { loadSession, saveSession } from './session';

const roundOf = (id: string, extra = {}) => ({
  roundId: id, index: 1, total: 5, startAt: null, endAt: null, mask: null, language: null, decade: null, djId: null, ...extra,
});

function setup(withSession = false) {
  const socket = createStubSocket();
  const audio = new FakeAudio();
  const storage = createMemoryStorage();
  if (withSession) saveSession(storage, { code: 'ABC234', sessionToken: 'tok-0123456789abcdef', playerId: 'me' });
  const client = createGameClient({ socket, audio, storage });
  client.start();
  return { socket, audio, storage, client };
}

describe('game client', () => {
  it('restores the seat from the saved session token on connect', () => {
    const { socket } = setup(true);
    socket.setStatus('connected');
    const join = socket.sent.find((s) => s.event === 'room:join');
    expect((join?.args[0] as { sessionToken: string }).sessionToken).toBe('tok-0123456789abcdef');
  });

  it('clears the session when the room is gone', () => {
    const { socket, storage, client } = setup(true);
    socket.setStatus('connected');
    const join = socket.sent.find((s) => s.event === 'room:join');
    (join?.args[1] as (r: unknown) => void)({ ok: false, code: 'ROOM_NOT_FOUND' });
    expect(loadSession(storage)).toBeNull();
    expect(client.store.getSnapshot().error).toBe('ROOM_NOT_FOUND');
  });

  it('preloads on round:prepare then sends clip:ready, and schedules on round:start', async () => {
    const { socket, audio, client } = setup();
    socket.setStatus('connected');
    socket.receive('room:state', makeRoom({ phase: 'preparing', round: roundOf('r1') }));
    socket.receive('round:prepare', { roundId: 'r1', clipUrl: '/c.mp3' });
    await new Promise((r) => setTimeout(r, 400));
    expect(socket.sent.some((s) => s.event === 'clip:ready')).toBe(true);
    const startAt = Date.now() + 1500;
    const endAt = startAt + 30000;
    socket.receive('room:state', makeRoom({ phase: 'playing', round: roundOf('r1', { startAt, endAt }) }));
    socket.receive('round:start', { roundId: 'r1', startAt, endAt, mask: null, language: 'x', decade: 'y' });
    await new Promise((r) => setTimeout(r, 10));
    expect(audio.calls.schedule).toBe(1);
    expect(client.store.getSnapshot().clip).toBe('ready');
    audio.stop();
  });

  it('sends clip:failed when the clip does not load and never schedules', async () => {
    const { socket, audio } = setup();
    audio.preloadMode = 'fail';
    socket.receive('room:state', makeRoom({ phase: 'preparing', round: roundOf('r1') }));
    socket.receive('round:prepare', { roundId: 'r1', clipUrl: '/c.mp3' });
    await new Promise((r) => setTimeout(r, 1200)); // one retry, then the failure is reported
    expect(socket.sent.some((s) => s.event === 'clip:failed')).toBe(true);
    socket.receive('round:start', { roundId: 'r1', startAt: Date.now(), endAt: Date.now() + 1000, mask: null, language: 'x', decade: 'y' });
    await new Promise((r) => setTimeout(r, 10));
    expect(audio.calls.schedule).toBe(0);
  });

  it('retries a failed preload once before reporting clip:failed', async () => {
    const { socket, audio } = setup();
    const real = audio.preload.bind(audio);
    let calls = 0;
    audio.preload = (roundId: string, url: string) => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('network blip')) : real(roundId, url);
    };
    socket.receive('room:state', makeRoom({ phase: 'preparing', round: roundOf('r1') }));
    socket.receive('round:prepare', { roundId: 'r1', clipUrl: '/c.mp3' });
    await new Promise((r) => setTimeout(r, 1200));
    expect(calls).toBe(2);
    expect(socket.sent.some((s) => s.event === 'clip:ready')).toBe(true);
    expect(socket.sent.some((s) => s.event === 'clip:failed')).toBe(false);
  });

  it('plays the correct-guess sound only on my own correct result', () => {
    const { socket, audio } = setup();
    socket.receive('room:state', makeRoom({ phase: 'playing', round: roundOf('r1') }));
    socket.receive('round:playerCorrect', { playerId: 'ravi', place: 1 });
    expect(audio.calls.sfx).toBe(0);
    socket.receive('guess:result', { result: 'correct', points: 430, title: 'T' });
    expect(audio.calls.sfx).toBe(1);
  });
});
