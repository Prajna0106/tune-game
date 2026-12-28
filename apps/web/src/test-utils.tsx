import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import {
  DEFAULT_SETTINGS,
  type Ack,
  type ClientToServerEvents,
  type PublicPlayer,
  type PublicRound,
  type PublicState,
  type SelfState,
  type ServerToClientEvents,
} from '@tune/shared';
import { App } from './components/App';
import { DialogHost } from './components/DialogHost';
import { FakeAudio } from './fake/fake-audio';
import { createMemoryStorage } from './fake/fake-env';
import type { ConnectionStatus, GameSocket } from './socket/game-socket';
import { memoryAddress } from './state/address';
import { GameProvider } from './state/GameProvider';
import { createGameClient, type GameClient } from './state/game-client';

type Handler = (...args: unknown[]) => void;

export type StubSocket = Omit<GameSocket, 'connected'> & {
  connected: boolean;
  sent: { event: string; args: unknown[] }[];
  receive<E extends keyof ServerToClientEvents>(event: E, ...args: Parameters<ServerToClientEvents[E]>): void;
  setStatus(status: ConnectionStatus): void;
  /** Answers the latest event of this name. */
  reply(event: keyof ClientToServerEvents, ack: Ack<unknown>): void;
};

export function createStubSocket(): StubSocket {
  const handlers = new Map<string, Set<Handler>>();
  const listeners = new Set<(s: ConnectionStatus) => void>();
  const sent: StubSocket['sent'] = [];
  const socket: StubSocket = {
    connected: false,
    sent,
    connect() {},
    disconnect() {},
    on: (e, h) => void handlers.set(e, (handlers.get(e) ?? new Set()).add(h as unknown as Handler)),
    off: (e, h) => void handlers.get(e)?.delete(h as unknown as Handler),
    emit: (event: keyof ClientToServerEvents, ...args: unknown[]) => void sent.push({ event, args }),
    onConnection: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    receive: (e, ...args) => handlers.get(e)?.forEach((h) => h(...(args as unknown[]))),
    setStatus: (s) => listeners.forEach((l) => l(s)),
    reply: (event, ack) => {
      const last = [...sent].reverse().find((s) => s.event === event);
      (last?.args.at(-1) as (r: Ack<unknown>) => void)(ack);
    },
  } as StubSocket;
  return socket;
}

export function makePlayer(id: string, extra: Partial<PublicPlayer> = {}): PublicPlayer {
  return {
    id,
    name: id[0]?.toUpperCase() + id.slice(1),
    avatar: 0,
    score: 0,
    streak: 0,
    connected: true,
    isHost: false,
    isDj: false,
    correct: false,
    kickVotes: 0,
    ...extra,
  };
}

export function makeSelf(extra: Partial<SelfState> = {}): SelfState {
  return { playerId: 'me', correct: null, artist: null, clipFailed: false, knowsAnswer: false, votedSkip: false, votedKick: [], ...extra };
}

export function makeRound(extra: Partial<PublicRound> = {}): PublicRound {
  return {
    roundId: 'r1',
    index: 1,
    total: 5,
    startAt: null,
    endAt: null,
    mask: null,
    language: null,
    decade: null,
    djId: null,
    skipVotes: 0,
    ...extra,
  };
}

export function makeRoom(over: Partial<PublicState> = {}): PublicState {
  return {
    code: 'ABC234',
    hostId: 'me',
    settings: { ...DEFAULT_SETTINGS },
    phase: 'lobby',
    players: [makePlayer('me', { isHost: true }), makePlayer('ravi')],
    round: null,
    picking: null,
    lobby: { packs: [{ id: 'hindi', count: 12 }, { id: '2010s', count: 8 }], available: 20, needed: 10 },
    votesNeeded: 2,
    kickVotesNeeded: 2,
    reveal: null,
    results: null,
    you: makeSelf(),
    notice: null,
    serverTime: Date.now(),
    ...over,
  };
}

export type Harness = { client: GameClient; socket: StubSocket; audio: FakeAudio };

export function renderGame(ui: ReactElement, room?: PublicState): Harness & ReturnType<typeof render> {
  const socket = createStubSocket();
  socket.connected = true;
  const audio = new FakeAudio();
  const client = createGameClient({ socket, audio, storage: createMemoryStorage(), address: memoryAddress() });
  if (room) client.store.dispatch({ type: 'roomState', state: room });
  client.store.dispatch({ type: 'conn', status: 'connected' });
  const view = render(
    <GameProvider client={client}>
      {ui}
      {ui.type === App ? null : <DialogHost />}
    </GameProvider>,
  );
  return { client, socket, audio, ...view };
}
