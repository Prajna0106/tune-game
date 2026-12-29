import { useState } from 'react';
import { Share2 } from 'lucide-react';
import type { RankedPlayer } from '@tune/shared';
import controls from '../styles/controls.module.css';
import { FILE_NAME, deliver, type Delivery } from './deliver';
import { drawScores } from './draw';
import styles from './ShareScores.module.css';

const DONE: Readonly<Record<Delivery, string | null>> = {
  shared: 'Scores shared.',
  saved: `Saved as ${FILE_NAME}.`,
  cancelled: null,
};

/** Makes a picture of the final scores to send to friends. It has no song titles. */
export function ShareScores(props: { ranking: RankedPlayer[]; songCount: number }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const share = async () => {
    if (busy) return;
    setBusy(true);
    setDone(null);
    setFailed(false);
    try {
      setDone(DONE[await deliver(await drawScores(props.ranking, props.songCount))]);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <div className={styles.share}>
      <button type="button" className={busy ? `${controls.secondary} ${controls.busy}` : controls.secondary} aria-disabled={busy} onClick={() => void share()}>
        <Share2 size={20} strokeWidth={2.5} />
        {busy ? 'Making the picture' : 'Share scores'}
      </button>
      <span role="status">{done}</span>
      <span role="alert" className={controls.error}>
        {failed ? 'The picture could not be made. Take a screenshot instead.' : null}
      </span>
    </div>
  );
}
