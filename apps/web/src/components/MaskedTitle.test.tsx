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
});
