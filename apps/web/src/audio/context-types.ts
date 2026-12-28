/** The small slice of the Web Audio API the engine uses. Lets tests inject a fake. */

export interface BufferLike {
  readonly duration: number;
}

export interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
}

export interface NodeLike {
  connect(destination: unknown): unknown;
  disconnect(): void;
}

export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}

export interface SourceLike extends NodeLike {
  buffer: BufferLike | null;
  onended: (() => void) | null;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}

export interface OscillatorLike extends NodeLike {
  type: string;
  readonly frequency: ParamLike;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface ContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: unknown;
  onstatechange: (() => void) | null;
  resume(): Promise<void>;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): SourceLike;
  createGain(): GainLike;
  createOscillator(): OscillatorLike;
  /** Promise form in modern browsers; old Safari only takes the callbacks. */
  decodeAudioData(
    data: ArrayBuffer,
    onSuccess?: (b: BufferLike) => void,
    onError?: (e: unknown) => void,
  ): Promise<BufferLike> | undefined;
}

export type ContextFactory = () => ContextLike;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;
