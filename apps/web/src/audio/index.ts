import { CLIP_LENGTH_MS, CLOCK_RESYNC_MS } from '@tune/shared';
import { measureOffset, PING_TIMEOUT_MS } from './clock-sync';
import { delayUntil } from './clock-math';
import type {
  BufferLike,
  ContextFactory,
  ContextLike,
  FetchLike,
  GainLike,
  KeyValueStore,
  SourceLike,
} from './context-types';
import {
  playCorrectChime,
  playTone,
  TEST_TONE_HZ,
  TEST_TONE_PEAK_GAIN,
  TEST_TONE_SECONDS,
} from './sfx';
import type { AudioEngine, AudioEvent, AudioState, PingFn } from './types';
import { clamp01, defaultStore, loadVolumes, saveVolumes } from './volume-store';

export type * from './types';

export type AudioEngineOptions = {
  /** Returns a new context, or throws when Web Audio is missing. */
  createContext?: ContextFactory;
  fetch?: FetchLike;
  storage?: KeyValueStore | null;
  /** Local epoch ms. Never compare it with a server time without the offset. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  pingTimeoutMs?: number;
};

/** Rejection reason when a newer round replaced the one being preloaded. */
export class StalePreloadError extends Error {
  constructor(roundId: string) {
    super(`preload for round ${roundId} was superseded`);
    this.name = 'StalePreloadError';
  }
}

const SILENT_BUFFER_SAMPLES = 1;
const SILENT_BUFFER_CHANNELS = 1;
const SILENT_BUFFER_RATE = 22_050;
const MS_PER_SECOND = 1_000;

type WebkitWindow = { AudioContext?: new () => unknown; webkitAudioContext?: new () => unknown };

function defaultContextFactory(): ContextFactory {
  return () => {
    const w = globalThis as unknown as WebkitWindow;
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio is not supported');
    return new Ctor() as ContextLike;
  };
}

function defaultFetch(): FetchLike {
  return (url, init) => globalThis.fetch(url, init);
}

function decode(ctx: ContextLike, data: ArrayBuffer): Promise<BufferLike> {
  return new Promise<BufferLike>((resolve, reject) => {
    try {
      // Promise form where supported, callbacks for old Safari. Settling twice is harmless.
      const maybe = ctx.decodeAudioData(data, resolve, reject);
      if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject);
    } catch (e) {
      reject(e instanceof Error ? e : new Error('decode failed'));
    }
  });
}

export function createAudioEngine(opts: AudioEngineOptions = {}): AudioEngine {
  const createContext = opts.createContext ?? defaultContextFactory();
  const doFetch = opts.fetch ?? defaultFetch();
  const store = opts.storage === undefined ? defaultStore() : opts.storage;
  const now = opts.now ?? (() => Date.now());
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pingTimeoutMs = opts.pingTimeoutMs ?? PING_TIMEOUT_MS;

  let state: AudioState = 'locked';
  let ctx: ContextLike | null = null;
  let musicGain: GainLike | null = null;
  let sfxGain: GainLike | null = null;
  let offset = 0;
  let volumes = loadVolumes(store);
  const listeners = new Set<(e: AudioEvent) => void>();

  // Preload / playback state. Only the newest round matters.
  let latestRound: string | null = null;
  let fetchAbort: AbortController | null = null;
  let buffer: { roundId: string; data: BufferLike } | null = null;
  let source: SourceLike | null = null;
  let playingRound: string | null = null;
  let startCtxTime = 0;
  let clipSeconds = 0;
  let startTimer: ReturnType<typeof setTimeout> | null = null;
  let playing = false;

  function emit(e: AudioEvent): void {
    for (const l of [...listeners]) l(e);
  }

  function setState(next: AudioState): void {
    if (next === state) return;
    state = next;
    emit({ type: 'state', state });
  }

  function applyVolumes(): void {
    if (musicGain) musicGain.gain.value = volumes.muted ? 0 : volumes.music;
    if (sfxGain) sfxGain.gain.value = volumes.muted ? 0 : volumes.sfx;
  }

  function ensureContext(): ContextLike | null {
    if (ctx) return ctx;
    if (state === 'unsupported') return null;
    try {
      const c = createContext();
      ctx = c;
      musicGain = c.createGain();
      sfxGain = c.createGain();
      musicGain.connect(c.destination);
      sfxGain.connect(c.destination);
      applyVolumes();
      c.onstatechange = () => {
        if (c.state === 'running') {
          setState('ready');
        } else if (state === 'ready') {
          // Suspended or interrupted (phone call, tab switch). Try to come back.
          setState('locked');
          c.resume().catch(() => undefined);
        }
      };
      return c;
    } catch {
      setState('unsupported');
      return null;
    }
  }

  function playSilentBuffer(c: ContextLike): void {
    try {
      const b = c.createBuffer(SILENT_BUFFER_CHANNELS, SILENT_BUFFER_SAMPLES, SILENT_BUFFER_RATE);
      const s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      s.start(0);
    } catch {
      // Unlock trick only; failure is not fatal.
    }
  }

  function clearStartTimer(): void {
    if (startTimer !== null) {
      clearTimeout(startTimer);
      startTimer = null;
    }
  }

  function setPlaying(roundId: string, value: boolean): void {
    if (playing === value) return;
    playing = value;
    emit({ type: 'playing', roundId, playing: value });
  }

  function stop(): void {
    clearStartTimer();
    const s = source;
    const round = playingRound;
    source = null;
    playingRound = null;
    startCtxTime = 0;
    clipSeconds = 0;
    if (s) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        // Already stopped or never started.
      }
      try {
        s.disconnect();
      } catch {
        // Ignore.
      }
    }
    if (round !== null) setPlaying(round, false);
  }

  const engine: AudioEngine = {
    async unlock() {
      const c = ensureContext();
      if (!c) return state;
      playSilentBuffer(c);
      try {
        await c.resume();
      } catch {
        // Stays locked; the next tap tries again.
      }
      setState(c.state === 'running' ? 'ready' : 'locked');
      return state;
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async syncClock(ping: PingFn) {
      offset = await measureOffset(ping, { now, sleep, pingTimeoutMs });
    },
    startClockResync(ping, isRoundActive) {
      let busy = false;
      const timer = setInterval(() => {
        if (busy || isRoundActive()) return;
        busy = true;
        engine
          .syncClock(ping)
          .catch(() => undefined)
          .finally(() => {
            busy = false;
          });
      }, CLOCK_RESYNC_MS);
      return () => clearInterval(timer);
    },
    getOffset: () => offset,
    serverNow: () => now() + offset,

    async preload(roundId, clipUrl) {
      latestRound = roundId;
      fetchAbort?.abort();
      const abort = new AbortController();
      fetchAbort = abort;
      stop();
      buffer = null;
      emit({ type: 'preload', roundId, status: 'loading' });
      const isStale = () => latestRound !== roundId;
      try {
        const c = ensureContext();
        if (!c) throw new Error('Web Audio is not supported');
        const res = await doFetch(clipUrl, { signal: abort.signal });
        if (!res.ok) throw new Error(`clip request failed with status ${res.status}`);
        const data = await res.arrayBuffer();
        if (isStale()) throw new StalePreloadError(roundId);
        const decoded = await decode(c, data);
        if (isStale()) throw new StalePreloadError(roundId);
        buffer = { roundId, data: decoded };
        emit({ type: 'preload', roundId, status: 'ready' });
      } catch (e) {
        if (isStale()) {
          throw e instanceof StalePreloadError ? e : new StalePreloadError(roundId);
        }
        emit({ type: 'preload', roundId, status: 'failed' });
        throw e instanceof Error ? e : new Error('clip preload failed');
      }
    },

    schedule(roundId, startAt) {
      const c = ctx;
      if (!c || !musicGain || buffer?.roundId !== roundId || latestRound !== roundId) return;
      stop();
      const duration = Math.min(buffer.data.duration, CLIP_LENGTH_MS / MS_PER_SECOND);
      const delay = delayUntil(startAt, now(), offset);
      if (delay < 0 && -delay >= duration) return; // clip is already over
      const s = c.createBufferSource();
      s.buffer = buffer.data;
      s.connect(musicGain);
      const base = c.currentTime;
      if (delay >= 0) {
        startCtxTime = base + delay;
        s.start(startCtxTime);
      } else {
        startCtxTime = base + delay; // virtual start in the past
        s.start(base, -delay);
      }
      clipSeconds = duration;
      source = s;
      playingRound = roundId;
      s.onended = () => {
        if (source !== s) return;
        source = null;
        clearStartTimer();
        setPlaying(roundId, false);
      };
      if (delay > 0) {
        startTimer = setTimeout(() => {
          startTimer = null;
          if (source === s) setPlaying(roundId, true);
        }, delay * MS_PER_SECOND);
      } else {
        setPlaying(roundId, true);
      }
    },
    stop,
    progress() {
      if (!ctx || !source || clipSeconds <= 0) return 0;
      const p = (ctx.currentTime - startCtxTime) / clipSeconds;
      return Math.min(1, Math.max(0, p));
    },
    isPlaying() {
      if (!ctx || !source) return false;
      const t = ctx.currentTime - startCtxTime;
      return t >= 0 && t < clipSeconds;
    },

    getVolumes: () => ({ ...volumes }),
    setMusicVolume(v) {
      volumes = { ...volumes, music: clamp01(v) };
      applyVolumes();
      saveVolumes(store, volumes);
    },
    setSfxVolume(v) {
      volumes = { ...volumes, sfx: clamp01(v) };
      applyVolumes();
      saveVolumes(store, volumes);
    },
    setMuted(m) {
      volumes = { ...volumes, muted: m };
      applyVolumes();
      saveVolumes(store, volumes);
    },
    playCorrectSfx() {
      if (state !== 'ready' || !ctx || !sfxGain) return;
      playCorrectChime(ctx, sfxGain);
    },
    async testSound() {
      if (state !== 'ready') await engine.unlock();
      if (state !== 'ready' || !ctx || !musicGain) return;
      const c = ctx;
      const out = musicGain;
      await new Promise<void>((resolve) => {
        playTone(c, out, TEST_TONE_HZ, c.currentTime, TEST_TONE_SECONDS, TEST_TONE_PEAK_GAIN, resolve);
      });
    },
  };

  return engine;
}
