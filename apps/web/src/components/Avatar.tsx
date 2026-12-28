import { avatarGlyph } from '../lib/avatars';
import { reactionLabel } from '../lib/labels';
import { useGameState } from '../state/GameProvider';
import styles from './Avatar.module.css';

/** Decorative: the name is always next to it. */
export function Avatar(props: { index: number }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {avatarGlyph(props.index)}
    </span>
  );
}

/** The avatar beside a player's name. A reaction takes its place for a moment, so nothing around it moves. */
export function PlayerAvatar(props: { playerId: string; index: number }) {
  const reaction = useGameState().reactions[props.playerId];
  if (!reaction) return <Avatar index={props.index} />;
  return (
    <span
      className={`${styles.avatar} ${styles.reaction}`}
      role="img"
      aria-label={`reacted: ${reactionLabel(reaction.emoji)}`}
      data-testid={`reaction-${props.playerId}`}
    >
      {reaction.emoji}
    </span>
  );
}
