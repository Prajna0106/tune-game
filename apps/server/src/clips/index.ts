import type { ClipConfig, ClipService } from './types';
import type { FastifyInstance } from 'fastify';

export type { ClipConfig, ClipService } from './types';

/** Implemented by the songs agent. */
export function createClipService(_config: ClipConfig): ClipService {
  throw new Error('not implemented');
}

/** Implemented by the songs agent. Local mode only: serves GET /clips/:key.mp3 when the signature and expiry are valid. */
export function registerClipRoutes(_app: FastifyInstance, _config: ClipConfig): void {
  throw new Error('not implemented');
}
