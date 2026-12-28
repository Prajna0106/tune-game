export type AudioState = 'locked' | 'ready' | 'unsupported';

export type AudioEvent =
  | { type: 'state'; state: AudioState }
  | { type: 'preload'; roundId: string; status: 'loading' | 'ready' | 'failed' }
  | { type: 'playing'; roundId: string; playing: boolean };

/** Sends clock:ping and resolves with the server's epoch ms. Rejects on timeout. */
export type PingFn = (sentAt: number) => Promise<number>;

export interface AudioEngine {
  /** Call inside the Join or Create click. Creates and resumes the AudioContext. */
  unlock(): Promise<AudioState>;
  getState(): AudioState;
  subscribe(listener: (e: AudioEvent) => void): () => void;

  /** 5 pings, keep the offset of the fastest round trip. */
  syncClock(ping: PingFn): Promise<void>;
  /** Re-measure every 60 s while no round is playing. Returns a stop function. */
  startClockResync(ping: PingFn, isRoundActive: () => boolean): () => void;
  getOffset(): number;
  /** Date.now() + offset */
  serverNow(): number;

  /** Fetch and decode. Resolves when ready to schedule; rejects if the clip fails. The caller then sends clip:ready or clip:failed. */
  preload(roundId: string, clipUrl: string): Promise<void>;
  /** Start at startAt (server epoch ms). If startAt has passed, jump to the matching position (late join). */
  schedule(roundId: string, startAt: number): void;
  stop(): void;
  /** 0..1 progress of the current clip; 0 when idle. */
  progress(): number;
  isPlaying(): boolean;

  /** Music and effects have separate volumes, 0..1, both remembered. */
  getVolumes(): { music: number; sfx: number; muted: boolean };
  setMusicVolume(v: number): void;
  setSfxVolume(v: number): void;
  setMuted(m: boolean): void;
  /** Under 300 ms and quieter than the clip. */
  playCorrectSfx(): void;
  /** Short tone for the home screen "Test sound" button. */
  testSound(): Promise<void>;
}
