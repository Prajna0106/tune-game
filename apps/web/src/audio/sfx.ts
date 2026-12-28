import type { ContextLike, GainLike } from './context-types';

/** The correct-guess chime: two quick notes, well under 300 ms. */
export const SFX_NOTE_HZ = [660, 880] as const;
export const SFX_NOTE_SECONDS = 0.1;
export const SFX_ATTACK_SECONDS = 0.01;
/** Peak level before the effects volume. Kept low so it never covers the clip. */
export const SFX_PEAK_GAIN = 0.25;
export const SFX_TOTAL_SECONDS = SFX_NOTE_HZ.length * SFX_NOTE_SECONDS;

export const TEST_TONE_HZ = 523;
export const TEST_TONE_SECONDS = 0.3;
export const TEST_TONE_PEAK_GAIN = 0.4;

export function playTone(
  ctx: ContextLike,
  out: GainLike,
  hz: number,
  startAt: number,
  seconds: number,
  peak: number,
  onEnded?: () => void,
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = hz;
  env.gain.setValueAtTime(0, startAt);
  env.gain.linearRampToValueAtTime(peak, startAt + SFX_ATTACK_SECONDS);
  env.gain.linearRampToValueAtTime(0, startAt + seconds);
  osc.connect(env);
  env.connect(out);
  if (onEnded) osc.onended = onEnded;
  osc.start(startAt);
  osc.stop(startAt + seconds);
}

export function playCorrectChime(ctx: ContextLike, out: GainLike): void {
  const t0 = ctx.currentTime;
  SFX_NOTE_HZ.forEach((hz, i) => {
    playTone(ctx, out, hz, t0 + i * SFX_NOTE_SECONDS, SFX_NOTE_SECONDS, SFX_PEAK_GAIN);
  });
}
