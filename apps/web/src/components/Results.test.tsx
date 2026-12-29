import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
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
  it('names the winner, and says "You" to the winner', () => {
    const mine = renderGame(<Results />, finished());
    expect(screen.getByText('You win!')).toBeInTheDocument();
    mine.unmount();
    const room = finished();
    const [first, second] = room.results?.ranking ?? [];
    if (!first || !second || !room.results) throw new Error('two players expected');
    const others = { ...room.results, ranking: [{ ...second, rank: 1 }, { ...first, rank: 2 }] };
    const theirs = renderGame(<Results />, { ...room, results: others });
    expect(screen.getByText('Ravi wins!')).toBeInTheDocument();
    theirs.unmount();
    const tied = { ...room.results, ranking: [first, { ...second, rank: 1 }] };
    renderGame(<Results />, { ...room, results: tied });
    expect(screen.getByText('It is a tie at the top!')).toBeInTheDocument();
  });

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

  it('puts everyone ranked 1 to 3 on the podium, ties included', () => {
    const ranks: [string, number][] = [['me', 1], ['ravi', 2], ['asha', 2], ['zoya', 2], ['omar', 5]];
    const room = finished();
    renderGame(<Results />, {
      ...room,
      players: ranks.map(([id]) => makePlayer(id)),
      results: {
        songs: [],
        ranking: ranks.map(([id, rank]) => ({ playerId: id, name: makePlayer(id).name, avatar: 0, score: 900 - rank, rank })),
      },
    });
    const podium = screen.getByRole('list', { name: 'Top three' });
    expect(within(podium).getAllByRole('listitem')).toHaveLength(4);
    expect(within(podium).queryByText('Omar')).toBeNull();
  });

  it('host gets Play again, others do not', async () => {
    const host = renderGame(<Results />, finished());
    await userEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(host.socket.sent.some((s) => s.event === 'game:again')).toBe(true);
    host.unmount();
    renderGame(<Results />, finished('ravi'));
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
  });

  it('has share, reactions and a player menu for everyone but yourself', async () => {
    const { socket } = renderGame(<Results />, finished());
    expect(screen.getByRole('button', { name: 'Share scores' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'React: Music' }));
    expect(socket.sent.find((s) => s.event === 'reaction:send')?.args[0]).toEqual({ emoji: '🎶' });
    expect(screen.getByRole('button', { name: 'Options for Ravi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Options for Me' })).toBeNull();
  });

  it('reports a song, and closes the YouTube player so the dialog never covers it', async () => {
    const { container, socket } = renderGame(<Results />, finished());
    await userEvent.click(screen.getByRole('button', { name: 'Watch on YouTube Song a' }));
    expect(container.querySelector('iframe')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Report song Song b' }));
    expect(container.querySelector('iframe')).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'The clip is broken or wrong' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(socket.sent.find((s) => s.event === 'report:send')?.args[0]).toEqual({ kind: 'song', songId: 'b', reason: 'clip' });
  });
});
