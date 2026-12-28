import { REACTION_EMOJIS } from '@tune/shared';
import { keepGuessFocus } from '../lib/focus';
import { reactionLabel } from '../lib/labels';
import { useActions, useGameState } from '../state/GameProvider';
import styles from './ReactionBar.module.css';

export function ReactionBar() {
  const { sendReaction } = useActions();
  const online = useGameState().conn === 'connected';
  return (
    <div className={`${styles.bar} on-light`} role="group" aria-label="Reactions">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className={styles.reaction}
          aria-label={`React: ${reactionLabel(emoji)}`}
          disabled={!online}
          onMouseDown={keepGuessFocus}
          onClick={() => sendReaction(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
