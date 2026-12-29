import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@tune/shared', async (orig) => {
  const actual = await orig<typeof import('@tune/shared')>();
  return {
    ...actual,
    describeMask: (mask: (string | null)[][]) => {
      const lengths = mask.map((w) => w.length);
      return `${mask.length} words: ${lengths.slice(0, -1).join(', ')} and ${lengths.at(-1)} letters`;
    },
  };
});

import { MASK_CELL_EM, WORD_GAP_EM } from '../config';
import { MaskedTitle } from './MaskedTitle';

describe('MaskedTitle', () => {
  it('renders one blank per null and shows hint letters and punctuation', () => {
    render(<MaskedTitle mask={[['N', null, null], [null, ',']]} />);
    expect(screen.getAllByTestId('blank')).toHaveLength(3);
    expect(screen.getAllByTestId('letter').map((e) => e.textContent)).toEqual(['N']);
    expect(screen.getAllByTestId('punct').map((e) => e.textContent)).toEqual([',']);
  });

  it('keeps a full Devanagari character in one cell', () => {
    render(<MaskedTitle mask={[['चाँ', null], [null, 'रे']]} />);
    expect(screen.getAllByTestId('letter').map((e) => e.textContent)).toEqual(['चाँ', 'रे']);
    expect(screen.getAllByTestId('blank')).toHaveLength(2);
  });

  it('gives screen readers a text version and hides the visual blanks', () => {
    render(<MaskedTitle mask={[[null, null, null], [null, null, null, null], [null, null]]} />);
    expect(screen.getByText('3 words: 3, 4 and 2 letters')).toBeInTheDocument();
    expect(screen.getByTestId('masked-title')).toHaveAttribute('aria-hidden', 'true');
  });

  it('gives a letter the same cell as a blank, so a hint moves nothing', () => {
    render(<MaskedTitle mask={[['W', null]]} />);
    expect(screen.getByTestId('letter')).toHaveClass(screen.getByTestId('blank').className);
  });

  it('counts the whole title too, words and the spaces between them', () => {
    render(<MaskedTitle mask={[[null, null], [null, null, null]]} />);
    const total = Number(screen.getByTestId('masked-title').style.getPropertyValue('--fit-total'));
    expect(total).toBeCloseTo(5 * MASK_CELL_EM + WORD_GAP_EM);
  });

  it('sizes the type by the longest word and keeps that word in one piece', () => {
    const word = (n: number) => Array.from({ length: n }, () => null);
    const size = () => Number(screen.getByTestId('masked-title').style.getPropertyValue('--fit-em'));
    const view = render(<MaskedTitle mask={[word(4), word(4)]} />);
    const short = size();
    view.rerender(<MaskedTitle mask={[word(4), word(34)]} />);
    expect(size()).toBeCloseTo(34 * MASK_CELL_EM);
    expect(size()).toBeGreaterThan(short);
    expect(screen.getByTestId('masked-title').children).toHaveLength(2);
  });
});
