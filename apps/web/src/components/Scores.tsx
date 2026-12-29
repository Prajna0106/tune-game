import { useState } from 'react';
import { Check } from 'lucide-react';
import { rankPlayers, type PublicPlayer } from '@tune/shared';
import { PlayerAvatar } from './Avatar';
import { langOf } from '../lib/lang';
import { KickVotes, PlayerMenuButton } from './PlayerMenuButton';
import { Streak } from './Streak';
import styles from './Scores.module.css';

type Place = { id: string; rank: number };

/** Places as they were when `key` last changed. Someone who joined since comes after them. */
function usePlaces(players: PublicPlayer[], key: string | null): (PublicPlayer & { rank: number })[] {
  const live = rankPlayers(players);
  const [held, setHeld] = useState<{ key: string | null; places: Place[] }>({ key, places: live });
  if (held.key !== key) setHeld({ key, places: live });
  if (key === null || held.key !== key) return live;
  const known = new Set(held.places.map((p) => p.id));
  return [
    ...held.places.flatMap(({ id, rank }) => {
      const player = players.find((p) => p.id === id);
      return player ? [{ ...player, rank }] : [];
    }),
    ...live.filter((p) => !known.has(p.id)),
  ];
}

export function Scores(props: {
  players: PublicPlayer[];
  selfId: string;
  kickVotesNeeded: number;
  /** The round being played. Nobody changes place until it is over: that is for the reveal. */
  orderKey?: string;
}) {
  const ranked = usePlaces(props.players, props.orderKey ?? null);
  return (
    <section className={styles.scores} aria-label="Scores">
      <ol className={styles.list}>
        {ranked.map((p) => {
          const classes = [styles.row];
          if (p.id === props.selfId) classes.push(styles.me);
          if (p.id === props.selfId && p.correct) classes.push(styles.flash);
          if (p.correct) classes.push(styles.solved);
          if (!p.connected) classes.push(styles.away);
          return (
            <li key={p.id} className={classes.join(' ')} data-testid={`score-${p.id}`}>
              <span className={styles.rank}>{p.rank}</span>
              <PlayerAvatar playerId={p.id} index={p.avatar} />
              <span className={styles.nameRow}>
                <span className={styles.nameLine}>
                  <span className={styles.name} lang={langOf(p.name)}>
                    {p.name}
                  </span>
                  <Streak count={p.streak} />
                </span>
                <span className={styles.notes}>
                  {p.isDj ? <span className={styles.dj}>DJ</span> : null}
                  {!p.connected ? <span>reconnecting</span> : null}
                  <KickVotes player={p} votesNeeded={props.kickVotesNeeded} />
                </span>
              </span>
              <span className={styles.tick}>
                {p.correct ? (
                  <span role="img" aria-label="got it">
                    <Check size={14} strokeWidth={4} />
                  </span>
                ) : null}
              </span>
              <span className={styles.score}>{p.score}</span>
              <PlayerMenuButton player={p} selfId={props.selfId} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
