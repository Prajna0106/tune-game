import { useId, type ReactNode } from 'react';
import styles from './Segmented.module.css';

export type SegmentOption<T extends string | number> = { value: T; label: ReactNode };

/** One choice out of a few, all in sight. Real radio buttons, so arrow keys and screen readers work as usual. */
export function Segmented<T extends string | number>(props: {
  label: string;
  /** A line under the choices about the current one */
  note?: string;
  value: T;
  options: readonly SegmentOption<T>[];
  /** Large tiles instead of a slim row */
  tiles?: boolean;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${id}-label`}
      aria-describedby={props.note ? `${id}-note` : undefined}
      className={styles.field}
    >
      <span id={`${id}-label`} className={styles.label}>
        {props.label}
      </span>
      <div className={props.tiles ? `${styles.options} ${styles.tiles}` : styles.options}>
        {props.options.map((o) => (
          <label key={o.value} className={styles.option}>
            <input
              type="radio"
              className="visually-hidden"
              name={id}
              checked={o.value === props.value}
              onChange={() => props.onChange(o.value)}
            />
            <span className={styles.face}>{o.label}</span>
          </label>
        ))}
      </div>
      {props.note ? (
        <span id={`${id}-note`} className={styles.note}>
          {props.note}
        </span>
      ) : null}
    </div>
  );
}
