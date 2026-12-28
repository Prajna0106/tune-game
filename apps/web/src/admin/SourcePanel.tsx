import { useEffect, useRef, useState } from 'react';
import { ADMIN_SOURCE_EXTENSIONS, ADMIN_SOURCE_MAX_BYTES, type AdminSong } from '@tune/shared';
import controls from '../styles/controls.module.css';
import type { AdminApi } from './api';
import { CLIP_SECONDS, startProblem } from './clip-start';
import { BYTES_PER_MB, START_DECIMALS } from './config';
import { errorMessage } from './messages';
import { SOURCE_ACCEPT, checkSourceFile } from './source-file';
import type { Notice } from './Workspace';
import styles from './admin.module.css';

/** Upload the audio file, listen to it, and find where the clip should start. */
export function SourcePanel(props: {
  api: AdminApi;
  song: AdminSong;
  /** The start typed in the form, which may not be saved yet. NaN when it is not a number. */
  start: number;
  /** Length of the audio file in seconds, once the browser has read it. */
  length: number | null;
  onLength: (seconds: number | null) => void;
  busy: boolean;
  onUseTime: (seconds: string) => void;
  onUploading: (uploading: boolean) => void;
  onUploaded: (song: AdminSong) => void;
  onNotice: (notice: Notice | null) => void;
}) {
  const { api, song, start, length, onLength } = props;
  const [file, setFile] = useState<File | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [clipPlaying, setClipPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const clipEnd = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Goes up when a preview is no longer wanted: a new file was uploaded, or the form closed. */
  const previewRun = useRef(0);

  useEffect(
    () => () => {
      previewRun.current += 1;
    },
    [],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  const pick = (next: File | null) => {
    const check = next ? checkSourceFile(next) : null;
    setFileProblem(check && !check.ok ? check.problem : null);
    setFile(next);
  };

  const upload = async () => {
    if (!file) return setFileProblem('Choose an audio file first.');
    const check = checkSourceFile(file);
    if (!check.ok) return setFileProblem(check.problem);
    setUploading(true);
    props.onUploading(true);
    props.onNotice(null);
    try {
      const saved = await api.uploadSource(song.id, check.ext, file);
      previewRun.current += 1;
      setUrl(null);
      onLength(null);
      setLoading(false);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      props.onUploaded(saved);
      props.onNotice({ tone: 'ok', text: `Audio uploaded. A new clip was cut, starting at ${saved.clipStart} s.` });
    } catch (err) {
      props.onNotice({ tone: 'error', text: `The audio was not uploaded. ${errorMessage(err)}` });
    }
    setUploading(false);
    props.onUploading(false);
  };

  const loadPreview = async () => {
    const run = ++previewRun.current;
    setLoading(true);
    setProblem(null);
    try {
      const blob = await api.fetchSource(song.id);
      if (run === previewRun.current) setUrl(URL.createObjectURL(blob));
    } catch (err) {
      if (run === previewRun.current) setProblem(errorMessage(err));
    }
    if (run === previewRun.current) setLoading(false);
  };

  const stopClip = () => {
    clipEnd.current = null;
    setClipPlaying(false);
  };

  const toggleClip = async () => {
    const el = audio.current;
    if (!el) return;
    if (clipPlaying) return el.pause();
    setProblem(null);
    if (Number.isNaN(start) || start < 0) return setProblem('Enter the clip start in seconds first.');
    const refused = startProblem(start, length);
    if (refused) return setProblem(refused);
    el.currentTime = start;
    clipEnd.current = start + CLIP_SECONDS;
    setClipPlaying(true);
    try {
      await el.play();
    } catch {
      stopClip();
      setProblem('This browser cannot play the file. The clip can still be cut from it.');
    }
  };

  const takeCurrentTime = () => {
    const time = Number((audio.current?.currentTime ?? 0).toFixed(START_DECIMALS));
    const refused = startProblem(time, length);
    setProblem(refused);
    if (!refused) props.onUseTime(String(time));
  };

  return (
    <>
      <div className={styles.field}>
        <label className={controls.label} htmlFor="song-source">
          {song.source === null ? 'Audio file' : 'Replace the audio file'}
        </label>
        <p id="song-source-hint" className={styles.hint}>
          {ADMIN_SOURCE_EXTENSIONS.join(', ')}, up to {ADMIN_SOURCE_MAX_BYTES / BYTES_PER_MB} MB. Uploading cuts a new{' '}
          {CLIP_SECONDS} s clip from the saved start, {song.clipStart} s, so the file must have a full {CLIP_SECONDS} s left
          after it.
          {start !== song.clipStart ? ' You changed the start above but have not saved it. Save first to use it.' : ''}
        </p>
        <div className={styles.fileRow}>
          <input
            id="song-source"
            ref={fileInput}
            type="file"
            accept={SOURCE_ACCEPT}
            className={styles.file}
            aria-invalid={fileProblem !== null}
            aria-describedby="song-source-hint song-source-error"
            disabled={uploading}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            className={controls.secondary}
            disabled={uploading || props.busy || fileProblem !== null}
            onClick={() => void upload()}
          >
            {uploading ? 'Uploading' : 'Upload and cut clip'}
          </button>
        </div>
        <p id="song-source-error" className={styles.fieldError} role="alert">
          {fileProblem}
        </p>
        <p className={styles.hint} role="status">
          {uploading ? 'Uploading and cutting the clip. Keep this page open.' : null}
        </p>
      </div>

      {song.source !== null ? (
        <div className={styles.field}>
          <h4 className={styles.subHeading}>Find the start by ear</h4>
          {url === null ? (
            <button
              type="button"
              className={controls.secondary}
              disabled={loading || uploading}
              onClick={() => void loadPreview()}
            >
              {loading ? 'Loading the audio file' : 'Listen to the audio file'}
            </button>
          ) : (
            <>
              <audio
                ref={audio}
                src={url}
                controls
                className={styles.audio}
                aria-label="The whole audio file"
                onLoadedMetadata={(e) => onLength(e.currentTarget.duration)}
                onTimeUpdate={(e) => {
                  if (clipEnd.current !== null && e.currentTarget.currentTime >= clipEnd.current) e.currentTarget.pause();
                }}
                onPause={stopClip}
                onError={() => setProblem('This browser cannot play the file. The clip can still be cut from it.')}
              />
              <div className={styles.buttonRow}>
                <button type="button" className={controls.secondary} onClick={takeCurrentTime}>
                  Use current time as start
                </button>
                <button type="button" className={controls.secondary} onClick={() => void toggleClip()}>
                  {clipPlaying ? 'Stop the clip' : `Play the ${CLIP_SECONDS} s clip from here`}
                </button>
              </div>
            </>
          )}
          <p className={styles.fieldError} role="alert">
            {problem}
          </p>
        </div>
      ) : null}
    </>
  );
}
