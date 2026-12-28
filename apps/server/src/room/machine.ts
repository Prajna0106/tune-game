import {
  DISCONNECT_HOLD_MS,
  DJ_CHOICE_COUNT,
  FINISHED_ROOM_TTL_MS,
  HINT_STAGE_FRACTIONS,
  LOBBY_IDLE_MS,
  MAX_PREPARE_FAILURES,
  MIN_PLAYERS,
  PICKING_MS,
  PREPARING_MS,
  REVEAL_MS,
  START_LEAD_MS,
  votesNeeded,
  type ErrorCode,
  type Phase,
  type Song,
} from '@tune/shared';
import { randomBytes } from 'node:crypto';
import { logFailure } from './log';
import { selfState, sharedState } from './public-state';
import {
  connectedGuessers,
  canGuess,
  connectedPlayers,
  countVotes,
  disconnectHoldMs,
  hasSolvedAll,
  isGuesser,
  isInGame,
  revealSong,
  songPoints,
  songsNeeded,
  type Env,
  type Room,
  type ServerPlayer,
  type ServerRound,
} from './model';

/**
 * The ONLY place where `room.phase` is assigned. Handlers call the functions exported here.
 * Every phase change clears the phase timers of the room first.
 */
function setPhase(room: Room, phase: Phase): void {
  room.timers.clearPhase();
  room.picking = null;
  room.paused = false;
  room.phase = phase;
}

export function broadcastState(env: Env, room: Room): void {
  const shared = sharedState(env, room);
  for (const p of connectedPlayers(room)) env.net.emitTo(p, 'room:state', { ...shared, you: selfState(room, p.id) });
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

/** Someone did something in the lobby: wait another LOBBY_IDLE_MS before closing it. */
export function touchLobby(env: Env, room: Room): void {
  if (room.phase === 'lobby') room.timers.setPhase('idle', LOBBY_IDLE_MS, () => closeRoom(env, room));
}

export function startGame(env: Env, room: Room): ErrorCode | null {
  if (room.phase !== 'lobby') return 'WRONG_PHASE';
  if (connectedPlayers(room).length < MIN_PLAYERS) return 'NOT_ALLOWED';
  const { packs, songCount, turnsPerPlayer, mode } = room.settings;
  if (env.songs.count(packs, env.clock.now()) < songsNeeded(room)) return 'TOO_FEW_SONGS';

  for (const p of room.players.values()) {
    p.score = 0;
    p.streak = 0;
  }
  room.gameSongIds.clear();
  if (mode === 'dj') {
    const order = [...room.players.keys()]; // join order, including players who are reconnecting
    room.turns = Array.from({ length: turnsPerPlayer }, () => order).flat();
    room.queue = [];
  } else {
    room.turns = null;
    room.queue = chooseSongs(env, room, songCount);
    room.queue.forEach((s) => markUsed(room, s));
  }
  room.roundIndex = 0;
  room.playedSongs = [];
  room.lastReveal = null;
  room.results = null;
  room.notice = null;
  room.prepareFailures = 0;
  startSong(env, room);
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
  room.turns = null;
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
  touchLobby(env, room);
  broadcastState(env, room);
}

// ---- next song ----

/**
 * Begin the song at `roundIndex`, or end the game when there is none.
 * With nobody connected it waits: no song and no DJ turn is lost because everyone is offline.
 */
function startSong(env: Env, room: Room): void {
  if (connectedPlayers(room).length === 0) {
    room.timers.clearPhase();
    room.paused = true;
    return;
  }
  if (room.turns) {
    enterPicking(env, room, room.turns);
    return;
  }
  const song = nextQueuedSong(env, room);
  if (song) enterPreparing(env, room, song, null);
  else endGame(env, room);
}

/** Someone is back after everyone was offline. Give the others a moment too, so the next DJ keeps the turn. */
function resumeSoon(env: Env, room: Room): void {
  if (connectedPlayers(room).length === 0 || room.timers.hasPhase('resume')) return;
  room.timers.setPhase('resume', DISCONNECT_HOLD_MS, () => startSong(env, room));
  if (room.lastReveal) room.lastReveal = { ...room.lastReveal, nextAt: env.clock.now() + DISCONNECT_HOLD_MS };
  broadcastState(env, room);
}

/**
 * Up to `count` songs from the chosen packs, not used in this game yet. Unheard songs come first. Only when they
 * run out are heard ones from these packs added; once none is unheard, these packs start over. Other packs keep
 * their history.
 */
function chooseSongs(env: Env, room: Room, count: number): Song[] {
  const { packs } = room.settings;
  const now = env.clock.now();
  const unheard = env.songs.pick(packs, count, now, room.usedSongIds, env.random);
  if (unheard.length === count) return unheard;
  if (unheard.length === 0) {
    for (const id of room.usedSongIds) {
      const inPacks = packs.length === 0 || env.songs.get(id)?.packs.some((p) => packs.includes(p));
      if (inPacks && !room.gameSongIds.has(id)) room.usedSongIds.delete(id);
    }
  }
  const taken = new Set([...room.gameSongIds, ...unheard.map((s) => s.id)]);
  return [...unheard, ...env.songs.pick(packs, count - unheard.length, now, taken, env.random)];
}

function markUsed(room: Room, song: Song): void {
  room.usedSongIds.add(song.id);
  room.gameSongIds.add(song.id);
}

/** Auto mode: a queued song may have been disabled, or its rights ended, since the game started. */
function nextQueuedSong(env: Env, room: Room): Song | undefined {
  let song = room.queue[room.roundIndex];
  while (song && !env.songs.isPlayable(song.id, env.clock.now())) {
    replaceQueuedSong(env, room);
    song = room.queue[room.roundIndex];
  }
  return song;
}

/** Auto mode: put another song in this place. If none is left the game is one song shorter. */
function replaceQueuedSong(env: Env, room: Room): void {
  const replacement = chooseSongs(env, room, 1);
  replacement.forEach((s) => markUsed(room, s));
  room.queue.splice(room.roundIndex, 1, ...replacement);
}

/** No song is left to play. */
function endGame(env: Env, room: Room): void {
  if (room.playedSongs.length > 0) enterFinished(env, room);
  else returnToLobby(env, room, 'CLIPS_FAILED');
}

// ---- picking (DJ mode) ----

function enterPicking(env: Env, room: Room, turns: string[]): void {
  // A DJ who is not here when their turn starts loses it, and the game is one song shorter.
  while (room.roundIndex < turns.length && !room.players.get(turns[room.roundIndex] ?? '')?.connected) {
    turns.splice(room.roundIndex, 1);
  }
  const dj = room.players.get(turns[room.roundIndex] ?? '');
  const now = env.clock.now();
  const choices = chooseSongs(env, room, DJ_CHOICE_COUNT);
  if (!dj || choices.length === 0) {
    endGame(env, room);
    return;
  }
  setPhase(room, 'picking');
  room.round = null;
  room.picking = { djId: dj.id, choices, endAt: now + PICKING_MS };
  room.timers.setPhase('phase', PICKING_MS, () => {
    prepareChoice(env, room, dj.id, choices[Math.floor(env.random() * choices.length)]);
  });
  broadcastState(env, room);
  sendChoices(env, room, dj);
}

/** The only place titles are sent before the reveal. Does nothing unless this player is picking now. */
export function sendChoices(env: Env, room: Room, player: ServerPlayer): void {
  const picking = room.picking;
  if (picking?.djId !== player.id) return;
  env.net.emitTo(player, 'dj:choices', {
    choices: picking.choices.map((s) => ({ title: s.title, artist: s.artists.join(', ') })),
    endAt: picking.endAt,
  });
}

export function pickSong(env: Env, room: Room, playerId: string, choice: number): ErrorCode | null {
  const picking = room.picking;
  if (room.phase !== 'picking' || !picking) return 'WRONG_PHASE';
  if (picking.djId !== playerId) return 'NOT_ALLOWED';
  const song = picking.choices[choice];
  if (!song) return 'BAD_PAYLOAD'; // fewer than 3 songs were left to offer
  prepareChoice(env, room, playerId, song);
  return null;
}

/** Only the picked song counts as used. If it was disabled in the meantime, the same DJ picks again. */
function prepareChoice(env: Env, room: Room, djId: string, song: Song | undefined): void {
  if (!song || !env.songs.isPlayable(song.id, env.clock.now())) {
    startSong(env, room);
    return;
  }
  markUsed(room, song);
  enterPreparing(env, room, song, djId);
}

// ---- preparing ----

function enterPreparing(env: Env, room: Room, song: Song, djId: string | null): void {
  setPhase(room, 'preparing');
  const round: ServerRound = {
    id: newId(),
    song,
    djId,
    index: room.roundIndex,
    clipUrl: null,
    startAt: null,
    endAt: null,
    correct: new Map(),
    artist: new Map(),
    skipVotes: new Set(),
    knowingClients: new Set(),
    knowing: new Set(),
    ready: new Set(),
    failed: new Set(),
    failedLate: new Set(),
    hintPlan: env.logic.createHintPlan(song.title, env.random),
    mask: null,
    decade: null,
  };
  room.round = round;
  startPrepareTimer(env, room);
  broadcastState(env, room);

  const signing = env.clips.urlFor(song.clipKey, env.clock.now());
  const prepared = signing.then(
    (url) => {
      if (room.closed || room.round !== round || room.phase !== 'preparing') return;
      round.clipUrl = url;
      broadcast(env, room, 'round:prepare', { roundId: round.id, clipUrl: url });
    },
    () => {
      if (room.closed || room.round !== round || room.phase !== 'preparing') return;
      // With no guesser here the song waits. Whoever comes back gets a new URL.
      if (connectedGuessers(room, round).length > 0) replaceSong(env, room, 'clipFailed');
    },
  );
  prepared.catch((err: unknown) => failRoom(env, room, err));
}

function startPrepareTimer(env: Env, room: Room): void {
  room.timers.setPhase('phase', PREPARING_MS, () => checkPreparing(env, room, true));
}

/** Called when a player sent clip:ready or clip:failed, left or came back, or the preparing timer ran out. */
export function checkPreparing(env: Env, room: Room, timedOut: boolean): void {
  const round = room.round;
  if (room.phase !== 'preparing' || !round) return;
  const guessers = connectedGuessers(room, round);
  if (guessers.length === 0) {
    // Nobody here to play for. Wait for a guesser to come back; the seats have their own timers.
    room.timers.cancelPhase('phase');
    if (![...room.players.keys()].some((id) => isGuesser(round, id))) replaceSong(env, room, 'skipped');
    return;
  }
  if (!timedOut && !room.timers.hasPhase('phase')) startPrepareTimer(env, room); // the first one back: full time to load
  const connected = connectedPlayers(room);
  const allResolved =
    connected.length > 0 && connected.every((p) => round.ready.has(p.id) || round.failed.has(p.id));
  if (!timedOut && !allResolved) return;
  // The DJ alone being ready is not enough: a guesser must hear it.
  if (guessers.some((p) => round.ready.has(p.id))) enterPlaying(env, room);
  else replaceSong(env, room, 'clipFailed');
}

/** The current song does not count: take back what it gave and play another one in its place. */
function replaceSong(env: Env, room: Room, reason: 'clipFailed' | 'skipped'): void {
  undoRound(room);
  if (reason === 'clipFailed') {
    room.prepareFailures += 1;
    if (room.prepareFailures >= MAX_PREPARE_FAILURES) {
      returnToLobby(env, room, 'CLIPS_FAILED');
      return;
    }
  }
  if (!room.turns) replaceQueuedSong(env, room);
  startSong(env, room); // in DJ mode the same DJ picks again
}

/** Take back points, artist bonus and streaks. Streaks of players who missed only change at the reveal. */
function undoRound(room: Room): void {
  const round = room.round;
  if (!round) return;
  for (const p of room.players.values()) {
    p.score -= songPoints(round, p.id);
    if (round.correct.has(p.id)) p.streak -= 1;
  }
  room.round = null;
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

/** Called after a correct guess, a skip vote, a disconnect, its hold or a clip failure while playing. */
export function checkPlaying(env: Env, room: Room): void {
  const round = room.round;
  if (room.phase !== 'playing' || !round) return;
  if (countVotes(room, round.skipVotes) >= votesNeeded(connectedPlayers(room).length)) {
    replaceSong(env, room, 'skipped');
    return;
  }
  const guessers = connectedGuessers(room, round);
  if (guessers.length === 0) return; // they may come back: the song runs on
  const eligible = guessers.filter((p) => canGuess(round, p.id));
  if (!eligible.every((p) => hasSolvedAll(room, round, p.id))) return;
  const holdMs = disconnectHoldMs(room, round, env.clock.now());
  if (holdMs > 0) room.timers.setPhase('hold', holdMs, () => checkPlaying(env, room)); // maybe a refresh
  else if (eligible.length === 0 && round.correct.size === 0) replaceSong(env, room, 'clipFailed'); // for everyone
  else enterReveal(env, room);
}

// ---- reveal ----

function enterReveal(env: Env, room: Room): void {
  const round = room.round;
  if (!round) return;
  setPhase(room, 'reveal');
  // Missing a song resets the streak. A clip that never loaded, or being the DJ, keeps it.
  for (const p of room.players.values()) {
    if (p.id === round.djId) continue;
    if (!round.correct.has(p.id) && (!round.failed.has(p.id) || round.failedLate.has(p.id))) p.streak = 0;
  }
  const djPoints = scoreDjTurn(env, room, round);
  const nextAt = env.clock.now() + REVEAL_MS;
  const scores = [...room.players.values()].map((p) => ({
    playerId: p.id,
    points: p.id === round.djId ? djPoints : songPoints(round, p.id),
    total: p.score,
  }));
  const song = revealSong(round.song);
  room.lastReveal = { song, scores, nextAt };
  room.playedSongs.push(round.song);
  room.timers.setPhase('next', REVEAL_MS, () => {
    room.roundIndex += 1;
    startSong(env, room);
  });
  // round:end goes first: the answer is revealed by this event, then the state follows.
  broadcast(env, room, 'round:end', { song, scores, nextAt });
  broadcastState(env, room);
}

/** Give the DJ their share. A DJ who is not connected when the song ends earns nothing. */
function scoreDjTurn(env: Env, room: Room, round: ServerRound): number {
  const dj = round.djId === null ? undefined : room.players.get(round.djId);
  if (!dj?.connected) return 0;
  const points = env.logic.scoreDj(
    connectedPlayers(room)
      .filter((p) => p !== dj)
      .map((p) => songPoints(round, p.id)),
  );
  dj.score += points;
  return points;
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

/** Call after a seat was removed (leave, kick, grace expired), or a player disconnected or came back. */
export function onPlayersChanged(env: Env, room: Room): void {
  if (room.closed) return;
  if (room.players.size === 0) {
    closeRoom(env, room);
    return;
  }
  if (isInGame(room) && room.players.size < MIN_PLAYERS) {
    // Points from a song that was still playing stay, so that song is listed too.
    const { round } = room;
    if (room.phase === 'playing' && round && round.correct.size + round.artist.size > 0) room.playedSongs.push(round.song);
    enterFinished(env, room);
    return;
  }
  if (room.paused) resumeSoon(env, room);
  else if (room.picking && !room.players.has(room.picking.djId)) startSong(env, room); // the DJ left: next turn
  else if (room.phase === 'preparing') checkPreparing(env, room, false);
  else if (room.phase === 'playing') checkPlaying(env, room);
}

export function closeRoom(env: Env, room: Room): void {
  if (room.closed) return;
  room.closed = true;
  env.registry.remove(room.code);
  room.timers.clearAll();
  broadcast(env, room, 'room:closed', undefined);
  for (const p of room.players.values()) env.net.detach(p);
  room.players.clear();
}

/** Something in this room broke outside a player's event. Close it instead of leaving everyone stuck in it. */
export function failRoom(env: Env, room: Room, err: unknown): void {
  logFailure('a room', err);
  try {
    closeRoom(env, room);
  } catch (closeErr) {
    logFailure('closing a room', closeErr);
  }
}
