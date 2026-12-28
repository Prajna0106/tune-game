import {
  FINISHED_ROOM_TTL_MS,
  HINT_STAGE_FRACTIONS,
  MAX_PREPARE_FAILURES,
  MIN_PLAYERS,
  PREPARING_MS,
  REVEAL_MS,
  START_LEAD_MS,
  type ErrorCode,
  type Phase,
  type Song,
} from '@tune/shared';
import { randomBytes } from 'node:crypto';
import { toPublicState } from './public-state';
import { connectedPlayers, eligiblePlayers, isInGame, revealSong, type Env, type Room, type ServerRound } from './model';

/**
 * The ONLY place where `room.phase` is assigned. Handlers call the functions exported here.
 * Every phase change clears the phase timers of the room first.
 */
function setPhase(room: Room, phase: Phase): void {
  room.timers.clearPhase();
  room.phase = phase;
}

export function broadcastState(env: Env, room: Room): void {
  const now = env.clock.now();
  for (const p of connectedPlayers(room)) env.net.emitTo(p, 'room:state', toPublicState(room, p.id, now));
}

function broadcast<E extends Parameters<Env['net']['emitTo']>[1]>(
  env: Env,
  room: Room,
  event: E,
  payload: Parameters<Env['net']['emitTo']>[2],
): void {
  for (const p of connectedPlayers(room)) env.net.emitTo(p, event, payload as never);
}

function newId(): string {
  return randomBytes(9).toString('base64url');
}

// ---- lobby -> game ----

export function startGame(env: Env, room: Room): ErrorCode | null {
  if (room.phase !== 'lobby') return 'WRONG_PHASE';
  if (connectedPlayers(room).length < MIN_PLAYERS) return 'NOT_ALLOWED';
  const { packs, songCount } = room.settings;
  const now = env.clock.now();
  if (env.songs.count(packs, now, room.usedSongIds) < songCount) {
    // No repeats until the packs run out: start over when too few unused songs remain.
    room.usedSongIds.clear();
    if (env.songs.count(packs, now) < songCount) return 'TOO_FEW_SONGS';
  }
  const queue = env.songs.pick(packs, songCount, now, room.usedSongIds, env.random);
  if (queue.length < songCount) return 'TOO_FEW_SONGS';

  for (const p of room.players.values()) {
    p.score = 0;
    p.streak = 0;
  }
  room.queue = queue;
  for (const s of queue) room.usedSongIds.add(s.id);
  room.roundIndex = 0;
  room.playedSongs = [];
  room.lastReveal = null;
  room.results = null;
  room.notice = null;
  room.prepareFailures = 0;
  enterPreparing(env, room);
  return null;
}

export function playAgain(env: Env, room: Room): ErrorCode | null {
  if (room.phase !== 'finished') return 'WRONG_PHASE';
  returnToLobby(env, room, null);
  return null;
}

function returnToLobby(env: Env, room: Room, notice: ErrorCode | null): void {
  setPhase(room, 'lobby');
  room.round = null;
  room.queue = [];
  room.playedSongs = [];
  room.roundIndex = 0;
  room.lastReveal = null;
  room.results = null;
  room.notice = notice;
  room.prepareFailures = 0;
  for (const p of room.players.values()) {
    p.score = 0;
    p.streak = 0;
  }
  broadcastState(env, room);
}

// ---- preparing ----

function enterPreparing(env: Env, room: Room): void {
  const song = room.queue[room.roundIndex];
  if (!song) {
    enterFinished(env, room);
    return;
  }
  setPhase(room, 'preparing');
  const round: ServerRound = {
    id: newId(),
    song,
    index: room.roundIndex,
    clipUrl: null,
    startAt: null,
    endAt: null,
    correct: new Map(),
    ready: new Set(),
    failed: new Set(),
    failedLate: new Set(),
    hintPlan: env.logic.createHintPlan(song.title, env.random),
    mask: null,
    decade: null,
  };
  room.round = round;
  room.timers.setPhase('phase', PREPARING_MS, () => checkPreparing(env, room, true));
  broadcastState(env, room);

  env.clips.urlFor(song.clipKey, env.clock.now()).then(
    (url) => {
      if (room.closed || room.round !== round || room.phase !== 'preparing') return;
      round.clipUrl = url;
      broadcast(env, room, 'round:prepare', { roundId: round.id, clipUrl: url });
    },
    () => {
      if (room.closed || room.round !== round || room.phase !== 'preparing') return;
      replaceSong(env, room);
    },
  );
}

/** Called when a player sent clip:ready or clip:failed, left, or the preparing timer ran out. */
export function checkPreparing(env: Env, room: Room, timedOut: boolean): void {
  const round = room.round;
  if (room.phase !== 'preparing' || !round) return;
  const connected = connectedPlayers(room);
  const allResolved =
    connected.length > 0 && connected.every((p) => round.ready.has(p.id) || round.failed.has(p.id));
  if (!timedOut && !allResolved) return;
  const anyReady = connected.some((p) => round.ready.has(p.id));
  if (anyReady) enterPlaying(env, room);
  else if (timedOut || allResolved) replaceSong(env, room);
}

/** Nobody could load the clip: use another song. It does not count toward the game. */
function replaceSong(env: Env, room: Room): void {
  room.prepareFailures += 1;
  if (room.prepareFailures >= MAX_PREPARE_FAILURES) {
    returnToLobby(env, room, 'CLIPS_FAILED');
    return;
  }
  const replacement: Song | undefined = env.songs.pick(
    room.settings.packs,
    1,
    env.clock.now(),
    room.usedSongIds,
    env.random,
  )[0];
  if (!replacement) {
    returnToLobby(env, room, 'CLIPS_FAILED');
    return;
  }
  room.usedSongIds.add(replacement.id);
  room.queue[room.roundIndex] = replacement;
  enterPreparing(env, room);
}

// ---- playing ----

function enterPlaying(env: Env, room: Room): void {
  const round = room.round;
  if (!round) return;
  setPhase(room, 'playing');
  room.prepareFailures = 0;
  const now = env.clock.now();
  const total = room.settings.roundTimeMs;
  round.startAt = now + START_LEAD_MS;
  round.endAt = round.startAt + total;
  round.decade = env.logic.decadeLabel(round.song.year);
  round.mask = env.logic.maskAt(round.song.title, round.hintPlan, 0, total, room.settings.hints);

  room.timers.setPhase('end', round.endAt - now, () => enterReveal(env, room));
  if (room.settings.hints) {
    HINT_STAGE_FRACTIONS.forEach((fraction, i) => {
      room.timers.setPhase(`hint${i}`, round.startAt! + fraction * total - now, () => sendHint(env, room, fraction));
    });
  }

  broadcastState(env, room);
  broadcast(env, room, 'round:start', {
    roundId: round.id,
    startAt: round.startAt,
    endAt: round.endAt,
    mask: round.mask,
    language: round.song.language,
    decade: round.decade,
  });
}

function sendHint(env: Env, room: Room, fraction: number): void {
  const round = room.round;
  if (room.phase !== 'playing' || !round) return;
  const total = room.settings.roundTimeMs;
  const mask = env.logic.maskAt(round.song.title, round.hintPlan, fraction * total, total, true);
  if (!mask) return;
  round.mask = mask;
  broadcast(env, room, 'round:hint', { roundId: round.id, mask });
}

/** Called after a correct guess, a disconnect or a clip failure while playing. */
export function checkPlaying(env: Env, room: Room): void {
  const round = room.round;
  if (room.phase !== 'playing' || !round) return;
  const eligible = eligiblePlayers(room);
  if (eligible.length === 0) {
    if (round.correct.size > 0) enterReveal(env, room);
    else if (connectedPlayers(room).length > 0) replaceSong(env, room); // clip failed for everyone
    return;
  }
  if (eligible.every((p) => round.correct.has(p.id))) enterReveal(env, room);
}

// ---- reveal ----

function enterReveal(env: Env, room: Room): void {
  const round = room.round;
  if (!round) return;
  setPhase(room, 'reveal');
  // Missing a song resets the streak. A clip failure before the song starts keeps it.
  for (const p of room.players.values()) {
    if (!round.correct.has(p.id) && (!round.failed.has(p.id) || round.failedLate.has(p.id))) p.streak = 0;
  }
  const nextAt = env.clock.now() + REVEAL_MS;
  const scores = [...room.players.values()].map((p) => ({
    playerId: p.id,
    points: round.correct.get(p.id)?.points ?? 0,
    total: p.score,
  }));
  const song = revealSong(round.song);
  room.lastReveal = { song, scores, nextAt };
  room.playedSongs.push(round.song);
  room.timers.setPhase('next', REVEAL_MS, () => {
    room.roundIndex += 1;
    if (room.roundIndex >= room.queue.length) enterFinished(env, room);
    else enterPreparing(env, room);
  });
  // round:end goes first: the answer is revealed by this event, then the state follows.
  broadcast(env, room, 'round:end', { song, scores, nextAt });
  broadcastState(env, room);
}

// ---- finished ----

function enterFinished(env: Env, room: Room): void {
  setPhase(room, 'finished');
  const ranking = env.logic
    .rankPlayers([...room.players.values()].map((p) => ({ id: p.id, score: p.score, name: p.name, avatar: p.avatar })))
    .map((p) => ({ playerId: p.id, name: p.name, avatar: p.avatar, score: p.score, rank: p.rank }));
  const songs = room.playedSongs.map(revealSong);
  room.results = { ranking, songs };
  room.timers.setPhase('ttl', FINISHED_ROOM_TTL_MS, () => closeRoom(env, room));
  broadcast(env, room, 'game:end', { ranking, songs });
  broadcastState(env, room);
}

// ---- seats ----

/** Call after a seat was removed (leave, kick, grace expired) or a player disconnected. */
export function onPlayersChanged(env: Env, room: Room): void {
  if (room.closed) return;
  if (room.players.size === 0) {
    closeRoom(env, room);
    return;
  }
  if (isInGame(room) && room.players.size < MIN_PLAYERS) {
    enterFinished(env, room);
    return;
  }
  if (room.phase === 'preparing') checkPreparing(env, room, false);
  else if (room.phase === 'playing') checkPlaying(env, room);
}

export function closeRoom(env: Env, room: Room): void {
  if (room.closed) return;
  room.closed = true;
  room.timers.clearAll();
  for (const p of room.players.values()) env.net.detach(p);
  room.players.clear();
  env.registry.remove(room.code);
}
