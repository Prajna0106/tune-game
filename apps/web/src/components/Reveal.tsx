import { useEffect, useState } from 'react';
import { REVEAL_COUNTDOWN_MS } from '@tune/shared';
import { MS_PER_SECOND, REORDER_DELAY_MS, REORDER_ROW_PX } from '../config';
import { useServerNow, usePrefersReducedMotion } from '../lib/hooks';
import { useGameState } from '../state/GameProvider';
import { Avatar } from './Avatar';
import { langOf } from '../lib/lang';
import styles from './Reveal.module.css';

export function Reveal() {
  const state = useGameState();
  const now = useServerNow();
  const reduced = usePrefersReducedMotion();
  const room = state.room;
  const reveal = room?.reveal ?? null;
  const [settled, setSettled] = useState(false);

  // Rows first sit in the order before this song, then slide to the new order.
  useEffect(() => {
    if (!reveal) return;
    if (reduced) {
      setSettled(true);
      return;
    }
    setSettled(false);
    const id = setTimeout(() => setSettled(true), REORDER_DELAY_MS);
    return () => clearTimeout(id);
  }, [reveal, reduced]);

  if (!room || !reveal) return null;
  const { song, scores, nextAt } = reveal;
  const points = new Map(scores.map((s) => [s.playerId, s.points]));
  const index = (id: string, key: 'before' | 'after') => {
    const order = room.players
      .map((p, i) => ({ id: p.id, i, score: key === 'after' ? p.score : p.score - (points.get(p.id) ?? 0) }))
      .sort((a, b) => b.score - a.score || a.i - b.i);
    return order.findIndex((o) => o.id === id);
  };
  const secs = Math.max(0, Math.ceil((nextAt - now) / MS_PER_SECOND));
  const countdownSecs = Math.min(secs, REVEAL_COUNTDOWN_MS / MS_PER_SECOND);
  const round = room.round;

  return (
    <main className={styles.reveal}>
      <header className={styles.head}>
        <h1 className={styles.count}>{round ? `Song ${round.index} of ${round.total}` : 'Song'}</h1>
        <p className={styles.next} role="status" data-testid="next-song">
          Next song in {countdownSecs}
        </p>
      </header>
      <section className={styles.label} aria-label="The song">
        {song.artworkUrl ? <img className={styles.art} src={song.artworkUrl} alt="Album artwork" /> : null}
        <div>
          <p className={styles.title} data-testid="reveal-title" lang={langOf(song.title)}>
            {song.title}
          </p>
          <p className={styles.artist} data-testid="reveal-artist">
            {song.artists.join(', ')}
          </p>
          <p className={styles.year}>{song.year}</p>
        </div>
      </section>
      <section className={styles.board} aria-label="Points this song">
        <ol className={styles.list} style={{ height: room.players.length * REORDER_ROW_PX }}>
          {room.players.map((p) => {
            const slot = index(p.id, settled ? 'after' : 'before');
            const gained = points.get(p.id) ?? 0;
            return (
              <li
                key={p.id}
                className={styles.row}
                style={{ transform: `translateY(${slot * REORDER_ROW_PX}px)`, height: REORDER_ROW_PX }}
                data-testid={`reveal-row-${p.id}`}
              >
                <span className={styles.rank}>{slot + 1}</span>
                <Avatar index={p.avatar} />
                <span className={styles.name}>{p.name}</span>
                <span className={gained > 0 ? styles.gain : styles.none}>
                  {gained > 0 ? `+${gained}` : 'no points'}
                </span>
                <span className={styles.total}>{p.score}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </main>
  );
}
