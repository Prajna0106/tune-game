import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, renderGame } from '../test-utils';
import { Results } from './Results';

const song = (id: string, youtubeId: string | null) => ({
  id,
  title: `Song ${id}`,
  artists: ['Test'],
  year: 2012,
  artworkUrl: null,
  youtubeId,
});
const finished = (hostId = 'me') =>
  makeRoom({
    phase: 'finished',
    hostId,
    players: [makePlayer('me'), makePlayer('ravi')],
    results: {
      ranking: [
        { playerId: 'me', name: 'Me', avatar: 0, score: 900, rank: 1 },
        { playerId: 'ravi', name: 'Ravi', avatar: 1, score: 500, rank: 2 },
      ],
      songs: [song('a', 'aaaaaaaaaaa'), song('b', 'bbbbbbbbbbb'), song('c', null)],
    },
  });

describe('Results', () => {
  it('loads no YouTube player until a button is clicked', () => {
    const { container } = renderGame(<Results />, finished());
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getAllByRole('button', { name: /Watch on YouTube/ })).toHaveLength(2);
  });

  it('opens one visible nocookie player at a time', async () => {
    const { container } = renderGame(<Results />, finished());
    const [first, second] = screen.getAllByRole('button', { name: /Watch on YouTube/ });
    await userEvent.click(first as HTMLElement);
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
    expect(container.querySelector('iframe')?.getAttribute('src')).toMatch(
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/aaaaaaaaaaa/,
    );
    await userEvent.click(second as HTMLElement);
    const frames = container.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    expect(frames[0]?.getAttribute('src')).toContain('bbbbbbbbbbb');
  });

  it('host gets Play again, others do not', async () => {
    const host = renderGame(<Results />, finished());
    await userEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(host.socket.sent.some((s) => s.event === 'game:again')).toBe(true);
    host.unmount();
    renderGame(<Results />, finished('ravi'));
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
  });
});
