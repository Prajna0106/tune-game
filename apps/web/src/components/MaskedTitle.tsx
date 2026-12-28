import type { Mask } from '@tune/shared';
import { fitMask } from '../lib/fit-text';
import { maskText } from '../lib/mask-text';
import fit from './FitText.module.css';
import styles from './MaskedTitle.module.css';

const PUNCTUATION = /^[\p{P}\p{S}]+$/u;

/** A letter wider than its cell, such as श्री, gets smaller, so that a hint never moves the letters beside it. */
function fitCell(letter: HTMLSpanElement | null): void {
  const cell = letter?.parentElement;
  if (!letter || !cell) return;
  const room = cell.clientWidth;
  if (letter.offsetWidth > room) letter.style.fontSize = `${(room / letter.offsetWidth).toFixed(2)}em`;
}

/** One blank per written character. The visual part is hidden from screen readers; a text version replaces it. */
export function MaskedTitle(props: { mask: Mask }) {
  const { mask } = props;
  return (
    <div className={`${fit.box} ${styles.title}`}>
      <span className="visually-hidden">{maskText(mask)}</span>
      <div className={`${fit.text} ${styles.words}`} style={fitMask(mask)} aria-hidden="true" data-testid="masked-title">
        {mask.map((word, w) => (
          <span key={w} className={styles.word}>
            {word.map((ch, i) =>
              ch === null ? (
                <span key={`${i}-blank`} className={styles.cell} data-testid="blank" />
              ) : PUNCTUATION.test(ch) ? (
                <span key={`${i}-${ch}`} className={styles.punct} data-testid="punct">
                  {ch}
                </span>
              ) : (
                <span key={`${i}-${ch}`} className={`${styles.cell} ${styles.letter}`} data-testid="letter">
                  <span ref={fitCell}>{ch}</span>
                </span>
              ),
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
