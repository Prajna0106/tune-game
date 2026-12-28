import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIP_LENGTH_MS, CLOCK_PING_COUNT, CLOCK_RESYNC_MS } from '@tune/shared';
import { createAudioEngine, StalePreloadError } from './index';
import type { AudioEvent } from './types';
import { FakeContext, memoryStore, okFetch } from './fake-context';
import { VOLUME_STORAGE_KEY } from './volume-store';
import { SFX_TOTAL_SECONDS } from './sfx';

// Faithful fakes of the shared clock functions (another agent implements the real ones).
// They follow the documented formulas, so these tests also hold against the real code.
vi.mock('@tune/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tune/shared')>();
  return {
    ...actual,
    computeSample: (sentAt: number, receivedAt: number, serverTime: number) => ({
      offset: serverTime - (sentAt + receivedAt) / 2,
      rtt: receivedAt - sentAt,
    }),
    bestOffset: (samples: Array<{ offset: number; rtt: number }>) => {
      let best: { offset: number; rtt: number } | undefined;
      for (const s of samples) if (!best || s.rtt < best.rtt) best = s;
      return best ? best.offset : 0;
    },
    secondsUntil: (startAt: number, localNow: number, offset: number) => (startAt - (localNow + offset)) / 1000,
  };
});

const FIVE_MINUTES = 5 * 60_000;
const SERVER_EPOCH = 1_800_000_000_000;

function setup(extra: { fetch?: ReturnType<typeof okFetch>; now?: () => number; storage?: ReturnType<typeof memoryStore> } = {}) {
  const ctx = new FakeContext();
  const storage = extra.storage ?? memoryStore();
  const engine = createAudioEngine({
    createContext: () => ctx,
    fetch: extra.fetch ?? okFetch(),
    storage,
    now: extra.now,
    sleep: () => Promise.resolve(),
    pingTimeoutMs: 50,
  });
  return { ctx, storage, engine };
}

/** A ping function for a client whose clock is `skew` ms ahead of the server. */
function skewedClient(skew: number, oneWayMs = 10) {
  let serverClock = SERVER_EPOCH;
  const now = () => serverClock + skew;
  const ping = (_sentAt: number) => {
    serverClock += oneWayMs;
    const reply = serverClock;
    serverClock += oneWayMs;
    return Promise.resolve(reply);
  };
  return { now, ping, serverNow: () => serverClock };
}

describe('unlock', () => {
  it('starts locked, becomes ready after unlock, and emits state events', async () => {
    const { ctx, engine } = setup();
    const events: AudioEvent[] = [];
    engine.subscribe((e) => events.push(e));
    expect(engine.getState()).toBe('locked');
    await expect(engine.unlock()).resolves.toBe('ready');
    expect(engine.getState()).toBe('ready');
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.sources).toHaveLength(1); // silent unlock buffer
    expect(ctx.sources[0]?.startCalls).toEqual([{ when: 0, offset: undefined }]);
    expect(events).toContainEqual({ type: 'state', state: 'ready' });
  });

  it('stays locked when resume is refused', async () => {
    const { ctx, engine } = setup();
    ctx.resumeShouldFail = true;
    await expect(engine.unlock()).resolves.toBe('locked');
  });

  it('is unsupported when there is no AudioContext', async () => {
    const engine = createAudioEngine({
      createContext: () => {
        throw new Error('nope');
      },
      storage: memoryStore(),
    });
    await expect(engine.unlock()).resolves.toBe('unsupported');
    expect(engine.getState()).toBe('unsupported');
  });

  it('goes back to locked and re-resumes when the context is interrupted', async () => {
    const { ctx, engine } = setup();
    await engine.unlock();
    const resumesBefore = ctx.resumeCalls;
    ctx.state = 'interrupted';
    ctx.onstatechange?.();
    expect(ctx.resumeCalls).toBe(resumesBefore + 1);
    // resume() in the fake sets running again
    expect(engine.getState()).toBe('ready');
  });
});

describe('clock', () => {
  it.each([
    ['5 minutes fast', FIVE_MINUTES],
    ['5 minutes slow', -FIVE_MINUTES],
  ])('finds the offset when the client clock is %s', async (_label, skew) => {
    const c = skewedClient(skew);
    const { engine } = setup({ now: c.now });
    await engine.syncClock(c.ping);
    // client = server + skew, so offset = -skew (within the one-way-time asymmetry, which is zero here)
    expect(engine.getOffset()).toBeCloseTo(-skew, -1);
    expect(Math.abs(engine.serverNow() - c.serverNow())).toBeLessThan(50);
  });

  it('keeps the offset from the fastest round trip', async () => {
    let clientNow = 1_000_000;
    const serverOffset = 500;
    const trips = [200, 20, 300, 100, 150];
    let i = 0;
    const ping = () => {
      const rtt = trips[i++] ?? 100;
      const sent = clientNow;
      // Slow trips are lopsided, so only the fastest (symmetric) one is exact.
      const forward = rtt === 20 ? rtt / 2 : rtt - 5;
      clientNow += rtt;
      return Promise.resolve(sent + forward + serverOffset);
    };
    const { engine } = setup({ now: () => clientNow });
    await engine.syncClock(ping);
    expect(engine.getOffset()).toBe(serverOffset);
  });

  it('sends CLOCK_PING_COUNT pings', async () => {
    const c = skewedClient(0);
    const ping = vi.fn(c.ping);
    const { engine } = setup({ now: c.now });
    await engine.syncClock(ping);
    expect(ping).toHaveBeenCalledTimes(CLOCK_PING_COUNT);
  });

  it('does not hang when pings never answer, and rejects', async () => {
    const { engine } = setup();
    await expect(engine.syncClock(() => new Promise<number>(() => undefined))).rejects.toThrow();
    expect(engine.getOffset()).toBe(0);
  });

  it('survives some lost pings', async () => {
    const c = skewedClient(1234);
    let n = 0;
    const { engine } = setup({ now: c.now });
    await engine.syncClock((s) => (n++ % 2 === 0 ? Promise.reject(new Error('lost')) : c.ping(s)));
    expect(engine.getOffset()).toBeCloseTo(-1234, -1);
  });

  describe('resync', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('re-measures every CLOCK_RESYNC_MS only when no round is active', async () => {
      const c = skewedClient(0);
      const ping = vi.fn(c.ping);
      const { engine } = setup({ now: c.now });
      let active = true;
      const stop = engine.startClockResync(ping, () => active);

      await vi.advanceTimersByTimeAsync(CLOCK_RESYNC_MS);
      expect(ping).not.toHaveBeenCalled(); // round active: skipped

      active = false;
      await vi.advanceTimersByTimeAsync(CLOCK_RESYNC_MS);
      expect(ping).toHaveBeenCalledTimes(CLOCK_PING_COUNT);

      stop();
      await vi.advanceTimersByTimeAsync(CLOCK_RESYNC_MS * 2);
      expect(ping).toHaveBeenCalledTimes(CLOCK_PING_COUNT);
    });
  });
});

describe('preload and schedule', () => {
  async function ready(roundId = 'r1') {
    const c = skewedClient(FIVE_MINUTES);
    const s = setup({ now: c.now });
    await s.engine.unlock();
    await s.engine.syncClock(c.ping);
    await s.engine.preload(roundId, 'https://clips.test/a.mp3');
    return { ...s, c };
  }

  it('emits loading then ready and resolves once decoded', async () => {
    const { engine } = setup();
    const events: AudioEvent[] = [];
    engine.subscribe((e) => events.push(e));
    await engine.preload('r1', 'https://clips.test/a.mp3');
    expect(events.filter((e) => e.type === 'preload')).toEqual([
      { type: 'preload', roundId: 'r1', status: 'loading' },
      { type: 'preload', roundId: 'r1', status: 'ready' },
    ]);
  });

  it('works with the callback form of decodeAudioData (old Safari)', async () => {
    const { ctx, engine } = setup();
    ctx.decodeStyle = 'callback';
    await expect(engine.preload('r1', 'u')).resolves.toBeUndefined();
  });

  it('rejects when the request fails, the status is bad, or decoding fails', async () => {
    const failing = setup({ fetch: () => Promise.reject(new Error('network')) });
    await expect(failing.engine.preload('r1', 'u')).rejects.toThrow('network');

    const notFound = setup({
      fetch: () => Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }),
    });
    await expect(notFound.engine.preload('r1', 'u')).rejects.toThrow('404');

    for (const style of ['promise', 'callback'] as const) {
      const bad = setup();
      bad.ctx.decodeShouldFail = true;
      bad.ctx.decodeStyle = style;
      const events: AudioEvent[] = [];
      bad.engine.subscribe((e) => events.push(e));
      await expect(bad.engine.preload('r1', 'u')).rejects.toThrow('bad data');
      expect(events).toContainEqual({ type: 'preload', roundId: 'r1', status: 'failed' });
    }
  });

  it('ignores a stale round: an older preload finishing late is rejected and never plays', async () => {
    const releases: Array<() => void> = [];
    const slowFetch = () =>
      new Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>((resolve) => {
        releases.push(() => resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
      });
    const { ctx, engine } = setup({ fetch: slowFetch });
    await engine.unlock();
    const first = engine.preload('old', 'u1');
    const second = engine.preload('new', 'u2');
    releases.forEach((r) => r());
    await expect(first).rejects.toBeInstanceOf(StalePreloadError);
    await expect(second).resolves.toBeUndefined();
    const sourcesBefore = ctx.sources.length;
    engine.schedule('old', Date.now() + 1500);
    expect(ctx.sources).toHaveLength(sourcesBefore);
    engine.schedule('new', Date.now() + 1500);
    expect(ctx.sources).toHaveLength(sourcesBefore + 1);
  });

  it('does not schedule a round that was never preloaded', async () => {
    const { ctx, engine } = setup();
    await engine.unlock();
    const before = ctx.sources.length;
    engine.schedule('nope', Date.now());
    expect(ctx.sources).toHaveLength(before);
  });

  it('schedules on the audio clock using the offset, even when the client clock is 5 minutes fast', async () => {
    const { ctx, engine, c } = await ready();
    ctx.currentTime = 10;
    // The server says start in 1500 ms.
    engine.schedule('r1', c.serverNow() + 1500);
    const src = ctx.sources.at(-1);
    expect(src?.startCalls).toHaveLength(1);
    const call = src?.startCalls[0];
    expect(call?.offset).toBeUndefined();
    expect(call?.when).toBeCloseTo(11.5, 1);
    expect(engine.isPlaying()).toBe(false); // not started yet
  });

  it('jumps to the right place for a late start', async () => {
    const { ctx, engine, c } = await ready();
    ctx.currentTime = 10;
    engine.schedule('r1', c.serverNow() - 7000);
    const call = ctx.sources.at(-1)?.startCalls[0];
    expect(call?.when).toBe(10);
    expect(call?.offset).toBeCloseTo(7, 1);
    expect(engine.isPlaying()).toBe(true);
    ctx.currentTime = 10 + 3;
    expect(engine.progress()).toBeCloseTo(10 / 30, 1);
  });

  it('does nothing when the clip has already finished', async () => {
    const { ctx, engine, c } = await ready();
    const before = ctx.sources.length;
    engine.schedule('r1', c.serverNow() - CLIP_LENGTH_MS - 1000);
    expect(ctx.sources).toHaveLength(before);
    expect(engine.isPlaying()).toBe(false);
  });

  it('progress runs 0..1 from the audio clock and the clip ends by itself', async () => {
    const { ctx, engine, c } = await ready();
    const events: AudioEvent[] = [];
    engine.subscribe((e) => events.push(e));
    ctx.currentTime = 0;
    engine.schedule('r1', c.serverNow());
    expect(engine.progress()).toBe(0);
    ctx.currentTime = 15;
    expect(engine.progress()).toBeCloseTo(0.5, 2);
    expect(engine.isPlaying()).toBe(true);
    ctx.currentTime = 31;
    expect(engine.progress()).toBe(1);
    expect(engine.isPlaying()).toBe(false);
    ctx.sources.at(-1)?.onended?.();
    expect(events).toContainEqual({ type: 'playing', roundId: 'r1', playing: false });
    expect(engine.progress()).toBe(0);
  });

  it('keeps only one clip at a time, and stop() cancels', async () => {
    const { ctx, engine, c } = await ready();
    engine.schedule('r1', c.serverNow() + 1500);
    const first = ctx.sources.at(-1);
    engine.schedule('r1', c.serverNow() + 1500);
    expect(first?.stopCalls).toBe(1);
    const second = ctx.sources.at(-1);
    engine.stop();
    expect(second?.stopCalls).toBe(1);
    expect(engine.isPlaying()).toBe(false);
    expect(engine.progress()).toBe(0);
  });

  it('emits playing:true when a future start arrives', async () => {
    vi.useFakeTimers();
    try {
      const { engine, c } = await ready();
      const events: AudioEvent[] = [];
      engine.subscribe((e) => events.push(e));
      engine.schedule('r1', c.serverNow() + 1500);
      expect(events.some((e) => e.type === 'playing')).toBe(false);
      await vi.advanceTimersByTimeAsync(1500);
      expect(events).toContainEqual({ type: 'playing', roundId: 'r1', playing: true });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('volume and effects', () => {
  it('remembers volumes and mute, and applies them to the gains', async () => {
    const storage = memoryStore();
    const first = setup({ storage });
    await first.engine.unlock();
    first.engine.setMusicVolume(0.3);
    first.engine.setSfxVolume(0.2);
    first.engine.setMuted(true);
    expect(first.ctx.gains[0]?.gain.value).toBe(0);
    first.engine.setMuted(false);
    expect(first.ctx.gains[0]?.gain.value).toBe(0.3);
    expect(first.ctx.gains[1]?.gain.value).toBe(0.2);
    first.engine.setMuted(true);
    expect(JSON.parse(storage.data[VOLUME_STORAGE_KEY] ?? '{}')).toEqual({ music: 0.3, sfx: 0.2, muted: true });

    const second = setup({ storage });
    expect(second.engine.getVolumes()).toEqual({ music: 0.3, sfx: 0.2, muted: true });
  });

  it('clamps values and survives broken or throwing storage', () => {
    const { engine } = setup();
    engine.setMusicVolume(5);
    engine.setSfxVolume(-1);
    expect(engine.getVolumes()).toMatchObject({ music: 1, sfx: 0 });

    const broken = createAudioEngine({
      createContext: () => new FakeContext(),
      storage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(() => broken.setMusicVolume(0.5)).not.toThrow();
    expect(broken.getVolumes().music).toBe(0.5);

    const garbage = createAudioEngine({ createContext: () => new FakeContext(), storage: memoryStore({ [VOLUME_STORAGE_KEY]: '{oops' }) });
    expect(garbage.getVolumes().muted).toBe(false);
  });

  it('plays a correct-guess chime under 300 ms and quieter than the clip', async () => {
    const { ctx, engine } = setup();
    await engine.unlock();
    engine.playCorrectSfx();
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    const end = Math.max(...ctx.oscillators.map((o) => o.stopAt ?? 0));
    expect(end - ctx.currentTime).toBeLessThan(0.3);
    expect(SFX_TOTAL_SECONDS).toBeLessThan(0.3);
    const peaks = ctx.gains.flatMap((g) => g.gain.calls.filter((c) => c[0] === 'ramp').map((c) => c[1]));
    expect(Math.max(...peaks)).toBeLessThan(engine.getVolumes().music);
  });

  it('plays no chime while locked', () => {
    const { ctx, engine } = setup();
    engine.playCorrectSfx();
    expect(ctx.oscillators).toHaveLength(0);
  });

  it('testSound plays a short tone and resolves when it ends', async () => {
    const { ctx, engine } = setup();
    const done = engine.testSound();
    await vi.waitFor(() => expect(ctx.oscillators).toHaveLength(1));
    const osc = ctx.oscillators[0];
    expect((osc?.stopAt ?? 0) - (osc?.startAt ?? 0)).toBeLessThanOrEqual(0.5);
    osc?.onended?.();
    await expect(done).resolves.toBeUndefined();
  });
});
