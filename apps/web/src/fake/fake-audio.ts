import { CLIP_LENGTH_MS } from '@tune/shared';
import type { AudioEngine, AudioEvent, AudioState, PingFn } from '../audio/types';

export type PreloadMode = 'ok' | 'fail' | 'hang';

const FAKE_PRELOAD_MS = 300;
const DEFAULT_MUSIC = 0.8;
const DEFAULT_SFX = 0.5;

/** An AudioEngine that makes no sound. Dev tools can lock it, make clips fail or hang. */
export class FakeAudio implements AudioEngine {
  private state: AudioState = 'locked';
  private listeners = new Set<(e: AudioEvent) => void>();
  private playing = false;
  private startAt = 0;
  private roundId = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private volumes = { music: DEFAULT_MUSIC, sfx: DEFAULT_SFX, muted: false };
  preloadMode: PreloadMode = 'ok';
  /** Counters tests and the dev panel can read. */
  readonly calls = { unlock: 0, preload: 0, schedule: 0, stop: 0, sfx: 0, testSound: 0 };

  private emit(e: AudioEvent): void {
    this.listeners.forEach((l) => l(e));
  }

  setState(state: AudioState): void {
    if (this.state === state) return;
    this.state = state;
    this.emit({ type: 'state', state });
  }

  async unlock(): Promise<AudioState> {
    this.calls.unlock += 1;
    this.setState('ready');
    return this.state;
  }
  getState(): AudioState {
    return this.state;
  }
  subscribe(listener: (e: AudioEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async syncClock(_ping: PingFn): Promise<void> {}
  startClockResync(_ping: PingFn, _isRoundActive: () => boolean): () => void {
    return () => undefined;
  }
  getOffset(): number {
    return 0;
  }
  serverNow(): number {
    return Date.now();
  }

  preload(roundId: string, _clipUrl: string): Promise<void> {
    this.calls.preload += 1;
    this.emit({ type: 'preload', roundId, status: 'loading' });
    if (this.preloadMode === 'hang') return new Promise<void>(() => undefined);
    return new Promise<void>((resolve, reject) => {
      setTimeout(() => {
        if (this.preloadMode === 'fail') {
          this.emit({ type: 'preload', roundId, status: 'failed' });
          reject(new Error('fake clip failed'));
        } else {
          this.emit({ type: 'preload', roundId, status: 'ready' });
          resolve();
        }
      }, FAKE_PRELOAD_MS);
    });
  }

  schedule(roundId: string, startAt: number): void {
    this.calls.schedule += 1;
    this.stopTimer();
    this.roundId = roundId;
    this.startAt = startAt;
    const begin = () => {
      this.playing = true;
      this.emit({ type: 'playing', roundId, playing: true });
      this.timer = setTimeout(() => this.stop(), Math.max(0, this.startAt + CLIP_LENGTH_MS - Date.now()));
    };
    const wait = startAt - Date.now();
    if (wait <= 0) begin();
    else this.timer = setTimeout(begin, wait);
  }

  stop(): void {
    this.calls.stop += 1;
    this.stopTimer();
    if (this.playing) {
      this.playing = false;
      this.emit({ type: 'playing', roundId: this.roundId, playing: false });
    }
  }
  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  progress(): number {
    if (!this.playing) return 0;
    return Math.min(1, Math.max(0, (Date.now() - this.startAt) / CLIP_LENGTH_MS));
  }
  isPlaying(): boolean {
    return this.playing;
  }

  getVolumes(): { music: number; sfx: number; muted: boolean } {
    return { ...this.volumes };
  }
  setMusicVolume(v: number): void {
    this.volumes.music = v;
  }
  setSfxVolume(v: number): void {
    this.volumes.sfx = v;
  }
  setMuted(m: boolean): void {
    this.volumes.muted = m;
  }
  playCorrectSfx(): void {
    this.calls.sfx += 1;
  }
  async testSound(): Promise<void> {
    this.calls.testSound += 1;
  }
}
