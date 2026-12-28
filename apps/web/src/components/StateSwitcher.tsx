import { useFake } from '../state/GameProvider';
import styles from './StateSwitcher.module.css';

/** Dev only. Rendered in fake mode so every screen and state can be reached by hand. */
export function StateSwitcher() {
  const fake = useFake();
  if (!fake) return null;
  return (
    <details className={styles.switcher} data-testid="state-switcher">
      <summary className={styles.summary}>Dev: states</summary>
      <ul className={styles.list}>
        {fake.scenes.map((s) => (
          <li key={s.id}>
            <button type="button" className={styles.item} onClick={() => fake.jump(s.id)}>
              {s.label}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
