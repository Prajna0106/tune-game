import { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { REVEAL_COUNTDOWN_MS, rankPlayers } from '@tune/shared';
import { MS_PER_SECOND, REORDER_DELAY_MS, REORDER_ROW_PX } from '../config';
import { useServerNow, usePrefersReducedMotion } from '../lib/hooks';
import { useActions, useGameState } from '../state/GameProvider';
import { langOf } from '../lib/lang';
import { PlayerAvatar } from './Avatar';
import { Cassette } from './Cassette';
import { Confetti } from './Confetti';
import { FitText } from './FitText';
import { ReactionBar } from './ReactionBar';
import { ScreenError } from './ScreenError';
import { Streak } from './Streak';
import styles from './Reveal.module.css';

export function Reveal() {
  const state = useGameState();
  const actions = useActions();
  const now = useServerNow();
  const reduced = usePrefersReducedMotion();
  const room = state.room;
  const reveal = room?.reveal ?? null;
  const [settled, setSettled] = useState(false);

  // Room updates during the reveal bring a new object for the same song. Only a new song starts the show again.
  const nextAt = reveal?.nextAt ?? null;
  const title = reveal?.song.title ?? '';
  const artists = reveal?.song.artists.join(', ') ?? '';

  // Rows first sit in the order before this song, then slide to the new order.
  useEffect(() => {
    if (nextAt === null) return;
    if (reduced) {
      setSettled(true);
      return;
    }
    setSettled(false);
    const id = setTimeout(() => setSettled(true), REORDER_DELAY_MS);
    return () => clearTimeout(id);
  }, [nextAt, reduced]);

  // Read out once. A live region has to be on the page before its text is, or it stays silent.
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    if (title) setSpoken(`The song was ${title}, by ${artists}.`);
  }, [title, artists]);

  if (!room || !reveal || nextAt === null) return null;
  const { song, scores } = reveal;
  const points = new Map(scores.map((s) => [s.playerId, s.points]));
  const order = rankPlayers(
    room.players.map((p) => ({ id: p.id, score: settled ? p.score : p.score - (points.get(p.id) ?? 0) })),
  );
  const secs = Math.max(0, Math.ceil((nextAt - now) / MS_PER_SECOND));
  const countdownSecs = Math.min(secs, REVEAL_COUNTDOWN_MS / MS_PER_SECOND);
  const round = room.round;
  const isLast = round !== null && round.index >= round.total;

  const mine = points.get(room.you.playerId) ?? 0;

  return (
    <main className={styles.reveal} data-lights="up">
      {mine > 0 ? <Confetti key={nextAt} /> : null}
      <header className={styles.head}>
        <h1 className={styles.count}>{round ? `Song ${round.index} of ${round.total}` : 'Song'}</h1>
        <p className={styles.next} data-testid="next-song">
          {isLast ? 'Results in' : 'Next song in'} <span className={styles.secs}>{countdownSecs}</span>
        </p>
      </header>
      <p className="visually-hidden" role="status" data-testid="reveal-announce">
        {spoken}
      </p>
      <ScreenError />
      <div className={styles.stage}>
        <div className={styles.song}>
          <section aria-label="The song">
            <Cassette index={round?.index ?? 0} note={String(song.year)} className={styles.cassette}>
              <div className={styles.label}>
                {song.artworkUrl ? <img className={styles.art} src={song.artworkUrl} alt="Album artwork" /> : null}
                <div className={styles.songText}>
                  <FitText text={song.title} testId="reveal-title" />
                  <p className={styles.artist} lang={langOf(artists)} data-testid="reveal-artist">
                    {artists}
                  </p>
                </div>
              </div>
            </Cassette>
          </section>
          <div className={styles.extras}>
            <ReactionBar />
            <button
              type="button"
              className={styles.report}
              aria-haspopup="dialog"
              onClick={() => actions.openDialog({ kind: 'song', songId: song.id, title: song.title })}
            >
              <Flag size={16} strokeWidth={2.5} />
              Report song
            </button>
          </div>
        </div>
        <section className={styles.board} aria-label="Points this song">
          <ol className={styles.list} style={{ height: room.players.length * REORDER_ROW_PX }}>
            {room.players.map((p) => {
              const slot = order.findIndex((o) => o.id === p.id);
              const gained = points.get(p.id) ?? 0;
              return (
                <li
                  key={p.id}
                  className={p.id === room.you.playerId ? `${styles.row} ${styles.me}` : styles.row}
                  style={{ transform: `translateY(${slot * REORDER_ROW_PX}px)`, height: REORDER_ROW_PX }}
                  data-testid={`reveal-row-${p.id}`}
                >
                  <span className={styles.rank}>{order[slot]?.rank}</span>
                  <PlayerAvatar playerId={p.id} index={p.avatar} />
                  <span className={styles.nameLine}>
                    <span className={styles.name} lang={langOf(p.name)}>
                      {p.name}
                    </span>
                    {p.id === round?.djId ? <span className={styles.dj}>DJ</span> : null}
                    <Streak count={p.streak} />
                  </span>
                  <span className={styles.points}>
                    <span className={gained > 0 ? styles.gain : styles.none}>
                      {gained > 0 ? `+${gained}` : 'no points'}
                    </span>
                    <span className={styles.total}>{p.score}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </main>
  );
}
