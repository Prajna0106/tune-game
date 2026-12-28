import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderGame } from '../test-utils';
import { Home } from './Home';

const props = { initialName: '', initialAvatar: 0, initialCode: '' };

describe('Home', () => {
  it('prefills the code from an invite link', () => {
    renderGame(<Home {...props} initialCode="ABC234" />);
    expect(screen.getByLabelText('Room code')).toHaveValue('ABC234');
  });

  it('unlocks sound inside the Create click and sends room:create', async () => {
    const { audio, socket } = renderGame(<Home {...props} initialName="Asha" />);
    await userEvent.click(screen.getByRole('button', { name: 'Create room' }));
    expect(audio.calls.unlock).toBe(1);
    await Promise.resolve();
    expect(socket.sent.some((s) => s.event === 'room:create')).toBe(true);
  });

  it('unlocks sound inside the Join click', async () => {
    const { audio } = renderGame(<Home {...props} initialName="Asha" initialCode="ABC234" />);
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(audio.calls.unlock).toBe(1);
  });

  it('shows the friendly name error and sends nothing for an empty name', async () => {
    const { socket } = renderGame(<Home {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create room' }));
    expect(await screen.findByText('Use a name of 1 to 16 characters.')).toBeInTheDocument();
    expect(socket.sent).toHaveLength(0);
  });

  it('rejects a short room code locally', async () => {
    const { socket } = renderGame(<Home {...props} initialName="Asha" initialCode="AB" />);
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the 6-character room code.');
    expect(socket.sent).toHaveLength(0);
  });

  it('shows the room-ended message from a failed join', async () => {
    const { socket } = renderGame(<Home {...props} initialName="Asha" initialCode="ABC234" />);
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    await Promise.resolve();
    const join = socket.sent.find((s) => s.event === 'room:join');
    (join?.args[1] as (r: unknown) => void)({ ok: false, code: 'ROOM_NOT_FOUND' });
    expect(await screen.findByText('That room has ended. Create a new one.')).toBeInTheDocument();
  });

  it('has the sound note and Test sound button', async () => {
    const { audio } = renderGame(<Home {...props} />);
    expect(screen.getByText('Turn your sound up')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Test sound' }));
    expect(audio.calls.unlock).toBe(1);
  });

  it('avatar picker is one tab stop and moves with the arrow keys', async () => {
    renderGame(<Home {...props} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    radios[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
    expect(radios[1]).toHaveFocus();
  });
});
