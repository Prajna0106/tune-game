import cors from '@fastify/cors';
import { MAX_SOCKETS_PER_ADDRESS, SOCKET_MAX_MESSAGE_BYTES } from '@tune/shared';
import type { IncomingMessage } from 'node:http';
import Fastify, { type FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import type { SongStore } from './catalog/types';
import type { ClipService } from './clips/types';
import type { ReportStore } from './reports/types';
import { systemClock, type Clock } from './room/clock';
import { sharedLogic, type GameLogic } from './room/logic';
import { createRegistry } from './room/registry';
import type { Env } from './room/model';
import { ConnectionCounter, clientAddress, createNet, limitBacklog } from './socket/net';
import { registerHandlers } from './socket/handlers';
import type { GameServer, GameSocket } from './socket/types';

export type AppDeps = {
  songs: SongStore;
  clips: ClipService;
  reports: Pick<ReportStore, 'add'>;
  /** Allowed browser origin(s) for sockets and HTTP. */
  webOrigin: string | string[];
  /**
   * Set only when every request comes through one proxy of ours that adds the real address to x-forwarded-for.
   * If the server can also be reached directly, a client can then make up its address.
   */
  trustProxy?: boolean;
  clock?: Clock;
  logic?: GameLogic;
  random?: () => number;
  /** Extra HTTP routes, e.g. the local clip route. */
  registerRoutes?: (app: FastifyInstance) => void;
  logger?: boolean;
};

export type AppHandle = {
  app: FastifyInstance;
  io: GameServer;
  env: Env;
  /** Listen and return the port in use. Pass 0 for a free port. */
  listen(port: number, host?: string): Promise<number>;
  close(): Promise<void>;
};

export async function createApp(deps: AppDeps): Promise<AppHandle> {
  const origins = Array.isArray(deps.webOrigin) ? deps.webOrigin : [deps.webOrigin];
  const trustProxy = deps.trustProxy ?? false;
  // Trust one hop only, so request.ip is the last address in x-forwarded-for, the same as clientAddress() uses.
  // `true` would give the first address, which the client can make up.
  const app = Fastify({
    // Request logs hold no player address and no query string, because clip links are signed there.
    logger: deps.logger ? { serializers: { req: (r) => ({ method: r.method, url: r.url.split('?')[0] }) } } : false,
    trustProxy: trustProxy && ((_address: string, hop: number) => hop === 0),
  });
  await app.register(cors, { origin: origins, methods: ['GET', 'HEAD', 'POST', 'PUT', 'OPTIONS'] });
  app.get('/health', async () => ({ ok: true }));
  deps.registerRoutes?.(app);

  const connections = new ConnectionCounter();
  const addressOf = (req: IncomingMessage): string =>
    clientAddress({ address: req.socket.remoteAddress ?? '', headers: req.headers }, trustProxy);

  const io: GameServer = new Server(app.server, {
    cors: { origin: origins },
    maxHttpBufferSize: SOCKET_MAX_MESSAGE_BYTES,
    // Browsers always send Origin; a request from another site is refused. Non-browser clients send none.
    // This runs for each new connection, not for the requests that follow in it.
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const known = origin === undefined || origins.includes(origin);
      callback(null, known && connections.count(addressOf(req)) < MAX_SOCKETS_PER_ADDRESS);
    },
  });
  io.engine.on('connection', (conn: GameSocket['conn']) => {
    connections.add(addressOf(conn.request), conn);
    limitBacklog(conn);
  });

  const registry = createRegistry();
  const env: Env = {
    clock: deps.clock ?? systemClock,
    songs: deps.songs,
    clips: deps.clips,
    reports: deps.reports,
    logic: deps.logic ?? sharedLogic,
    random: deps.random ?? Math.random,
    net: createNet(io),
    registry,
  };
  registerHandlers(io, env, { trustProxy });

  return {
    app,
    io,
    env,
    async listen(port, host = '0.0.0.0') {
      await app.listen({ port, host });
      const addr = app.server.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    async close() {
      for (const room of registry.all()) room.timers.clearAll();
      await io.close();
      await app.close().catch(() => undefined);
    },
  };
}
