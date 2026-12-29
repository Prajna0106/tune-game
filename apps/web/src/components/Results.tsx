import { useEffect, useState } from 'react';
import { Crown, Flag, LogOut, Play, RotateCcw, X } from 'lucide-react';
import { PODIUM_LAST_RANK } from '../config';
import { ShareScores } from '../share/ShareScores';
import { useActions, useGameState } from '../state/GameProvider';
import controls from '../styles/controls.module.css';
import { Avatar, PlayerAvatar } from './Avatar';
import { shellOf } from './Cassette';
import { Confetti } from './Confetti';
import { KickVotes, PlayerMenuButton } from './PlayerMenuButton';
import { ReactionBar } from './ReactionBar';
import { ScreenError } from './ScreenError';
import { YouTubePlayer } from './YouTubePlayer';
import { langOf } from '../lib/lang';
import styles from './Results.module.css';

export function Results() {
  const state = useGameState();
  const actions = useActions();
  const [openId, setOpenId] = useState<string | null>(null);
  // A YouTube player may never be covered, so it closes before a dialog opens over the page.
  const dialogOpen = state.dialog !== null;
  useEffect(() => {
    if (dialogOpen) setOpenId(null);
  }, [dialogOpen]);
  const room = state.room;
  const results = room?.results ?? null;
  if (!room || !results) return null;
  const isHost = room.hostId === room.you.playerId;
  const offline = state.conn !== 'connected';
  const first = results.ranking.filter((r) => r.rank === 1);
  const top = results.ranking.filter((r) => r.rank <= PODIUM_LAST_RANK);
  let winner: string | null = null;
  if (first.length > 1) winner = 'It is a tie at the top!';
  else if (first[0]) winner = first[0].playerId === room.you.playerId ? 'You win!' : `${first[0].name} wins!`;

  return (
    <main className={styles.results} data-lights="up">
      <Confetti />
      <header className={styles.head}>
        <h1 className={styles.heading}>Results</h1>
        {winner ? <p className={styles.winner}>{winner}</p> : null}
      </header>
      <ScreenError />

      <ol className={styles.podium} aria-label="Top three">
        {top.map((r) => (
          <li key={r.playerId} className={styles.place} data-rank={r.rank}>
            <span className={styles.face}>
              {r.rank === 1 ? <Crown className={styles.crown} size={40} strokeWidth={2} /> : null}
              <Avatar index={r.avatar} />
            </span>
            <span className={styles.name} lang={langOf(r.name)}>
              {r.name}
            </span>
            <span className={styles.points}>{r.score}</span>
            <span className={styles.block}>{r.rank}</span>
          </li>
        ))}
      </ol>

      <div className={styles.extras}>
        <ReactionBar />
        <ShareScores ranking={results.ranking} songCount={results.songs.length} />
      </div>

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
              <th scope="col">
                <span className="visually-hidden">Options</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {results.ranking.map((r) => {
              // Someone in the ranking may have left the room since.
              const player = room.players.find((p) => p.id === r.playerId);
              return (
                <tr key={r.playerId}>
                  <td>{r.rank}</td>
                  <td>
                    <div className={styles.who}>
                      <PlayerAvatar playerId={r.playerId} index={r.avatar} />
                      <span className={styles.whoName}>{r.name}</span>
                      {player ? <KickVotes player={player} votesNeeded={room.kickVotesNeeded} /> : null}
                    </div>
                  </td>
                  <td className={styles.num}>{r.score}</td>
                  <td className={styles.options}>
                    {player ? <PlayerMenuButton player={player} selfId={room.you.playerId} /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="songs-heading">
        <h2 id="songs-heading" className={styles.sub}>
          Songs played
        </h2>
        <ul className={styles.songs}>
          {results.songs.map((song, i) => {
            const open = openId === song.id;
            return (
              <li key={song.id} className={`${styles.song} on-light`}>
                <div className={styles.songRow}>
                  <span className={styles.spine} data-shell={shellOf(i + 1)} aria-hidden="true">
                    <i />
                    <i />
                  </span>
                  <div className={styles.songText}>
                    <p className={styles.songTitle} lang={langOf(song.title)}>{song.title}</p>
                    <p className={styles.songArtist}>
                      {song.artists.join(', ')} · {song.year}
                    </p>
                  </div>
                  <div className={styles.songButtons}>
                    <button
                      type="button"
                      className={controls.onLight}
                      aria-haspopup="dialog"
                      onClick={() => actions.openDialog({ kind: 'song', songId: song.id, title: song.title })}
                    >
                      <Flag size={16} strokeWidth={2.5} />
                      Report song<span className="visually-hidden"> {song.title}</span>
                    </button>
                    {song.youtubeId ? (
                      <button
                        type="button"
                        className={controls.button}
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : song.id)}
                      >
                        {open ? <X size={18} strokeWidth={3} /> : <Play size={16} fill="currentColor" />}
                        {open ? 'Close player' : 'Watch on YouTube'}
                        <span className="visually-hidden"> {song.title}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
                {open && song.youtubeId ? <YouTubePlayer youtubeId={song.youtubeId} title={song.title} /> : null}
              </li>
            );
          })}
        </ul>
      </section>

      <footer className={styles.footer}>
        {isHost ? (
          <button type="button" className={`${controls.button} ${controls.big}`} disabled={offline} onClick={() => void actions.playAgain()}>
            <RotateCcw size={22} strokeWidth={3} />
            Play again
          </button>
        ) : (
          <p>Waiting for the host to play again.</p>
        )}
        <button type="button" className={controls.secondary} onClick={actions.leaveRoom}>
          <LogOut size={20} strokeWidth={2.5} />
          Leave room
        </button>
      </footer>
    </main>
  );
}
