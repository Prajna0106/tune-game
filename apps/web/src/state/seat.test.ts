import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REJOIN_GRACE_MS, type Ack } from '@tune/shared';
import { REJOIN_RETRY_MS } from '../config';
import { FakeAudio } from '../fake/fake-audio';
import { createMemoryStorage } from '../fake/fake-env';
import { createStubSocket, makeRoom, makeRound } from '../test-utils';
import { memoryAddress } from './address';
import { createGameClient } from './game-client';
import { loadSession, saveSession } from './session';

const ROOM = 'ABC234';
const OTHER = 'XYZ789';
const TOKEN = 'tok-0123456789abcdef';
const refused = (code: 'RATE_LIMITED' | 'ROOM_NOT_FOUND' | 'KICKED' | 'ROOM_FULL'): Ack<unknown> => ({ ok: false, code });
const accepted: Ack<unknown> = { ok: true, data: { sessionToken: TOKEN, playerId: 'me' } };

/** A page opened with `link` in the address, by someone with a seat saved in ROOM. */
function openPage(link = '', saved = true) {
  const socket = createStubSocket();
  const storage = createMemoryStorage();
  const address = memoryAddress(link);
  if (saved) saveSession(storage, { code: ROOM, sessionToken: TOKEN, playerId: 'me' });
  const client = createGameClient({ socket, audio: new FakeAudio(), storage, address });
  client.start();
  socket.setStatus('connected');
  const joins = () =>
    socket.sent.filter((s) => s.event === 'room:join').map((s) => s.args[0] as { code: string; sessionToken?: string });
  return { socket, storage, address, joins, client, state: () => client.store.getSnapshot() };
}

describe('invite link and saved seat', () => {
  it('a link to another room wins: no rejoin, session forgotten, code kept for the start screen', () => {
    const page = openPage(OTHER);
    expect(page.joins()).toHaveLength(0);
    expect(loadSession(page.storage)).toBeNull();
    expect(page.address.code()).toBe(OTHER);
    expect(page.state()).toMatchObject({ room: null, error: null });
  });

  it.each([
    ['the same room', ROOM],
    ['a plain address', ''],
    ['a damaged link', 'AB'],
  ])('%s restores the saved seat', (_name, link) => {
    expect(openPage(link).joins()).toMatchObject([{ code: ROOM, sessionToken: TOKEN }]);
  });

  it('keeps the address on the room while in it', () => {
    const page = openPage();
    page.socket.reply('room:join', accepted);
    expect(page.address.code()).toBe(ROOM);
    page.socket.receive('room:state', makeRoom({ code: OTHER }));
    expect(page.address.code()).toBe(OTHER);
  });

  it.each(['leave', 'kick', 'close'] as const)('clears the address and the session on %s', (how) => {
    const page = openPage();
    page.socket.reply('room:join', accepted);
    page.socket.receive('room:state', makeRoom({ code: ROOM }));
    if (how === 'leave') page.client.actions.leaveRoom();
    if (how === 'kick') page.socket.receive('room:kicked');
    if (how === 'close') page.socket.receive('room:closed');
    expect(page.address.code()).toBe('');
    expect(loadSession(page.storage)).toBeNull();
    // Already on its way when the player left. It must not bring the room back.
    page.socket.receive('room:state', makeRoom({ code: ROOM }));
    expect(page.state().room).toBeNull();
    expect(page.address.code()).toBe('');
  });
});

describe('clip report', () => {
  const round = makeRound({ roundId: 'r1', clipUrl: '/a.mp3' });
  const preparing = makeRoom({ code: ROOM, phase: 'preparing', round });
  const readyFor = (page: ReturnType<typeof openPage>) =>
    page.socket.sent.filter((s) => s.event === 'clip:ready').map((s) => s.args[0]);

  it('is sent again after a rejoin, because the server ignores it before', async () => {
    const page = openPage();
    page.socket.reply('room:join', accepted);
    page.socket.receive('room:state', preparing);
    page.socket.setStatus('reconnecting');
    await vi.waitFor(() => expect(readyFor(page)).toHaveLength(1));
    page.socket.setStatus('connected');
    page.socket.reply('room:join', accepted);
    expect(readyFor(page)).toEqual([{ roundId: 'r1' }, { roundId: 'r1' }]);
  });

  it('is made again by someone who left and came back during the same round', async () => {
    const page = openPage();
    page.socket.reply('room:join', accepted);
    page.socket.receive('room:state', preparing);
    await vi.waitFor(() => expect(readyFor(page)).toHaveLength(1));
    page.client.actions.leaveRoom();
    void page.client.actions.joinRoom(ROOM, 'Asha', 0);
    await vi.waitFor(() => expect(page.joins()).toHaveLength(2));
    page.socket.reply('room:join', accepted);
    expect(readyFor(page)).toHaveLength(1);
    page.socket.receive('room:state', preparing);
    await vi.waitFor(() => expect(readyFor(page)).toHaveLength(2));
  });
});

describe('seat taken by another tab', () => {
  it('stops the sound, keeps the seat, and asks for it only when told to', () => {
    const page = openPage();
    page.socket.reply('room:join', accepted);
    page.socket.receive('room:state', makeRoom({ code: ROOM }));
    const stop = vi.spyOn(page.client.audio, 'stop');
    page.socket.setStatus('replaced');
    expect(stop).toHaveBeenCalled();
    expect(page.state().conn).toBe('replaced');
    expect(page.joins()).toHaveLength(1);
    page.client.actions.playHere();
    page.socket.setStatus('connected');
    expect(page.joins()[1]).toMatchObject({ code: ROOM, sessionToken: TOKEN });
  });
});

describe('automatic rejoin refused', () => {
  it('forgets the old room without a word when the address is plain', () => {
    const page = openPage();
    page.socket.reply('room:join', refused('ROOM_NOT_FOUND'));
    expect(loadSession(page.storage)).toBeNull();
    expect(page.state()).toMatchObject({ room: null, error: null });
  });

  it('says the room has ended when the address names that room', () => {
    const page = openPage(ROOM);
    page.socket.reply('room:join', refused('ROOM_NOT_FOUND'));
    expect(loadSession(page.storage)).toBeNull();
    expect(page.state().error).toBe('ROOM_NOT_FOUND');
    expect(page.address.code()).toBe('');
  });

  it('keeps the code in the address when the room is still there', () => {
    const page = openPage(ROOM);
    page.socket.reply('room:join', refused('ROOM_FULL'));
    expect(page.state().error).toBe('ROOM_FULL');
    expect(page.address.code()).toBe(ROOM);
  });
});

describe('automatic rejoin refused for being too fast', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('keeps the seat and asks again after a pause', () => {
    const page = openPage(ROOM);
    page.socket.reply('room:join', refused('RATE_LIMITED'));
    expect(loadSession(page.storage)?.sessionToken).toBe(TOKEN);
    expect(page.state()).toMatchObject({ conn: 'reconnecting', error: null });
    vi.advanceTimersByTime(REJOIN_RETRY_MS - 1);
    expect(page.joins()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(page.joins()).toHaveLength(2);
    expect(page.joins()[1]).toMatchObject({ code: ROOM, sessionToken: TOKEN });
    page.socket.reply('room:join', accepted);
    expect(page.state().conn).toBe('connected');
    vi.advanceTimersByTime(REJOIN_GRACE_MS);
    expect(page.joins()).toHaveLength(2);
  });

  it('gives up once the server can no longer hold the seat', () => {
    const page = openPage(ROOM);
    const tries = REJOIN_GRACE_MS / REJOIN_RETRY_MS;
    for (let i = 0; i < tries; i += 1) {
      page.socket.reply('room:join', refused('RATE_LIMITED'));
      vi.advanceTimersByTime(REJOIN_RETRY_MS);
    }
    expect(loadSession(page.storage)).not.toBeNull();
    page.socket.reply('room:join', refused('RATE_LIMITED'));
    expect(loadSession(page.storage)).toBeNull();
    expect(page.state()).toMatchObject({ conn: 'connected', error: 'RATE_LIMITED' });
    const asked = page.joins().length;
    vi.advanceTimersByTime(REJOIN_GRACE_MS);
    expect(page.joins()).toHaveLength(asked);
  });

  it('Join for the same room uses the saved seat and stops the automatic tries', async () => {
    const page = openPage(ROOM);
    page.socket.reply('room:join', refused('RATE_LIMITED'));
    void page.client.actions.joinRoom(ROOM, 'Asha', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(page.joins()[1]).toMatchObject({ code: ROOM, sessionToken: TOKEN });
    page.socket.reply('room:join', refused('RATE_LIMITED'));
    expect(loadSession(page.storage)?.sessionToken).toBe(TOKEN);
    await vi.advanceTimersByTimeAsync(REJOIN_GRACE_MS);
    expect(page.joins()).toHaveLength(2);
  });

  it('Join for another room does not send the old seat', async () => {
    const page = openPage();
    page.socket.reply('room:join', refused('RATE_LIMITED'));
    void page.client.actions.joinRoom(OTHER, 'Asha', 0);
    await vi.advanceTimersByTimeAsync(0);
    expect(page.joins()[1]).toMatchObject({ code: OTHER });
    expect(page.joins()[1]?.sessionToken).toBeUndefined();
  });

  it('asks again when the connection dropped before the answer came', () => {
    const page = openPage(ROOM);
    page.socket.setStatus('reconnecting');
    page.socket.setStatus('connected');
    expect(page.joins()).toHaveLength(2);
  });
});
