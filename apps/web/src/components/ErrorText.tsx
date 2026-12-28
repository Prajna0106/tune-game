import type { ErrorCode } from '@tune/shared';
import { errorText } from '../state/game-client';
import styles from '../styles/controls.module.css';

/** Friendly text for an error code. Codes that are not shown to players render nothing. */
export function ErrorText(props: { code: ErrorCode | null }) {
  const text = errorText(props.code);
  if (!text) return null;
  return (
    <p className={styles.error} role="alert" data-testid="error-text">
      {text}
    </p>
  );
}
