import { useState } from 'react';
import { useActions, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { Avatar } from './Avatar';
import { YouTubePlayer } from './YouTubePlayer';
import { langOf } from '../lib/lang';
import styles from './Results.module.css';

const PODIUM_SIZE = 3;

export function Results() {
  const state = useGameState();
  const actions = useActions();
  const [openId, setOpenId] = useState<string | null>(null);
  const room = state.room;
  const results = room?.results ?? null;
  if (!room || !results) return null;
  const isHost = room.hostId === room.you.playerId;
  const top = results.ranking.slice(0, PODIUM_SIZE);

  return (
    <main className={styles.results}>
      <h1 className={styles.heading}>Results</h1>

      <ol className={styles.podium} aria-label="Top three">
        {top.map((r) => (
          <li key={r.playerId} className={styles.place} data-rank={r.rank}>
            <span className={styles.medal}>{r.rank}</span>
            <Avatar index={r.avatar} />
            <span className={styles.name}>{r.name}</span>
            <span className={styles.points}>{r.score}</span>
          </li>
        ))}
      </ol>

      <section className={controls.panel} aria-labelledby="board-heading">
        <h2 id="board-heading" className={styles.sub}>
          Scoreboard
        </h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Player</th>
              <th scope="col" className={styles.num}>
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {results.ranking.map((r) => (
              <tr key={r.playerId}>
                <td>{r.rank}</td>
                <td>{r.name}</td>
                <td className={styles.num}>{r.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="songs-heading">
        <h2 id="songs-heading" className={styles.sub}>
          Songs played
        </h2>
        <ul className={styles.songs}>
          {results.songs.map((song) => {
            const open = openId === song.id;
            return (
              <li key={song.id} className={`${styles.song} on-light`}>
                <div className={styles.songRow}>
                  <div className={styles.songText}>
                    <p className={styles.songTitle} lang={langOf(song.title)}>{song.title}</p>
                    <p className={styles.songArtist}>
                      {song.artists.join(', ')} · {song.year}
                    </p>
                  </div>
                  {song.youtubeId ? (
                    <button
                      type="button"
                      className={styles.watch}
                      aria-expanded={open}
                      onClick={() => setOpenId(open ? null : song.id)}
                    >
                      {open ? 'Close player' : 'Watch on YouTube'}
                      <span className="visually-hidden"> {song.title}</span>
                    </button>
                  ) : null}
                </div>
                {open && song.youtubeId ? <YouTubePlayer youtubeId={song.youtubeId} title={song.title} /> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <footer className={styles.footer}>
        {isHost ? (
          <button type="button" className={controls.button} onClick={() => void actions.playAgain()}>
            Play again
          </button>
        ) : (
          <p>Waiting for the host to play again.</p>
        )}
        <button type="button" className={controls.secondary} onClick={actions.leaveRoom}>
          Leave room
        </button>
      </footer>
    </main>
  );
}
