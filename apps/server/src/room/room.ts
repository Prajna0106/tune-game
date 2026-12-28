import {
  CHAT_MAX_LENGTH,
  CHAT_RATE_COUNT,
  CHAT_RATE_WINDOW_MS,
  DEFAULT_SETTINGS,
  REJOIN_GRACE_MS,
  type ErrorCode,
  type Settings,
} from '@tune/shared';
import { randomBytes } from 'node:crypto';
import type { Clock } from './clock';
import {
  broadcastState,
  checkPlaying,
  checkPreparing,
  closeRoom,
  onPlayersChanged,
} from './machine';
import { connectedPlayers, type Env, type Room, type ServerPlayer } from './model';
import { KeyedLimiter } from './rate-limit';
import { sanitizeText } from './text';
import { RoomTimers } from './timers';
import { toPublicState } from './public-state';

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
const fail = (code: ErrorCode): { ok: false; code: ErrorCode } => ({ ok: false, code });

export function newToken(): string {
  return randomBytes(16).toString('hex'); // 128 bits
}

function newPlayer(name: string, avatar: number, socketId: string): ServerPlayer {
  return {
    id: randomBytes(8).toString('hex'),
    sessionToken: newToken(),
    name,
    avatar,
    score: 0,
    streak: 0,
    connected: true,
    socketId,
  };
}

export function createRoom(env: Env, input: { name: string; avatar: number; socketId: string }): Result<{ room: Room; player: ServerPlayer }> {
  const name = sanitizeText(input.name);
  if (!name) return fail('NAME_INVALID');
  const player = newPlayer(name, input.avatar, input.socketId);
  const room: Room = {
    code: env.registry.generateCode(),
    hostId: player.id,
    settings: { ...DEFAULT_SETTINGS, packs: [...DEFAULT_SETTINGS.packs] },
    phase: 'lobby',
    players: new Map([[player.id, player]]),
    round: null,
    roundIndex: 0,
    queue: [],
    usedSongIds: new Set(),
    playedSongs: [],
    lastReveal: null,
    results: null,
    notice: null,
    prepareFailures: 0,
    kickedTokens: new Set(),
    chatLimiter: new KeyedLimiter(CHAT_RATE_COUNT, CHAT_RATE_WINDOW_MS),
    chatSeq: 0,
    timers: new RoomTimers(env.clock as Clock),
    closed: false,
  };
  env.registry.add(room);
  return { ok: true, data: { room, player } };
}

export type JoinOutcome = { player: ServerPlayer; rejoined: boolean; previousSocketId: string | null };

/** Join, or restore a seat when `sessionToken` matches one in this room. */
export function joinRoom(
  env: Env,
  room: Room,
  input: { name: string; avatar: number; sessionToken?: string; socketId: string },
): Result<JoinOutcome> {
  if (input.sessionToken) {
    if (room.kickedTokens.has(input.sessionToken)) return fail('KICKED');
    const seat = [...room.players.values()].find((p) => p.sessionToken === input.sessionToken);
    if (seat) {
      const previousSocketId = seat.socketId && seat.socketId !== input.socketId ? seat.socketId : null;
      room.timers.clearGrace(seat.id);
      seat.connected = true;
      seat.socketId = input.socketId;
      return { ok: true, data: { player: seat, rejoined: true, previousSocketId } };
    }
  }
  const name = sanitizeText(input.name);
  if (!name) return fail('NAME_INVALID');
  if (room.players.size >= room.settings.maxPlayers) return fail('ROOM_FULL');
  const player = newPlayer(name, input.avatar, input.socketId);
  room.players.set(player.id, player); // joins mid-game with 0 points
  return { ok: true, data: { player, rejoined: false, previousSocketId: null } };
}

/** Seat removed for good: leave, kick or grace expired. */
export function removeSeat(env: Env, room: Room, playerId: string): void {
  const player = room.players.get(playerId);
  if (!player || room.closed) return;
  room.timers.clearGrace(playerId);
  room.chatLimiter.delete(playerId);
  room.players.delete(playerId);
  env.net.detach(player);
  if (room.round) {
    room.round.ready.delete(playerId);
  }
  if (room.hostId === playerId) {
    const next = connectedPlayers(room)[0] ?? [...room.players.values()][0];
    if (next) room.hostId = next.id;
  }
  if (room.players.size === 0) {
    closeRoom(env, room);
    return;
  }
  broadcastState(env, room);
  onPlayersChanged(env, room);
}

/** The socket of this player dropped. The seat stays for REJOIN_GRACE_MS. */
export function markDisconnected(env: Env, room: Room, playerId: string): void {
  const player = room.players.get(playerId);
  if (!player || room.closed) return;
  player.connected = false;
  player.socketId = null;
  room.timers.setGrace(playerId, REJOIN_GRACE_MS, () => removeSeat(env, room, playerId));
  broadcastState(env, room);
  if (room.phase === 'preparing') checkPreparing(env, room, false);
  else if (room.phase === 'playing') checkPlaying(env, room);
}

export function kickPlayer(env: Env, room: Room, hostId: string, targetId: string): Result<null> {
  if (room.hostId !== hostId) return fail('NOT_ALLOWED');
  const target = room.players.get(targetId);
  if (!target || target.id === hostId) return fail('NOT_ALLOWED');
  room.kickedTokens.add(target.sessionToken);
  env.net.emitTo(target, 'room:kicked', undefined);
  removeSeat(env, room, target.id);
  return { ok: true, data: null };
}

export function updateSettings(room: Room, playerId: string, patch: Partial<Settings>): Result<null> {
  if (room.hostId !== playerId) return fail('NOT_ALLOWED');
  if (room.phase !== 'lobby') return fail('WRONG_PHASE');
  if (patch.mode === 'dj') return fail('NOT_ALLOWED'); // DJ mode is version 1
  if (patch.guessMode === 'titleArtist') return fail('NOT_ALLOWED'); // artist bonus is version 1
  if (patch.maxPlayers !== undefined && patch.maxPlayers < room.players.size) return fail('NOT_ALLOWED');
  room.settings = { ...room.settings, ...patch };
  return { ok: true, data: null };
}

export function markClip(env: Env, room: Room, playerId: string, roundId: string, kind: 'ready' | 'failed'): void {
  const round = room.round;
  if (!round || round.id !== roundId) return; // stale roundId: ignore
  if (room.phase !== 'preparing' && room.phase !== 'playing') return;
  if (kind === 'ready') {
    if (round.failed.has(playerId)) return;
    round.ready.add(playerId);
  } else {
    round.ready.delete(playerId);
    round.failed.add(playerId);
    if (room.phase === 'playing') round.failedLate.add(playerId); // cannot be used to dodge a miss
    // Their clip failed: they sit this song out. If it also failed for them mid-song the state tells them.
    const player = room.players.get(playerId);
    if (player) env.net.emitTo(player, 'room:state', toPublicState(room, playerId, env.clock.now()));
  }
  if (room.phase === 'preparing') checkPreparing(env, room, false);
  else checkPlaying(env, room);
}

/** Chat and guesses. Routing follows docs/ARCHITECTURE.md "Chat routing". */
export function handleChat(env: Env, room: Room, player: ServerPlayer, rawText: string): Result<null> {
  const now = env.clock.now();
  if (!room.chatLimiter.allow(player.id, now)) return fail('RATE_LIMITED');
  const text = sanitizeText(rawText);
  if (text.length === 0 || [...text].length > CHAT_MAX_LENGTH) return fail('BAD_PAYLOAD');

  const send = (to: ServerPlayer[], scope: 'all' | 'solved'): void => {
    room.chatSeq += 1;
    const message = { id: `${room.code}-${room.chatSeq}`, playerId: player.id, text, scope };
    for (const p of to) env.net.emitTo(p, 'chat:message', message);
  };

  const round = room.round;
  if (room.phase !== 'playing' || !round) {
    send(connectedPlayers(room), 'all');
    return { ok: true, data: null };
  }

  // Guesses are accepted from startAt until endAt, by server receive time.
  if (round.startAt === null || round.endAt === null || now < round.startAt || now > round.endAt) {
    return fail('WRONG_PHASE');
  }

  const solved = round.correct.has(player.id);
  if (solved || round.failed.has(player.id)) {
    // Only players who already got it see this. A failed-clip player can talk to them but never reads it.
    const audience = connectedPlayers(room).filter((p) => round.correct.has(p.id) || p.id === player.id);
    send(audience, 'solved');
    return { ok: true, data: null };
  }

  const result = env.logic.checkGuess(text, { title: round.song.title, aliases: round.song.aliases });
  if (result === 'wrong') {
    send(connectedPlayers(room), 'all');
  } else if (result === 'close') {
    send(connectedPlayers(room), 'all');
    env.net.emitTo(player, 'guess:result', { result: 'close' });
  } else {
    const timeLeftMs = Math.max(0, round.endAt - now);
    const points = env.logic.scoreGuess({
      timeLeftMs,
      totalTimeMs: room.settings.roundTimeMs,
      isFirst: round.correct.size === 0,
      correctInARow: player.streak + 1,
    });
    player.streak += 1;
    player.score += points;
    round.correct.set(player.id, { at: now, points });
    env.net.emitTo(player, 'guess:result', { result: 'correct', points, title: round.song.title });
    for (const p of connectedPlayers(room)) {
      env.net.emitTo(p, 'round:playerCorrect', { playerId: player.id, place: round.correct.size });
    }
    broadcastState(env, room); // live scores and the "got it" mark
    checkPlaying(env, room);
  }
  return { ok: true, data: null };
}
