import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import type { SongStore } from './catalog/types';
import type { ClipService } from './clips/types';
import { systemClock, type Clock } from './room/clock';
import { sharedLogic, type GameLogic } from './room/logic';
import { createRegistry } from './room/registry';
import type { Env } from './room/model';
import { createNet } from './socket/net';
import { registerHandlers } from './socket/handlers';
import type { GameServer } from './socket/types';

export type AppDeps = {
  songs: SongStore;
  clips: ClipService;
  /** Allowed browser origin(s) for sockets and HTTP. */
  webOrigin: string | string[];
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
  const app = Fastify({ logger: deps.logger ?? false });
  await app.register(cors, { origin: origins });
  app.get('/health', async () => ({ ok: true }));
  deps.registerRoutes?.(app);

  const io: GameServer = new Server(app.server, {
    cors: { origin: origins },
    // Browsers always send Origin; a request from another site is refused. Non-browser clients send none.
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, origin === undefined || origins.includes(origin));
    },
  });

  const registry = createRegistry();
  const env: Env = {
    clock: deps.clock ?? systemClock,
    songs: deps.songs,
    clips: deps.clips,
    logic: deps.logic ?? sharedLogic,
    random: deps.random ?? Math.random,
    net: createNet(io),
    registry,
  };
  registerHandlers(io, env);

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
