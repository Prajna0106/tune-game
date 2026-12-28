import type { ServerEventName, ServerToClientEvents } from '@tune/shared';
import type { Net, ServerPlayer } from '../room/model';
import type { GameServer } from './types';

type LooseSocket = { emit(event: string, payload?: unknown): void; data: { roomCode?: string; playerId?: string } };

export function createNet(io: GameServer): Net {
  const socketOf = (p: ServerPlayer): LooseSocket | undefined =>
    p.socketId ? (io.sockets.sockets.get(p.socketId) as unknown as LooseSocket | undefined) : undefined;
  return {
    emitTo<E extends ServerEventName>(
      player: ServerPlayer,
      event: E,
      payload: Parameters<ServerToClientEvents[E]>[0],
    ): void {
      socketOf(player)?.emit(event, payload);
    },
    detach(player) {
      const s = socketOf(player);
      if (s) {
        delete s.data.roomCode;
        delete s.data.playerId;
      }
      player.socketId = null;
    },
  };
}
