import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const SALT_BYTES = 16;
const KEY_BYTES = 32;
const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLEL = 1;
/** scrypt needs 128 * COST * BLOCK_SIZE bytes, 32 MB here. Node's own limit is just too low for that. */
const MAX_MEMORY = 64 * 1024 * 1024;
/** Only letters, digits and colons, so the value needs no quotes in a .env file. */
const HASH_PATTERN = new RegExp(`^scrypt:([0-9a-f]{${SALT_BYTES * 2}}):([0-9a-f]{${KEY_BYTES * 2}})$`);

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, { N: COST, r: BLOCK_SIZE, p: PARALLEL, maxmem: MAX_MEMORY }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

/** Returns the value for ADMIN_PASSWORD_HASH. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  return `scrypt:${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

/** Throws on a value that `hashPassword` did not make, so a bad setting is seen at start-up and not at login. */
export function createPasswordCheck(hash: string): (password: string) => Promise<boolean> {
  const match = HASH_PATTERN.exec(hash);
  if (!match?.[1] || !match[2]) throw new Error('ADMIN_PASSWORD_HASH is not valid. Make one with: pnpm admin:password');
  const salt = Buffer.from(match[1], 'hex');
  const expected = Buffer.from(match[2], 'hex');
  return async (password) => timingSafeEqual(await derive(password, salt), expected);
}
