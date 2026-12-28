import type { ReactNode } from 'react';
import type { DjChoice, Mask } from '@tune/shared';
import { useProgressVar } from '../lib/hooks';
import { FitText } from './FitText';
import { MaskedTitle } from './MaskedTitle';
import { langOf } from '../lib/lang';
import styles from './Tape.module.css';

export type TapeStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'knows' }
  | { kind: 'blocked'; onUnlock: () => void };

export type TapeProps = {
  mask: Mask | null;
  /** Shown instead of the blanks, for the player who got it. */
  ownTitle: { title: string; points: number } | null;
  /** The artist bonus, for the player who got it. */
  artist?: { points: number; name: string } | null;
  /** The answer line keeps room for what is still to come, so nothing below it moves when the player gets it. */
  waitsFor?: { title: boolean; artist: boolean };
  /** What is still to be won, in one short line. An empty text keeps the line free. */
  hint?: string | null;
  /** For the DJ only: who chose this song. 'unknown' after a refresh, when this page did not see it. */
  djSource?: 'dj' | 'game' | 'unknown' | null;
  /** The DJ's own choice, shown to the DJ only. */
  djPick?: DjChoice | null;
  status: TapeStatus;
  playing: boolean;
  /** Language and decade line under the tape. */
  detail: string | null;
  children?: ReactNode;
};

const DJ_TEXT = {
  dj: 'You picked this one.',
  game: 'The game picked this one.',
  unknown: 'You are the DJ.',
} as const;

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
  const { mask, ownTitle, artist = null, waitsFor, hint = null, djSource = null, djPick = null, status, playing, detail } = props;
  const ref = useProgressVar(playing);

  return (
    <section className={styles.tape} ref={ref} aria-label="Song tape">
      <div className={styles.label} data-waits-title={waitsFor?.title ?? false} data-waits-artist={waitsFor?.artist ?? false}>
        {ownTitle ? (
          <div className={styles.own}>
            <FitText text={ownTitle.title} testId="own-title" />
            <p className={styles.points} data-testid="own-points">
              <span aria-hidden="true">✓ </span>You got it! +{ownTitle.points}
            </p>
          </div>
        ) : djPick ? (
          <div className={styles.own}>
            <FitText text={djPick.title} testId="dj-pick" />
            <p className={styles.djArtist} lang={langOf(djPick.artist)}>
              {djPick.artist}
            </p>
          </div>
        ) : mask ? (
          <MaskedTitle mask={mask} />
        ) : (
          <p className={styles.noMask}>Listen closely</p>
        )}
        {artist ? (
          <p className={styles.artist} data-testid="own-artist">
            <span aria-hidden="true">✓ </span>+{artist.points} artist: <span lang={langOf(artist.name)}>{artist.name}</span>
          </p>
        ) : null}
      </div>
      <div className={styles.window}>
        <Reel side="left" spinning={playing} />
        <div className={styles.strip} aria-hidden="true" />
        <Reel side="right" spinning={playing} />
      </div>
      <div className={styles.flatBar} aria-hidden="true">
        <div className={styles.flatFill} />
      </div>
      {djSource ? (
        <p className={styles.status} role="status">
          {DJ_TEXT[djSource]} Watch them guess.
        </p>
      ) : null}
      <StatusLine status={status} isDj={djSource !== null} />
      {hint !== null ? <p className={styles.hint}>{hint}</p> : null}
      {detail ? <p className={styles.detail}>{detail}</p> : null}
      {props.children}
    </section>
  );
}

function StatusLine({ status, isDj }: { status: TapeStatus; isDj: boolean }) {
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
          {isDj
            ? 'This clip didn’t load for you. The others can still guess.'
            : "This clip didn't load. You're back in next song."}
        </p>
      );
    case 'knows':
      return (
        <p className={styles.status} role="status">
          You already know this one. You&apos;re back in next song.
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
