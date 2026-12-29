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
import { Headphones, Shuffle } from 'lucide-react';
import controls from '../styles/controls.module.css';
import { Segmented } from './Segmented';
import styles from './SettingsPanel.module.css';

type Props = {
  settings: Settings;
  playerCount: number;
  editable: boolean;
  offline: boolean;
  onChange: (patch: Partial<Settings>) => void;
};

const GUESS_LABELS: Record<GuessMode, string> = { title: 'Song title', titleArtist: 'Title and artist bonus' };
const MODE_ICONS: Record<GameMode, typeof Shuffle> = { auto: Shuffle, dj: Headphones };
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
      <Segmented
        label="Mode"
        tiles
        note={MODE_NOTES[settings.mode]}
        value={settings.mode}
        options={MODES.map((m) => {
          const Icon = MODE_ICONS[m];
          return {
            value: m,
            label: (
              <>
                <Icon size={22} strokeWidth={2.5} />
                {MODE_LABELS[m]}
              </>
            ),
          };
        })}
        onChange={(mode) => onChange({ mode })}
      />
      {dj ? (
        <Segmented
          label="Turns per player"
          value={settings.turnsPerPlayer}
          options={TURN_OPTIONS.map((n) => ({ value: n, label: n }))}
          onChange={(turnsPerPlayer) => onChange({ turnsPerPlayer })}
        />
      ) : (
        <Segmented
          label="Songs"
          value={settings.songCount}
          options={SONG_COUNT_OPTIONS.map((n) => ({ value: n, label: n }))}
          onChange={(songCount) => onChange({ songCount })}
        />
      )}
      <Segmented
        label="Time per song"
        value={settings.roundTimeMs}
        options={ROUND_TIME_OPTIONS_MS.map((ms) => ({
          value: ms,
          label: (
            <span>
              {ms / MS_PER_SECOND} <abbr className={styles.unit}>s</abbr>
            </span>
          ),
        }))}
        onChange={(roundTimeMs) => onChange({ roundTimeMs })}
      />
      <Segmented
        label="Guess"
        value={settings.guessMode}
        options={GUESS_MODES.map((m) => ({ value: m, label: GUESS_LABELS[m] }))}
        onChange={(guessMode) => onChange({ guessMode })}
      />
      <label className={styles.inline}>
        <span>Max players</span>
        <select
          className={`${controls.input} ${styles.select}`}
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
      <label className={styles.inline}>
        <span>Show hint letters</span>
        <input
          type="checkbox"
          className={controls.switch}
          checked={settings.hints}
          onChange={(e) => onChange({ hints: e.target.checked })}
        />
      </label>
    </fieldset>
  );
}
