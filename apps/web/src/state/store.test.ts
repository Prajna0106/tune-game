import { describe, expect, it } from 'vitest';
import { makePlayer, makeRoom, makeRound, makeSelf } from '../test-utils';
import { INITIAL_STATE, reduce, type ClientState } from './store';

const playing = (over = {}) =>
  makeRoom({
    phase: 'playing',
    round: makeRound({ roundId: 'r2', index: 2, total: 10, startAt: 1, endAt: 2, mask: [[null, null]], language: 'English', decade: '2010s' }),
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

  it('closed clears the room and says it has ended', () => {
    const s = reduce(withRoom(), { type: 'closed' });
    expect(s.room).toBeNull();
    expect(s.error).toBe('ROOM_NOT_FOUND');
  });

  it('records the artist bonus without the title, and does not mark a message as close', () => {
    let s = withRoom();
    s = reduce(s, { type: 'chat', message: { id: 'm1', playerId: 'me', text: 'hm', scope: 'all' } });
    s = reduce(s, { type: 'guessResult', result: { result: 'artist', points: 100, name: 'Sine Wave Society' } });
    expect(s.room?.you.artist).toEqual({ points: 100, name: 'Sine Wave Society' });
    expect(s.room?.you.correct).toBeNull();
    expect(s.chat[0]).toMatchObject({ close: false });
  });

  it('keeps only the latest reaction of a player, and an old timer does not remove a new one', () => {
    let s = reduce(withRoom(), { type: 'reaction', playerId: 'ravi', reaction: { id: 'a', emoji: '🔥' } });
    s = reduce(s, { type: 'reaction', playerId: 'ravi', reaction: { id: 'b', emoji: '👏' } });
    s = reduce(s, { type: 'reactionExpired', playerId: 'ravi', id: 'a' });
    expect(s.reactions).toEqual({ ravi: { id: 'b', emoji: '👏' } });
    s = reduce(s, { type: 'reactionExpired', playerId: 'ravi', id: 'b' });
    expect(s.reactions).toEqual({});
  });

  describe('DJ choices and pick', () => {
    const choice = { title: 'Neon Rain', artist: 'Sine Wave Society' };
    const picking = (djId = 'me', endAt = 50, index = 2) =>
      makeRoom({ phase: 'picking', picking: { djId, endAt, index, total: 6 } });
    const djRound = (roundId: string, index = 2) =>
      playing({ round: makeRound({ roundId, index, total: 6, djId: 'me' }) });
    const picked = () => {
      let s = withRoom(picking());
      s = reduce(s, { type: 'djChoices', choices: [choice], endAt: 50 });
      s = reduce(s, { type: 'djPicked', choice });
      return reduce(s, { type: 'djPickResult', ok: true });
    };

    it('keeps the choices through repeated state in the same picking phase, and drops them after it', () => {
      let s = reduce(withRoom(picking()), { type: 'djChoices', choices: [choice], endAt: 50 });
      s = reduce(s, { type: 'roomState', state: picking() });
      expect(s.djChoices?.choices).toEqual([choice]);
      expect(reduce(s, { type: 'roomState', state: picking('me', 99) }).djChoices).toBeNull();
      expect(reduce(s, { type: 'roomState', state: picking('ravi', 99, 3) }).djChoices).toBeNull();
    });

    it('ties the pick to the round it became and drops it when the song is replaced', () => {
      let s = reduce(picked(), { type: 'roomState', state: djRound('r5') });
      expect(s.djPick).toMatchObject({ choice, roundId: 'r5', confirmed: true });
      s = reduce(s, { type: 'roomState', state: djRound('r5') });
      expect(s.djPick).not.toBeNull();
      expect(reduce(s, { type: 'roomState', state: djRound('r6') }).djPick).toBeNull();
      expect(reduce(s, { type: 'roomState', state: picking('me', 99) }).djPick).toBeNull();
    });

    it('drops a pick for another song number or another DJ', () => {
      expect(reduce(picked(), { type: 'roomState', state: djRound('r5', 3) }).djPick).toBeNull();
      expect(reduce(picked(), { type: 'roomState', state: playing() }).djPick).toBeNull();
    });
  });

  it('a replaced round starts clean: no chat, no clip, no votes, not playing', () => {
    let s = withRoom(playing({ you: makeSelf({ votedSkip: true }) }));
    s = reduce(s, { type: 'clip', roundId: 'r2', status: 'ready' });
    s = reduce(s, { type: 'playing', playing: true });
    s = reduce(s, { type: 'chat', message: { id: 'm1', playerId: 'ravi', text: 'hi', scope: 'all' } });
    s = reduce(s, { type: 'roomState', state: playing({ phase: 'preparing', round: makeRound({ roundId: 'r3' }) }) });
    expect(s).toMatchObject({ clip: 'idle', chat: [], playing: false });
    expect(s.room?.you.votedSkip).toBe(false);
  });

  it('closes the dialog of a player who left, and keeps a song report open', () => {
    let s = reduce(withRoom(), { type: 'dialog', dialog: { kind: 'player', playerId: 'ravi' } });
    s = reduce(s, { type: 'roomState', state: playing({ players: [makePlayer('me')] }) });
    expect(s.dialog).toBeNull();
    s = reduce(s, { type: 'dialog', dialog: { kind: 'song', songId: 's1', title: 'Neon Rain' } });
    s = reduce(s, { type: 'roomState', state: makeRoom({ phase: 'picking' }) });
    expect(s.dialog).not.toBeNull();
  });
});
