import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, makeRound, renderGame } from '../test-utils';
import { App } from './App';
import { Round } from './Round';

const home = () => ({ initialName: '', initialAvatar: 0, initialCode: '' });
const playing = (over = {}) =>
  makeRoom({
    phase: 'playing',
    round: makeRound({ startAt: Date.now() - 1000, endAt: Date.now() + 29_000, mask: [[null, null]] }),
    ...over,
  });
const box = () => screen.getByLabelText<HTMLInputElement>('Your guess');

describe('focus on the heading', () => {
  it('moves there when a new screen opens, and not on the first one', () => {
    const { socket } = renderGame(<App home={home} />);
    expect(document.body).toHaveFocus();
    act(() => socket.receive('room:state', makeRoom()));
    expect(screen.getByRole('heading', { level: 1, name: 'Lobby' })).toHaveFocus();
  });

  it('moves there when the control that had it is gone', () => {
    const { socket } = renderGame(<App home={home} />, makeRoom());
    screen.getByRole('button', { name: 'Options for Ravi' }).focus();
    act(() => socket.receive('room:state', makeRoom({ players: [makePlayer('me', { isHost: true })] })));
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('leaves someone alone who is using another control, or nothing', () => {
    const { socket } = renderGame(<App home={home} />, makeRoom());
    const more = makeRoom({ players: [...makeRoom().players, makePlayer('asha')] });
    act(() => socket.receive('room:state', more));
    expect(document.body).toHaveFocus();
    const songs = screen.getByRole('radio', { name: '10' });
    songs.focus();
    act(() => socket.receive('room:state', makeRoom()));
    expect(songs).toHaveFocus();
  });
});

describe('the guess box on a computer', () => {
  beforeEach(() =>
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('pointer: fine'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
  afterEach(() => vi.unstubAllGlobals());

  it('gets the focus back after "Tap to turn on sound"', async () => {
    renderGame(<Round />, playing());
    await userEvent.click(screen.getByRole('button', { name: 'Tap to turn on sound' }));
    await waitFor(() => expect(box()).toHaveFocus());
  });

  it('gets it back after a click beside it or on the volume', async () => {
    renderGame(<Round />, playing());
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mute' }));
    await waitFor(() => expect(box()).toHaveFocus());
    expect(screen.getByRole('checkbox', { name: 'Mute' })).toBeChecked();
    act(() => box().blur());
    await userEvent.click(screen.getByLabelText('Chat'));
    await waitFor(() => expect(box()).toHaveFocus());
  });

  it('takes what is typed when nothing has the focus, but not from another control or a dialog', async () => {
    renderGame(<Round />, playing());
    act(() => box().blur());
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(box()).toHaveFocus();
    const skip = screen.getByRole('button', { name: /^Skip/ });
    skip.focus();
    fireEvent.keyDown(skip, { key: 'n' });
    expect(skip).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Ravi' }));
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(box()).not.toHaveFocus();
  });
});
