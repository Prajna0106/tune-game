export type StoredSession = { code: string; sessionToken: string; playerId: string };
export type StoredProfile = { name: string; avatar: number };

const SESSION_KEY = 'tune.session';
const PROFILE_KEY = 'tune.profile';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function readJson(storage: KeyValueStorage, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

export function loadSession(storage: KeyValueStorage): StoredSession | null {
  const v = readJson(storage, SESSION_KEY);
  if (!isRecord(v)) return null;
  const { code, sessionToken, playerId } = v;
  if (typeof code === 'string' && typeof sessionToken === 'string' && typeof playerId === 'string') {
    return { code, sessionToken, playerId };
  }
  return null;
}

export function saveSession(storage: KeyValueStorage, s: StoredSession): void {
  storage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function clearSession(storage: KeyValueStorage): void {
  storage.removeItem(SESSION_KEY);
}

export function loadProfile(storage: KeyValueStorage): StoredProfile | null {
  const v = readJson(storage, PROFILE_KEY);
  if (!isRecord(v)) return null;
  const { name, avatar } = v;
  if (typeof name === 'string' && typeof avatar === 'number') return { name, avatar };
  return null;
}

export function saveProfile(storage: KeyValueStorage, p: StoredProfile): void {
  storage.setItem(PROFILE_KEY, JSON.stringify(p));
}

/** Room code from an invite link: ?code=ABC234 or #/join/ABC234. */
export function codeFromLocation(search: string, hash: string): string {
  const fromQuery = new URLSearchParams(search).get('code');
  if (fromQuery) return fromQuery.trim().toUpperCase();
  const m = /^#\/join\/([^/?#]+)/.exec(hash);
  return m?.[1] ? decodeURIComponent(m[1]).trim().toUpperCase() : '';
}
