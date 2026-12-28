import { ClientIdSchema } from '@tune/shared';
import { CLIENT_ID_BYTES } from '../config';

export type StoredSession = { code: string; sessionToken: string; playerId: string };
export type StoredProfile = { name: string; avatar: number };

const SESSION_KEY = 'tune.session';
const PROFILE_KEY = 'tune.profile';
const CLIENT_ID_KEY = 'tune.clientId';

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Storage that never throws. Browsers can block or fill up storage; the game then keeps values in memory,
 * so everything still works until the page is closed. `open` is a function because even reading
 * `window.localStorage` can throw.
 */
export function safeStorage(open: () => KeyValueStorage): KeyValueStorage {
  const memory = new Map<string, string>();
  const attempt = <T>(use: (s: KeyValueStorage) => T, fallback: T): T => {
    try {
      return use(open());
    } catch {
      return fallback;
    }
  };
  return {
    getItem: (key) => memory.get(key) ?? attempt((s) => s.getItem(key), null),
    setItem: (key, value) => {
      const saved = attempt((s) => {
        s.setItem(key, value);
        return true;
      }, false);
      if (saved) memory.delete(key);
      else memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
      attempt((s) => s.removeItem(key), undefined);
    },
  };
}

function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(CLIENT_ID_BYTES));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A random id this browser keeps, so a removed player cannot come straight back. Made on first use. */
export function loadClientId(storage: KeyValueStorage): string {
  const saved = ClientIdSchema.safeParse(storage.getItem(CLIENT_ID_KEY));
  if (saved.success) return saved.data;
  const id = randomId();
  storage.setItem(CLIENT_ID_KEY, id);
  return id;
}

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
