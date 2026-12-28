import {
  JOIN_RATE_PER_IP,
  JOIN_RATE_WINDOW_MS,
  clientEventSchemas,
  type Ack,
  type ClientEventName,
  type ErrorCode,
} from '@tune/shared';
import { broadcastState, playAgain, startGame } from '../room/machine';
import type { Env, Room, ServerPlayer } from '../room/model';
import { toPublicState } from '../room/public-state';
import { KeyedLimiter } from '../room/rate-limit';
import {
  createRoom,
  handleChat,
  joinRoom,
  kickPlayer,
  markClip,
  markDisconnected,
  removeSeat,
  updateSettings,
} from '../room/room';
import type { GameServer, GameSocket } from './types';

type AckFn = (r: Ack<unknown>) => void;
type Seat = { room: Room; player: ServerPlayer };
type LooseSocket = { on(event: string, handler: (...args: unknown[]) => void): void };

const NAME_ISSUE = 'name';

export function registerHandlers(io: GameServer, env: Env): void {
  const joinLimiter = new KeyedLimiter(JOIN_RATE_PER_IP, JOIN_RATE_WINDOW_MS);

  io.on('connection', (socket: GameSocket) => {
    const loose = socket as unknown as LooseSocket;

    const seatOf = (): Seat | null => {
      const { roomCode, playerId } = socket.data;
      if (!roomCode || !playerId) return null;
      const room = env.registry.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || player.socketId !== socket.id) return null;
      return { room, player };
    };

    /** Register a handler. Payload and ack are untrusted; the schema runs first. */
    const on = (
      event: ClientEventName,
      run: (payload: unknown, ack: AckFn) => void | Promise<void>,
    ): void => {
      loose.on(event, (...args: unknown[]) => {
        const last = args[args.length - 1];
        const ack: AckFn = typeof last === 'function' ? (last as AckFn) : () => undefined;
        const raw = typeof args[0] === 'function' ? undefined : args[0];
        const parsed = clientEventSchemas[event].safeParse(raw);
        if (!parsed.success) {
          const nameIssue = parsed.error.issues.some((i) => i.path[0] === NAME_ISSUE);
          ack({ ok: false, code: nameIssue ? 'NAME_INVALID' : 'BAD_PAYLOAD' });
          return;
        }
        Promise.resolve(run(parsed.data, ack)).catch((err: unknown) => {
          console.error('handler error', event, err instanceof Error ? err.message : 'unknown');
          ack({ ok: false, code: 'BAD_PAYLOAD' });
        });
      });
    };

    const deny = (ack: AckFn, code: ErrorCode): void => ack({ ok: false, code });
    const okAck = (ack: AckFn, data: unknown = {}): void => ack({ ok: true, data });

    const bind = (room: Room, player: ServerPlayer): void => {
      socket.data.roomCode = room.code;
      socket.data.playerId = player.id;
    };

    on('clock:ping', (p, ack) => {
      okAck(ack, { serverTime: env.clock.now() });
      void p;
    });

    on('room:create', (p, ack) => {
      if (seatOf()) return deny(ack, 'NOT_ALLOWED');
      if (!joinLimiter.allow(socket.handshake.address, env.clock.now())) return deny(ack, 'RATE_LIMITED');
      const input = p as { name: string; avatar: number };
      const r = createRoom(env, { ...input, socketId: socket.id });
      if (!r.ok) return deny(ack, r.code);
      bind(r.data.room, r.data.player);
      okAck(ack, { code: r.data.room.code, playerId: r.data.player.id, sessionToken: r.data.player.sessionToken });
      broadcastState(env, r.data.room);
    });

    on('room:join', async (p, ack) => {
      if (seatOf()) return deny(ack, 'NOT_ALLOWED');
      if (!joinLimiter.allow(socket.handshake.address, env.clock.now())) return deny(ack, 'RATE_LIMITED');
      const input = p as { code: string; name: string; avatar: number; sessionToken?: string };
      const room = env.registry.get(input.code);
      if (!room) return deny(ack, 'ROOM_NOT_FOUND');
      const r = joinRoom(env, room, { ...input, socketId: socket.id });
      if (!r.ok) return deny(ack, r.code);
      const { player, rejoined, previousSocketId } = r.data;
      if (previousSocketId) {
        // The same seat on a new socket (second tab, refresh before the old one dropped): the old one is cut off.
        const old = io.sockets.sockets.get(previousSocketId);
        if (old) {
          delete old.data.roomCode;
          delete old.data.playerId;
          old.disconnect(true);
        }
      }
      bind(room, player);
      if (rejoined && room.round && (room.phase === 'preparing' || room.phase === 'playing')) {
        // A fresh signed URL: the old one may have expired.
        try {
          room.round.clipUrl = await env.clips.urlFor(room.round.song.clipKey, env.clock.now());
        } catch {
          /* keep the previous URL; the client will report clip:failed */
        }
      }
      okAck(ack, { playerId: player.id, sessionToken: player.sessionToken });
      env.net.emitTo(player, 'room:state', toPublicState(room, player.id, env.clock.now()));
      for (const other of room.players.values()) {
        if (other.id !== player.id) env.net.emitTo(other, 'room:state', toPublicState(room, other.id, env.clock.now()));
      }
    });

    on('room:leave', () => {
      const seat = seatOf();
      if (seat) removeSeat(env, seat.room, seat.player.id);
    });

    on('room:settings', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = updateSettings(seat.room, seat.player.id, p as Parameters<typeof updateSettings>[2]);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
      broadcastState(env, seat.room);
    });

    on('room:kick', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = kickPlayer(env, seat.room, seat.player.id, (p as { playerId: string }).playerId);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
    });

    on('game:start', (_p, ack) => {
      const seat = seatOf();
      if (!seat || seat.room.hostId !== seat.player.id) return deny(ack, 'NOT_ALLOWED');
      const code = startGame(env, seat.room);
      if (code) return deny(ack, code);
      okAck(ack);
    });

    on('game:again', (_p, ack) => {
      const seat = seatOf();
      if (!seat || seat.room.hostId !== seat.player.id) return deny(ack, 'NOT_ALLOWED');
      const code = playAgain(env, seat.room);
      if (code) return deny(ack, code);
      okAck(ack);
    });

    on('clip:ready', (p) => {
      const seat = seatOf();
      if (seat) markClip(env, seat.room, seat.player.id, (p as { roundId: string }).roundId, 'ready');
    });

    on('clip:failed', (p) => {
      const seat = seatOf();
      if (seat) markClip(env, seat.room, seat.player.id, (p as { roundId: string }).roundId, 'failed');
    });

    on('chat:send', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = handleChat(env, seat.room, seat.player, (p as { text: string }).text);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
    });

    // Version 1 features: accepted by the schema, not built yet.
    on('reaction:send', () => undefined);
    on('dj:pick', (_p, ack) => deny(ack, 'NOT_ALLOWED'));
    on('round:voteSkip', (_p, ack) => deny(ack, 'NOT_ALLOWED'));

    socket.on('disconnect', () => {
      const seat = seatOf();
      if (seat) markDisconnected(env, seat.room, seat.player.id);
    });
  });
}
