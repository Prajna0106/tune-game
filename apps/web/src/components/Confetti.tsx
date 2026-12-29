import type { CSSProperties } from 'react';
import styles from './Confetti.module.css';

const PIECES = 36;
const COLOURS = ['--rani', '--teal', '--violet', '--tomato', '--sky', '--label'];

/** One fall of paper, then it is over. It cannot be clicked and is hidden while a YouTube player is open. */
export function Confetti() {
  return (
    <div className={styles.confetti} aria-hidden="true">
      {Array.from({ length: PIECES }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 61.8) % 100}%`,
              background: `var(${COLOURS[i % COLOURS.length]})`,
              animationDelay: `${(i * 137) % 700}ms`,
              '--drift': `${((i * 53) % 24) - 12}vw`,
              '--turn': `${360 + ((i * 97) % 720)}deg`,
              borderRadius: i % 3 === 0 ? '50%' : '2px',
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
