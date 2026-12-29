import { EllipsisVertical } from 'lucide-react';
import type { PublicPlayer } from '@tune/shared';
import { keepGuessFocus } from '../lib/focus';
import { useActions } from '../state/GameProvider';
import styles from './PlayerMenuButton.module.css';

/** Opens the dialog with "vote to remove" and "report". Nothing for yourself, only the same empty space. */
export function PlayerMenuButton(props: { player: PublicPlayer; selfId: string }) {
  const { openDialog } = useActions();
  const { id, name } = props.player;
  if (id === props.selfId) return <span className={styles.space} aria-hidden="true" />;
  return (
    <button
      type="button"
      className={styles.menu}
      aria-label={`Options for ${name}`}
      aria-haspopup="dialog"
      onMouseDown={keepGuessFocus}
      onClick={() => openDialog({ kind: 'player', playerId: id })}
    >
      <EllipsisVertical size={20} strokeWidth={2.5} />
    </button>
  );
}

/** "Remove: 1 of 3", shown to everyone once a vote has started. */
export function KickVotes(props: { player: PublicPlayer; votesNeeded: number }) {
  if (props.player.kickVotes === 0) return null;
  return (
    <span className={styles.votes}>
      Remove: {props.player.kickVotes} of {props.votesNeeded}
    </span>
  );
}
