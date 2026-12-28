import { useServerNow } from '../lib/hooks';
import { langOf } from '../lib/lang';
import { useActions, useGameState } from '../state/GameProvider';
import type { DjChoiceIndex } from '../state/game-client';
import { Scores } from './Scores';
import { ScreenError } from './ScreenError';
import { Timer } from './Timer';
import { VolumeControl } from './VolumeControl';
import styles from './Picking.module.css';

const CHOICES: readonly DjChoiceIndex[] = [0, 1, 2];

/** The DJ chooses 1 of 3 songs. Everyone else waits and never sees a title. */
export function Picking() {
  const state = useGameState();
  const now = useServerNow();
  const room = state.room;
  const picking = room?.picking ?? null;
  if (!room || !picking) return null;
  const isDj = picking.djId === room.you.playerId;
  const dj = room.players.find((p) => p.id === picking.djId);
  const msLeft = Math.max(0, picking.endAt - now);

  return (
    <main className={styles.picking}>
      <header className={styles.head}>
        <p className={styles.count}>
          Song {picking.index} of {picking.total}
        </p>
        <Timer msLeft={msLeft} running={msLeft > 0} />
        <VolumeControl />
      </header>
      {isDj ? (
        <Choices />
      ) : (
        <section className={styles.waiting}>
          <h1 className={styles.title}>
            {dj?.name ?? 'The DJ'} is choosing a song
          </h1>
          <p className={styles.note}>Get ready. The song plays as soon as they pick.</p>
        </section>
      )}
      <ScreenError />
      <Scores players={room.players} selfId={room.you.playerId} kickVotesNeeded={room.kickVotesNeeded} />
    </main>
  );
}

function Choices() {
  const { djChoices, djPick, conn } = useGameState();
  const { pickSong } = useActions();
  const picked = djPick !== null;

  return (
    <section className={styles.choosing} aria-labelledby="pick-heading">
      <h1 id="pick-heading" className={styles.title}>
        You are the DJ. Pick a song.
      </h1>
      <p className={styles.note}>
        You score when the others guess it. If time runs out, the game picks for you.
      </p>
      {djChoices ? (
        <ol className={styles.choices}>
          {CHOICES.map((i) => {
            const choice = djChoices.choices[i];
            if (!choice) return null;
            const mine = djPick?.choice.title === choice.title && djPick.choice.artist === choice.artist;
            return (
              <li key={i}>
                <button
                  type="button"
                  className={mine ? `${styles.choice} ${styles.mine} on-light` : `${styles.choice} on-light`}
                  disabled={conn !== 'connected' || (picked && !mine)}
                  aria-pressed={mine}
                  onClick={() => void pickSong(i)}
                >
                  <span className={styles.songTitle} lang={langOf(choice.title)}>
                    {choice.title}
                  </span>{' '}
                  <span className={styles.songArtist} lang={langOf(choice.artist)}>
                    {choice.artist}
                  </span>
                  {mine ? <span className={styles.picked}>✓ Picked</span> : null}
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p role="status">Getting your songs</p>
      )}
    </section>
  );
}
