import { useGameState } from '../state/GameProvider';
import styles from './ConnectionBar.module.css';

export function ConnectionBar() {
  const { conn, everConnected } = useGameState();
  if (conn === 'connected') return null;
  return (
    <div className={styles.bar} role="status" data-testid="connection-bar" data-connection-bar>
      {everConnected ? 'Reconnecting' : 'Connecting'}
    </div>
  );
}
