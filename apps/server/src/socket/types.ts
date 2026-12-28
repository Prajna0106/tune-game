import type { ClientToServerEvents, ServerToClientEvents } from '@tune/shared';
import type { Server, Socket } from 'socket.io';

export type SocketData = { roomCode?: string; playerId?: string };
export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
