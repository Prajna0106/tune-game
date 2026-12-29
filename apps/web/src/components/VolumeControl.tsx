import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import controls from '../styles/controls.module.css';
import { RETURNS_FOCUS } from '../lib/focus';
import { useAudio } from '../state/GameProvider';
import styles from './VolumeControl.module.css';

export function VolumeControl() {
  const audio = useAudio();
  const [vol, setVol] = useState(() => audio.getVolumes());
  const [open, setOpen] = useState(false);
  const refresh = () => setVol(audio.getVolumes());
  const percent = (v: number) => String(Math.round(v * 100));

  const root = useRef<HTMLDivElement | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      if (root.current?.contains(document.activeElement)) toggle.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.volume} ref={root} {...RETURNS_FOCUS}>
      <button
        ref={toggle}
        type="button"
        className={styles.toggle}
        aria-label={vol.muted ? 'Volume (muted)' : 'Volume'}
        aria-expanded={open}
        aria-controls="volume-panel"
        onClick={() => setOpen((o) => !o)}
      >
        {vol.muted ? <VolumeX size={22} strokeWidth={2.5} /> : <Volume2 size={22} strokeWidth={2.5} />}
      </button>
      <div id="volume-panel" className={open ? `${styles.panel} ${styles.open}` : styles.panel}>
        <label className={styles.row}>
          <span>Music</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent(vol.music)}
            aria-valuetext={`${percent(vol.music)} percent`}
            onChange={(e) => {
              audio.setMusicVolume(Number(e.target.value) / 100);
              refresh();
            }}
          />
        </label>
        <label className={styles.row}>
          <span>Effects</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={percent(vol.sfx)}
            aria-valuetext={`${percent(vol.sfx)} percent`}
            onChange={(e) => {
              audio.setSfxVolume(Number(e.target.value) / 100);
              refresh();
            }}
          />
        </label>
        <label className={styles.mute}>
          <span>Mute</span>
          <input
            type="checkbox"
            className={controls.switch}
            checked={vol.muted}
            onChange={(e) => {
              audio.setMuted(e.target.checked);
              refresh();
            }}
          />
        </label>
      </div>
    </div>
  );
}
