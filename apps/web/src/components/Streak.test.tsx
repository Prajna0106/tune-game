import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { PublicPlayer } from '@tune/shared';
import { GameProvider } from '../state/GameProvider';
import { makePlayer, renderGame } from '../test-utils';
import { Scores } from './Scores';
import { Streak } from './Streak';

describe('Streak', () => {
  it('shows from two in a row, with words for screen readers', () => {
    const { container, rerender } = render(<Streak count={0} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<Streak count={1} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<Streak count={2} />);
    expect(screen.getByText('x2')).toHaveAttribute('aria-hidden', 'true');
    rerender(<Streak count={3} />);
    expect(screen.getByText('3 in a row')).toBeInTheDocument();
  });
});

describe('Scores', () => {
  it('keeps everyone in place while a round is played, and sorts again for the next one', () => {
    const order = () => screen.getAllByTestId(/^score-/).map((row) => row.dataset.testid);
    const at = (me: number, extra: PublicPlayer[] = []) => [
      makePlayer('ravi', { score: 500 }),
      makePlayer('me', { score: me, correct: me > 0 }),
      ...extra,
    ];
    const view = (players: PublicPlayer[], key: string) => (
      <GameProvider client={client}>
        <Scores players={players} selfId="me" kickVotesNeeded={2} orderKey={key} />
      </GameProvider>
    );
    const { client, rerender } = renderGame(<Scores players={at(0)} selfId="me" kickVotesNeeded={2} orderKey="r1" />);
    rerender(view(at(0), 'r1'));
    rerender(view(at(900, [makePlayer('asha')]), 'r1'));
    expect(order()).toEqual(['score-ravi', 'score-me', 'score-asha']);
    expect(screen.getByTestId('score-me')).toHaveTextContent('900');
    expect(rankOf('ravi')).toBe('1');
    rerender(view(at(900), 'r2'));
    expect(order()).toEqual(['score-me', 'score-ravi']);
  });

  const rankOf = (id: string) => screen.getByTestId(`score-${id}`).textContent?.match(/^\d+/)?.[0];

  it('gives a tie the same rank, in the order the players joined, and skips the next rank', () => {
    const players = [
      makePlayer('me', { score: 300 }),
      makePlayer('ravi', { score: 500, streak: 3 }),
      makePlayer('asha', { score: 500 }),
      makePlayer('zoya', { score: 300 }),
    ];
    renderGame(<Scores players={players} selfId="me" kickVotesNeeded={3} />);
    expect(screen.getAllByTestId(/^score-/).map((row) => row.dataset.testid)).toEqual([
      'score-ravi',
      'score-asha',
      'score-me',
      'score-zoya',
    ]);
    expect(['ravi', 'asha', 'me', 'zoya'].map(rankOf)).toEqual(['1', '1', '3', '3']);
    expect(within(screen.getByTestId('score-ravi')).getByText('3 in a row')).toBeInTheDocument();
    expect(within(screen.getByTestId('score-asha')).queryByText(/in a row/)).toBeNull();
  });
});
