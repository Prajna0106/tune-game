import { describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LobbyCatalog } from '@tune/shared';
import { DEFAULT_SETTINGS } from '@tune/shared';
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

  it('does not offer a player limit below the number of players here', () => {
    renderGame(<Lobby />, makeRoom({ players: [makePlayer('me', { isHost: true }), makePlayer('ravi'), makePlayer('asha')] }));
    const limit = screen.getByLabelText('Max players');
    expect(within(limit).getByRole('option', { name: '2' })).toBeDisabled();
    expect(within(limit).getByRole('option', { name: '3' })).toBeEnabled();
  });

  it('shows the link to copy by hand when the browser does not copy', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refused'));
    renderGame(<Lobby />, makeRoom());
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText(`${window.location.origin}/?code=ABC234`)).toBeInTheDocument();
    expect(screen.queryByText('Link copied')).toBeNull();
  });

  it('turns off what needs the server while offline', () => {
    const { socket } = renderGame(<Lobby />, makeRoom());
    act(() => socket.setStatus('reconnecting'));
    expect(screen.getByLabelText('Songs')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'All songs' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove Ravi' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Start game' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Leave room' })).toBeEnabled();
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

  it('shows the TOO_FEW_SONGS message', () => {
    renderGame(<Lobby />, makeRoom({ notice: 'TOO_FEW_SONGS' }));
    expect(screen.getByText('Not enough songs. Add packs or play fewer songs.')).toBeInTheDocument();
  });

  it('shows the room code', () => {
    renderGame(<Lobby />, makeRoom());
    expect(screen.getByTestId('room-code')).toHaveTextContent('ABC234');
  });

  const guest = { hostId: 'ravi', players: [makePlayer('me'), makePlayer('ravi', { isHost: true })] };
  const catalog = (over: Partial<LobbyCatalog> = {}): LobbyCatalog => ({
    packs: [{ id: 'hindi', count: 12 }, { id: '2010s', count: 1 }, { id: 'film-songs', count: 7 }],
    available: 20,
    needed: 10,
    ...over,
  });
  const lastPatch = (socket: ReturnType<typeof renderGame>['socket']) =>
    socket.sent.filter((s) => s.event === 'room:settings').at(-1)?.args[0];

  it('DJ mode swaps the song count for turns per player', async () => {
    const auto = renderGame(<Lobby />, makeRoom());
    expect(screen.queryByLabelText('Turns per player')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Mode'), 'DJ');
    expect(lastPatch(auto.socket)).toEqual({ mode: 'dj' });
    auto.unmount();
    const dj = renderGame(<Lobby />, makeRoom({ settings: { ...DEFAULT_SETTINGS, mode: 'dj' } }));
    expect(screen.queryByLabelText('Songs')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Turns per player'), '3');
    expect(lastPatch(dj.socket)).toEqual({ turnsPerPlayer: 3 });
  });

  it('host sets the artist bonus', async () => {
    const { socket } = renderGame(<Lobby />, makeRoom());
    await userEvent.selectOptions(screen.getByLabelText('Guess'), 'Title and artist bonus');
    expect(lastPatch(socket)).toEqual({ guessMode: 'titleArtist' });
  });

  it('host switches packs on and off, with counts, building on clicks still on their way', async () => {
    const { socket } = renderGame(<Lobby />, makeRoom({ lobby: catalog() }));
    expect(screen.getByRole('button', { name: 'All songs' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Hindi 12 songs' }));
    expect(lastPatch(socket)).toEqual({ packs: ['hindi'] });
    await userEvent.click(screen.getByRole('button', { name: '2010s 1 song' }));
    expect(lastPatch(socket)).toEqual({ packs: ['hindi', '2010s'] });
    expect(screen.getByRole('button', { name: 'Hindi 12 songs' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Hindi 12 songs' }));
    expect(lastPatch(socket)).toEqual({ packs: ['2010s'] });
    await userEvent.click(screen.getByRole('button', { name: 'All songs' }));
    expect(lastPatch(socket)).toEqual({ packs: [] });
  });

  it('others read the packs as text', () => {
    const settings = { ...DEFAULT_SETTINGS, packs: ['film-songs', 'hindi'] };
    renderGame(<Lobby />, makeRoom({ ...guest, settings, lobby: catalog() }));
    expect(screen.getByText('Hindi (12), Film songs (7)')).toBeInTheDocument();
    expect(screen.getByText('20 songs available, this game needs 10')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hindi/ })).toBeNull();
  });

  it('shows a chosen pack that no longer exists and lets the host drop it', async () => {
    const settings = { ...DEFAULT_SETTINGS, packs: ['old-pack', 'hindi'] };
    const { socket } = renderGame(<Lobby />, makeRoom({ settings, lobby: catalog() }));
    const gone = screen.getByRole('button', { name: 'Old pack not available' });
    expect(gone).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(gone);
    expect(lastPatch(socket)).toEqual({ packs: ['hindi'] });
  });

  it('disables Start with the reason when there are too few songs', () => {
    const short = catalog({ available: 4, needed: 10 });
    const auto = renderGame(<Lobby />, makeRoom({ lobby: short, notice: 'TOO_FEW_SONGS' }));
    const start = screen.getByRole('button', { name: 'Start game' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Not enough songs. Add packs or play fewer songs.');
    expect(screen.getByText('4 songs available, this game needs 10')).toBeInTheDocument();
    auto.unmount();
    renderGame(<Lobby />, makeRoom({ lobby: short, settings: { ...DEFAULT_SETTINGS, mode: 'dj' } }));
    expect(screen.getByText('Not enough songs. Add packs or play fewer turns.')).toBeInTheDocument();
  });

  it('votes to remove from the player menu, and the host can also remove directly', async () => {
    const { socket } = renderGame(<Lobby />, makeRoom({ ...guest, votesNeeded: 1, kickVotesNeeded: 2 }));
    expect(screen.queryByRole('button', { name: 'Options for Me' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Options for Ravi' }));
    const dialog = screen.getByRole('dialog', { name: 'Ravi' });
    expect(within(dialog).queryByRole('button', { name: 'Remove now' })).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Vote to remove: 0 of 2' }));
    expect(socket.sent.find((s) => s.event === 'room:voteKick')?.args[0]).toEqual({ playerId: 'ravi' });
  });
});
