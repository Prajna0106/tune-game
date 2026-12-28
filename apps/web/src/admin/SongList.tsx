import { useEffect, useMemo, useRef, useState } from 'react';
import type { AdminSong } from '@tune/shared';
import { langOf } from '../lib/lang';
import controls from '../styles/controls.module.css';
import { PACK_TARGET_SONGS } from './config';
import {
  FILTER_LABELS,
  SONG_FILTERS,
  isPlayable,
  matchesFilter,
  matchesSearch,
  packSummaries,
  type SongFilter,
} from './songs';
import type { LoadState } from './Workspace';
import styles from './admin.module.css';

export function SongBadges({ song }: { song: AdminSong }) {
  return (
    <span className={styles.badges}>
      {song.disabled ? <span className={styles.badgeBad}>Disabled</span> : null}
      {song.expired ? <span className={styles.badgeBad}>Rights expired</span> : null}
      {song.hasClip ? null : <span className={styles.badgeBad}>No clip</span>}
      {isPlayable(song) ? <span className={styles.badgeOk}>In the game</span> : null}
    </span>
  );
}

function SongRow(props: {
  song: AdminSong;
  onEdit: (id: string) => void;
  onSetDisabled: (song: AdminSong, disabled: boolean) => Promise<void>;
}) {
  const { song } = props;
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    await props.onSetDisabled(song, !song.disabled);
    setBusy(false);
  };
  return (
    <li className={`${styles.row} on-light`}>
      <div className={styles.rowText}>
        <p className={styles.rowTitle} lang={langOf(song.title)}>
          {song.title}
        </p>
        <p className={styles.rowDetail}>
          {song.artists.join(', ')} · {song.language} · {song.year}
        </p>
        <p className={styles.rowDetail}>{song.packs.length > 0 ? `Packs: ${song.packs.join(', ')}` : 'In no pack'}</p>
        <SongBadges song={song} />
      </div>
      <div className={styles.rowActions}>
        <button type="button" className={styles.lightButton} onClick={() => props.onEdit(song.id)}>
          Edit<span className="visually-hidden"> {song.title}</span>
        </button>
        <button
          type="button"
          className={`${song.disabled ? styles.lightButton : styles.dangerButton} ${busy ? controls.busy : ''}`}
          aria-disabled={busy}
          onClick={() => void toggle()}
        >
          {song.disabled ? 'Enable' : 'Disable'}
          <span className="visually-hidden"> {song.title}</span>
        </button>
      </div>
    </li>
  );
}

function Packs({ songs }: { songs: readonly AdminSong[] }) {
  const packs = useMemo(() => packSummaries(songs), [songs]);
  const short = packs.filter((p) => p.short).length;
  if (packs.length === 0) return null;
  return (
    <details className={controls.panel}>
      <summary className={styles.summary}>
        Packs: {short} of {packs.length} have fewer than {PACK_TARGET_SONGS} songs
      </summary>
      <p className={styles.hint}>
        Songs the game can use now, out of all songs in the pack. Games start to repeat below {PACK_TARGET_SONGS} songs.
      </p>
      <ul className={styles.packs} aria-label="Songs in each pack">
        {packs.map((p) => (
          <li key={p.pack} className={styles.pack}>
            <span className={styles.packName}>{p.pack}</span>
            <span>
              {p.playable} of {p.total}
              {p.short ? <span className={styles.short}> · too few</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function SongList(props: {
  songs: readonly AdminSong[];
  load: LoadState;
  loadError: string;
  search: string;
  filter: SongFilter;
  onSearch: (text: string) => void;
  onFilter: (filter: SongFilter) => void;
  onReload: () => void;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onSetDisabled: (song: AdminSong, disabled: boolean) => Promise<void>;
}) {
  const { songs, search, filter } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const shown = songs.filter((s) => matchesFilter(s, filter) && matchesSearch(s, search));

  return (
    <div className={styles.stack}>
      <div className={styles.headRow}>
        <h2 className={styles.heading} ref={heading} tabIndex={-1}>
          Songs
        </h2>
        <button type="button" className={controls.button} onClick={props.onAdd}>
          Add song
        </button>
      </div>

      {props.load === 'error' ? (
        <div className={controls.panel}>
          <p className={controls.error} role="alert">
            The songs did not load. {props.loadError}
          </p>
          <button type="button" className={`${controls.secondary} ${styles.retry}`} onClick={props.onReload}>
            Try again
          </button>
        </div>
      ) : null}
      {props.load === 'loading' && songs.length === 0 ? <p role="status">Loading songs</p> : null}
      {props.load === 'ready' && songs.length === 0 ? (
        <p className={controls.panel}>There are no songs yet. Add the first one, then upload its audio file.</p>
      ) : null}

      {songs.length > 0 ? (
        <>
          <Packs songs={songs} />
          <div className={`${controls.panel} ${styles.searchBox}`}>
            <label className={controls.label} htmlFor="song-search">
              Search songs
            </label>
            <input
              id="song-search"
              type="search"
              className={controls.input}
              placeholder="Title, alias, artist, pack, language or year"
              value={search}
              onChange={(e) => props.onSearch(e.target.value)}
            />
            <div className={styles.filters} role="group" aria-label="Show">
              {SONG_FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={styles.chip}
                  aria-pressed={filter === f}
                  onClick={() => props.onFilter(f)}
                >
                  {FILTER_LABELS[f]} ({songs.filter((s) => matchesFilter(s, f)).length})
                </button>
              ))}
            </div>
            <p className={styles.count} role="status">
              {shown.length === 0
                ? 'No songs match. Clear the search or choose another filter.'
                : `Showing ${shown.length} of ${songs.length} songs`}
            </p>
          </div>
          <ul className={styles.list} aria-label="Songs">
            {shown.map((song) => (
              <SongRow key={song.id} song={song} onEdit={props.onEdit} onSetDisabled={props.onSetDisabled} />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
