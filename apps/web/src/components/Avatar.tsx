import { avatarGlyph } from '../lib/avatars';
import styles from './Avatar.module.css';

/** Decorative: the name is always next to it. */
export function Avatar(props: { index: number }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {avatarGlyph(props.index)}
    </span>
  );
}
