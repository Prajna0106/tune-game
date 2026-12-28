import { describe, expect, it } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { makePlayer, makeRoom, makeRound, renderGame, type StubSocket } from '../test-utils';
import { App } from './App';

const home = () => ({ initialName: '', initialAvatar: 0, initialCode: '' });
const NOW = Date.now();
const END_AT = NOW + 8_000;
const CHOICES = [
  { title: 'Neon Rain', artist: 'Sine Wave Society' },
  { title: 'चाँद तारे', artist: 'The Test Tones' },
  { title: 'Sunday Chai', artist: 'Test Orchestra' },
];
const players = [makePlayer('me'), makePlayer('asha'), makePlayer('ravi')];
const picking = (djId: string) =>
  makeRoom({ phase: 'picking', players, lobby: null, picking: { djId, endAt: END_AT, index: 2, total: 6 } });
const playing = (roundId = 'r2', index = 2) =>
  makeRoom({
    phase: 'playing',
    players: players.map((p) => ({ ...p, isDj: p.id === 'me' })),
    lobby: null,
    round: makeRound({ roundId, index, total: 6, startAt: NOW, endAt: NOW + 30_000, mask: [[null, null]], djId: 'me' }),
  });

function offer(socket: StubSocket): void {
  act(() => socket.receive('dj:choices', { choices: CHOICES, endAt: END_AT }));
}

describe('Picking', () => {
  it('gives the DJ three choices with artist, and sends the one picked from the keyboard', async () => {
    const { socket } = renderGame(<App home={home} />, picking('me'));
    offer(socket);
    expect(screen.getByRole('timer')).toHaveTextContent(/^0:0[78]$/);
    const second = screen.getByRole('button', { name: 'चाँद तारे The Test Tones' });
    expect(screen.getByRole('button', { name: 'Neon Rain Sine Wave Society' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sunday Chai Test Orchestra' })).toBeEnabled();
    second.focus();
    await userEvent.keyboard('{Enter}');
    expect(socket.sent.find((s) => s.event === 'dj:pick')?.args[0]).toEqual({ choice: 1 });
    expect(screen.getByRole('button', { name: 'Neon Rain Sine Wave Society' })).toBeDisabled();
  });

  it('tells the others who is choosing, with no titles', () => {
    renderGame(<App home={home} />, picking('asha'));
    expect(screen.getByRole('heading', { name: 'Asha is choosing a song' })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.queryByText('Neon Rain')).toBeNull();
  });

  it('shows the DJ their own pick during the round, and no guess box', async () => {
    const { socket } = renderGame(<App home={home} />, picking('me'));
    offer(socket);
    await userEvent.click(screen.getByRole('button', { name: /Neon Rain/ }));
    act(() => socket.receive('room:state', playing()));
    // Not shown until the server has accepted the pick.
    expect(screen.queryByTestId('dj-pick')).toBeNull();
    act(() => socket.reply('dj:pick', { ok: true, data: {} }));
    expect(await screen.findByTestId('dj-pick')).toHaveTextContent('Neon Rain');
    expect(screen.getByText('You picked this one. Watch them guess.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByTestId('score-me')).toHaveTextContent('DJ');
  });

  it('drops the pick when the server chose instead, or when the song was replaced', async () => {
    const { socket } = renderGame(<App home={home} />, picking('me'));
    offer(socket);
    await userEvent.click(screen.getByRole('button', { name: /Neon Rain/ }));
    act(() => socket.reply('dj:pick', { ok: false, code: 'WRONG_PHASE' }));
    act(() => socket.receive('room:state', playing()));
    await waitFor(() => expect(screen.getByTestId('masked-title')).toBeInTheDocument());
    expect(screen.queryByTestId('dj-pick')).toBeNull();
    expect(screen.getByText('The game picked this one. Watch them guess.')).toBeInTheDocument();
  });

  it('says so when the time ran out and the game picked', () => {
    const { socket } = renderGame(<App home={home} />, picking('me'));
    offer(socket);
    act(() => socket.receive('room:state', playing()));
    expect(screen.getByText('The game picked this one. Watch them guess.')).toBeInTheDocument();
    expect(screen.queryByText(/You picked/)).toBeNull();
  });
});
