import { describe, expect, it, vi } from 'vitest';
import { ERROR_SHOW_MS } from '../config';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_SETTINGS, REACTION_EMOJIS } from '@tune/shared';
import { makePlayer, makeRoom, makeRound, makeSelf, renderGame } from '../test-utils';
import { Round } from './Round';
import { Chat } from './Chat';
import { ConnectionBar } from './ConnectionBar';

const NOW = Date.now();
const round = makeRound({
  roundId: 'r1',
  index: 3,
  total: 10,
  startAt: NOW - 5000,
  endAt: NOW + 25_000,
  mask: [[null, null, null]],
  language: 'English',
  decade: '2010s',
});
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

  it('gives the text back when it was refused, but not over something typed since', async () => {
    const { socket } = renderGame(<Round />, room());
    const input = screen.getByLabelText('Your guess');
    await userEvent.type(input, 'neon rain{Enter}');
    await act(async () => socket.reply('chat:send', { ok: false, code: 'RATE_LIMITED' }));
    expect(input).toHaveValue('neon rain');
    await userEvent.type(input, '{Enter}');
    await userEvent.type(input, 'next');
    await act(async () => socket.reply('chat:send', { ok: false, code: 'RATE_LIMITED' }));
    expect(input).toHaveValue('next');
    await userEvent.type(input, '{Enter}');
    await act(async () => socket.reply('chat:send', { ok: true, data: {} }));
    expect(input).toHaveValue('');
  });

  it('shows a problem for a few seconds only', () => {
    vi.useFakeTimers();
    try {
      const { client } = renderGame(<Round />, room());
      act(() => client.store.dispatch({ type: 'error', code: 'RATE_LIMITED' }));
      act(() => void vi.advanceTimersByTime(ERROR_SHOW_MS - 1));
      expect(screen.getByRole('alert')).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(1));
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says that another tab has the game, and takes it back on request', async () => {
    const { socket } = renderGame(
      <>
        <ConnectionBar />
        <Round />
      </>,
      room(),
    );
    act(() => socket.setStatus('replaced'));
    expect(screen.getByRole('alert')).toHaveTextContent('Open in another tab');
    expect(screen.getByLabelText('Your guess')).toBeDisabled();
    const connect = vi.spyOn(socket, 'connect');
    await userEvent.click(screen.getByRole('button', { name: 'Play here' }));
    expect(connect).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('connection-bar')).toHaveTextContent('Reconnecting');
  });

  it('caps the guess at 120 characters', () => {
    renderGame(<Round />, room());
    expect(screen.getByLabelText('Your guess')).toHaveAttribute('maxlength', '120');
  });

  it('shows the title and points for the player who got it', () => {
    renderGame(<Round />, room({ you: makeSelf({ correct: { points: 430, title: 'Neon Rain' } }) }));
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
    // This page did not see who picked, as after a refresh, so it must not claim to know.
    expect(screen.getByText('You are the DJ. Watch them guess.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your guess')).toBeNull();
  });

  it('someone who already knows the song sits out with the reason, not a clip error', () => {
    renderGame(<Round />, room({ you: makeSelf({ knowsAnswer: true, clipFailed: true }) }));
    expect(screen.getByText("You already know this one. You're back in next song.")).toBeInTheDocument();
    expect(screen.queryByText(/didn.t load/)).toBeNull();
    expect(screen.getByLabelText('Your guess')).toBeDisabled();
  });

  it('shows the blocked-sound button and unlocks on tap', async () => {
    const { audio } = renderGame(<Round />, room());
    await userEvent.click(screen.getByRole('button', { name: 'Tap to turn on sound' }));
    expect(audio.calls.unlock).toBe(1);
  });

  it('shows the clip failed text', () => {
    renderGame(<Round />, room({ you: makeSelf({ clipFailed: true }) }));
    expect(screen.getByText(/This clip didn.t load\. You.re back in next song\./)).toBeInTheDocument();
  });

  it('dims a disconnected player and says reconnecting', () => {
    renderGame(<Round />, room({ players: [makePlayer('me'), makePlayer('ravi', { connected: false })] }));
    expect(screen.getByText('reconnecting')).toBeInTheDocument();
  });

  describe('artist bonus', () => {
    const settings = { ...DEFAULT_SETTINGS, guessMode: 'titleArtist' as const };
    const correct = { points: 430, title: 'Neon Rain' };
    const artist = { points: 100, name: 'Sine Wave Society' };

    it('says what is still needed at each step', () => {
      const first = renderGame(<Round />, room({ settings }));
      expect(screen.getByPlaceholderText('Song name or artist')).toBeEnabled();
      first.unmount();
      const titleDone = renderGame(<Round />, room({ settings, you: makeSelf({ correct }) }));
      expect(screen.getByPlaceholderText('Now name the artist')).toBeEnabled();
      expect(screen.getByText('You can still name the artist for bonus points.')).toBeInTheDocument();
      titleDone.unmount();
      const artistDone = renderGame(<Round />, room({ settings, you: makeSelf({ artist }) }));
      expect(screen.getByPlaceholderText('Now name the song')).toBeEnabled();
      expect(screen.getByTestId('own-artist')).toHaveTextContent('+100 artist: Sine Wave Society');
      expect(screen.queryByTestId('own-title')).toBeNull();
      artistDone.unmount();
      renderGame(<Round />, room({ settings, you: makeSelf({ correct, artist }) }));
      expect(screen.getByPlaceholderText('Chat with others who got it')).toBeEnabled();
      expect(screen.queryByText('You can still name the artist for bonus points.')).toBeNull();
    });

    it('is not mentioned when only the title counts', () => {
      renderGame(<Round />, room({ you: makeSelf({ correct }) }));
      expect(screen.getByPlaceholderText('Chat with others who got it')).toBeInTheDocument();
      expect(screen.queryByText(/name the artist/)).toBeNull();
    });
  });

  describe('vote to skip', () => {
    it('shows the count and sends the vote once', async () => {
      const { socket } = renderGame(<Round />, room({ round: { ...round, skipVotes: 1 }, votesNeeded: 3 }));
      const skip = screen.getByRole('button', { name: 'Skip: 1 of 3' });
      expect(skip).toHaveAttribute('aria-pressed', 'false');
      await userEvent.click(skip);
      expect(socket.sent.find((s) => s.event === 'round:voteSkip')?.args[0]).toEqual({ roundId: 'r1' });
      act(() =>
        socket.receive('room:state', room({ round: { ...round, skipVotes: 2 }, votesNeeded: 3, you: makeSelf({ votedSkip: true }) })),
      );
      const voted = screen.getByRole('button', { name: 'Skip: 2 of 3' });
      expect(voted).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(voted);
      expect(socket.sent.filter((s) => s.event === 'round:voteSkip')).toHaveLength(1);
    });

    it('waits for the song to start', () => {
      renderGame(<Round />, room({ phase: 'preparing' }));
      expect(screen.getByRole('button', { name: /^Skip:/ })).toBeDisabled();
    });
  });

  describe('reactions', () => {
    it('every reaction has a name, and a click leaves the guess box focused', async () => {
      const { socket } = renderGame(<Round />, room());
      const bar = screen.getByRole('group', { name: 'Reactions' });
      expect(within(bar).getAllByRole('button', { name: /^React: / })).toHaveLength(REACTION_EMOJIS.length);
      const input = screen.getByLabelText('Your guess');
      input.focus();
      await userEvent.click(within(bar).getByRole('button', { name: 'React: Fire' }));
      expect(socket.sent.find((s) => s.event === 'reaction:send')?.args[0]).toEqual({ emoji: '🔥' });
      expect(input).toHaveFocus();
    });

    it('shows an incoming reaction in the row of the player who sent it', () => {
      const { client } = renderGame(<Round />, room());
      act(() => client.store.dispatch({ type: 'reaction', playerId: 'ravi', reaction: { id: 'x', emoji: '👏' } }));
      expect(within(screen.getByTestId('score-ravi')).getByRole('img', { name: 'reacted: Clapping' })).toBeInTheDocument();
      expect(within(screen.getByTestId('score-me')).queryByRole('img')).toBeNull();
    });

    it('the DJ can react', () => {
      renderGame(<Round />, room({ players: [makePlayer('me', { isDj: true }), makePlayer('ravi')] }));
      expect(screen.getByRole('button', { name: 'React: Fire' })).toBeEnabled();
    });
  });

  it('shows the count of votes to remove a player, and your own vote as pressed', async () => {
    renderGame(
      <Round />,
      room({
        hostId: 'ravi',
        votesNeeded: 2,
        kickVotesNeeded: 3,
        players: [makePlayer('me'), makePlayer('ravi', { kickVotes: 2 })],
        you: makeSelf({ votedKick: ['ravi'] }),
      }),
    );
    expect(screen.getByTestId('score-ravi')).toHaveTextContent('Remove: 2 of 3');
    expect(screen.getByRole('button', { name: 'Skip: 0 of 2' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Ravi' }));
    expect(screen.getByRole('button', { name: 'Vote to remove: 2 of 3' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a chat limit message over the chat', () => {
    const { client } = renderGame(<Round />, room());
    act(() => client.store.dispatch({ type: 'error', code: 'RATE_LIMITED' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Slow down a little.');
  });
});
