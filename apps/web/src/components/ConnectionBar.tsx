import { useActions, useGameState } from '../state/GameProvider';
import styles from './ConnectionBar.module.css';

export function ConnectionBar() {
  const { conn, everConnected } = useGameState();
  const { playHere } = useActions();
  if (conn === 'connected') return null;
  if (conn === 'replaced') {
    return (
      <div className={styles.bar} data-testid="connection-bar" data-connection-bar>
        <span role="alert">Open in another tab</span>
        <button type="button" className={`${styles.here} on-light`} onClick={playHere}>
          Play here
        </button>
      </div>
    );
  }
  return (
    <div className={styles.bar} role="status" data-testid="connection-bar" data-connection-bar>
      {everConnected ? 'Reconnecting' : 'Connecting'}
    </div>
  );
}
