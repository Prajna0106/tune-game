import {
  MAX_PLAYERS_LIMIT,
  MIN_PLAYERS,
  ROUND_TIME_OPTIONS_MS,
  SONG_COUNT_OPTIONS,
  type GuessMode,
  type Settings,
} from '@tune/shared';
import { MS_PER_SECOND } from '../config';
import controls from '../styles/controls.module.css';
import styles from './SettingsPanel.module.css';

type Props = { settings: Settings; editable: boolean; onChange: (patch: Partial<Settings>) => void };

const GUESS_LABELS: Record<GuessMode, string> = { title: 'Song title', titleArtist: 'Title and artist' };
const PLAYER_OPTIONS = Array.from({ length: MAX_PLAYERS_LIMIT - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);

export function SettingsPanel({ settings, editable, onChange }: Props) {
  const seconds = (ms: number) => `${ms / MS_PER_SECOND} seconds`;

  if (!editable) {
    return (
      <dl className={styles.readonly} aria-label="Game settings">
        <dt>Songs</dt>
        <dd>{settings.songCount}</dd>
        <dt>Time per song</dt>
        <dd>{seconds(settings.roundTimeMs)}</dd>
        <dt>Max players</dt>
        <dd>{settings.maxPlayers}</dd>
        <dt>Hints</dt>
        <dd>{settings.hints ? 'On' : 'Off'}</dd>
        <dt>Guess</dt>
        <dd>{GUESS_LABELS[settings.guessMode]}</dd>
      </dl>
    );
  }

  return (
    <div className={styles.form} role="group" aria-label="Game settings">
      <label className={styles.field}>
        <span>Songs</span>
        <select
          className={controls.input}
          value={settings.songCount}
          onChange={(e) => onChange({ songCount: Number(e.target.value) })}
        >
          {SONG_COUNT_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Time per song</span>
        <select
          className={controls.input}
          value={settings.roundTimeMs}
          onChange={(e) => onChange({ roundTimeMs: Number(e.target.value) })}
        >
          {ROUND_TIME_OPTIONS_MS.map((ms) => (
            <option key={ms} value={ms}>
              {seconds(ms)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Max players</span>
        <select
          className={controls.input}
          value={settings.maxPlayers}
          onChange={(e) => onChange({ maxPlayers: Number(e.target.value) })}
        >
          {PLAYER_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Guess</span>
        <select
          className={controls.input}
          value={settings.guessMode}
          onChange={(e) => onChange({ guessMode: e.target.value === 'titleArtist' ? 'titleArtist' : 'title' })}
        >
          <option value="title">{GUESS_LABELS.title}</option>
          <option value="titleArtist">{GUESS_LABELS.titleArtist}</option>
        </select>
      </label>
      <label className={styles.check}>
        <input type="checkbox" checked={settings.hints} onChange={(e) => onChange({ hints: e.target.checked })} />
        <span>Show hint letters</span>
      </label>
    </div>
  );
}
