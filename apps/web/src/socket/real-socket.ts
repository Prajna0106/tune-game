import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@tune/shared';
import type { ConnectionStatus, GameSocket } from './game-socket';

const DEFAULT_SERVER_URL = 'http://localhost:3001';

type RawSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type LooseHandler = (...args: unknown[]) => void;
type LooseSocket = {
  on(event: string, handler: LooseHandler): void;
  off(event: string, handler: LooseHandler): void;
  emit(event: string, ...args: unknown[]): void;
};

/**
 * The server ends a connection on purpose only when another tab takes the seat, and socket.io does not try again
 * after that. A client that is too slow is cut off without a word, which looks like a lost connection.
 */
export function statusAfter(reason: Socket.DisconnectReason): ConnectionStatus {
  if (reason === 'io client disconnect') return 'disconnected';
  return reason === 'io server disconnect' ? 'replaced' : 'reconnecting';
}

export function createRealSocket(url: string = import.meta.env.VITE_SERVER_URL ?? DEFAULT_SERVER_URL): GameSocket {
  const raw: RawSocket = io(url, { autoConnect: false });
  // socket.io's own generics are awkward with a generic wrapper, so go through one narrow cast here.
  const loose = raw as unknown as LooseSocket;
  const listeners = new Set<(s: ConnectionStatus) => void>();
  const notify = (s: ConnectionStatus) => listeners.forEach((l) => l(s));

  raw.on('connect', () => notify('connected'));
  raw.on('disconnect', (reason) => notify(statusAfter(reason)));
  raw.io.on('reconnect_attempt', () => notify('reconnecting'));
  raw.on('connect_error', () => notify('reconnecting'));

  return {
    get connected() {
      return raw.connected;
    },
    connect: () => {
      raw.connect();
    },
    disconnect: () => {
      raw.disconnect();
    },
    on: (event, handler) => loose.on(event, handler as unknown as LooseHandler),
    off: (event, handler) => loose.off(event, handler as unknown as LooseHandler),
    emit: (event, ...args) => loose.emit(event, ...args),
    onConnection: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
