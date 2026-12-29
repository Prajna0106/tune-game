import { useRef, useState, type FormEvent } from 'react';
import { NAME_MAX_LENGTH, NameSchema, ROOM_CODE_LENGTH, RoomCodeSchema } from '@tune/shared';
import { ArrowRight, Volume2 } from 'lucide-react';
import { avatarIndexes, avatarPicture, AVATAR_LABELS } from '../lib/avatars';
import { useActions, useAudio, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { Avatar } from './Avatar';
import { Cassette } from './Cassette';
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
    <main className={styles.home} data-lights="up">
      <header className={styles.hero}>
        <h1 className={styles.title}>Tune Game</h1>
        <p className={styles.tagline}>Name that song before everyone else does.</p>
        <div className={styles.stack} aria-hidden="true">
          <Cassette index={1} className={styles.back} />
          <Cassette index={2} className={styles.middle} />
          <Cassette index={0} className={styles.front} note="90 min" spinning>
            <p className={styles.mix}>Party mix</p>
          </Cassette>
        </div>
      </header>

      <div className={styles.side}>
        {pressed ? null : <ErrorText code={problem} />}
        <div className={`${controls.panel} ${styles.card}`}>
          <section aria-labelledby="you-heading">
            <h2 id="you-heading" className="visually-hidden">
              You
            </h2>
            <div className={styles.who}>
              {/* A new key plays the little jump again for every new choice. */}
              <span key={avatar} className={styles.preview}>
                <Avatar index={avatar} />
              </span>
              <div className={styles.name}>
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
              </div>
            </div>
            <div id="name-problem" className={styles.problem}>
              {badName ? <ErrorText code={state.error} /> : null}
            </div>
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
                  <img src={avatarPicture(i)} alt="" draggable={false} />
                </button>
              ))}
            </div>
          </section>

          <section className={styles.play} aria-labelledby="play-heading">
            <h2 id="play-heading" className="visually-hidden">
              Play
            </h2>
            <form id="create-form" onSubmit={create}>
              <button type="submit" className={`${controls.button} ${controls.big} ${styles.full}`}>
                Create room
                <ArrowRight size={22} strokeWidth={3} />
              </button>
            </form>
            <p className={styles.or}>or join a friend</p>
            <form id="join-form" className={styles.joinRow} onSubmit={join}>
              <label htmlFor="code" className="visually-hidden">
                Room code
              </label>
              <input
                id="code"
                className={`${controls.input} ${styles.code}`}
                value={code}
                maxLength={ROOM_CODE_LENGTH}
                placeholder="Room code"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={codeProblem !== null}
                aria-describedby="code-problem"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button type="submit" className={`${controls.button} ${styles.join}`}>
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
        </div>

        <section className={styles.sound} aria-labelledby="sound-heading">
          <div>
            <h2 id="sound-heading" className={styles.soundTitle}>
              Turn your sound up
            </h2>
            <p className={styles.note}>On iPhone, switch off the silent switch on the side.</p>
          </div>
          <button
            type="button"
            className={testing ? `${controls.secondary} ${controls.busy}` : controls.secondary}
            aria-disabled={testing}
            onClick={testSound}
          >
            <Volume2 size={20} />
            Test sound
          </button>
        </section>

        <footer className={styles.footer}>
          <a className={styles.link} href="/privacy">
            Privacy and contact
          </a>
        </footer>
      </div>
    </main>
  );
}
