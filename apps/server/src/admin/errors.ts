import type { AdminErrorCode } from '@tune/shared';

export const ADMIN_ERROR_STATUS: Record<AdminErrorCode, number> = {
  INVALID: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  NO_SOURCE: 409,
  CLIP_FAILED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

/** An error whose message is meant for the admin to read. */
export class AdminApiError extends Error {
  constructor(
    readonly code: AdminErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AdminApiError';
  }
}
