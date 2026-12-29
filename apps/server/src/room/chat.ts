import { CHAT_MAX_LENGTH, SCORE_ARTIST_BONUS, maskProfanity, mentionsArtist, type ChatScope } from '@tune/shared';
import { broadcastState, checkPlaying, touchLobby } from './machine';
import { canGuess, connectedPlayers, hasSolvedAll, isInGame, type Env, type Room, type ServerPlayer, type ServerRound } from './model';
import { fail, type Result } from './room';
import { sanitizeText } from './text';

/** Chat and guesses. Routing follows docs/ARCHITECTURE.md "Chat routing". */
export function handleChat(env: Env, room: Room, player: ServerPlayer, rawText: string): Result<null> {
  const now = env.clock.now();
  if (isMutedDj(room, player.id)) return fail('NOT_ALLOWED');
  if (!room.chatLimiter.allow(player.id, now)) return fail('RATE_LIMITED');
  const text = sanitizeText(rawText);
  if (text.length === 0 || [...text].length > CHAT_MAX_LENGTH) return fail('BAD_PAYLOAD');
  touchLobby(env, room);

  const round = room.round;
  const knowsWhilePreparing = room.phase === 'preparing' && round?.knowing.has(player.id) === true;
  if ((room.phase !== 'playing' && !knowsWhilePreparing) || !round) {
    sendChat(env, room, player, text, 'all', connectedPlayers(room));
    return { ok: true, data: null };
  }

  if (knowsWhilePreparing) {
    // They were the DJ of this song and joined again: nobody else may read what they write yet.
    sendChat(env, room, player, text, 'solved', [player]);
    return { ok: true, data: null };
  }

  // Guesses are accepted from startAt until endAt, by server receive time.
  if (round.startAt === null || round.endAt === null || now < round.startAt || now > round.endAt) {
    return fail('WRONG_PHASE');
  }

  const sitsOut = !canGuess(round, player.id);
  const title = sitsOut || round.correct.has(player.id) ? null : env.logic.checkGuess(text, round.song);
  const artist = room.settings.guessMode === 'titleArtist' ? env.logic.matchArtist(text, round.song.artists) : null;
  const newArtist = !sitsOut && !round.artist.has(player.id) ? artist : null;

  if (newArtist !== null) awardArtist(env, round, player, newArtist);
  if (title === 'correct') awardTitle(env, room, round, player, now);
  if (newArtist !== null || title === 'correct') {
    broadcastState(env, room); // live scores and the "got it" mark
    checkPlaying(env, room);
    return { ok: true, data: null };
  }

  // Someone who has the bonus may write the name, or part of it, inside a message: keep that from the others too.
  const namesArtist = artist !== null || (round.artist.has(player.id) && mentionsArtist(text, round.song.artists));
  if (title === null || namesArtist) {
    // Nobody reads something here that they could still guess. Players who sit the song out can write but not read.
    const mayNameArtist = namesArtist || sitsOut || round.artist.has(player.id);
    const audience = connectedPlayers(room).filter(
      (p) =>
        p.id === player.id ||
        p.id === round.djId ||
        (mayNameArtist ? hasSolvedAll(room, round, p.id) : round.correct.has(p.id)),
    );
    sendChat(env, room, player, text, 'solved', audience);
  } else {
    sendChat(env, room, player, text, 'all', connectedPlayers(room));
    if (title === 'close') env.net.emitTo(player, 'guess:result', { result: 'close' });
  }
  return { ok: true, data: null };
}

/** The DJ knows the title from the moment they see the choices until the reveal. */
function isMutedDj(room: Room, playerId: string): boolean {
  return isInGame(room) && room.phase !== 'reveal' && (room.picking ?? room.round)?.djId === playerId;
}

/** Bad words are masked here, after the guess was checked on the raw text. */
function sendChat(env: Env, room: Room, from: ServerPlayer, text: string, scope: ChatScope, to: ServerPlayer[]): void {
  room.chatSeq += 1;
  const message = { id: `${room.code}-${room.chatSeq}`, playerId: from.id, text: maskProfanity(text), scope };
  for (const p of to) env.net.emitTo(p, 'chat:message', message);
}

function awardTitle(env: Env, room: Room, round: ServerRound, player: ServerPlayer, now: number): void {
  const points = env.logic.scoreGuess({
    timeLeftMs: Math.max(0, (round.endAt ?? now) - now),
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
}

function awardArtist(env: Env, round: ServerRound, player: ServerPlayer, name: string): void {
  const bonus = { points: SCORE_ARTIST_BONUS, name };
  player.score += bonus.points;
  round.artist.set(player.id, bonus);
  env.net.emitTo(player, 'guess:result', { result: 'artist', ...bonus });
}

export function handleReaction(env: Env, room: Room, player: ServerPlayer, emoji: string): void {
  if (!room.reactionLimiter.allow(player.id, env.clock.now())) return;
  for (const p of connectedPlayers(room)) env.net.emitTo(p, 'reaction:show', { playerId: player.id, emoji });
}
