import {
  checkGuess,
  createHintPlan,
  decadeLabel,
  maskAt,
  rankPlayers,
  scoreGuess,
} from '@tune/shared';

/** The shared game logic the server uses. Thin on purpose, so tests can swap it. */
export type GameLogic = {
  scoreGuess: typeof scoreGuess;
  rankPlayers: typeof rankPlayers;
  checkGuess: typeof checkGuess;
  createHintPlan: typeof createHintPlan;
  maskAt: typeof maskAt;
  decadeLabel: typeof decadeLabel;
};

export const sharedLogic: GameLogic = {
  scoreGuess,
  rankPlayers,
  checkGuess,
  createHintPlan,
  maskAt,
  decadeLabel,
};
