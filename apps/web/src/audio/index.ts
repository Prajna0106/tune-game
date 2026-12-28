import type { AudioEngine } from './types';

export type * from './types';

/** Implemented by the audio agent. */
export function createAudioEngine(): AudioEngine {
  throw new Error('not implemented');
}
