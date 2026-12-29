import { useState, type FormEvent } from 'react';
import {
  PLAYER_REPORT_REASONS,
  SONG_REPORT_REASONS,
  type PlayerReportReason,
  type ReportPayload,
  type SongReportReason,
} from '@tune/shared';
import { PLAYER_REASON_LABELS, SONG_REASON_LABELS } from '../lib/labels';
import { useActions, useGameState } from '../state/GameProvider';
import { outcomeText } from '../state/game-client';
import controls from '../styles/controls.module.css';
import styles from './ReportForm.module.css';

export type ReportTarget = { kind: 'player'; playerId: string } | { kind: 'song'; songId: string };
type Option = { label: string; report: ReportPayload };
type Step = { kind: 'choosing'; problem: string | null } | { kind: 'sending' } | { kind: 'sent' };

const OFFLINE_TEXT = 'You are offline. Wait for the game to reconnect, then send again.';
const FAILED_TEXT = 'The report was not sent. Try again.';

function optionsFor(target: ReportTarget): Option[] {
  if (target.kind === 'player') {
    return PLAYER_REPORT_REASONS.map((reason: PlayerReportReason) => ({
      label: PLAYER_REASON_LABELS[reason],
      report: { ...target, reason },
    }));
  }
  return SONG_REPORT_REASONS.map((reason: SongReportReason) => ({
    label: SONG_REASON_LABELS[reason],
    report: { ...target, reason },
  }));
}

/** Reasons, then "Thanks, reported". Used for players and songs. */
export function ReportForm(props: { target: ReportTarget; onClose: () => void }) {
  const actions = useActions();
  const online = useGameState().conn === 'connected';
  const [chosen, setChosen] = useState<Option['report'] | null>(null);
  const [step, setStep] = useState<Step>({ kind: 'choosing', problem: null });

  const sending = step.kind === 'sending';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosen || sending) return;
    if (!online) return setStep({ kind: 'choosing', problem: OFFLINE_TEXT });
    setStep({ kind: 'sending' });
    void actions.sendReport(chosen).then((code) => {
      if (code === null) setStep({ kind: 'sent' });
      else setStep({ kind: 'choosing', problem: outcomeText(code, FAILED_TEXT) });
    });
  };

  if (step.kind === 'sent') {
    return (
      <>
        <p role="status" className={styles.thanks}>
          <span aria-hidden="true">✓ </span>Thanks, reported
        </p>
        <button type="button" className={controls.button} onClick={props.onClose} autoFocus>
          Close
        </button>
      </>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <fieldset className={styles.reasons}>
        <legend className={styles.legend}>What is wrong?</legend>
        {optionsFor(props.target).map((o, i) => (
          <label key={o.report.reason} className={styles.reason}>
            <input
              type="radio"
              name="reason"
              autoFocus={i === 0}
              value={o.report.reason}
              checked={chosen?.reason === o.report.reason}
              onChange={() => setChosen(o.report)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
      {step.kind === 'choosing' && step.problem ? (
        <p role="alert" className={styles.problem}>
          {step.problem}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button
          type="submit"
          className={sending ? `${controls.button} ${controls.busy}` : controls.button}
          disabled={!chosen}
          aria-disabled={sending || !chosen}
        >
          Send report
        </button>
        <button type="button" className={controls.onLight} onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
