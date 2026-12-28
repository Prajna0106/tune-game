import { HOT_SECONDS, SCREEN_READER_ANNOUNCE_SECONDS } from '../config';
import { formatClock, secondsLeft } from '../lib/format';
import styles from './Timer.module.css';

/** `msLeft` is already clamped to the round. Pulses once a second in the last HOT_SECONDS. */
export function Timer(props: { msLeft: number; running: boolean }) {
  const secs = secondsLeft(props.msLeft);
  const hot = props.running && secs > 0 && secs <= HOT_SECONDS;
  const announce = props.running && (SCREEN_READER_ANNOUNCE_SECONDS as readonly number[]).includes(secs);
  return (
    <>
      <span className={hot ? `${styles.timer} ${styles.hot}` : styles.timer} role="timer" data-testid="timer">
        {formatClock(props.msLeft)}
      </span>
      <span className="visually-hidden" aria-live="polite" data-testid="timer-announce">
        {announce ? `${secs} seconds left` : ''}
      </span>
    </>
  );
}
