import {
  CHAT_MAX_LENGTH,
  ERROR_MESSAGES,
  NameSchema,
  REJOIN_GRACE_MS,
  RoomCodeSchema,
  type Ack,
  type EmptyAck,
  type ErrorCode,
  type ReportPayload,
  type ServerToClientEvents,
  type Settings,
} from '@tune/shared';
import type { AudioEngine, PingFn } from '../audio/types';
import { StalePreloadError } from '../audio';
import { CLOCK_PING_TIMEOUT_MS, REACTION_SHOW_MS, REJOIN_RETRY_MS, REPLY_TIMEOUT_MS } from '../config';
import type { GameSocket } from '../socket/game-socket';
import { linkedRoom, type RoomAddress } from './address';
import { GameStore, type ClientState, type DialogState } from './store';
import {
  clearSession,
  loadClientId,
  loadProfile,
  loadSession,
  safeStorage,
  saveProfile,
  saveSession,
  type KeyValueStorage,
  type StoredSession,
} from './session';

export type DjChoiceIndex = 0 | 1 | 2;

/** null when the server accepted it, otherwise its error code, or NO_REPLY when no answer came in time. */
export type Outcome = ErrorCode | 'NO_REPLY' | null;

export type GameActions = {
  createRoom(name: string, avatar: number): Promise<void>;
  joinRoom(code: string, name: string, avatar: number): Promise<void>;
  leaveRoom(): void;
  updateSettings(patch: Partial<Settings>): Promise<Outcome>;
  kick(playerId: string): Promise<void>;
  startGame(): Promise<void>;
  sendChat(text: string): Promise<Outcome>;
  /** The DJ's choice of song. */
  pickSong(choice: DjChoiceIndex): Promise<void>;
  voteSkip(): Promise<void>;
  voteKick(playerId: string): Promise<Outcome>;
  sendReaction(emoji: string): void;
  sendReport(report: ReportPayload): Promise<Outcome>;
  openDialog(dialog: DialogState): void;
  closeDialog(): void;
  playAgain(): Promise<void>;
  /** Tap-to-turn-on-sound. Call inside a click handler. */
  unlockSound(): Promise<void>;
  clearError(): void;
  /** Takes the seat back from the tab that has it now. */
  playHere(): void;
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
  /** The room code in the address bar. */
  address: RoomAddress;
  store?: GameStore;
};

/** This room will never let the player back in. */
function isShut(code: ErrorCode): boolean {
  return code === 'ROOM_NOT_FOUND' || code === 'KICKED';
}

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

/** What to tell the player about a request that did not work. */
export function outcomeText(outcome: Exclude<Outcome, null>, fallback: string): string {
  return outcome === 'NO_REPLY' ? fallback : (ERROR_MESSAGES[outcome] ?? fallback);
}

export function createGameClient(options: GameClientOptions): GameClient {
  const { socket, audio, address } = options;
  const storage = safeStorage(() => options.storage);
  const store = options.store ?? new GameStore();
  const { dispatch } = store;
  const get = (): ClientState => store.getSnapshot();

  const preloads = new Map<string, Promise<boolean>>();
  /** What was last said about a clip. The server only hears it from someone who has a seat, so it is said again after a rejoin. */
  let clipReport: { event: 'clip:ready' | 'clip:failed'; roundId: string } | null = null;
  let scheduledKey = '';
  let stopResync: (() => void) | null = null;
  /** This page's own seat. Another tab may have saved a different one in the shared storage. */
  let seat: StoredSession | null = null;
  /** Counts requests for a seat, so a late refusal of an old one changes nothing. */
  let joinRun = 0;
  /** Requests up to this one ended with leaving the room. A late "ok" to them is void. */
  let endedRun = 0;
  /** The room just left. State the server had already sent for it must not bring it back. */
  let leftCode: string | null = null;
  let online = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryUntil: number | null = null;
  const reactionTimers = new Set<ReturnType<typeof setTimeout>>();
  let reactionCount = 0;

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
    // Codes without a text are only logged. They must not replace a message the player can still read.
    if (errorText(code) !== null) dispatch({ type: 'error', code });
  }

  function handleAck<T>(ack: Ack<T>, onOk?: (data: T) => void): boolean {
    if (ack.ok) {
      onOk?.(ack.data);
      return true;
    }
    fail(ack.code);
    return false;
  }

  /** Sends an event whose reply carries no data. Shows the error, if any, unless the caller does. Always ends. */
  function request(
    send: (ack: (r: Ack<EmptyAck>) => void) => void,
    show: 'show' | 'quiet' = 'show',
  ): Promise<Outcome> {
    return new Promise((resolve) => {
      let waiting = true;
      const timer = setTimeout(() => {
        waiting = false;
        resolve('NO_REPLY');
      }, REPLY_TIMEOUT_MS);
      send((ack) => {
        if (!waiting) return;
        clearTimeout(timer);
        if (show === 'show') handleAck(ack);
        resolve(ack.ok ? null : ack.code);
      });
    });
  }

  function showReaction(playerId: string, emoji: string): void {
    reactionCount += 1;
    const id = `reaction-${reactionCount}`;
    dispatch({ type: 'reaction', playerId, reaction: { id, emoji } });
    const timer = setTimeout(() => {
      reactionTimers.delete(timer);
      dispatch({ type: 'reactionExpired', playerId, id });
    }, REACTION_SHOW_MS);
    reactionTimers.add(timer);
  }

  const currentSeat = (): StoredSession | null => seat ?? loadSession(storage);

  function forgetSeat(): void {
    const mine = seat;
    const saved = loadSession(storage);
    seat = null;
    if (!mine || saved?.sessionToken === mine.sessionToken) clearSession(storage);
  }

  function stopRetry(): void {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  }

  /** Ends the wait for a seat, if there was one. */
  function endWait(): void {
    stopRetry();
    retryUntil = null;
    if (online) dispatch({ type: 'conn', status: 'connected' });
  }

  function askForSeat(): number {
    endWait();
    leftCode = null;
    joinRun += 1;
    return joinRun;
  }

  function takeSeat(run: number, next: StoredSession): void {
    if (run <= endedRun) return;
    seat = next;
    saveSession(storage, next);
    address.show(next.code);
    endWait();
    if (clipReport) socket.emit(clipReport.event, { roundId: clipReport.roundId });
  }

  function forgetClips(): void {
    preloads.clear();
    clipReport = null;
    audio.stop();
    scheduledKey = '';
  }

  function goHome(type: 'kicked' | 'closed' | 'left'): void {
    endedRun = joinRun;
    leftCode = get().room?.code ?? null;
    endWait();
    forgetSeat();
    address.clear();
    forgetClips();
    dispatch({ type });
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
    const report = result.then((outcome) => {
      if (outcome === 'stale') return false; // a newer preload took over; it reports for itself
      if (preloads.get(roundId) !== report) return false; // the player has left the room since
      clipReport = { event: outcome ? 'clip:ready' : 'clip:failed', roundId };
      socket.emit(clipReport.event, { roundId });
      dispatch({ type: 'clip', roundId, status: outcome ? 'ready' : 'failed' });
      return outcome;
    });
    preloads.set(roundId, report);
    for (const key of preloads.keys()) {
      if (key !== roundId && preloads.size > 2) preloads.delete(key);
    }
  }

  const handlers: { [E in keyof ServerToClientEvents]: ServerToClientEvents[E] } = {
    'room:state': (state) => {
      if (state.code === leftCode) return;
      address.show(state.code);
      // A skipped song is replaced by a new round. Its sound must stop before the new clip has loaded.
      const replaced = get().room?.round?.roundId !== state.round?.roundId;
      dispatch({ type: 'roomState', state });
      if (replaced || (state.phase !== 'playing' && state.phase !== 'preparing')) {
        audio.stop();
        scheduledKey = '';
      }
      const round = state.round;
      // Someone who already knows the answer sits out too, but may listen.
      const loads = !state.you.clipFailed || state.you.knowsAnswer;
      if (round?.clipUrl && loads && (state.phase === 'preparing' || state.phase === 'playing')) {
        beginPreload(round.roundId, round.clipUrl);
      }
      scheduleIfReady(false);
    },
    'room:kicked': () => goHome('kicked'),
    'room:closed': () => goHome('closed'),
    'dj:choices': (p) => dispatch({ type: 'djChoices', choices: p.choices, endAt: p.endAt }),
    'round:prepare': (p) => {
      const current = get().room?.round;
      if (current?.roundId !== p.roundId) return; // for a round that was already replaced
      beginPreload(p.roundId, p.clipUrl);
    },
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
      if (r.result !== 'close') audio.playCorrectSfx();
    },
    'chat:message': (m) => dispatch({ type: 'chat', message: m }),
    'reaction:show': (p) => showReaction(p.playerId, p.emoji),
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

  /** Asks for the saved seat again, after a refresh or a lost connection. */
  function rejoinSaved(): void {
    stopRetry();
    const session = currentSeat();
    if (!session) return;
    const profile = loadProfile(storage);
    leftCode = null;
    joinRun += 1;
    const run = joinRun;
    const request = {
      code: session.code,
      name: profile?.name ?? 'Player',
      avatar: profile?.avatar ?? 0,
      sessionToken: session.sessionToken,
      clientId: loadClientId(storage),
    };
    socket.emit('room:join', request, (ack) => {
      if (ack.ok) {
        takeSeat(run, { code: session.code, sessionToken: ack.data.sessionToken, playerId: ack.data.playerId });
      } else if (run === joinRun) {
        if (ack.code === 'RATE_LIMITED' && waitForSeat()) return;
        loseSeat(session, ack.code);
      }
    });
  }

  /** Tries again after a pause while the server may still hold the seat. False once that time is over. */
  function waitForSeat(): boolean {
    const now = Date.now();
    retryUntil ??= now + REJOIN_GRACE_MS;
    if (now + REJOIN_RETRY_MS > retryUntil) return false;
    retryTimer = setTimeout(rejoinSaved, REJOIN_RETRY_MS);
    dispatch({ type: 'conn', status: 'reconnecting' });
    return true;
  }

  /** The seat is gone. Only someone whose address names that room needs to hear why. */
  function loseSeat(session: StoredSession, code: ErrorCode): void {
    const linked = address.code() === session.code;
    endWait();
    forgetSeat();
    if (isShut(code)) address.clear();
    forgetClips();
    dispatch({ type: 'left' });
    if (linked) fail(code);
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
      dispatch({ type: 'error', code: null });
      saveProfile(storage, { name: checked.data, avatar });
      const run = askForSeat();
      await new Promise<void>((resolve) => {
        socket.emit('room:create', { name: checked.data, avatar, clientId: loadClientId(storage) }, (ack) => {
          handleAck(ack, (d) => takeSeat(run, { code: d.code, sessionToken: d.sessionToken, playerId: d.playerId }));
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
      dispatch({ type: 'error', code: null });
      saveProfile(storage, { name: checkedName.data, avatar });
      const run = askForSeat();
      // The same room again: ask for the seat that is still saved, not for a second one.
      const saved = currentSeat();
      const mine = saved?.code === checkedCode.data ? saved : null;
      const request = {
        code: checkedCode.data,
        name: checkedName.data,
        avatar,
        clientId: loadClientId(storage),
        ...(mine ? { sessionToken: mine.sessionToken } : {}),
      };
      await new Promise<void>((resolve) => {
        socket.emit('room:join', request, (ack) => {
          handleAck(ack, (d) =>
            takeSeat(run, { code: checkedCode.data, sessionToken: d.sessionToken, playerId: d.playerId }),
          );
          if (mine && !ack.ok && isShut(ack.code)) forgetSeat();
          resolve();
        });
      });
    },
    leaveRoom() {
      socket.emit('room:leave');
      goHome('left');
    },
    updateSettings: (patch) => request((ack) => socket.emit('room:settings', patch, ack)),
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
    async sendChat(text) {
      const clean = text.trim();
      if (!clean || clean.length > CHAT_MAX_LENGTH) return null;
      const outcome = await request((ack) => socket.emit('chat:send', { text: clean }, ack));
      if (outcome === null && get().error) dispatch({ type: 'error', code: null });
      return outcome;
    },
    async pickSong(choice) {
      const { djChoices, djPick } = get();
      const chosen = djChoices?.choices[choice];
      if (!chosen || djPick) return;
      dispatch({ type: 'djPicked', choice: chosen });
      const code = await request((ack) => socket.emit('dj:pick', { choice }, ack));
      // Without an answer nobody knows if it counted. While there is still time, let the DJ press again.
      if (code === 'NO_REPLY' && get().room?.phase !== 'picking') return;
      dispatch({ type: 'djPickResult', ok: code === null });
    },
    async voteSkip() {
      const roundId = get().room?.round?.roundId;
      if (roundId) await request((ack) => socket.emit('round:voteSkip', { roundId }, ack));
    },
    voteKick: (playerId) => request((ack) => socket.emit('room:voteKick', { playerId }, ack), 'quiet'),
    sendReaction(emoji) {
      // Do not let the socket queue these while offline: they would all arrive at once later.
      if (get().conn === 'connected') socket.emit('reaction:send', { emoji });
    },
    sendReport: (report) => request((ack) => socket.emit('report:send', report, ack), 'quiet'),
    openDialog(dialog) {
      dispatch({ type: 'dialog', dialog });
    },
    closeDialog() {
      dispatch({ type: 'dialog', dialog: null });
    },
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
    playHere() {
      dispatch({ type: 'conn', status: 'reconnecting' });
      socket.connect();
    },
  };

  return {
    store,
    audio,
    actions,
    start() {
      // An invite link wins over a seat saved from another room.
      const linked = linkedRoom(address);
      if (linked && loadSession(storage)?.code !== linked) clearSession(storage);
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
          online = status === 'connected';
          dispatch({ type: 'conn', status });
          if (online) return onConnected();
          connectedHandled = false;
          stopRetry();
          if (status === 'replaced') {
            // The other tab plays the song now.
            audio.stop();
            scheduledKey = '';
          }
        }),
      );
      socket.connect();
      if (socket.connected) {
        online = true;
        dispatch({ type: 'conn', status: 'connected' });
        onConnected();
      }
    },
    dispose() {
      stopResync?.();
      stopRetry();
      reactionTimers.forEach((t) => clearTimeout(t));
      reactionTimers.clear();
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
