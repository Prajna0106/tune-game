import type { PublicState } from '@tune/shared';
import { keepGuessFocus } from '../lib/focus';
import { useActions, useGameState } from '../state/GameProvider';
import styles from './SkipVote.module.css';

/** "Skip: 1 of 3". The song is replaced once enough players have pressed it. */
export function SkipVote(props: { room: PublicState }) {
  const { voteSkip } = useActions();
  const online = useGameState().conn === 'connected';
  const { round, you, phase, votesNeeded } = props.room;
  if (!round) return null;
  const voted = you.votedSkip;
  return (
    <button
      type="button"
      className={voted ? `${styles.skip} ${styles.voted}` : styles.skip}
      aria-pressed={voted}
      aria-disabled={voted}
      title={voted ? 'You voted to skip this song' : 'Vote to skip this song'}
      disabled={!online || phase !== 'playing'}
      onMouseDown={keepGuessFocus}
      onClick={() => {
        if (!voted) void voteSkip();
      }}
    >
      <span className={styles.word}>
        {voted ? <span aria-hidden="true">✓ </span> : null}
        Skip:
      </span>{' '}
      <span className={styles.count}>
        {round.skipVotes} of {votesNeeded}
      </span>
    </button>
  );
}
