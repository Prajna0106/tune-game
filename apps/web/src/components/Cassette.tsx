import type { ReactNode, Ref } from 'react';
import styles from './Cassette.module.css';

const SHELLS = ['rani', 'teal', 'violet', 'tomato', 'sky'] as const;
const HUB_TEETH = [0, 60, 120, 180, 240, 300];

/** Every song has its own cassette colour. The same song keeps it from the first note to the reveal. */
export function shellOf(index: number): (typeof SHELLS)[number] {
  return SHELLS[Math.abs(index) % SHELLS.length] ?? SHELLS[0];
}

function Reel(props: { side: 'left' | 'right'; spinning: boolean }) {
  return (
    <div className={styles.reel} data-testid={`reel-${props.side}`}>
      <span className={props.side === 'left' ? `${styles.spool} ${styles.unwinds}` : `${styles.spool} ${styles.winds}`} />
      <svg
        className={props.spinning ? `${styles.hub} ${styles.spin}` : styles.hub}
        data-spinning={props.spinning}
        viewBox="-20 -20 40 40"
        aria-hidden="true"
      >
        <circle r="18" fill="var(--label)" />
        <circle r="11" fill="var(--ink)" />
        {HUB_TEETH.map((turn) => (
          <rect key={turn} x="-2" y="-12" width="4" height="6" rx="1" fill="var(--label)" transform={`rotate(${turn})`} />
        ))}
      </svg>
    </div>
  );
}

/** The star of the game. The children are written on its paper label. The song's progress is the CSS variable --p. */
export function Cassette(props: {
  index: number;
  /** Small print at the top of the label */
  note?: string;
  spinning?: boolean;
  progressRef?: Ref<HTMLDivElement>;
  className?: string;
  children?: ReactNode;
}) {
  const spinning = props.spinning ?? false;
  return (
    <div
      ref={props.progressRef}
      className={props.className ? `${styles.cassette} ${props.className}` : styles.cassette}
      data-shell={shellOf(props.index)}
    >
      <div className={`${styles.label} on-light`}>
        <div className={styles.print} aria-hidden="true">
          <span className={styles.side}>A</span>
          <span className={styles.rule} />
          {props.note ? <span>{props.note}</span> : null}
        </div>
        <div className={styles.writing}>{props.children}</div>
        <div className={styles.stripes}>
          <div className={styles.window}>
            <Reel side="left" spinning={spinning} />
            <span className={styles.glass} aria-hidden="true" />
            <Reel side="right" spinning={spinning} />
          </div>
        </div>
      </div>
      <div className={styles.progress} aria-hidden="true">
        <div className={styles.progressFill} />
      </div>
      <div className={styles.foot} aria-hidden="true" />
    </div>
  );
}
