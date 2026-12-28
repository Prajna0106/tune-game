import { useRef, useState, type FormEvent } from 'react';
import { NAME_MAX_LENGTH, NameSchema, ROOM_CODE_LENGTH, RoomCodeSchema } from '@tune/shared';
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
  /** Someone sent here by the game has to read why at once. A problem with a button they pressed shows beside it. */
  const [pressed, setPressed] = useState(false);
  const nameInput = useRef<HTMLInputElement | null>(null);
  const badName = state.error === 'NAME_INVALID';
  const problem = badName ? null : state.error;

  const checkName = () => {
    setPressed(true);
    if (!NameSchema.safeParse(name).success) nameInput.current?.focus();
  };
  // Both handlers call into the audio engine straight away, inside the click or the Enter key, so the browser
  // allows sound.
  const create = (e: FormEvent) => {
    e.preventDefault();
    setCodeProblem(null);
    checkName();
    void actions.createRoom(name, avatar);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (!RoomCodeSchema.safeParse(code).success) {
      actions.clearError();
      setCodeProblem(`Enter the ${ROOM_CODE_LENGTH}-character room code.`);
      return;
    }
    setCodeProblem(null);
    checkName();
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
    if (testing) return;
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
      {pressed ? null : <ErrorText code={problem} />}

      <section className={controls.panel} aria-labelledby="you-heading">
        <h2 id="you-heading" className={styles.heading}>
          You
        </h2>
        <label className={controls.label} htmlFor="name">
          Your name
        </label>
        <input
          id="name"
          ref={nameInput}
          // Enter does what the player came for: join when there is a code, such as from an invite link.
          form={code ? 'join-form' : 'create-form'}
          aria-invalid={badName}
          aria-describedby="name-problem"
          className={controls.input}
          value={name}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
        <div id="name-problem">{badName ? <ErrorText code={state.error} /> : null}</div>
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
        <form id="create-form" onSubmit={create}>
          <button type="submit" className={`${controls.button} ${styles.full}`}>
            Create room
          </button>
        </form>
        <p className={styles.or}>or join a friend</p>
        <label className={controls.label} htmlFor="code">
          Room code
        </label>
        <form id="join-form" className={styles.joinRow} onSubmit={join}>
          <input
            id="code"
            className={`${controls.input} ${styles.code}`}
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={codeProblem !== null}
            aria-describedby="code-problem"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button type="submit" className={controls.button}>
            Join
          </button>
        </form>
        <div id="code-problem">
          {codeProblem ? (
            <p className={controls.error} role="alert">
              {codeProblem}
            </p>
          ) : null}
        </div>
        {pressed ? <ErrorText code={problem} /> : null}
      </section>

      <section className={controls.panel} aria-labelledby="sound-heading">
        <h2 id="sound-heading" className={styles.heading}>
          Turn your sound up
        </h2>
        <p className={styles.note}>
          The song plays out loud for everyone at once. On iPhone, switch off the silent switch on the side, or you
          will not hear it.
        </p>
        <button type="button" className={testing ? `${controls.secondary} ${controls.busy}` : controls.secondary} aria-disabled={testing} onClick={testSound}>
          Test sound
        </button>
      </section>

      <footer className={styles.footer}>
        <a className={styles.link} href="/privacy">
          Privacy and contact
        </a>
      </footer>
    </main>
  );
}
