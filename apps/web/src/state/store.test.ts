import { describe, expect, it } from 'vitest';
import { makePlayer, makeRoom } from '../test-utils';
import { INITIAL_STATE, reduce, type ClientState } from './store';

const playing = (over = {}) =>
  makeRoom({
    phase: 'playing',
    round: { roundId: 'r2', index: 2, total: 10, startAt: 1, endAt: 2, mask: [[null, null]], language: 'English', decade: '2010s', djId: null },
    ...over,
  });

function withRoom(room = playing()): ClientState {
  return reduce(INITIAL_STATE, { type: 'roomState', state: room });
}

describe('store', () => {
  it('room:state replaces local state completely', () => {
    let s = withRoom();
    s = reduce(s, { type: 'chat', message: { id: 'm1', playerId: 'ravi', text: 'hi', scope: 'all' } });
    s = reduce(s, { type: 'roomState', state: makeRoom({ players: [makePlayer('me')] }) });
    expect(s.room?.players).toHaveLength(1);
    expect(s.room?.phase).toBe('lobby');
    expect(s.chat).toEqual([]);
  });

  it('ignores hint and start for a stale roundId', () => {
    const s = withRoom();
    const hinted = reduce(s, { type: 'hint', roundId: 'old', mask: [['A']] });
    expect(hinted.room?.round?.mask).toEqual([[null, null]]);
    const started = reduce(s, {
      type: 'start',
      payload: { roundId: 'old', startAt: 9, endAt: 10, mask: null, language: 'x', decade: 'y' },
    });
    expect(started.room?.round?.startAt).toBe(1);
    const fresh = reduce(s, { type: 'hint', roundId: 'r2', mask: [['A', null]] });
    expect(fresh.room?.round?.mask).toEqual([['A', null]]);
  });

  it('records a correct guess for the player only', () => {
    const s = reduce(withRoom(), { type: 'guessResult', result: { result: 'correct', points: 430, title: 'Neon Rain' } });
    expect(s.room?.you.correct).toEqual({ points: 430, title: 'Neon Rain' });
  });

  it('marks Close on the sender message, in either arrival order', () => {
    let s = withRoom();
    s = reduce(s, { type: 'chat', message: { id: 'm1', playerId: 'me', text: 'neon rein', scope: 'all' } });
    s = reduce(s, { type: 'guessResult', result: { result: 'close' } });
    expect(s.chat[0]).toMatchObject({ close: true });

    let t = withRoom();
    t = reduce(t, { type: 'guessResult', result: { result: 'close' } });
    t = reduce(t, { type: 'chat', message: { id: 'm2', playerId: 'me', text: 'neon rein', scope: 'all' } });
    expect(t.chat[0]).toMatchObject({ close: true });
  });

  it('never marks another player message as close', () => {
    let s = withRoom();
    s = reduce(s, { type: 'chat', message: { id: 'm1', playerId: 'ravi', text: 'neon rein', scope: 'all' } });
    s = reduce(s, { type: 'guessResult', result: { result: 'close' } });
    expect(s.chat[0]).toMatchObject({ close: false });
  });

  it('adds an "got it" line and flags the player', () => {
    const s = reduce(withRoom(), { type: 'playerCorrect', playerId: 'ravi', messageId: 'g1' });
    expect(s.room?.players.find((p) => p.id === 'ravi')?.correct).toBe(true);
    expect(s.chat[0]).toMatchObject({ kind: 'gotIt', playerId: 'ravi' });
  });

  it('kicked clears the room and sets the error', () => {
    const s = reduce(withRoom(), { type: 'kicked' });
    expect(s.room).toBeNull();
    expect(s.error).toBe('KICKED');
  });
});
