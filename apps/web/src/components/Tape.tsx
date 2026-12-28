import type { ReactNode } from 'react';
import type { Mask } from '@tune/shared';
import { useProgressVar } from '../lib/hooks';
import { MaskedTitle } from './MaskedTitle';
import { langOf } from '../lib/lang';
import styles from './Tape.module.css';

export type TapeStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'blocked'; onUnlock: () => void }
  | { kind: 'dj' };

export type TapeProps = {
  mask: Mask | null;
  /** Shown instead of the blanks, for the player who got it. */
  ownTitle: { title: string; points: number } | null;
  status: TapeStatus;
  playing: boolean;
  /** Language and decade line under the tape. */
  detail: string | null;
  children?: ReactNode;
};

function Reel(props: { side: 'left' | 'right'; spinning: boolean }) {
  return (
    <div className={props.side === 'left' ? styles.reelLeft : styles.reelRight} data-testid={`reel-${props.side}`}>
      <div className={props.spinning ? `${styles.reel} ${styles.spin}` : styles.reel} data-spinning={props.spinning}>
        <span className={styles.spoke} />
        <span className={styles.spoke} />
        <span className={styles.spoke} />
      </div>
    </div>
  );
}

export function Tape(props: TapeProps) {
  const { mask, ownTitle, status, playing, detail } = props;
  const ref = useProgressVar(playing);

  return (
    <section className={styles.tape} ref={ref} aria-label="Song tape">
      <div className={styles.label}>
        {ownTitle ? (
          <div className={styles.own}>
            <p className={styles.ownTitle} data-testid="own-title" lang={langOf(ownTitle.title)}>
              {ownTitle.title}
            </p>
            <p className={styles.points} data-testid="own-points">
              <span aria-hidden="true">✓ </span>You got it! +{ownTitle.points}
            </p>
          </div>
        ) : mask ? (
          <MaskedTitle mask={mask} />
        ) : (
          <p className={styles.noMask}>Listen closely</p>
        )}
      </div>
      <div className={styles.window}>
        <Reel side="left" spinning={playing} />
        <div className={styles.strip} aria-hidden="true" />
        <Reel side="right" spinning={playing} />
      </div>
      <div className={styles.flatBar} aria-hidden="true">
        <div className={styles.flatFill} />
      </div>
      <StatusLine status={status} />
      {detail ? <p className={styles.detail}>{detail}</p> : null}
      {props.children}
    </section>
  );
}

function StatusLine({ status }: { status: TapeStatus }) {
  switch (status.kind) {
    case 'loading':
      return (
        <p className={styles.status} role="status">
          Getting the tape ready
        </p>
      );
    case 'failed':
      return (
        <p className={`${styles.status} ${styles.problem}`} role="status">
          This clip didn&apos;t load. You&apos;re back in next song.
        </p>
      );
    case 'dj':
      return (
        <p className={styles.status} role="status">
          You picked this one. Watch them guess.
        </p>
      );
    case 'blocked':
      return (
        <button type="button" className={`${styles.unlock} on-light`} onClick={status.onUnlock}>
          Tap to turn on sound
        </button>
      );
    case 'none':
      return null;
  }
}
