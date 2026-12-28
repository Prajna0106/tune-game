import { describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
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

  it('ties the name problem to the name field and goes there', async () => {
    renderGame(<Home {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create room' }));
    const name = screen.getByLabelText('Your name');
    expect(name).toHaveFocus();
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription('Use a name of 1 to 16 characters.');
  });

  it('Enter creates a room, or joins when there is a code, and unlocks the sound', async () => {
    const plain = renderGame(<Home {...props} />);
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha{Enter}');
    expect(plain.audio.calls.unlock).toBe(1);
    expect(plain.socket.sent.map((s) => s.event)).toEqual(['room:create']);
    plain.unmount();
    const invited = renderGame(<Home {...props} initialCode="ABC234" />);
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha{Enter}');
    expect(invited.audio.calls.unlock).toBe(1);
    expect(invited.socket.sent.map((s) => s.event)).toEqual(['room:join']);
    invited.socket.sent.length = 0;
    await userEvent.type(screen.getByLabelText('Room code'), '{Enter}');
    expect(invited.socket.sent.map((s) => s.event)).toEqual(['room:join']);
  });

  it('says why the player was sent here above the form', () => {
    const { client } = renderGame(<Home {...props} />);
    act(() => client.store.dispatch({ type: 'error', code: 'KICKED' }));
    const position = screen.getByRole('alert').compareDocumentPosition(screen.getByRole('heading', { name: 'You' }));
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Test sound keeps the focus while it plays, and plays once', async () => {
    const { audio } = renderGame(<Home {...props} />);
    let finish = () => undefined as void;
    const play = vi.spyOn(audio, 'testSound').mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const button = screen.getByRole('button', { name: 'Test sound' });
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(play).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(button).toHaveAttribute('aria-disabled', 'false');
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

  it('links to the privacy page', () => {
    renderGame(<Home {...props} />);
    expect(screen.getByRole('link', { name: 'Privacy and contact' })).toHaveAttribute('href', '/privacy');
  });
});
