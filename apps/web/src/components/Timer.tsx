import type { CSSProperties } from 'react';
import { HOT_SECONDS, SCREEN_READER_ANNOUNCE_SECONDS } from '../config';
import { formatClock, secondsLeft } from '../lib/format';
import styles from './Timer.module.css';

/** `msLeft` is already clamped to the round. Pulses once a second in the last HOT_SECONDS. */
export function Timer(props: { msLeft: number; running: boolean; totalMs: number }) {
  const secs = secondsLeft(props.msLeft);
  const hot = props.running && secs > 0 && secs <= HOT_SECONDS;
  const announce = props.running && (SCREEN_READER_ANNOUNCE_SECONDS as readonly number[]).includes(secs);
  const left = Math.min(1, props.msLeft / props.totalMs);
  return (
    <>
      <span className={hot ? `${styles.box} ${styles.hot}` : styles.box} style={{ '--left': left } as CSSProperties}>
        <span className={styles.timer} role="timer" data-testid="timer">
          {formatClock(props.msLeft)}
        </span>
        <span className={styles.bar} aria-hidden="true" />
      </span>
      <span className="visually-hidden" aria-live="polite" data-testid="timer-announce">
        {announce ? `${secs} seconds left` : ''}
      </span>
    </>
  );
}
