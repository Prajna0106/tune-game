import {
  checkGuess,
  createHintPlan,
  decadeLabel,
  maskAt,
  matchArtist,
  rankPlayers,
  scoreDj,
  scoreGuess,
} from '@tune/shared';

/** The shared game logic the server uses. Thin on purpose, so tests can swap it. */
export type GameLogic = {
  scoreGuess: typeof scoreGuess;
  scoreDj: typeof scoreDj;
  rankPlayers: typeof rankPlayers;
  checkGuess: typeof checkGuess;
  matchArtist: typeof matchArtist;
  createHintPlan: typeof createHintPlan;
  maskAt: typeof maskAt;
  decadeLabel: typeof decadeLabel;
};

export const sharedLogic: GameLogic = {
  scoreGuess,
  scoreDj,
  rankPlayers,
  checkGuess,
  matchArtist,
  createHintPlan,
  maskAt,
  decadeLabel,
};
