import type { Mask } from '@tune/shared';
import { maskText } from '../lib/mask-text';
import styles from './MaskedTitle.module.css';

const PUNCTUATION = /^[\p{P}\p{S}]+$/u;

/** One blank per written character. The visual part is hidden from screen readers; a text version replaces it. */
export function MaskedTitle(props: { mask: Mask }) {
  const { mask } = props;
  return (
    <div className={styles.title}>
      <span className="visually-hidden">{maskText(mask)}</span>
      <div className={styles.words} aria-hidden="true" data-testid="masked-title">
        {mask.map((word, w) => (
          <span key={w} className={styles.word}>
            {word.map((ch, i) =>
              ch === null ? (
                <span key={`${i}-blank`} className={styles.blank} data-testid="blank" />
              ) : (
                <span
                  key={`${i}-${ch}`}
                  className={PUNCTUATION.test(ch) ? styles.punct : styles.letter}
                  data-testid={PUNCTUATION.test(ch) ? 'punct' : 'letter'}
                >
                  {ch}
                </span>
              ),
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
