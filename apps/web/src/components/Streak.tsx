import { STREAK_SHOWN_FROM } from '../config';
import styles from './Streak.module.css';

/** "x3" for three songs in a row. */
export function Streak(props: { count: number }) {
  if (props.count < STREAK_SHOWN_FROM) return null;
  return (
    <span className={styles.streak}>
      <span aria-hidden="true">x{props.count}</span>
      <span className="visually-hidden">{props.count} in a row</span>
    </span>
  );
}
