import type {
  BufferLike,
  ContextLike,
  FetchLike,
  GainLike,
  KeyValueStore,
  OscillatorLike,
  ParamLike,
  SourceLike,
} from './context-types';

/** Test double for the Web Audio API. No sound, fully inspectable. */

function param(initial = 0): ParamLike & { calls: Array<[string, number, number]> } {
  const calls: Array<[string, number, number]> = [];
  return {
    value: initial,
    calls,
    setValueAtTime(v, t) {
      calls.push(['set', v, t]);
    },
    linearRampToValueAtTime(v, t) {
      calls.push(['ramp', v, t]);
    },
  };
}

export class FakeSource implements SourceLike {
  buffer: BufferLike | null = null;
  onended: (() => void) | null = null;
  startCalls: Array<{ when?: number; offset?: number }> = [];
  stopCalls = 0;
  connectedTo: unknown = null;
  connect(d: unknown): void {
    this.connectedTo = d;
  }
  disconnect(): void {}
  start(when?: number, offset?: number): void {
    this.startCalls.push({ when, offset });
  }
  stop(): void {
    this.stopCalls += 1;
  }
}

export class FakeOscillator implements OscillatorLike {
  type = 'sine';
  frequency = param();
  onended: (() => void) | null = null;
  startAt: number | undefined;
  stopAt: number | undefined;
  connect(): void {}
  disconnect(): void {}
  start(when?: number): void {
    this.startAt = when;
  }
  stop(when?: number): void {
    this.stopAt = when;
  }
}

export class FakeGain implements GainLike {
  gain = param(1);
  connect(): void {}
  disconnect(): void {}
}

export class FakeContext implements ContextLike {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 44_100;
  destination = { kind: 'destination' };
  onstatechange: (() => void) | null = null;
  sources: FakeSource[] = [];
  oscillators: FakeOscillator[] = [];
  gains: FakeGain[] = [];
  resumeCalls = 0;
  resumeShouldFail = false;
  decodeDuration = 30;
  decodeShouldFail = false;
  /** 'promise' like modern browsers, 'callback' like old Safari. */
  decodeStyle: 'promise' | 'callback' = 'promise';

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeShouldFail) return Promise.reject(new Error('blocked'));
    this.setState('running');
    return Promise.resolve();
  }
  setState(s: string): void {
    this.state = s;
    this.onstatechange?.();
  }
  createBuffer(_c: number, length: number, rate: number): BufferLike {
    return { duration: length / rate };
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createOscillator(): FakeOscillator {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  }
  decodeAudioData(
    _data: ArrayBuffer,
    onSuccess?: (b: BufferLike) => void,
    onError?: (e: unknown) => void,
  ): Promise<BufferLike> | undefined {
    if (this.decodeShouldFail) {
      if (this.decodeStyle === 'callback') {
        onError?.(new Error('bad data'));
        return undefined;
      }
      return Promise.reject(new Error('bad data'));
    }
    const b: BufferLike = { duration: this.decodeDuration };
    if (this.decodeStyle === 'callback') {
      onSuccess?.(b);
      return undefined;
    }
    return Promise.resolve(b);
  }
}

export function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

export function okFetch(): FetchLike {
  return () => Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
}
