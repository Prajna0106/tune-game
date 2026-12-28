import { useState } from 'react';
import { NAME_MAX_LENGTH, ROOM_CODE_LENGTH, RoomCodeSchema } from '@tune/shared';
import { avatarGlyph, avatarIndexes, AVATAR_LABELS } from '../lib/avatars';
import { useActions, useAudio, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { ErrorText } from './ErrorText';
import styles from './Home.module.css';

export type HomeProps = { initialName: string; initialAvatar: number; initialCode: string };

export function Home(props: HomeProps) {
  const state = useGameState();
  const actions = useActions();
  const audio = useAudio();
  const [name, setName] = useState(props.initialName);
  const [avatar, setAvatar] = useState(props.initialAvatar);
  const [code, setCode] = useState(props.initialCode);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  // Both handlers call into the audio engine straight away, inside the click, so the browser allows sound.
  const create = () => {
    setCodeProblem(null);
    void actions.createRoom(name, avatar);
  };
  const join = () => {
    if (!RoomCodeSchema.safeParse(code).success) {
      actions.clearError();
      setCodeProblem(`Enter the ${ROOM_CODE_LENGTH}-character room code.`);
      return;
    }
    setCodeProblem(null);
    void actions.joinRoom(code, name, avatar);
  };
  const moveAvatar = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    const all = avatarIndexes();
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = all[(all.indexOf(i) + step + all.length) % all.length];
    if (next === undefined) return;
    setAvatar(next);
    e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-avatar="${next}"]`)?.focus();
  };
  const testSound = () => {
    setTesting(true);
    void audio
      .unlock()
      .then(() => audio.testSound())
      .finally(() => setTesting(false));
  };

  return (
    <main className={styles.home}>
      <h1 className={styles.title}>Tune Game</h1>
      <p className={styles.tagline}>Name that song before everyone else does.</p>

      <section className={controls.panel} aria-labelledby="you-heading">
        <h2 id="you-heading" className={styles.heading}>
          You
        </h2>
        <label className={controls.label} htmlFor="name">
          Your name
        </label>
        <input
          id="name"
          className={controls.input}
          value={name}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
        <div role="radiogroup" aria-label="Avatar" className={styles.avatars}>
          {avatarIndexes().map((i) => (
            <button
              key={i}
              data-avatar={i}
              type="button"
              role="radio"
              aria-checked={avatar === i}
              tabIndex={avatar === i ? 0 : -1}
              onKeyDown={(e) => moveAvatar(e, i)}
              aria-label={AVATAR_LABELS[i]}
              className={avatar === i ? `${styles.avatar} ${styles.picked}` : styles.avatar}
              onClick={() => setAvatar(i)}
            >
              {avatarGlyph(i)}
            </button>
          ))}
        </div>
      </section>

      <section className={controls.panel} aria-labelledby="play-heading">
        <h2 id="play-heading" className={styles.heading}>
          Play
        </h2>
        <button type="button" className={`${controls.button} ${styles.full}`} onClick={create}>
          Create room
        </button>
        <p className={styles.or}>or join a friend</p>
        <label className={controls.label} htmlFor="code">
          Room code
        </label>
        <div className={styles.joinRow}>
          <input
            id="code"
            className={`${controls.input} ${styles.code}`}
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button type="button" className={controls.button} onClick={join}>
            Join
          </button>
        </div>
        {codeProblem ? (
          <p className={controls.error} role="alert">
            {codeProblem}
          </p>
        ) : null}
        <ErrorText code={state.error} />
      </section>

      <section className={controls.panel} aria-labelledby="sound-heading">
        <h2 id="sound-heading" className={styles.heading}>
          Turn your sound up
        </h2>
        <p className={styles.note}>
          The song plays out loud for everyone at once. On iPhone, switch off the silent switch on the side, or you
          will not hear it.
        </p>
        <button type="button" className={controls.secondary} onClick={testSound} disabled={testing}>
          Test sound
        </button>
      </section>
    </main>
  );
}
