import { createHash, randomBytes } from 'node:crypto';
import { ADMIN_SESSION_MS } from '@tune/shared';

const TOKEN_BYTES = 32;

/** Admin sessions in memory. Only a hash of each token is kept, so a memory dump gives no usable token. */
export class AdminSessions {
  private readonly expiresAtByHash = new Map<string, number>();

  create(now: number): { token: string; expiresAt: number } {
    for (const [hash, expiresAt] of this.expiresAtByHash) if (expiresAt <= now) this.expiresAtByHash.delete(hash);
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const expiresAt = now + ADMIN_SESSION_MS;
    this.expiresAtByHash.set(hashToken(token), expiresAt);
    return { token, expiresAt };
  }

  isValid(token: string, now: number): boolean {
    const expiresAt = this.expiresAtByHash.get(hashToken(token));
    return expiresAt !== undefined && expiresAt > now;
  }

  end(token: string): void {
    this.expiresAtByHash.delete(hashToken(token));
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
