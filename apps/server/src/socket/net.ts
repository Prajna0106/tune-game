import { SOCKET_MAX_BACKLOG_BYTES, type ServerEventName, type ServerToClientEvents } from '@tune/shared';
import { addressKey } from '../address';
import type { IncomingHttpHeaders } from 'node:http';
import type { Net, ServerPlayer } from '../room/model';
import type { GameServer, GameSocket } from './types';

type LooseSocket = { emit(event: string, payload?: unknown): void; data: { roomCode?: string; playerId?: string } };

type Connection = GameSocket['conn'];
type Packet = { data?: unknown };

/**
 * What every limit per address counts by. Behind our own proxy that is the last address in x-forwarded-for, the one
 * the proxy added itself. Anything before it was sent by the client and can be made up.
 */
export function clientAddress(from: { address: string; headers: IncomingHttpHeaders }, trustProxy: boolean): string {
  const forwarded = trustProxy ? from.headers['x-forwarded-for'] : undefined;
  return addressKey(forwarded?.toString().split(',').at(-1)?.trim() || from.address);
}

/** Open connections per address. Counted on the connection itself, so every way of closing releases it. */
export class ConnectionCounter {
  private readonly open = new Map<string, number>();

  count(address: string): number {
    return this.open.get(address) ?? 0;
  }

  add(address: string, conn: Connection): void {
    this.open.set(address, this.count(address) + 1);
    conn.once('close', () => {
      const left = this.count(address) - 1;
      if (left > 0) this.open.set(address, left);
      else this.open.delete(address);
    });
  }
}

/** A polite close waits up to 30 s for an answer from a client that does not read, with its data in memory. */
function cutOff(conn: Connection): void {
  const { socket } = conn.transport as unknown as { socket?: { terminate?: () => void } }; // set for WebSocket only
  conn.close(true);
  socket?.terminate?.();
}

/**
 * Cut off a client that stops reading. Packets the transport cannot take yet wait in memory; this adds them up
 * until they are handed over. One more batch, never larger than the limit, can be on its way in the transport.
 */
export function limitBacklog(conn: Connection): void {
  let waiting = 0;
  let closing = false;
  conn.on('packetCreate', (packet: Packet) => {
    waiting += typeof packet.data === 'string' ? Buffer.byteLength(packet.data) : 0;
    if (waiting <= SOCKET_MAX_BACKLOG_BYTES || closing) return;
    closing = true;
    // Not in the middle of a broadcast: closing marks the player as disconnected, which changes the room.
    queueMicrotask(() => cutOff(conn));
  });
  conn.on('flush', () => {
    waiting = 0;
  });
}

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
