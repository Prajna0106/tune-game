import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from '../test-utils';
import { VolumeControl } from './VolumeControl';

describe('VolumeControl', () => {
  it('closes on Escape, with the focus back on its button, and on a tap outside', async () => {
    renderGame(<VolumeControl />);
    const button = screen.getByRole('button', { name: 'Volume' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mute' }));
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleName('Volume (muted)');
    await userEvent.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(document.body);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});
