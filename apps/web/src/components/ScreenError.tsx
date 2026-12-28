import { useEffect } from 'react';
import { ERROR_SHOW_MS } from '../config';
import { useActions, useGameState } from '../state/GameProvider';
import { ErrorText } from './ErrorText';

/** The latest problem, for the screens of a running game. It goes away by itself, so an old one does not stay. */
export function ScreenError(props: { className?: string }) {
  const { error } = useGameState();
  const { clearError } = useActions();
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(clearError, ERROR_SHOW_MS);
    return () => clearTimeout(id);
  }, [error, clearError]);
  if (!error) return null;
  return (
    <div className={props.className}>
      <ErrorText code={error} />
    </div>
  );
}
