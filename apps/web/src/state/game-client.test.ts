import { describe, expect, it, vi } from 'vitest';
import { REACTION_SHOW_MS } from '../config';
import { createMemoryStorage } from '../fake/fake-env';
import { FakeAudio } from '../fake/fake-audio';
import { createStubSocket, makeRoom, makeRound, makeSelf } from '../test-utils';
import { memoryAddress } from './address';
import { createGameClient } from './game-client';
import { loadClientId, loadSession, saveSession, type KeyValueStorage } from './session';

const roundOf = (roundId: string, extra = {}) => makeRound({ roundId, ...extra });

function setup(withSession = false) {
  const socket = createStubSocket();
  const audio = new FakeAudio();
  const storage = createMemoryStorage();
  if (withSession) saveSession(storage, { code: 'ABC234', sessionToken: 'tok-0123456789abcdef', playerId: 'me' });
  const client = createGameClient({ socket, audio, storage, address: memoryAddress() });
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

  describe('clientId', () => {
    const idIn = (args: unknown[] | undefined) => (args?.[0] as { clientId: string }).clientId;

    it('is the same on create, join and rejoin, and survives a reload', async () => {
      const { socket, storage, client } = setup(true);
      socket.setStatus('connected');
      const rejoin = idIn(socket.sent.find((s) => s.event === 'room:join')?.args);
      expect(rejoin.length).toBeGreaterThanOrEqual(16);
      socket.sent.length = 0;
      void client.actions.createRoom('Asha', 0);
      void client.actions.joinRoom('ABC234', 'Asha', 0);
      await vi.waitFor(() => expect(socket.sent).toHaveLength(2));
      expect(socket.sent.map((s) => idIn(s.args))).toEqual([rejoin, rejoin]);
      expect(loadClientId(storage)).toBe(rejoin);
    });

    it('works when storage is blocked, and keeps one id for the page', async () => {
      const blocked = (): never => {
        throw new Error('storage is blocked');
      };
      const storage: KeyValueStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
      const socket = createStubSocket();
      const client = createGameClient({ socket, audio: new FakeAudio(), storage, address: memoryAddress() });
      client.start();
      void client.actions.createRoom('Asha', 0);
      void client.actions.createRoom('Asha', 0);
      await vi.waitFor(() => expect(socket.sent).toHaveLength(2));
      const [a, b] = socket.sent.map((s) => idIn(s.args));
      expect(a).toMatch(/^.{16,64}$/);
      expect(b).toBe(a);
    });

    it('replaces a damaged saved id', () => {
      const storage = createMemoryStorage();
      storage.setItem('tune.clientId', 'short');
      expect(loadClientId(storage)).toMatch(/^.{16,64}$/);
    });
  });

  it('still loads and plays the clip for someone who already knows the answer', async () => {
    const { socket, audio, client } = setup();
    const you = makeSelf({ knowsAnswer: true, clipFailed: true });
    const startAt = Date.now() - 1000;
    const round = roundOf('r1', { startAt, endAt: startAt + 30000, clipUrl: '/a.mp3' });
    socket.receive('room:state', makeRoom({ phase: 'playing', round, you }));
    await vi.waitFor(() => expect(audio.isPlaying()).toBe(true));
    expect(client.store.getSnapshot().clip).toBe('ready');
    audio.stop();
  });

  it('goes home when the room closes: session cleared, sound off, room-ended text', () => {
    const { socket, storage, audio, client } = setup(true);
    socket.receive('room:state', makeRoom());
    const stops = audio.calls.stop;
    socket.receive('room:closed');
    expect(loadSession(storage)).toBeNull();
    expect(audio.calls.stop).toBeGreaterThan(stops);
    expect(client.store.getSnapshot()).toMatchObject({ room: null, error: 'ROOM_NOT_FOUND' });
  });

  it('shows SERVER_FULL after a refused create', async () => {
    const { socket, client } = setup();
    void client.actions.createRoom('Asha', 0);
    await vi.waitFor(() => expect(socket.sent).toHaveLength(1));
    socket.reply('room:create', { ok: false, code: 'SERVER_FULL' });
    expect(client.store.getSnapshot().error).toBe('SERVER_FULL');
  });

  it('stops the sound at once when a skipped song is replaced, then loads the new clip', async () => {
    const { socket, audio } = setup();
    const startAt = Date.now() - 1000;
    const times = { startAt, endAt: startAt + 30000 };
    socket.receive('room:state', makeRoom({ phase: 'playing', round: roundOf('r1', { ...times, clipUrl: '/a.mp3' }) }));
    await vi.waitFor(() => expect(audio.isPlaying()).toBe(true));
    socket.receive('room:state', makeRoom({ phase: 'preparing', round: roundOf('r2') }));
    expect(audio.isPlaying()).toBe(false);
    socket.receive('round:prepare', { roundId: 'r1', clipUrl: '/a.mp3' }); // late, for the old round
    expect(audio.calls.preload).toBe(1);
    socket.receive('round:prepare', { roundId: 'r2', clipUrl: '/b.mp3' });
    expect(audio.calls.preload).toBe(2);
    await vi.waitFor(() =>
      expect(socket.sent.filter((s) => s.event === 'clip:ready').at(-1)?.args[0]).toEqual({ roundId: 'r2' }),
    );
    const next = Date.now() - 10;
    socket.receive('round:start', { roundId: 'r2', startAt: next, endAt: next + 30000, mask: null, language: 'x', decade: 'y' });
    await vi.waitFor(() => expect(audio.isPlaying()).toBe(true));
    audio.stop();
  });

  it('shows a reaction for a short time only', () => {
    vi.useFakeTimers();
    try {
      const { socket, client } = setup();
      socket.receive('room:state', makeRoom());
      socket.receive('reaction:show', { playerId: 'ravi', emoji: '🔥' });
      expect(client.store.getSnapshot().reactions.ravi?.emoji).toBe('🔥');
      vi.advanceTimersByTime(REACTION_SHOW_MS);
      expect(client.store.getSnapshot().reactions).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not queue reactions while offline', () => {
    const { socket, client } = setup();
    client.actions.sendReaction('🔥');
    expect(socket.sent).toHaveLength(0);
    socket.setStatus('connected');
    client.actions.sendReaction('🔥');
    expect(socket.sent.filter((s) => s.event === 'reaction:send')).toHaveLength(1);
  });
});
