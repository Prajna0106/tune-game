import { describe, expect, it } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { makePlayer, makeRoom, makeRound, renderGame } from '../test-utils';
import { REORDER_ROW_PX } from '../config';
import { Reveal } from './Reveal';

const TOTAL = 5;
const NEXT_AT = Date.now() + 60_000;
const reveal = (index: number) =>
  makeRoom({
    phase: 'reveal',
    round: makeRound({ index, total: TOTAL }),
    players: [
      makePlayer('me', { score: 400 }),
      makePlayer('ravi', { score: 400, streak: 2 }),
      makePlayer('asha', { score: 100 }),
    ],
    reveal: {
      song: { id: 's1', title: 'Neon Rain', artists: ['Test'], year: 2012, artworkUrl: null, youtubeId: null },
      scores: [
        { playerId: 'me', points: 400, total: 400 },
        { playerId: 'ravi', points: 100, total: 400 },
        { playerId: 'asha', points: 0, total: 100 },
      ],
      nextAt: NEXT_AT,
    },
  });

describe('Reveal', () => {
  it('counts down to the next song, and to the results after the last one', () => {
    const middle = renderGame(<Reveal />, reveal(TOTAL - 1));
    expect(screen.getByTestId('next-song')).toHaveTextContent('Next song in 5');
    middle.unmount();
    renderGame(<Reveal />, reveal(TOTAL));
    expect(screen.getByTestId('next-song')).toHaveTextContent('Results in 5');
    expect(screen.queryByText(/Next song/)).toBeNull();
  });

  it('says the song once and does not read out the countdown', async () => {
    const { socket } = renderGame(<Reveal />, reveal(2));
    expect(screen.getByRole('status')).toHaveTextContent('The song was Neon Rain, by Test.');
    expect(screen.getByTestId('next-song').closest('[aria-live], [role]')).toBeNull();
    act(() => socket.receive('room:state', { ...reveal(2), serverTime: 1 }));
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('does not play the reorder again when the room changes', async () => {
    const { socket } = renderGame(<Reveal />, reveal(2));
    const slot = () => screen.getByTestId('reveal-row-me').style.transform;
    expect(slot()).toBe(`translateY(${2 * REORDER_ROW_PX}px)`);
    await waitFor(() => expect(slot()).toBe('translateY(0px)'));
    const { reveal: shown, ...room } = reveal(2);
    const sameSong = shown && { ...shown, nextAt: NEXT_AT };
    act(() => socket.receive('room:state', { ...room, reveal: sameSong }));
    expect(slot()).toBe('translateY(0px)');
  });

  it('shows a problem', () => {
    const { client } = renderGame(<Reveal />, reveal(2));
    act(() => client.store.dispatch({ type: 'error', code: 'RATE_LIMITED' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Slow down a little.');
  });

  it('gives a tie the same rank once the rows have moved, and shows streaks', async () => {
    renderGame(<Reveal />, reveal(2));
    const rank = (id: string) => screen.getByTestId(`reveal-row-${id}`).textContent?.match(/^\d+/)?.[0];
    await waitFor(() => expect(['me', 'ravi', 'asha'].map(rank)).toEqual(['1', '1', '3']), { timeout: 3000 });
    expect(within(screen.getByTestId('reveal-row-ravi')).getByText('2 in a row')).toBeInTheDocument();
  });
});
