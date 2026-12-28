import type { ClientToServerEvents, ServerToClientEvents } from '@tune/shared';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

/** The only thing the UI knows about the network. Real and fake sockets both implement it. */
export interface GameSocket {
  readonly connected: boolean;
  connect(): void;
  disconnect(): void;
  on<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]): void;
  off<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]): void;
  emit<E extends keyof ClientToServerEvents>(event: E, ...args: Parameters<ClientToServerEvents[E]>): void;
  /** Called on connect, disconnect and while retrying. Returns an unsubscribe function. */
  onConnection(listener: (status: ConnectionStatus) => void): () => void;
}
