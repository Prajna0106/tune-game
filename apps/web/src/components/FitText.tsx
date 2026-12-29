import { fitTitle } from '../lib/fit-text';
import { langOf } from '../lib/lang';
import styles from './FitText.module.css';

/** A song title in full. A very long word makes the type smaller; it is never broken. */
export function FitText(props: { text: string; testId?: string }) {
  return (
    <div className={styles.box}>
      <p className={styles.text} style={fitTitle(props.text)} lang={langOf(props.text)} data-testid={props.testId}>
        {props.text}
      </p>
    </div>
  );
}
