import { io as ioClient, type Socket } from 'socket.io-client';
import type { Ack, Settings } from '@tune/shared';
import { createApp, type AppDeps, type AppHandle } from '../../src/app';
import { FakeClock } from './fake-clock';
import { makeClips, makeReports, makeSongStore, makeSongs, type FakeClips, type FakeReports, type FakeSongs } from './fakes';
import type { Song } from '@tune/shared';

export const ORIGIN = 'http://localhost:5173';
const WAIT_MS = 3000;

/** The browser id makeRoom gives to the player at this position. */
export const clientIdOf = (i: number): string => `browser-id-of-player-${i}`;

type Logged = { event: string; payload: unknown };

export class TestClient {
  readonly socket: Socket;
  readonly log: Logged[] = [];
  playerId = '';
  token = '';
  code = '';
  private waiters: (() => void)[] = [];

  constructor(socket: Socket) {
    this.socket = socket;
    socket.onAny((event: string, payload: unknown) => {
      this.log.push({ event, payload });
      for (const w of [...this.waiters]) w();
    });
  }

  emitAck<T = Record<string, never>>(event: string, payload?: unknown): Promise<Ack<T>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ack for ${event}`)), WAIT_MS);
      const cb = (r: Ack<T>) => {
        clearTimeout(timer);
        resolve(r);
      };
      if (payload === undefined) this.socket.emit(event, cb);
      else this.socket.emit(event, payload, cb);
    });
  }

  emit(event: string, payload?: unknown): void {
    this.socket.emit(event, payload);
  }

  mark(): number {
    return this.log.length;
  }

  find<T = unknown>(event: string, pred: (p: T) => boolean = () => true, since = 0): T | undefined {
    for (let i = since; i < this.log.length; i++) {
      const e = this.log[i]!;
      if (e.event === event && pred(e.payload as T)) return e.payload as T;
    }
    return undefined;
  }

  all<T = unknown>(event: string, since = 0): T[] {
    return this.log.slice(since).filter((e) => e.event === event).map((e) => e.payload as T);
  }

  waitFor<T = unknown>(event: string, pred: (p: T) => boolean = () => true, since = 0): Promise<T> {
    return new Promise((resolve, reject) => {
      const check = (): boolean => {
        const hit = this.find<T>(event, pred, since);
        if (hit !== undefined) {
          cleanup();
          resolve(hit);
          return true;
        }
        return false;
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`timed out waiting for ${event}`));
      }, WAIT_MS);
      const cleanup = () => {
        clearTimeout(timer);
        this.waiters = this.waiters.filter((w) => w !== check);
      };
      if (!check()) this.waiters.push(check);
    });
  }

  /** Last room:state received. */
  state(): import('@tune/shared').PublicState {
    const all = this.all<import('@tune/shared').PublicState>('room:state');
    const last = all[all.length - 1];
    if (!last) throw new Error('no room:state yet');
    return last;
  }

  close(): void {
    this.socket.close();
  }
}

export type Harness = {
  url: string;
  clock: FakeClock;
  clips: FakeClips;
  songs: Song[];
  store: FakeSongs;
  reports: FakeReports;
  handle: AppHandle;
  clients: TestClient[];
  connect(opts?: { origin?: string; headers?: Record<string, string> }): Promise<TestClient>;
  /** Host creates a room, the others join it. Returns all clients, host first. */
  makeRoom(players: number, settings?: Partial<Settings>): Promise<TestClient[]>;
  /** Start a game and get every client to round:start. Returns the roundId. */
  startRound(clients: TestClient[]): Promise<{ roundId: string; startAt: number; endAt: number }>;
  stop(): Promise<void>;
};

export async function startHarness(opts: { songs?: Song[]; songCount?: number; trustProxy?: boolean; registerRoutes?: AppDeps['registerRoutes'] } = {}): Promise<Harness> {
  const clock = new FakeClock();
  const clips = makeClips();
  const songs = opts.songs ?? makeSongs(opts.songCount);
  const store = makeSongStore(songs);
  const reports = makeReports();
  const handle = await createApp({
    songs: store,
    clips,
    reports,
    webOrigin: ORIGIN,
    clock,
    trustProxy: opts.trustProxy,
    registerRoutes: opts.registerRoutes,
    random: () => 0.5,
  });
  const port = await handle.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;
  const clients: TestClient[] = [];

  const connect: Harness['connect'] = async (o = {}) => {
    const socket = ioClient(url, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { origin: o.origin ?? ORIGIN, ...o.headers },
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', (e) => reject(e));
    });
    const c = new TestClient(socket);
    clients.push(c);
    return c;
  };

  const makeRoom: Harness['makeRoom'] = async (n, settings) => {
    const host = await connect();
    const created = await host.emitAck<{ code: string; playerId: string; sessionToken: string }>('room:create', {
      name: 'Host',
      avatar: 0,
      clientId: clientIdOf(0),
    });
    if (!created.ok) throw new Error(`create failed ${created.code}`);
    host.code = created.data.code;
    host.playerId = created.data.playerId;
    host.token = created.data.sessionToken;
    const all = [host];
    for (let i = 1; i < n; i++) {
      const c = await connect();
      const r = await c.emitAck<{ playerId: string; sessionToken: string }>('room:join', {
        code: host.code,
        name: `P${i}`,
        avatar: i,
        clientId: clientIdOf(i),
      });
      if (!r.ok) throw new Error(`join failed ${r.code}`);
      c.code = host.code;
      c.playerId = r.data.playerId;
      c.token = r.data.sessionToken;
      all.push(c);
    }
    if (settings) {
      const r = await host.emitAck('room:settings', settings);
      if (!r.ok) throw new Error(`settings failed ${r.code}`);
    }
    return all;
  };

  const startRound: Harness['startRound'] = async (cs) => {
    const marks = cs.map((c) => c.mark());
    const r = await cs[0]!.emitAck('game:start');
    if (!r.ok) throw new Error(`start failed ${r.code}`);
    const prepares = await Promise.all(
      cs.map((c, i) => c.waitFor<{ roundId: string; clipUrl: string }>('round:prepare', () => true, marks[i])),
    );
    const roundId = prepares[0]!.roundId;
    const marks2 = cs.map((c) => c.mark());
    for (const c of cs) c.emit('clip:ready', { roundId });
    const starts = await Promise.all(
      cs.map((c, i) => c.waitFor<{ roundId: string; startAt: number; endAt: number }>('round:start', () => true, marks2[i])),
    );
    return starts[0]!;
  };

  return {
    url,
    clock,
    clips,
    songs,
    store,
    reports,
    handle,
    clients,
    connect,
    makeRoom,
    startRound,
    async stop() {
      for (const c of clients) c.close();
      await handle.close();
    },
  };
}

/** Let the server finish handling what was just sent. Real time, a few ms. */
export const settle = (ms = 40): Promise<void> => new Promise((r) => setTimeout(r, ms));
