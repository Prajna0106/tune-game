import { useCallback, useEffect, useState } from 'react';
import type { AdminSong } from '@tune/shared';
import controls from '../styles/controls.module.css';
import type { AdminApi } from './api';
import { errorMessage } from './messages';
import { Reports } from './Reports';
import { SongForm } from './SongForm';
import { SongList } from './SongList';
import type { SongFilter } from './songs';
import styles from './admin.module.css';

type View = { name: 'songs' } | { name: 'reports' } | { name: 'form'; songId: string | null };
export type Notice = { tone: 'ok' | 'error'; text: string };
export type LoadState = 'loading' | 'ready' | 'error';

const LEAVE_QUESTION = 'Leave without saving? Your changes to this song will be lost.';

/** Everything after login. `active` is false while the login has run out and the form is only being kept. */
export function Workspace(props: { api: AdminApi; active: boolean; onLogOut: () => void }) {
  const { api, active } = props;
  const [view, setView] = useState<View>({ name: 'songs' });
  const [songs, setSongs] = useState<AdminSong[]>([]);
  const [load, setLoad] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SongFilter>('all');

  const loadSongs = useCallback(async () => {
    setLoad('loading');
    try {
      setSongs(await api.listSongs());
      setLoad('ready');
    } catch (err) {
      setLoadError(errorMessage(err));
      setLoad('error');
    }
  }, [api]);

  useEffect(() => {
    if (!active) return;
    setNotice(null); // after a new login, "your login has ended" is out of date
    void loadSongs();
  }, [active, loadSongs]);

  const go = (next: View) => {
    if (dirty && !window.confirm(LEAVE_QUESTION)) return;
    setDirty(false);
    setNotice(null);
    setView(next);
  };

  const putSong = (song: AdminSong) =>
    setSongs((all) => (all.some((s) => s.id === song.id) ? all.map((s) => (s.id === song.id ? song : s)) : [song, ...all]));

  const setDisabled = async (song: AdminSong, disabled: boolean) => {
    setNotice(null);
    try {
      putSong(await api.setSongDisabled(song.id, disabled));
      setNotice({
        tone: 'ok',
        text: disabled ? `"${song.title}" is disabled. The game no longer uses it.` : `"${song.title}" is enabled.`,
      });
    } catch (err) {
      const action = disabled ? 'NOT disabled' : 'not enabled';
      setNotice({ tone: 'error', text: `"${song.title}" was ${action}. ${errorMessage(err)}` });
    }
  };

  const tab = (name: 'songs' | 'reports', label: string) => {
    const current = view.name === name || (name === 'songs' && view.name === 'form');
    return (
      <button type="button" className={styles.tab} aria-current={current ? 'page' : undefined} onClick={() => go({ name })}>
        {label}
      </button>
    );
  };

  const editing = view.name === 'form' && view.songId !== null ? songs.find((s) => s.id === view.songId) : undefined;

  return (
    <>
      <nav className={styles.nav} aria-label="Admin">
        {tab('songs', 'Songs')}
        {tab('reports', 'Reports')}
        <button
          type="button"
          className={`${styles.tab} ${styles.logOut}`}
          onClick={() => {
            if (!dirty || window.confirm(LEAVE_QUESTION)) props.onLogOut();
          }}
        >
          Log out
        </button>
      </nav>

      <div className={styles.notices}>
        <div role="status">
          {notice?.tone === 'ok' ? (
            <p className={styles.noticeOk}>
              <span aria-hidden="true">✓ </span>
              {notice.text}
            </p>
          ) : null}
        </div>
        <div role="alert">{notice?.tone === 'error' ? <p className={styles.noticeError}>{notice.text}</p> : null}</div>
      </div>

      <main>
        {view.name === 'songs' ? (
          <SongList
            songs={songs}
            load={load}
            loadError={loadError}
            search={search}
            filter={filter}
            onSearch={setSearch}
            onFilter={setFilter}
            onReload={() => void loadSongs()}
            onAdd={() => go({ name: 'form', songId: null })}
            onEdit={(songId) => go({ name: 'form', songId })}
            onSetDisabled={setDisabled}
          />
        ) : null}
        {view.name === 'reports' ? (
          <Reports
            api={api}
            active={active}
            songs={songs}
            onEditSong={(songId) => go({ name: 'form', songId })}
            onNotice={setNotice}
          />
        ) : null}
        {view.name === 'form' && (view.songId === null || editing) ? (
          <SongForm
            key={view.songId ?? 'new'}
            api={api}
            song={editing ?? null}
            allSongs={songs}
            onBack={() => go({ name: 'songs' })}
            onDirtyChange={setDirty}
            onNotice={setNotice}
            onSaved={putSong}
            onCreated={(song) => {
              putSong(song);
              setDirty(false);
              setView({ name: 'form', songId: song.id });
            }}
            onSetDisabled={setDisabled}
          />
        ) : null}
        {view.name === 'form' && view.songId !== null && !editing ? (
          <div className={controls.panel}>
            <p role="status">
              {load === 'loading' ? 'Loading songs' : 'That song is not in the list. Go back and reload the list.'}
            </p>
            <button type="button" className={controls.secondary} onClick={() => go({ name: 'songs' })}>
              Back to songs
            </button>
          </div>
        ) : null}
      </main>
    </>
  );
}
