import {
  CHAT_RATE_COUNT,
  CHAT_RATE_WINDOW_MS,
  DEFAULT_SETTINGS,
  LATE_CLIP_FAIL_MS,
  MAX_ROOMS,
  MAX_ROOMS_PER_ADDRESS,
  REACTION_RATE_COUNT,
  REACTION_RATE_WINDOW_MS,
  REJOIN_GRACE_MS,
  maskProfanity,
  type ErrorCode,
  type ReportPayload,
  type Settings,
} from '@tune/shared';
import { randomBytes } from 'node:crypto';
import type { NewReport } from '../reports/types';
import {
  broadcastState,
  checkPlaying,
  checkPreparing,
  failRoom,
  onPlayersChanged,
  touchLobby,
} from './machine';
import { browserKnows, connectedPlayers, countVotes, kickVotesNeeded, type Env, type Room, type ServerPlayer } from './model';
import { KeyedLimiter } from './rate-limit';
import { sanitizeText } from './text';
import { RoomTimers } from './timers';
import { toPublicState } from './public-state';

export type Result<T> = { ok: true; data: T } | { ok: false; code: ErrorCode };
export const fail = (code: ErrorCode): { ok: false; code: ErrorCode } => ({ ok: false, code });

export function newToken(): string {
  return randomBytes(16).toString('hex'); // 128 bits
}

type SeatInput = { name: string; avatar: number; clientId?: string; socketId: string };

/** null when nothing is left of the name after cleaning. */
function newPlayer(input: SeatInput): ServerPlayer | null {
  const name = maskProfanity(sanitizeText(input.name));
  if (!name) return null;
  return {
    id: randomBytes(8).toString('hex'),
    sessionToken: newToken(),
    clientId: input.clientId ?? null,
    name,
    avatar: input.avatar,
    score: 0,
    streak: 0,
    connected: true,
    disconnectedAt: null,
    socketId: input.socketId,
    kickVotes: new Set(),
  };
}

export function createRoom(env: Env, input: SeatInput & { address: string }): Result<{ room: Room; player: ServerPlayer }> {
  if (env.registry.size() >= MAX_ROOMS) return fail('SERVER_FULL');
  // Counted from the open rooms themselves, so nothing has to be released when one closes.
  const fromHere = env.registry.all().filter((r) => r.createdFrom === input.address).length;
  if (fromHere >= MAX_ROOMS_PER_ADDRESS) return fail('SERVER_FULL');
  const player = newPlayer(input);
  if (!player) return fail('NAME_INVALID');
  const room: Room = {
    code: env.registry.generateCode(),
    createdFrom: input.address,
    hostId: player.id,
    settings: { ...DEFAULT_SETTINGS, packs: [...DEFAULT_SETTINGS.packs] },
    phase: 'lobby',
    players: new Map([[player.id, player]]),
    round: null,
    picking: null,
    roundIndex: 0,
    queue: [],
    turns: null,
    paused: false,
    usedSongIds: new Set(),
    gameSongIds: new Set(),
    playedSongs: [],
    lastReveal: null,
    results: null,
    notice: null,
    prepareFailures: 0,
    kickedTokens: new Set(),
    kickedClients: new Set(),
    chatLimiter: new KeyedLimiter(CHAT_RATE_COUNT, CHAT_RATE_WINDOW_MS),
    reactionLimiter: new KeyedLimiter(REACTION_RATE_COUNT, REACTION_RATE_WINDOW_MS),
    chatSeq: 0,
    timers: new RoomTimers(env.clock, (err) => failRoom(env, room, err)),
    closed: false,
  };
  env.registry.add(room);
  touchLobby(env, room);
  return { ok: true, data: { room, player } };
}

/** The seat this token belongs to, if it is still held. */
export function seatByToken(room: Room, token: string | undefined): ServerPlayer | undefined {
  return token === undefined ? undefined : [...room.players.values()].find((p) => p.sessionToken === token);
}

export type JoinOutcome = { player: ServerPlayer; rejoined: boolean; previousSocketId: string | null };

/** Join, or restore a seat when `sessionToken` matches one in this room. */
export function joinRoom(
  env: Env,
  room: Room,
  input: SeatInput & { sessionToken?: string },
): Result<JoinOutcome> {
  if (input.sessionToken && room.kickedTokens.has(input.sessionToken)) return fail('KICKED');
  const seat = seatByToken(room, input.sessionToken);
  if (seat) {
    const previousSocketId = seat.socketId && seat.socketId !== input.socketId ? seat.socketId : null;
    room.timers.clearGrace(seat.id);
    seat.connected = true;
    seat.disconnectedAt = null;
    seat.socketId = input.socketId;
    touchLobby(env, room);
    return { ok: true, data: { player: seat, rejoined: true, previousSocketId } };
  }
  if (input.clientId && room.kickedClients.has(input.clientId)) return fail('KICKED');
  const player = newPlayer(input);
  if (!player) return fail('NAME_INVALID');
  if (room.players.size >= room.settings.maxPlayers) return fail('ROOM_FULL');
  const { round } = room;
  const inSong = room.phase === 'preparing' || room.phase === 'playing';
  if (inSong && round && player.clientId && browserKnows(room, round, player.clientId)) round.knowing.add(player.id);
  room.players.set(player.id, player); // joins mid-game with 0 points
  touchLobby(env, room);
  return { ok: true, data: { player, rejoined: false, previousSocketId: null } };
}

/** Seat removed for good: leave, kick or grace expired. */
export function removeSeat(env: Env, room: Room, playerId: string): void {
  const player = room.players.get(playerId);
  if (!player || room.closed) return;
  room.timers.clearGrace(playerId);
  room.chatLimiter.delete(playerId);
  room.reactionLimiter.delete(playerId);
  room.players.delete(playerId);
  env.net.detach(player);
  if (room.round) {
    room.round.ready.delete(playerId);
    const knows = room.round.correct.has(playerId) || room.round.djId === playerId;
    if (knows && player.clientId) room.round.knowingClients.add(player.clientId);
  }
  if (room.hostId === playerId) {
    const next = connectedPlayers(room)[0] ?? [...room.players.values()][0];
    if (next) room.hostId = next.id;
  }
  broadcastState(env, room);
  settleRoom(env, room);
}

/**
 * Call after anything that changes who is connected or who voted. Fewer connected players means fewer
 * votes are needed, so a vote can pass without a new one. Then the phase may move on.
 */
export function settleRoom(env: Env, room: Room): void {
  const needed = kickVotesNeeded(room);
  const votedOut = [...room.players.values()].find((p) => countVotes(room, p.kickVotes) >= needed);
  if (votedOut) banPlayer(env, room, votedOut); // settles again without this player
  else onPlayersChanged(env, room);
}

/** The socket of this player dropped. The seat stays for REJOIN_GRACE_MS. */
export function markDisconnected(env: Env, room: Room, playerId: string): void {
  const player = room.players.get(playerId);
  if (!player || room.closed) return;
  player.connected = false;
  player.disconnectedAt = env.clock.now();
  player.socketId = null;
  room.timers.setGrace(playerId, REJOIN_GRACE_MS, () => removeSeat(env, room, playerId));
  broadcastState(env, room);
  settleRoom(env, room);
}

/** Remove a player and keep their session token and browser out of this room. */
function banPlayer(env: Env, room: Room, target: ServerPlayer): void {
  room.kickedTokens.add(target.sessionToken);
  if (target.clientId) room.kickedClients.add(target.clientId);
  env.net.emitTo(target, 'room:kicked', undefined);
  removeSeat(env, room, target.id);
}

export function kickPlayer(env: Env, room: Room, hostId: string, targetId: string): Result<null> {
  if (room.hostId !== hostId) return fail('NOT_ALLOWED');
  const target = room.players.get(targetId);
  if (!target || target.id === hostId) return fail('NOT_ALLOWED');
  banPlayer(env, room, target);
  return { ok: true, data: null };
}

export function voteKick(env: Env, room: Room, voterId: string, targetId: string): Result<null> {
  const target = room.players.get(targetId);
  if (!target || targetId === voterId) return fail('NOT_ALLOWED');
  if (target.kickVotes.has(voterId)) return { ok: true, data: null }; // nothing changes, so nothing is sent
  target.kickVotes.add(voterId);
  broadcastState(env, room);
  settleRoom(env, room);
  return { ok: true, data: null };
}

export function voteSkip(env: Env, room: Room, playerId: string, roundId: string): Result<null> {
  const round = room.round;
  if (room.phase !== 'playing' || round?.id !== roundId) return fail('WRONG_PHASE');
  if (round.skipVotes.has(playerId)) return { ok: true, data: null };
  round.skipVotes.add(playerId);
  broadcastState(env, room);
  checkPlaying(env, room);
  return { ok: true, data: null };
}

/**
 * null when this player may not report this. The name or title is looked up here, so a report cannot carry text
 * from the client.
 */
export function buildReport(room: Room, reporterId: string, report: ReportPayload): NewReport | null {
  if (report.kind === 'player') {
    const target = room.players.get(report.playerId);
    if (!target || target.id === reporterId) return null;
    return { roomCode: room.code, subject: target.name, kind: 'player', reason: report.reason, songId: null };
  }
  const song = room.playedSongs.find((s) => s.id === report.songId); // revealed in this game
  if (!song) return null;
  return { roomCode: room.code, subject: song.title, kind: 'song', reason: report.reason, songId: song.id };
}

export function updateSettings(env: Env, room: Room, playerId: string, patch: Partial<Settings>): Result<null> {
  if (room.hostId !== playerId) return fail('NOT_ALLOWED');
  if (room.phase !== 'lobby') return fail('WRONG_PHASE');
  if (patch.maxPlayers !== undefined && patch.maxPlayers < room.players.size) return fail('NOT_ALLOWED');
  const next = { ...room.settings, ...patch };
  if (JSON.stringify(next) === JSON.stringify(room.settings)) return { ok: true, data: null }; // nothing to tell anyone
  room.settings = next;
  touchLobby(env, room);
  broadcastState(env, room);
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
    if (round.failed.has(playerId)) return;
    // It had loaded, or they waited to see how the song goes: this cannot dodge a miss.
    const tooLate = round.startAt !== null && env.clock.now() > round.startAt + LATE_CLIP_FAIL_MS;
    if (round.ready.delete(playerId) || tooLate) round.failedLate.add(playerId);
    round.failed.add(playerId);
    // Their clip failed: they sit this song out. If it also failed for them mid-song the state tells them.
    const player = room.players.get(playerId);
    if (player) env.net.emitTo(player, 'room:state', toPublicState(env, room, playerId));
  }
  if (room.phase === 'preparing') checkPreparing(env, room, false);
  else checkPlaying(env, room);
}
