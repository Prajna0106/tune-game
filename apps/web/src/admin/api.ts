import type {
  ADMIN_SOURCE_EXTENSIONS,
  AdminErrorCode,
  AdminLoginResponse,
  AdminReportsResponse,
  AdminSong,
  AdminSongInput,
  AdminSongsResponse,
  Report,
} from '@tune/shared';
import { DEFAULT_SERVER_URL } from './config';

export type SourceExtension = (typeof ADMIN_SOURCE_EXTENSIONS)[number];
/** Server codes, plus the ways a request can fail before the server gives one. */
export type AdminFailure = AdminErrorCode | 'NETWORK' | 'ADMIN_OFF' | 'TOO_LARGE' | 'SERVER';

export class AdminApiError extends Error {
  readonly code: AdminFailure;
  /** What the server said, when it said something. */
  readonly detail: string | null;

  constructor(code: AdminFailure, detail: string | null = null) {
    super(detail ?? code);
    this.name = 'AdminApiError';
    this.code = code;
    this.detail = detail;
  }
}

const SERVER_CODES: Readonly<Record<AdminErrorCode, true>> = {
  UNAUTHORIZED: true,
  RATE_LIMITED: true,
  INVALID: true,
  NOT_FOUND: true,
  NO_SOURCE: true,
  CLIP_FAILED: true,
  INTERNAL: true,
};

const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_LARGE = 413;
const HTTP_RATE_LIMITED = 429;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isServerCode(v: unknown): v is AdminErrorCode {
  return typeof v === 'string' && Object.hasOwn(SERVER_CODES, v);
}

async function errorFrom(res: Response): Promise<AdminApiError> {
  const body: unknown = await res.json().catch(() => null);
  if (isRecord(body) && isServerCode(body.error)) {
    return new AdminApiError(body.error, typeof body.message === 'string' ? body.message : null);
  }
  // No code of ours: the framework, or a proxy in front of the server, answered.
  switch (res.status) {
    case HTTP_UNAUTHORIZED:
      return new AdminApiError('UNAUTHORIZED');
    case HTTP_NOT_FOUND:
      return new AdminApiError('ADMIN_OFF');
    case HTTP_TOO_LARGE:
      return new AdminApiError('TOO_LARGE');
    case HTTP_RATE_LIMITED:
      return new AdminApiError('RATE_LIMITED');
    default:
      return new AdminApiError('SERVER');
  }
}

export type AdminApi = {
  login(password: string): Promise<AdminLoginResponse>;
  logout(): Promise<void>;
  listSongs(): Promise<AdminSong[]>;
  createSong(input: AdminSongInput): Promise<AdminSong>;
  updateSong(id: string, input: AdminSongInput): Promise<AdminSong>;
  setSongDisabled(id: string, disabled: boolean): Promise<AdminSong>;
  uploadSource(id: string, ext: SourceExtension, file: Blob): Promise<AdminSong>;
  fetchSource(id: string): Promise<Blob>;
  listReports(): Promise<Report[]>;
  resolveReport(id: string): Promise<void>;
};

export function adminBaseUrl(): string {
  const url: string = import.meta.env.VITE_SERVER_URL ?? DEFAULT_SERVER_URL;
  return `${url.replace(/\/+$/, '')}/admin/api`;
}

export function createAdminApi(opts: {
  token: string | null;
  /** The server no longer accepts this token. Not called for a wrong password. */
  onUnauthorized: () => void;
  baseUrl?: string;
}): AdminApi {
  const base = opts.baseUrl ?? adminBaseUrl();

  async function send(method: string, path: string, body?: { type: string; data: BodyInit }): Promise<Response> {
    const headers: Record<string, string> = {};
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (body) headers['Content-Type'] = body.type;
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { method, headers, ...(body ? { body: body.data } : {}) });
    } catch {
      throw new AdminApiError('NETWORK');
    }
    if (res.ok) return res;
    const error = await errorFrom(res);
    if (error.code === 'UNAUTHORIZED' && opts.token) opts.onUnauthorized();
    throw error;
  }

  async function json<T>(res: Response, looksRight: (v: Record<string, unknown>) => boolean): Promise<T> {
    const body: unknown = await res.json().catch(() => null);
    if (!isRecord(body) || !looksRight(body)) throw new AdminApiError('SERVER');
    return body as T;
  }

  const asJson = (value: unknown) => ({ type: 'application/json', data: JSON.stringify(value) });
  const isSong = (v: Record<string, unknown>) => typeof v.id === 'string' && typeof v.title === 'string';
  const songPath = (id: string) => `/songs/${encodeURIComponent(id)}`;

  return {
    async login(password) {
      return json<AdminLoginResponse>(await send('POST', '/login', asJson({ password })), (v) => typeof v.token === 'string');
    },
    async logout() {
      await send('POST', '/logout');
    },
    async listSongs() {
      return (await json<AdminSongsResponse>(await send('GET', '/songs'), (v) => Array.isArray(v.songs))).songs;
    },
    async createSong(input) {
      return json<AdminSong>(await send('POST', '/songs', asJson(input)), isSong);
    },
    async updateSong(id, input) {
      return json<AdminSong>(await send('PUT', songPath(id), asJson(input)), isSong);
    },
    async setSongDisabled(id, disabled) {
      return json<AdminSong>(await send('PUT', `${songPath(id)}/disabled`, asJson({ disabled })), isSong);
    },
    async uploadSource(id, ext, file) {
      const path = `${songPath(id)}/source?ext=${ext}`;
      return json<AdminSong>(await send('PUT', path, { type: 'application/octet-stream', data: file }), isSong);
    },
    async fetchSource(id) {
      const res = await send('GET', `${songPath(id)}/source`);
      try {
        return await res.blob();
      } catch {
        throw new AdminApiError('NETWORK');
      }
    },
    async listReports() {
      return (await json<AdminReportsResponse>(await send('GET', '/reports'), (v) => Array.isArray(v.reports))).reports;
    },
    async resolveReport(id) {
      await send('POST', `/reports/${encodeURIComponent(id)}/resolve`);
    },
  };
}
