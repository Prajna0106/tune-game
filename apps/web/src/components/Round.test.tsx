import { describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, renderGame } from '../test-utils';
import { Round } from './Round';
import { Chat } from './Chat';
import { ConnectionBar } from './ConnectionBar';

const NOW = Date.now();
const round = {
  roundId: 'r1',
  index: 3,
  total: 10,
  startAt: NOW - 5000,
  endAt: NOW + 25_000,
  mask: [[null, null, null]],
  language: 'English',
  decade: '2010s',
  djId: null,
};
const room = (over = {}) =>
  makeRoom({ phase: 'playing', round, players: [makePlayer('me'), makePlayer('ravi')], ...over });

describe('Round', () => {
  it('renders chat as text, never as HTML', () => {
    const lines = [
      { kind: 'message' as const, id: '1', playerId: 'ravi', text: '<img src=x onerror=alert(1)>', scope: 'all' as const, close: false },
    ];
    const { container } = renderGame(<Chat lines={lines} players={[makePlayer('ravi')]} selfId="me" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  });

  it('shows Close only beside the sender own message', () => {
    const lines = [
      { kind: 'message' as const, id: '1', playerId: 'me', text: 'neon rein', scope: 'all' as const, close: true },
      { kind: 'message' as const, id: '2', playerId: 'ravi', text: 'neon rein', scope: 'all' as const, close: true },
    ];
    renderGame(<Chat lines={lines} players={[makePlayer('me'), makePlayer('ravi')]} selfId="me" />);
    expect(screen.getAllByText('Close')).toHaveLength(1);
  });

  it('shows the timer, mask text and language line', () => {
    renderGame(<Round />, room());
    expect(screen.getByTestId('timer')).toHaveTextContent('0:25');
    expect(screen.getByText('English, 2010s')).toBeInTheDocument();
  });

  it('sends a guess on Enter and clears the box', async () => {
    const { socket } = renderGame(<Round />, room());
    const input = screen.getByLabelText('Your guess');
    await userEvent.type(input, 'neon rain{Enter}');
    expect(socket.sent.find((s) => s.event === 'chat:send')?.args[0]).toEqual({ text: 'neon rain' });
    expect(input).toHaveValue('');
  });

  it('caps the guess at 120 characters', () => {
    renderGame(<Round />, room());
    expect(screen.getByLabelText('Your guess')).toHaveAttribute('maxlength', '120');
  });

  it('shows the title and points for the player who got it', () => {
    renderGame(<Round />, room({ you: { playerId: 'me', correct: { points: 430, title: 'Neon Rain' }, clipFailed: false } }));
    expect(screen.getByTestId('own-title')).toHaveTextContent('Neon Rain');
    expect(screen.getByTestId('own-points')).toHaveTextContent('+430');
  });

  it('does not show a title to a player who has not got it', () => {
    renderGame(<Round />, room());
    expect(screen.queryByTestId('own-title')).toBeNull();
  });

  it('disables the input while reconnecting and shows the bar', () => {
    const { socket } = renderGame(
      <>
        <ConnectionBar />
        <Round />
      </>,
      room(),
    );
    expect(screen.getByLabelText('Your guess')).toBeEnabled();
    act(() => {
      socket.setStatus('reconnecting');
    });
    expect(screen.getByLabelText('Your guess')).toBeDisabled();
    expect(screen.getByTestId('connection-bar')).toHaveTextContent('Reconnecting');
  });

  it('DJ sees the message and has no input', () => {
    renderGame(<Round />, room({ players: [makePlayer('me', { isDj: true }), makePlayer('ravi')] }));
    expect(screen.getByText('You picked this one. Watch them guess.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your guess')).toBeDisabled();
  });

  it('shows the blocked-sound button and unlocks on tap', async () => {
    const { audio } = renderGame(<Round />, room());
    await userEvent.click(screen.getByRole('button', { name: 'Tap to turn on sound' }));
    expect(audio.calls.unlock).toBe(1);
  });

  it('shows the clip failed text', () => {
    renderGame(<Round />, room({ you: { playerId: 'me', correct: null, clipFailed: true } }));
    expect(screen.getByText(/This clip didn.t load\. You.re back in next song\./)).toBeInTheDocument();
  });

  it('dims a disconnected player and says reconnecting', () => {
    renderGame(<Round />, room({ players: [makePlayer('me'), makePlayer('ravi', { connected: false })] }));
    expect(screen.getByText('reconnecting')).toBeInTheDocument();
  });
});
