import { useState } from 'react';
import { useAudio } from '../state/GameProvider';
import styles from './VolumeControl.module.css';

export function VolumeControl() {
  const audio = useAudio();
  const [vol, setVol] = useState(() => audio.getVolumes());
  const [open, setOpen] = useState(false);
  const refresh = () => setVol(audio.getVolumes());
  const percent = (v: number) => String(Math.round(v * 100));

  return (
    <div className={styles.volume}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls="volume-panel"
        onClick={() => setOpen((o) => !o)}
      >
        {vol.muted ? 'Vol (muted)' : 'Vol'}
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
          <input
            type="checkbox"
            checked={vol.muted}
            onChange={(e) => {
              audio.setMuted(e.target.checked);
              refresh();
            }}
          />
          <span>Mute</span>
        </label>
      </div>
    </div>
  );
}
