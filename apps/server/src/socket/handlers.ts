import {
  EVENT_RATE_COUNT,
  EVENT_RATE_WINDOW_MS,
  JOIN_RATE_PER_IP,
  JOIN_RATE_WINDOW_MS,
  REJOIN_RATE_PER_IP,
  REPORT_RATE_COUNT,
  REPORT_RATE_WINDOW_MS,
  clientEventSchemas,
  type Ack,
  type ClientEventName,
  type ErrorCode,
  type ReportPayload,
  type Settings,
} from '@tune/shared';
import { logFailure } from '../room/log';
import { handleChat, handleReaction } from '../room/chat';
import { broadcastState, pickSong, playAgain, sendChoices, startGame } from '../room/machine';
import type { Env, Room, ServerPlayer } from '../room/model';
import { KeyedLimiter, SlidingWindow } from '../room/rate-limit';
import {
  buildReport,
  createRoom,
  joinRoom,
  kickPlayer,
  markClip,
  markDisconnected,
  removeSeat,
  seatByToken,
  settleRoom,
  updateSettings,
  voteKick,
  voteSkip,
} from '../room/room';
import { clientAddress } from './net';
import type { GameServer, GameSocket } from './types';

type AckFn = (r: Ack<unknown>) => void;
type Seat = { room: Room; player: ServerPlayer };
type LooseSocket = { on(event: string, handler: (...args: unknown[]) => void): void };

const NAME_ISSUE = 'name';

export function registerHandlers(io: GameServer, env: Env, options: { trustProxy: boolean }): void {
  // Per address, not per seat or socket: joining again does not reset them.
  const joinLimiter = new KeyedLimiter(JOIN_RATE_PER_IP, JOIN_RATE_WINDOW_MS);
  const rejoinLimiter = new KeyedLimiter(REJOIN_RATE_PER_IP, JOIN_RATE_WINDOW_MS);
  const reportLimiter = new KeyedLimiter(REPORT_RATE_COUNT, REPORT_RATE_WINDOW_MS);

  io.on('connection', (socket: GameSocket) => {
    const loose = socket as unknown as LooseSocket;
    const address = clientAddress(socket.handshake, options.trustProxy);
    const events = new SlidingWindow(EVENT_RATE_COUNT, EVENT_RATE_WINDOW_MS);

    const seatOf = (): Seat | null => {
      const { roomCode, playerId } = socket.data;
      if (!roomCode || !playerId) return null;
      const room = env.registry.get(roomCode);
      const player = room?.players.get(playerId);
      if (!room || !player || player.socketId !== socket.id) return null;
      return { room, player };
    };

    /** Register a handler. Payload and ack are untrusted; the rate limit and the schema run first. */
    const on = (
      event: ClientEventName,
      run: (payload: unknown, ack: AckFn) => void | Promise<void>,
    ): void => {
      loose.on(event, (...args: unknown[]) => {
        const last = args[args.length - 1];
        const ack: AckFn = typeof last === 'function' ? (last as AckFn) : () => undefined;
        const failed = (err: unknown): void => {
          logFailure(event, err);
          ack({ ok: false, code: 'BAD_PAYLOAD' });
        };
        if (!events.allow(env.clock.now())) return deny(ack, 'RATE_LIMITED');
        const raw = typeof args[0] === 'function' ? undefined : args[0];
        const parsed = clientEventSchemas[event].safeParse(raw);
        if (!parsed.success) {
          const nameIssue = parsed.error.issues.some((i) => i.path[0] === NAME_ISSUE);
          ack({ ok: false, code: nameIssue ? 'NAME_INVALID' : 'BAD_PAYLOAD' });
          return;
        }
        try {
          run(parsed.data, ack)?.catch(failed);
        } catch (err) {
          failed(err);
        }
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
      if (!joinLimiter.allow(address, env.clock.now())) return deny(ack, 'RATE_LIMITED');
      const input = p as { name: string; avatar: number; clientId?: string };
      const r = createRoom(env, { ...input, socketId: socket.id, address });
      if (!r.ok) return deny(ack, r.code);
      bind(r.data.room, r.data.player);
      okAck(ack, { code: r.data.room.code, playerId: r.data.player.id, sessionToken: r.data.player.sessionToken });
      broadcastState(env, r.data.room);
    });

    on('room:join', async (p, ack) => {
      if (seatOf()) return deny(ack, 'NOT_ALLOWED');
      const input = p as { code: string; name: string; avatar: number; sessionToken?: string; clientId?: string };
      const room = env.registry.get(input.code);
      // Coming back to a seat has its own, higher limit. A wrong token counts like any join, so it cannot be guessed.
      const returning = room !== undefined && seatByToken(room, input.sessionToken) !== undefined;
      if (!(returning ? rejoinLimiter : joinLimiter).allow(address, env.clock.now())) return deny(ack, 'RATE_LIMITED');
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
      broadcastState(env, room);
      sendChoices(env, room, player); // only if this is the DJ, back while picking
      settleRoom(env, room); // earlier votes count again, and a game that was waiting for someone goes on
    });

    on('room:leave', () => {
      const seat = seatOf();
      if (seat) removeSeat(env, seat.room, seat.player.id);
    });

    on('room:settings', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = updateSettings(env, seat.room, seat.player.id, p as Partial<Settings>);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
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

    on('reaction:send', (p) => {
      const seat = seatOf();
      if (seat) handleReaction(env, seat.room, seat.player, (p as { emoji: string }).emoji);
    });

    on('dj:pick', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const code = pickSong(env, seat.room, seat.player.id, (p as { choice: number }).choice);
      if (code) return deny(ack, code);
      okAck(ack);
    });

    on('round:voteSkip', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = voteSkip(env, seat.room, seat.player.id, (p as { roundId: string }).roundId);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
    });

    on('room:voteKick', (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const r = voteKick(env, seat.room, seat.player.id, (p as { playerId: string }).playerId);
      if (!r.ok) return deny(ack, r.code);
      okAck(ack);
    });

    on('report:send', async (p, ack) => {
      const seat = seatOf();
      if (!seat) return deny(ack, 'NOT_ALLOWED');
      const now = env.clock.now();
      const report = buildReport(seat.room, seat.player.id, p as ReportPayload);
      if (!report) return deny(ack, 'NOT_ALLOWED');
      if (!reportLimiter.allow(address, now)) return deny(ack, 'RATE_LIMITED');
      await env.reports.add(report, now);
      okAck(ack);
    });

    socket.on('disconnect', () => {
      try {
        const seat = seatOf();
        if (seat) markDisconnected(env, seat.room, seat.player.id);
      } catch (err) {
        logFailure('disconnect', err);
      }
    });
  });
}
