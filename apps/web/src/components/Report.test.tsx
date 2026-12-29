import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, makeRound, renderGame } from '../test-utils';
import { REPLY_TIMEOUT_MS } from '../config';
import { App } from './App';
import { Reveal } from './Reveal';

const song = { id: 's1', title: 'Neon Rain', artists: ['Test'], year: 2019, artworkUrl: null, youtubeId: null };
const players = [makePlayer('me', { score: 215 }), makePlayer('ravi', { score: 430 })];
const reveal = makeRoom({
  phase: 'reveal',
  players,
  lobby: null,
  round: makeRound({ djId: 'me' }),
  reveal: {
    song,
    scores: [
      { playerId: 'me', points: 215, total: 215 },
      { playerId: 'ravi', points: 430, total: 430 },
    ],
    nextAt: Date.now() + 7_000,
  },
});

describe('Reveal', () => {
  it('marks the DJ and shows their points', () => {
    renderGame(<Reveal />, reveal);
    expect(screen.getByTestId('reveal-row-me')).toHaveTextContent('DJ');
    expect(screen.getByTestId('reveal-row-me')).toHaveTextContent('+215');
    expect(screen.getByRole('group', { name: 'Reactions' })).toBeInTheDocument();
  });
});

describe('Report dialog', () => {
  it('reports a player with a reason and says thanks', async () => {
    const { socket } = renderGame(<App home={() => ({ initialName: '', initialAvatar: 0, initialCode: '' })} />, makeRoom());
    await userEvent.click(screen.getByRole('button', { name: 'Options for Ravi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Report' }));
    const dialog = screen.getByRole('dialog', { name: 'Report Ravi' });
    const send = within(dialog).getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Cheating' }));
    await userEvent.click(send);
    expect(socket.sent.find((s) => s.event === 'report:send')?.args[0]).toEqual({
      kind: 'player',
      playerId: 'ravi',
      reason: 'cheating',
    });
    await act(async () => socket.reply('report:send', { ok: true, data: {} }));
    expect(within(dialog).getByRole('status')).toHaveTextContent('Thanks, reported');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reports a song from the reveal, stays open when the next song starts, and explains a failure', async () => {
    const { socket } = renderGame(<Reveal />, reveal);
    await userEvent.click(screen.getByRole('button', { name: 'Report song' }));
    await userEvent.click(screen.getByRole('radio', { name: 'The title, artist or year is wrong' }));
    act(() => socket.receive('room:state', makeRoom({ phase: 'preparing', players, round: makeRound({ roundId: 'r2' }) })));
    expect(screen.getByRole('radio', { name: 'The title, artist or year is wrong' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(socket.sent.find((s) => s.event === 'report:send')?.args[0]).toEqual({
      kind: 'song',
      songId: 's1',
      reason: 'details',
    });
    await act(async () => socket.reply('report:send', { ok: false, code: 'RATE_LIMITED' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Slow down a little.');
    expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
  });
});

describe('Report without an answer', () => {
  it('stops waiting and can be sent again', async () => {
    vi.useFakeTimers();
    try {
      const { client, socket } = renderGame(<Reveal />, reveal);
      act(() => client.actions.openDialog({ kind: 'song', songId: 's1', title: 'Neon Rain' }));
      fireEvent.click(screen.getByRole('radio', { name: 'The title, artist or year is wrong' }));
      const send = screen.getByRole('button', { name: 'Send report' });
      fireEvent.click(send);
      expect(send).toHaveAttribute('aria-disabled', 'true');
      await act(() => vi.advanceTimersByTimeAsync(REPLY_TIMEOUT_MS));
      expect(screen.getByRole('alert')).toHaveTextContent('The report was not sent. Try again.');
      fireEvent.click(send);
      expect(socket.sent.filter((s) => s.event === 'report:send')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Room closed', () => {
  it('returns home with a message', () => {
    const { socket } = renderGame(<App home={() => ({ initialName: '', initialAvatar: 0, initialCode: '' })} />, makeRoom());
    act(() => socket.receive('room:closed'));
    expect(screen.getByRole('button', { name: 'Create room' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('That room has ended. Create a new one.');
  });
});
