import {
  MAX_PLAYERS_LIMIT,
  MAX_TURNS_PER_PLAYER,
  MIN_PLAYERS,
  MIN_TURNS_PER_PLAYER,
  ROUND_TIME_OPTIONS_MS,
  SONG_COUNT_OPTIONS,
  type GameMode,
  type GuessMode,
  type Settings,
} from '@tune/shared';
import { MS_PER_SECOND } from '../config';
import controls from '../styles/controls.module.css';
import styles from './SettingsPanel.module.css';

type Props = {
  settings: Settings;
  playerCount: number;
  editable: boolean;
  offline: boolean;
  onChange: (patch: Partial<Settings>) => void;
};

const GUESS_LABELS: Record<GuessMode, string> = { title: 'Song title', titleArtist: 'Title and artist bonus' };
const MODE_LABELS: Record<GameMode, string> = { auto: 'Auto', dj: 'DJ' };
const MODE_NOTES: Record<GameMode, string> = {
  auto: 'The game picks every song.',
  dj: 'Players take turns choosing the song.',
};
const PLAYER_OPTIONS = Array.from({ length: MAX_PLAYERS_LIMIT - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);
const TURN_OPTIONS = Array.from(
  { length: MAX_TURNS_PER_PLAYER - MIN_TURNS_PER_PLAYER + 1 },
  (_, i) => MIN_TURNS_PER_PLAYER + i,
);
const MODES = Object.keys(MODE_LABELS) as GameMode[];
const GUESS_MODES = Object.keys(GUESS_LABELS) as GuessMode[];

export function SettingsPanel({ settings, playerCount, editable, offline, onChange }: Props) {
  const dj = settings.mode === 'dj';
  const seconds = (ms: number) => `${ms / MS_PER_SECOND} seconds`;

  if (!editable) {
    return (
      <dl className={styles.readonly} aria-label="Game settings">
        <dt>Mode</dt>
        <dd>{MODE_LABELS[settings.mode]}</dd>
        <dt>{dj ? 'Turns per player' : 'Songs'}</dt>
        <dd>{dj ? settings.turnsPerPlayer : settings.songCount}</dd>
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
    <fieldset className={styles.form} aria-label="Game settings" disabled={offline}>
      <div className={styles.field}>
        <label htmlFor="setting-mode">Mode</label>
        <select
          id="setting-mode"
          className={controls.input}
          value={settings.mode}
          aria-describedby="setting-mode-note"
          onChange={(e) => onChange({ mode: e.target.value as GameMode })}
        >
          {MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABELS[m]}
            </option>
          ))}
        </select>
        <span id="setting-mode-note" className={styles.note}>
          {MODE_NOTES[settings.mode]}
        </span>
      </div>
      {dj ? (
        <label className={styles.field}>
          <span>Turns per player</span>
          <select
            className={controls.input}
            value={settings.turnsPerPlayer}
            onChange={(e) => onChange({ turnsPerPlayer: Number(e.target.value) })}
          >
            {TURN_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ) : (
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
      )}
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
            <option key={n} value={n} disabled={n < playerCount}>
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
          onChange={(e) => onChange({ guessMode: e.target.value as GuessMode })}
        >
          {GUESS_MODES.map((m) => (
            <option key={m} value={m}>
              {GUESS_LABELS[m]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.check}>
        <input type="checkbox" checked={settings.hints} onChange={(e) => onChange({ hints: e.target.checked })} />
        <span>Show hint letters</span>
      </label>
    </fieldset>
  );
}
