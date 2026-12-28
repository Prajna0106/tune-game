import { Readable } from 'node:stream';
import {
  ADMIN_LOGIN_RATE_COUNT,
  ADMIN_LOGIN_RATE_WINDOW_MS,
  AdminLoginSchema,
  AdminSongDisabledSchema,
  AdminSongInputSchema,
  AdminSourceQuerySchema,
  type AdminError,
  type AdminLoginResponse,
  type AdminReportsResponse,
  type AdminSongsResponse,
} from '@tune/shared';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import type { z } from 'zod';
import { addressKey } from '../address';
import type { ReportStore } from '../reports/types';
import { KeyedLimiter } from '../room/rate-limit';
import { ADMIN_ERROR_STATUS, AdminApiError } from './errors';
import { createPasswordCheck } from './password';
import { AdminSessions } from './sessions';
import { createSongAdmin, type SongAdminDeps } from './songs';

const PREFIX = '/admin/api';
const BEARER = /^Bearer ([A-Za-z0-9_-]{1,200})$/i;
/** Postgres refuses text with a zero character in it. */
const PG_BAD_CHARACTER = '22021';
const SOURCE_TYPES: Record<string, string> = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
};

export type AdminDeps = SongAdminDeps & {
  passwordHash: string;
  reports: Pick<ReportStore, 'list' | 'resolve'>;
};

function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue?.path.join('.');
  throw new AdminApiError('INVALID', field ? `${field}: ${issue?.message}` : (issue?.message ?? 'Not valid.'));
}

function bearerToken(header: string | undefined): string | null {
  return BEARER.exec(header ?? '')?.[1] ?? null;
}

/** The admin HTTP API in docs/ADMIN.md. Do not call this without a password hash, so that the routes do not exist. */
export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps): void {
  const now = deps.now ?? Date.now;
  const passwordMatches = createPasswordCheck(deps.passwordHash);
  const sessions = new AdminSessions();
  const logins = new KeyedLimiter(ADMIN_LOGIN_RATE_COUNT, ADMIN_LOGIN_RATE_WINDOW_MS);
  const songs = createSongAdmin(deps);

  void app.register(
    async (api) => {
      api.addHook('onRequest', async (_req, reply) => {
        reply.header('Cache-Control', 'no-store');
      });

      api.setErrorHandler<FastifyError>((err, req, reply) => {
        const send = (error: AdminError['error'], message: string): FastifyReply =>
          reply.code(ADMIN_ERROR_STATUS[error]).send({ error, message } satisfies AdminError);
        if (err instanceof AdminApiError) {
          if (err.cause) req.log.error({ err: err.cause }, err.message);
          return send(err.code, err.message);
        }
        // Fastify's own messages can quote the body, which may hold the password, so they are not logged or sent.
        if (err.statusCode !== undefined && err.statusCode < 500) return send('INVALID', 'The request could not be read.');
        if (err.code === PG_BAD_CHARACTER) return send('INVALID', 'A field has a character that cannot be stored.');
        req.log.error({ err }, 'admin request failed');
        return send('INTERNAL', 'Something went wrong on the server.');
      });

      api.post('/login', async (req): Promise<AdminLoginResponse> => {
        if (!logins.allow(addressKey(req.ip), now())) {
          throw new AdminApiError('RATE_LIMITED', 'Too many login attempts. Try again in 15 minutes.');
        }
        const { password } = parse(AdminLoginSchema, req.body);
        if (!(await passwordMatches(password))) throw new AdminApiError('UNAUTHORIZED', 'Wrong password.');
        return sessions.create(now());
      });

      // Everything in here needs a session. onRequest runs before the body is read.
      await api.register(async (authed) => {
        authed.addHook('onRequest', async (req) => {
          const token = bearerToken(req.headers.authorization);
          if (!token || !sessions.isValid(token, now())) {
            throw new AdminApiError('UNAUTHORIZED', 'Log in again.');
          }
        });
        // Audio is passed on as a stream, never held in memory.
        authed.addContentTypeParser('application/octet-stream', (_req, payload, done) => done(null, payload));

        authed.post('/logout', async (req, reply) => {
          const token = bearerToken(req.headers.authorization);
          if (token) sessions.end(token);
          return reply.code(204).send();
        });

        authed.get('/songs', async (): Promise<AdminSongsResponse> => ({ songs: songs.list() }));
        authed.post('/songs', async (req, reply) =>
          reply.code(201).send(await songs.create(parse(AdminSongInputSchema, req.body))),
        );
        authed.put<{ Params: { id: string } }>('/songs/:id', async (req) =>
          songs.update(req.params.id, parse(AdminSongInputSchema, req.body)),
        );

        authed.put<{ Params: { id: string } }>('/songs/:id/disabled', async (req) =>
          songs.setDisabled(req.params.id, parse(AdminSongDisabledSchema, req.body).disabled),
        );

        authed.put<{ Params: { id: string } }>('/songs/:id/source', async (req) => {
          const { ext } = parse(AdminSourceQuerySchema, req.query);
          if (!(req.body instanceof Readable)) {
            throw new AdminApiError('INVALID', 'Send the audio file as application/octet-stream.');
          }
          const length = req.headers['content-length'];
          return songs.replaceSource(req.params.id, ext, req.body, length === undefined ? undefined : Number(length));
        });
        authed.get<{ Params: { id: string } }>('/songs/:id/source', async (req, reply) => {
          const source = await songs.openSource(req.params.id);
          return reply
            .header('Content-Type', SOURCE_TYPES[source.ext] ?? 'application/octet-stream')
            .header('Content-Length', source.size)
            .header('X-Content-Type-Options', 'nosniff')
            .send(source.stream);
        });

        authed.get('/reports', async (): Promise<AdminReportsResponse> => ({ reports: await deps.reports.list() }));
        authed.post<{ Params: { id: string } }>('/reports/:id/resolve', async (req, reply) => {
          if (!(await deps.reports.resolve(req.params.id))) {
            throw new AdminApiError('NOT_FOUND', 'There is no such report.');
          }
          return reply.code(204).send();
        });
      });
    },
    { prefix: PREFIX },
  );
}
