import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminSong, Report } from '@tune/shared';
import { langOf } from '../lib/lang';
import controls from '../styles/controls.module.css';
import type { AdminApi } from './api';
import { REPORT_REASONS, errorMessage } from './messages';
import type { LoadState, Notice } from './Workspace';
import styles from './admin.module.css';

const reasonLabel = (r: Report): string =>
  r.kind === 'player' ? REPORT_REASONS.player[r.reason] : REPORT_REASONS.song[r.reason];

function when(at: number): string {
  return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function Reports(props: {
  api: AdminApi;
  active: boolean;
  songs: readonly AdminSong[];
  onEditSong: (id: string) => void;
  onNotice: (notice: Notice | null) => void;
}) {
  const { api, active, songs } = props;
  const [reports, setReports] = useState<Report[]>([]);
  const [load, setLoad] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const loadReports = useCallback(async () => {
    setLoad('loading');
    try {
      setReports(await api.listReports());
      setLoad('ready');
    } catch (err) {
      setLoadError(errorMessage(err));
      setLoad('error');
    }
  }, [api]);
  useEffect(() => {
    if (active) void loadReports();
  }, [active, loadReports]);

  const resolve = async (report: Report) => {
    setBusyId(report.id);
    props.onNotice(null);
    try {
      await api.resolveReport(report.id);
      setReports((all) => all.map((r) => (r.id === report.id ? { ...r, resolved: true } : r)));
      props.onNotice({ tone: 'ok', text: `The report about "${report.subject}" is resolved.` });
      heading.current?.focus();
    } catch (err) {
      props.onNotice({ tone: 'error', text: errorMessage(err) });
    }
    setBusyId(null);
  };

  const open = reports.filter((r) => !r.resolved);
  const shown = openOnly ? open : reports;

  return (
    <div className={styles.stack}>
      <h2 className={styles.heading} ref={heading} tabIndex={-1}>
        Reports
      </h2>

      {load === 'loading' && reports.length === 0 ? <p role="status">Loading reports</p> : null}
      {load === 'error' ? (
        <div className={controls.panel}>
          <p className={controls.error} role="alert">
            The reports did not load. {loadError}
          </p>
          <button type="button" className={`${controls.secondary} ${styles.retry}`} onClick={() => void loadReports()}>
            Try again
          </button>
        </div>
      ) : null}
      {load === 'ready' && reports.length === 0 ? (
        <p className={controls.panel}>No reports. Players can report a player or a song from inside a game.</p>
      ) : null}

      {reports.length > 0 ? (
        <>
          <div className={styles.filters} role="group" aria-label="Show">
            <button type="button" className={styles.chip} aria-pressed={openOnly} onClick={() => setOpenOnly(true)}>
              Open ({open.length})
            </button>
            <button type="button" className={styles.chip} aria-pressed={!openOnly} onClick={() => setOpenOnly(false)}>
              All ({reports.length})
            </button>
          </div>
          {shown.length === 0 ? <p>No open reports.</p> : null}
          <ul className={styles.list} aria-label="Reports">
            {shown.map((r) => (
              <li key={r.id} className={`${styles.row} on-light`}>
                <div className={styles.rowText}>
                  <p className={styles.rowTitle} lang={langOf(r.subject)}>
                    {r.subject}
                  </p>
                  <p className={styles.rowDetail}>
                    {r.kind === 'player' ? 'Player' : 'Song'} · {reasonLabel(r)}
                  </p>
                  <p className={styles.rowDetail}>
                    {when(r.at)} · Room {r.roomCode}
                  </p>
                  <span className={styles.badges}>
                    {r.resolved ? (
                      <span className={styles.badgeOk}>
                        <span aria-hidden="true">✓ </span>Resolved
                      </span>
                    ) : (
                      <span className={styles.badgeBad}>Open</span>
                    )}
                  </span>
                </div>
                <div className={styles.rowActions}>
                  {r.kind === 'song' && songs.some((s) => s.id === r.songId) ? (
                    <button type="button" className={styles.lightButton} onClick={() => props.onEditSong(r.songId)}>
                      Edit song<span className="visually-hidden"> {r.subject}</span>
                    </button>
                  ) : null}
                  {r.resolved ? null : (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={busyId === r.id}
                      onClick={() => void resolve(r)}
                    >
                      Mark resolved<span className="visually-hidden"> {r.subject}</span>
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
