import {
  CHAT_MAX_LENGTH,
  ERROR_MESSAGES,
  NameSchema,
  RoomCodeSchema,
  type Ack,
  type ErrorCode,
  type ServerToClientEvents,
  type Settings,
} from '@tune/shared';
import type { AudioEngine, PingFn } from '../audio/types';
import { StalePreloadError } from '../audio';
import { CLOCK_PING_TIMEOUT_MS } from '../config';
import type { GameSocket } from '../socket/game-socket';
import { GameStore, type ClientState } from './store';
import {
  clearSession,
  loadProfile,
  loadSession,
  saveProfile,
  saveSession,
  type KeyValueStorage,
} from './session';

export type GameActions = {
  createRoom(name: string, avatar: number): Promise<void>;
  joinRoom(code: string, name: string, avatar: number): Promise<void>;
  leaveRoom(): void;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  kick(playerId: string): Promise<void>;
  startGame(): Promise<void>;
  sendChat(text: string): Promise<void>;
  playAgain(): Promise<void>;
  /** Tap-to-turn-on-sound. Call inside a click handler. */
  unlockSound(): Promise<void>;
  clearError(): void;
};

export type GameClient = {
  store: GameStore;
  audio: AudioEngine;
  actions: GameActions;
  start(): void;
  dispose(): void;
};

export type GameClientOptions = {
  socket: GameSocket;
  audio: AudioEngine;
  storage: KeyValueStorage;
  store?: GameStore;
};

/** Text for a code, or null when it is not shown to players (it is logged instead). */
export function errorText(code: ErrorCode | null): string | null {
  if (!code) return null;
  const text = ERROR_MESSAGES[code];
  if (text === null) {
    console.warn(`Not shown to the player: ${code}`);
    return null;
  }
  return text;
}

export function createGameClient(options: GameClientOptions): GameClient {
  const { socket, audio, storage } = options;
  const store = options.store ?? new GameStore();
  const { dispatch } = store;
  const get = (): ClientState => store.getSnapshot();

  const preloads = new Map<string, Promise<boolean>>();
  let scheduledKey = '';
  let stopResync: (() => void) | null = null;
  let rejoining = false;

  const ping: PingFn = (sentAt) =>
    new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('clock ping timed out')), CLOCK_PING_TIMEOUT_MS);
      socket.emit('clock:ping', { sentAt }, (r) => {
        clearTimeout(timer);
        if (r.ok) resolve(r.data.serverTime);
        else reject(new Error(r.code));
      });
    });

  function fail(code: ErrorCode): void {
    errorText(code);
    dispatch({ type: 'error', code });
  }

  function handleAck<T>(ack: Ack<T>, onOk?: (data: T) => void): boolean {
    if (ack.ok) {
      onOk?.(ack.data);
      return true;
    }
    fail(ack.code);
    return false;
  }

  function scheduleIfReady(force: boolean): void {
    const room = get().room;
    const round = room?.round;
    if (!room || !round || room.phase !== 'playing' || round.startAt === null) return;
    const key = `${round.roundId}@${round.startAt}`;
    if (!force && key === scheduledKey) return;
    const pending = preloads.get(round.roundId);
    if (!pending) return;
    // Reserve the slot now so two events for the same round cannot both schedule it.
    scheduledKey = key;
    void pending.then((ok) => {
      const now = get().room?.round;
      if (!ok || !now || now.roundId !== round.roundId || now.startAt !== round.startAt || get().room?.phase !== 'playing') {
        if (scheduledKey === key) scheduledKey = '';
        return;
      }
      audio.schedule(round.roundId, round.startAt!);
    });
  }

  function beginPreload(roundId: string, clipUrl: string): void {
    if (preloads.has(roundId)) return;
    dispatch({ type: 'prepare', roundId });
    // One retry: a single dropped request (for example right after a refresh) should not sit a player out.
    const attempt = (): Promise<boolean | 'stale'> =>
      audio.preload(roundId, clipUrl).then(
        () => true,
        (e: unknown) => (e instanceof StalePreloadError ? 'stale' : false),
      );
    const result = attempt().then((first) => (first === false ? attempt() : first));
    preloads.set(
      roundId,
      result.then((outcome) => {
        if (outcome === 'stale') return false; // a newer preload took over; it reports for itself
        const ok = outcome;
        if (ok) {
          socket.emit('clip:ready', { roundId });
          dispatch({ type: 'clip', roundId, status: 'ready' });
        } else {
          socket.emit('clip:failed', { roundId });
          dispatch({ type: 'clip', roundId, status: 'failed' });
        }
        return ok;
      }),
    );
    for (const key of preloads.keys()) {
      if (key !== roundId && preloads.size > 2) preloads.delete(key);
    }
  }

  const handlers: { [E in keyof ServerToClientEvents]: ServerToClientEvents[E] } = {
    'room:state': (state) => {
      dispatch({ type: 'roomState', state });
      if (state.phase !== 'playing' && state.phase !== 'preparing') {
        audio.stop();
        scheduledKey = '';
      }
      const round = state.round;
      if (round?.clipUrl && !state.you.clipFailed && (state.phase === 'preparing' || state.phase === 'playing')) {
        beginPreload(round.roundId, round.clipUrl);
      }
      scheduleIfReady(false);
    },
    'room:kicked': () => {
      clearSession(storage);
      audio.stop();
      dispatch({ type: 'kicked' });
    },
    'dj:choices': (p) => dispatch({ type: 'djChoices', choices: p.choices }),
    'round:prepare': (p) => beginPreload(p.roundId, p.clipUrl),
    'round:start': (p) => {
      dispatch({ type: 'start', payload: p });
      scheduleIfReady(false);
    },
    'round:hint': (p) => dispatch({ type: 'hint', roundId: p.roundId, mask: p.mask }),
    'round:playerCorrect': (p) => {
      const roundId = get().room?.round?.roundId ?? 'round';
      dispatch({ type: 'playerCorrect', playerId: p.playerId, messageId: `gotit-${roundId}-${p.playerId}` });
    },
    'guess:result': (r) => {
      dispatch({ type: 'guessResult', result: r });
      if (r.result === 'correct') audio.playCorrectSfx();
    },
    'chat:message': (m) => dispatch({ type: 'chat', message: m }),
    'reaction:show': () => undefined,
    'round:end': (p) => {
      audio.stop();
      scheduledKey = '';
      dispatch({ type: 'roundEnd', payload: p });
    },
    'game:end': (p) => {
      audio.stop();
      dispatch({ type: 'gameEnd', payload: p });
    },
  };

  function rejoinSaved(): void {
    const session = loadSession(storage);
    const profile = loadProfile(storage);
    if (!session || rejoining) return;
    rejoining = true;
    socket.emit(
      'room:join',
      {
        code: session.code,
        name: profile?.name ?? 'Player',
        avatar: profile?.avatar ?? 0,
        sessionToken: session.sessionToken,
      },
      (ack) => {
        rejoining = false;
        if (!ack.ok) {
          clearSession(storage);
          dispatch({ type: 'left' });
          if (ack.code === 'ROOM_NOT_FOUND' || ack.code === 'KICKED') fail(ack.code);
          return;
        }
        saveSession(storage, { code: session.code, sessionToken: ack.data.sessionToken, playerId: ack.data.playerId });
      },
    );
  }

  const unsubscribers: (() => void)[] = [];

  let connectedHandled = false;

  function onConnected(): void {
    if (connectedHandled) return;
    connectedHandled = true;
    stopResync?.();
    void audio.syncClock(ping).catch((e: unknown) => console.warn('clock sync failed', e));
    stopResync = audio.startClockResync(ping, () => get().room?.phase === 'playing');
    rejoinSaved();
  }

  const actions: GameActions = {
    async createRoom(name, avatar) {
      // Must run synchronously inside the click so the browser allows sound.
      const unlocking = audio.unlock();
      const checked = NameSchema.safeParse(name);
      if (!checked.success) return fail('NAME_INVALID');
      await unlocking;
      clearSession(storage);
      dispatch({ type: 'error', code: null });
      saveProfile(storage, { name: checked.data, avatar });
      await new Promise<void>((resolve) => {
        socket.emit('room:create', { name: checked.data, avatar }, (ack) => {
          handleAck(ack, (d) => saveSession(storage, { code: d.code, sessionToken: d.sessionToken, playerId: d.playerId }));
          resolve();
        });
      });
    },
    async joinRoom(code, name, avatar) {
      const unlocking = audio.unlock();
      const checkedName = NameSchema.safeParse(name);
      if (!checkedName.success) return fail('NAME_INVALID');
      const checkedCode = RoomCodeSchema.safeParse(code);
      if (!checkedCode.success) return fail('ROOM_NOT_FOUND');
      await unlocking;
      clearSession(storage);
      dispatch({ type: 'error', code: null });
      saveProfile(storage, { name: checkedName.data, avatar });
      await new Promise<void>((resolve) => {
        socket.emit('room:join', { code: checkedCode.data, name: checkedName.data, avatar }, (ack) => {
          handleAck(ack, (d) =>
            saveSession(storage, { code: checkedCode.data, sessionToken: d.sessionToken, playerId: d.playerId }),
          );
          resolve();
        });
      });
    },
    leaveRoom() {
      socket.emit('room:leave');
      clearSession(storage);
      audio.stop();
      dispatch({ type: 'left' });
    },
    updateSettings: (patch) =>
      new Promise((resolve) => {
        socket.emit('room:settings', patch, (ack) => {
          handleAck(ack);
          resolve();
        });
      }),
    kick: (playerId) =>
      new Promise((resolve) => {
        socket.emit('room:kick', { playerId }, (ack) => {
          handleAck(ack);
          resolve();
        });
      }),
    startGame: () =>
      new Promise((resolve) => {
        dispatch({ type: 'error', code: null });
        socket.emit('game:start', (ack) => {
          handleAck(ack);
          resolve();
        });
      }),
    sendChat: (text) =>
      new Promise((resolve) => {
        const clean = text.trim();
        if (!clean || clean.length > CHAT_MAX_LENGTH) return resolve();
        socket.emit('chat:send', { text: clean }, (ack) => {
          handleAck(ack);
          resolve();
        });
      }),
    playAgain: () =>
      new Promise((resolve) => {
        socket.emit('game:again', (ack) => {
          handleAck(ack);
          resolve();
        });
      }),
    async unlockSound() {
      await audio.unlock();
      scheduleIfReady(true);
    },
    clearError() {
      dispatch({ type: 'error', code: null });
    },
  };

  return {
    store,
    audio,
    actions,
    start() {
      dispatch({ type: 'audioState', state: audio.getState() });
      unsubscribers.push(
        audio.subscribe((e) => {
          if (e.type === 'state') {
            dispatch({ type: 'audioState', state: e.state });
            if (e.state === 'ready') scheduleIfReady(true);
          } else if (e.type === 'playing') {
            dispatch({ type: 'playing', playing: e.playing });
          } else if (e.type === 'preload' && e.status === 'loading') {
            dispatch({ type: 'clip', roundId: e.roundId, status: 'loading' });
          }
        }),
      );
      for (const name of Object.keys(handlers) as (keyof ServerToClientEvents)[]) {
        socket.on(name, handlers[name] as never);
      }
      unsubscribers.push(
        socket.onConnection((status) => {
          dispatch({ type: 'conn', status });
          if (status === 'connected') onConnected();
          else connectedHandled = false;
        }),
      );
      socket.connect();
      if (socket.connected) {
        dispatch({ type: 'conn', status: 'connected' });
        onConnected();
      }
    },
    dispose() {
      stopResync?.();
      unsubscribers.forEach((u) => u());
      unsubscribers.length = 0;
      for (const name of Object.keys(handlers) as (keyof ServerToClientEvents)[]) {
        socket.off(name, handlers[name] as never);
      }
      audio.stop();
      socket.disconnect();
    },
  };
}
