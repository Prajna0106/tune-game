import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, renderGame } from '../test-utils';
import { Lobby } from './Lobby';

describe('Lobby', () => {
  it('host edits settings and can kick', async () => {
    const { socket } = renderGame(<Lobby />, makeRoom());
    expect(screen.getByLabelText('Songs')).toBeEnabled();
    await userEvent.selectOptions(screen.getByLabelText('Songs'), '15');
    expect(socket.sent.find((s) => s.event === 'room:settings')?.args[0]).toEqual({ songCount: 15 });
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ravi' }));
    expect(socket.sent.some((s) => s.event === 'room:kick')).toBe(true);
    expect(screen.getByRole('button', { name: 'Start game' })).toBeEnabled();
  });

  it('non-host sees read-only settings and no kick or start', () => {
    renderGame(
      <Lobby />,
      makeRoom({
        hostId: 'ravi',
        players: [makePlayer('me'), makePlayer('ravi', { isHost: true })],
      }),
    );
    expect(screen.queryByLabelText('Songs')).toBeNull();
    expect(screen.getByText('Only the host can change these.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start game' })).toBeNull();
  });

  it('disables Start below 2 players and says why', () => {
    renderGame(<Lobby />, makeRoom({ players: [makePlayer('me', { isHost: true })] }));
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled();
    expect(screen.getByText('Need at least 2 players to start.')).toBeInTheDocument();
  });

  it('does not count a reconnecting player toward the minimum', () => {
    renderGame(
      <Lobby />,
      makeRoom({ players: [makePlayer('me', { isHost: true }), makePlayer('ravi', { connected: false })] }),
    );
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled();
    expect(screen.getByText('Need 2 players connected to start.')).toBeInTheDocument();
  });

  it('does not offer the artist guess setting yet', () => {
    renderGame(<Lobby />, makeRoom());
    expect(screen.queryByText('Title and artist')).toBeNull();
  });

  it('shows the TOO_FEW_SONGS message', () => {
    renderGame(<Lobby />, makeRoom({ notice: 'TOO_FEW_SONGS' }));
    expect(screen.getByText('Not enough songs. Add packs or play fewer songs.')).toBeInTheDocument();
  });

  it('shows the room code', () => {
    renderGame(<Lobby />, makeRoom());
    expect(screen.getByTestId('room-code')).toHaveTextContent('ABC234');
  });
});
