import { votesNeeded, type PublicPlayer, type PublicRound, type PublicState, type SelfState } from '@tune/shared';
import {
  connectedPlayers,
  countVotes,
  gameLength,
  isInGame,
  kickVotesNeeded,
  songsNeeded,
  type Env,
  type Room,
} from './model';

/**
 * The one place a client's view is built. Never send a Room, Round or Song directly.
 * The answer appears only in `reveal` / `results` (reveal and finished phases) and in
 * `you.correct.title` and `you.artist.name` for the player who got it.
 */
export function toPublicState(env: Env, room: Room, playerId: string): PublicState {
  return { ...sharedState(env, room), you: selfState(room, playerId) };
}

/** Everything that is the same for every player. Built once per broadcast. */
export function sharedState(env: Env, room: Room): Omit<PublicState, 'you'> {
  const now = env.clock.now();
  const { round, picking } = room;
  const inRound = round !== null && (room.phase === 'preparing' || room.phase === 'playing');
  const djId = isInGame(room) ? (picking?.djId ?? round?.djId ?? null) : null;

  const players: PublicPlayer[] = [...room.players.values()].map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
    streak: p.streak,
    connected: p.connected,
    isHost: p.id === room.hostId,
    isDj: p.id === djId,
    correct: round !== null && round.correct.has(p.id),
    kickVotes: countVotes(room, p.kickVotes),
  }));

  let publicRound: PublicRound | null = null;
  if (round && room.phase !== 'lobby' && room.phase !== 'finished') {
    const started = round.startAt !== null;
    publicRound = {
      roundId: round.id,
      index: round.index + 1,
      total: gameLength(room),
      startAt: round.startAt,
      endAt: round.endAt,
      mask: round.mask,
      language: started ? round.song.language : null,
      decade: round.decade,
      djId: round.djId,
      skipVotes: countVotes(room, round.skipVotes),
    };
    if (inRound && round.clipUrl) publicRound.clipUrl = round.clipUrl;
  }

  const showReveal = room.phase === 'reveal' || room.phase === 'finished';

  return {
    code: room.code,
    hostId: room.hostId,
    settings: { ...room.settings, packs: [...room.settings.packs] },
    phase: room.phase,
    players,
    round: publicRound,
    picking: picking && {
      djId: picking.djId,
      endAt: picking.endAt,
      index: room.roundIndex + 1,
      total: gameLength(room),
    },
    lobby:
      room.phase === 'lobby'
        ? {
            packs: env.songs.packs(now),
            available: env.songs.count(room.settings.packs, now),
            needed: songsNeeded(room),
          }
        : null,
    votesNeeded: votesNeeded(connectedPlayers(room).length),
    kickVotesNeeded: kickVotesNeeded(room),
    reveal: showReveal ? room.lastReveal : null,
    results: room.phase === 'finished' ? room.results : null,
    notice: room.notice,
    serverTime: now,
  };
}

/** What only this player may know. */
export function selfState(room: Room, playerId: string): SelfState {
  const round = room.round;
  const mine = round?.correct.get(playerId);
  return {
    playerId,
    correct: round && mine ? { points: mine.points, title: round.song.title } : null,
    artist: round?.artist.get(playerId) ?? null,
    clipFailed: round?.failed.has(playerId) ?? false,
    knowsAnswer: round?.knowing.has(playerId) ?? false,
    votedSkip: round?.skipVotes.has(playerId) ?? false,
    votedKick: [...room.players.values()].filter((p) => p.kickVotes.has(playerId)).map((p) => p.id),
  };
}
