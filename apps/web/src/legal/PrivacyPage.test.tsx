import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { contactEmail } from './contact';
import { PrivacyPage } from './PrivacyPage';

afterEach(() => vi.unstubAllEnvs());

describe('PrivacyPage', () => {
  it('links to the contact address', () => {
    vi.stubEnv('VITE_CONTACT_EMAIL', ' rights@example.test ');
    render(<PrivacyPage />);
    expect(screen.getByRole('link', { name: 'rights@example.test' })).toHaveAttribute('href', 'mailto:rights@example.test');
    expect(screen.queryByText(/not set yet/)).not.toBeInTheDocument();
  });

  it.each(['', 'not an address'])('shows a notice when the address is "%s"', (value) => {
    vi.stubEnv('VITE_CONTACT_EMAIL', value);
    render(<PrivacyPage />);
    expect(screen.getByText('Contact address not set yet.')).toBeVisible();
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it('takes the room times from the game rules', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/10 minutes after a game ends/)).toHaveTextContent('after 30 minutes in the lobby');
    expect(screen.getByRole('link', { name: 'Back to the game' })).toHaveAttribute('href', '/');
  });

  it('refuses anything that is not text', () => {
    expect(contactEmail(null)).toBeNull();
  });
});
