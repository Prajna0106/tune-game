import type { PublicPlayer } from '@tune/shared';
import { Avatar } from './Avatar';
import { langOf } from '../lib/lang';
import styles from './Scores.module.css';

export function sortByScore(players: PublicPlayer[]): PublicPlayer[] {
  return players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p.score - a.p.score || a.i - b.i)
    .map((x) => x.p);
}

export function Scores(props: { players: PublicPlayer[]; selfId: string }) {
  const sorted = sortByScore(props.players);
  return (
    <section className={styles.scores} aria-label="Scores">
      <ol className={styles.list}>
        {sorted.map((p, i) => {
          const classes = [styles.row];
          if (p.id === props.selfId) classes.push(styles.me);
          if (p.id === props.selfId && p.correct) classes.push(styles.flash);
          if (!p.connected) classes.push(styles.away);
          return (
            <li key={p.id} className={classes.join(' ')} data-testid={`score-${p.id}`}>
              <span className={styles.rank}>{i + 1}</span>
              <Avatar index={p.avatar} />
              <span className={styles.nameRow}>
                <span className={styles.name} lang={langOf(p.name)}>
                  {p.name}
                </span>
                {!p.connected ? <span className={styles.note}>reconnecting</span> : null}
              </span>
              {p.correct ? (
                <span className={styles.tick} role="img" aria-label="got it">
                  ✓
                </span>
              ) : null}
              <span className={styles.score}>{p.score}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
