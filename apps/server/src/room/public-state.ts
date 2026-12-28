import type { PublicPlayer, PublicRound, PublicState } from '@tune/shared';
import type { Room } from './model';

/**
 * The one place a client's view is built. Never send a Room, Round or Song directly.
 * The answer appears only in `reveal` / `results` (reveal and finished phases) and in
 * `you.correct.title` for the player who got it.
 */
export function toPublicState(room: Room, playerId: string, now: number): PublicState {
  const round = room.round;
  const inRound = round !== null && (room.phase === 'preparing' || room.phase === 'playing');

  const players: PublicPlayer[] = [...room.players.values()].map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
    streak: p.streak,
    connected: p.connected,
    isHost: p.id === room.hostId,
    isDj: false,
    correct: round !== null && round.correct.has(p.id),
  }));

  let publicRound: PublicRound | null = null;
  if (round && room.phase !== 'lobby' && room.phase !== 'finished') {
    const started = round.startAt !== null;
    publicRound = {
      roundId: round.id,
      index: round.index + 1,
      total: room.queue.length,
      startAt: round.startAt,
      endAt: round.endAt,
      mask: round.mask,
      language: started ? round.song.language : null,
      decade: round.decade,
      djId: null,
    };
    if (inRound && round.clipUrl) publicRound.clipUrl = round.clipUrl;
  }

  const mine = round?.correct.get(playerId);
  const showReveal = room.phase === 'reveal' || room.phase === 'finished';

  return {
    code: room.code,
    hostId: room.hostId,
    settings: { ...room.settings, packs: [...room.settings.packs] },
    phase: room.phase,
    players,
    round: publicRound,
    reveal: showReveal ? room.lastReveal : null,
    results: room.phase === 'finished' ? room.results : null,
    you: {
      playerId,
      correct: round && mine ? { points: mine.points, title: round.song.title } : null,
      clipFailed: round?.failed.has(playerId) ?? false,
    },
    notice: room.notice,
    serverTime: now,
  };
}
