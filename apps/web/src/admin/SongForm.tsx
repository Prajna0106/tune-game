import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { AdminSong } from '@tune/shared';
import { langOf } from '../lib/lang';
import controls from '../styles/controls.module.css';
import type { AdminApi } from './api';
import { CLIP_SECONDS, startProblem } from './clip-start';
import { START_STEP_SECONDS } from './config';
import { Field, fieldId } from './Field';
import { errorMessage } from './messages';
import { SongBadges } from './SongList';
import { SourcePanel } from './SourcePanel';
import {
  EMPTY_DRAFT,
  checkDraft,
  draftFromSong,
  packsOf,
  sameDraft,
  togglePack,
  type FieldErrors,
  type SongDraft,
  type SongField,
} from './songs';
import type { Notice } from './Workspace';
import styles from './admin.module.css';

const LIST_ROWS = 4;
const ARTIST_ROWS = 2;
/** In the order they appear, so the first wrong one gets the focus. */
const FIELD_ORDER: readonly SongField[] = [
  'title',
  'aliases',
  'artists',
  'language',
  'year',
  'packs',
  'clipStart',
  'holder',
  'reference',
  'expiresOn',
  'youtubeId',
  'artworkUrl',
];

const unique = (values: string[]): string[] => [...new Set(values)].sort((a, b) => a.localeCompare(b));

export function SongForm(props: {
  api: AdminApi;
  /** null for a new song */
  song: AdminSong | null;
  allSongs: readonly AdminSong[];
  onBack: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onNotice: (notice: Notice | null) => void;
  onSaved: (song: AdminSong) => void;
  onCreated: (song: AdminSong) => void;
  onSetDisabled: (song: AdminSong, disabled: boolean) => Promise<void>;
}) {
  const { api, song, allSongs, onDirtyChange, onNotice } = props;
  const [draft, setDraft] = useState<SongDraft>(() => (song ? draftFromSong(song) : EMPTY_DRAFT));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [audioLength, setAudioLength] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const saved = song ? draftFromSong(song) : EMPTY_DRAFT;
  // For a song that exists, "disabled" is changed by its own button and saved at once.
  const current: SongDraft = song ? { ...draft, disabled: saved.disabled } : draft;
  const dirty = !sameDraft(current, saved);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty && !uploading) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, uploading]);

  const languages = useMemo(() => unique(allSongs.map((s) => s.language)), [allSongs]);
  const packs = useMemo(() => unique(allSongs.flatMap((s) => s.packs)), [allSongs]);
  const chosenPacks = packsOf(draft.packs);

  const change = (field: SongField, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const field = (name: SongField) => ({ field: name, value: draft[name], error: errors[name], onChange: change });

  const start = draft.clipStart.trim() === '' ? Number.NaN : Number(draft.clipStart);
  const hasAudio = song !== null && (song.source !== null || song.hasClip);
  const cutsNewClip = song !== null && hasAudio && !Number.isNaN(start) && start !== song.clipStart;

  const tooLate = startProblem(start, audioLength) ?? undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    const check = checkDraft(current);
    const found: FieldErrors = { ...(check.ok ? {} : check.errors) };
    // Only a new clip is refused. An old, short one must not stop a change to the title.
    if (cutsNewClip) found.clipStart ??= tooLate;
    const wrong = FIELD_ORDER.filter((f) => found[f]);
    if (!check.ok || wrong.length > 0) {
      setErrors(found);
      onNotice({
        tone: 'error',
        text: `Not saved. ${wrong.length === 1 ? 'One field needs' : `${wrong.length} fields need`} fixing.`,
      });
      const first = wrong[0];
      if (first) document.getElementById(fieldId(first))?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    onNotice(null);
    try {
      if (song === null) {
        const created = await api.createSong(check.input);
        props.onCreated(created);
        onNotice({ tone: 'ok', text: `"${created.title}" is added. Now upload its audio file to make the clip.` });
        return;
      }
      const updated = await api.updateSong(song.id, check.input);
      props.onSaved(updated);
      // Keep anything typed while the save was running.
      setDraft((now) => (sameDraft(now, draft) ? draftFromSong(updated) : now));
      onNotice({
        tone: 'ok',
        text: cutsNewClip ? `Saved. A new clip was cut, starting at ${updated.clipStart} s.` : 'Saved.',
      });
    } catch (err) {
      onNotice({ tone: 'error', text: `Not saved. ${errorMessage(err)}` });
    }
    setSaving(false);
  };

  const toggleDisabled = async () => {
    if (!song) return;
    setToggling(true);
    await props.onSetDisabled(song, !song.disabled);
    setToggling(false);
  };

  return (
    <form className={styles.stack} onSubmit={(e) => void submit(e)} noValidate>
      <div className={styles.headRow}>
        <h2 className={styles.heading} ref={heading} tabIndex={-1} lang={song ? langOf(song.title) : undefined}>
          {song ? song.title : 'Add song'}
        </h2>
        <button type="button" className={controls.secondary} onClick={props.onBack}>
          Back to songs
        </button>
      </div>

      {song ? (
        <section className={`${styles.row} on-light`} aria-label="Status">
          <div className={styles.rowText}>
            <SongBadges song={song} />
            <p className={styles.rowDetail}>
              {song.disabled
                ? 'The game does not use this song.'
                : 'For a rights complaint, disable the song now. It stops at once, including in running games.'}
            </p>
          </div>
          <button
            type="button"
            className={song.disabled ? styles.lightButton : styles.dangerButton}
            disabled={toggling || saving}
            onClick={() => void toggleDisabled()}
          >
            {song.disabled ? 'Enable this song' : 'Disable this song'}
          </button>
        </section>
      ) : null}

      <section className={controls.panel} aria-labelledby="part-song">
        <h3 id="part-song" className={styles.partHeading}>
          Song
        </h3>
        <Field {...field('title')} label="Title" />
        <Field
          {...field('aliases')}
          label="Aliases"
          hint="One on each line: other spellings, the original script, the common short name, numbers as words."
          rows={LIST_ROWS}
        />
        <Field {...field('artists')} label="Artists" hint="One on each line." rows={ARTIST_ROWS} />
        <div className={styles.pair}>
          <Field {...field('language')} label="Language" suggestions={languages} />
          <Field {...field('year')} label="Year" type="number" />
        </div>
        <Field {...field('packs')} label="Packs" hint="Separated by commas, such as hindi, 2010s, film.">
          {packs.length > 0 ? (
            <div className={styles.filters} role="group" aria-label="Packs in use">
              {packs.map((pack) => (
                <button
                  key={pack}
                  type="button"
                  className={styles.chip}
                  aria-pressed={chosenPacks.includes(pack)}
                  onClick={() => change('packs', togglePack(draft.packs, pack))}
                >
                  {pack}
                </button>
              ))}
            </div>
          ) : null}
        </Field>
      </section>

      <section className={controls.panel} aria-labelledby="part-clip">
        <h3 id="part-clip" className={styles.partHeading}>
          Clip
        </h3>
        <Field
          {...field('clipStart')}
          error={errors.clipStart ?? tooLate}
          label="Clip start, in seconds"
          hint={`The clip is a full ${CLIP_SECONDS} s, so at least that much must be left in the file. Start at a part people know, but not on a line that sings the title.`}
          type="number"
          min={0}
          step={START_STEP_SECONDS}
        />
        {cutsNewClip && !tooLate ? (
          <p className={styles.cutNote}>
            The start changed from {song.clipStart} s to {start} s. Saving will cut a new clip.
          </p>
        ) : null}
        {song ? (
          <SourcePanel
            api={api}
            song={song}
            start={start}
            length={audioLength}
            onLength={setAudioLength}
            busy={saving}
            onUseTime={(seconds) => change('clipStart', seconds)}
            onUploading={setUploading}
            onUploaded={props.onSaved}
            onNotice={onNotice}
          />
        ) : (
          <p className={styles.plain}>Save the song first. Then you can upload its audio file and find the start by ear.</p>
        )}
      </section>

      <section className={controls.panel} aria-labelledby="part-rights">
        <h3 id="part-rights" className={styles.partHeading}>
          Rights
        </h3>
        <Field {...field('holder')} label="Rights holder" />
        <Field {...field('reference')} label="Contract or licence reference" />
        <Field
          {...field('expiresOn')}
          label="Rights end on"
          hint="Leave empty if there is no end date. The game stops using the song from this date."
          type="date"
        />
      </section>

      <section className={controls.panel} aria-labelledby="part-links">
        <h3 id="part-links" className={styles.partHeading}>
          Shown after the song
        </h3>
        <Field
          {...field('youtubeId')}
          label="YouTube video ID"
          hint={'Optional. The 11 characters after "v=" in the address.'}
        />
        <Field
          {...field('artworkUrl')}
          label="Artwork address"
          hint="Optional. Only artwork you have the rights to show. Starts with https://"
          type="url"
        />
        {song ? null : (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={draft.disabled}
              onChange={(e) => {
                const { checked } = e.target;
                setDraft((d) => ({ ...d, disabled: checked }));
              }}
            />
            Add it disabled, so the game does not use it yet
          </label>
        )}
      </section>

      <div className={styles.saveBar}>
        <button type="submit" className={saving || uploading ? `${controls.button} ${controls.busy}` : controls.button} aria-disabled={saving || uploading}>
          {saving ? 'Saving' : song === null ? 'Add song' : cutsNewClip ? 'Save and cut a new clip' : 'Save'}
        </button>
        <span className={styles.saveState}>{dirty ? 'Unsaved changes' : song ? 'No unsaved changes' : null}</span>
      </div>
    </form>
  );
}
